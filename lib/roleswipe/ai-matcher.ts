import { createHash } from "node:crypto";
import type { FresherVerdict, WorkMode } from "@/generated/prisma/client";
import type { MatchInsightDTO } from "./types";

export const MATCH_ENGINE_VERSION = "rule-v1";

const SKILL_ALIASES: Record<string, string> = {
  javascript: "JavaScript",
  js: "JavaScript",
  es6: "JavaScript",
  typescript: "TypeScript",
  ts: "TypeScript",
  react: "React",
  reactjs: "React",
  "react.js": "React",
  next: "Next.js",
  nextjs: "Next.js",
  "next.js": "Next.js",
  tailwind: "Tailwind CSS",
  tailwindcss: "Tailwind CSS",
  "tailwind css": "Tailwind CSS",
  html: "HTML",
  html5: "HTML",
  css: "CSS",
  css3: "CSS",
  vite: "Vite",
  node: "Node.js",
  nodejs: "Node.js",
  "node.js": "Node.js",
  express: "Express.js",
  expressjs: "Express.js",
  "express.js": "Express.js",
  rest: "REST APIs",
  "rest api": "REST APIs",
  "rest apis": "REST APIs",
  graphql: "GraphQL",
  prisma: "Prisma",
  jwt: "JWT",
  bcrypt: "bcrypt",
  sql: "SQL",
  postgres: "PostgreSQL",
  postgresql: "PostgreSQL",
  mysql: "MySQL",
  mongodb: "MongoDB",
  mongo: "MongoDB",
  redis: "Redis",
  java: "Java",
  spring: "Spring Boot",
  "spring boot": "Spring Boot",
  springboot: "Spring Boot",
  python: "Python",
  django: "Django",
  flask: "Flask",
  fastapi: "FastAPI",
  pandas: "Pandas",
  numpy: "NumPy",
  sklearn: "Scikit-learn",
  "scikit-learn": "Scikit-learn",
  "sentence transformers": "Sentence Transformers",
  streamlit: "Streamlit",
  nlp: "NLP",
  "machine learning": "Machine Learning",
  ml: "Machine Learning",
  dsa: "DSA",
  oop: "OOP",
  dbms: "DBMS",
  git: "Git",
  github: "GitHub",
  docker: "Docker",
  kubernetes: "Kubernetes",
  aws: "AWS",
  vercel: "Vercel",
  linux: "Linux",
  vitest: "Vitest",
  jest: "Jest",
  pytest: "pytest",
  cypress: "Cypress",
  playwright: "Playwright",
  selenium: "Selenium",
  postman: "Postman",
  "manual testing": "Manual Testing",
  qa: "QA Testing",
  "ci/cd": "CI/CD",
  "react native": "React Native",
  android: "Android",
  kotlin: "Kotlin",
  "c++": "C++",
  "c#": "C#",
};

const ROLE_STOP_WORDS = new Set([
  "the",
  "and",
  "for",
  "with",
  "role",
  "fresher",
  "freshers",
  "entry",
  "level",
  "junior",
  "associate",
  "trainee",
  "intern",
  "graduate",
  "engineer",
  "developer",
]);

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function textContainsTerm(haystack: string, term: string): boolean {
  const pattern = new RegExp(
    `(^|[^a-z0-9+#])${escapeRegExp(term)}([^a-z0-9+#]|$)`,
    "i",
  );
  return pattern.test(haystack);
}

export function normalizeSkill(raw: string): string {
  const cleaned = raw.trim().replace(/\s+/g, " ");
  if (!cleaned) {
    return "";
  }
  const alias = SKILL_ALIASES[cleaned.toLowerCase()];
  return alias ?? cleaned;
}

export function dedupeSkills(skills: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];

  for (const raw of skills) {
    const normalized = normalizeSkill(raw);
    if (!normalized) continue;
    const key = normalized.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      result.push(normalized);
    }
  }

  return result;
}

export function extractSkillsFromText(text: string): string[] {
  if (!text.trim()) {
    return [];
  }

  const normalizedHaystack = text.toLowerCase();
  const found = new Set<string>();

  for (const [alias, canonical] of Object.entries(SKILL_ALIASES)) {
    if (textContainsTerm(normalizedHaystack, alias)) {
      found.add(canonical);
    }
  }

  return Array.from(found);
}

export type CandidateMatchInput = {
  fullName: string;
  degree: string;
  graduationYear: number | null;
  targetRoles: string[];
  skills: string[];
  preferredCities: string[];
  openToRemote: boolean;
  resumeText: string;
};

export type JobMatchInput = {
  title: string;
  company: string;
  location: string;
  workMode: WorkMode;
  eligibleBatches: number[];
  eligibleDegrees: string[];
  requiredSkills: string[];
  experienceLabel: string;
  isFresherFriendly: boolean;
  hiddenExpFlag: boolean;
  description: string;
};

export function computeResumeHash(candidate: CandidateMatchInput): string {
  const payload = JSON.stringify({
    v: MATCH_ENGINE_VERSION,
    degree: candidate.degree.trim().toLowerCase(),
    graduationYear: candidate.graduationYear,
    targetRoles: candidate.targetRoles.map((r) => r.trim().toLowerCase()).sort(),
    skills: dedupeSkills(candidate.skills).map((s) => s.toLowerCase()).sort(),
    preferredCities: candidate.preferredCities
      .map((c) => c.trim().toLowerCase())
      .sort(),
    openToRemote: candidate.openToRemote,
    resumeText: candidate.resumeText.trim().replace(/\s+/g, " ").toLowerCase(),
  });

  return createHash("sha256").update(payload, "utf8").digest("hex");
}

function detectExperienceFlag(
  experienceLabel: string,
  description: string,
  isFresherFriendly: boolean,
  hiddenExpFlag: boolean,
): { verdict: FresherVerdict; reason: string } {
  const combined = `${experienceLabel}\n${description}`.toLowerCase();

  let maxLowerRange = -1;
  let maxUpperRange = -1;
  let maxMinYears = -1;

  // Matches ranges like "2-4 years", "1 - 3 yrs", "0 to 1 year"
  const rangePattern =
    /(\d+(?:\.\d+)?)\s*(?:-|–|to)\s*(\d+(?:\.\d+)?)\s*\+?\s*(?:years?|yrs?)(?:\s+(?:of\s+)?(?:experience|exp|hands-on|professional|industry|production|development|coding|in\b))?/gi;
  for (const match of combined.matchAll(rangePattern)) {
    const low = Number.parseFloat(match[1]);
    const high = Number.parseFloat(match[2]);
    if (Number.isFinite(low) && Number.isFinite(high)) {
      maxLowerRange = Math.max(maxLowerRange, low);
      maxUpperRange = Math.max(maxUpperRange, high);
    }
  }

  // Matches phrases like "2+ years of experience", "minimum 2 yrs", "at least 3 years"
  const minPattern =
    /(?:minimum|min\.?|at\s+least)\s*(\d+(?:\.\d+)?)\s*\+?\s*(?:years?|yrs?)|(\d+(?:\.\d+)?)\s*\+\s*(?:years?|yrs?)\s+(?:of\s+)?(?:experience|exp|hands-on|professional|industry|production|development|coding|backend|frontend|full[\s-]?stack|java|python|react|node|sql)/gi;
  for (const match of combined.matchAll(minPattern)) {
    const raw = match[1] ?? match[2];
    if (!raw) continue;
    const value = Number.parseFloat(raw);
    if (Number.isFinite(value)) {
      maxMinYears = Math.max(maxMinYears, value);
    }
  }

  if (hiddenExpFlag || maxLowerRange >= 2 || maxMinYears >= 2) {
    const detected = Math.max(maxLowerRange, maxMinYears);
    const label = detected >= 2 ? `${detected}+ yrs` : "2+ yrs";
    return {
      verdict: "HIDDEN_EXPERIENCE",
      reason: `JD flags ${label} experience despite entry-level framing.`,
    };
  }

  if (
    !isFresherFriendly ||
    (maxLowerRange >= 1 && maxLowerRange < 2) ||
    (maxMinYears >= 1 && maxMinYears < 2) ||
    (maxLowerRange === 0 && maxUpperRange >= 3)
  ) {
    return {
      verdict: "CHECK_CAREFULLY",
      reason: "Some prior experience (around 1+ year) is mentioned; verify before applying.",
    };
  }

  return {
    verdict: "FRESHER_FRIENDLY",
    reason: "Open to freshers / 0–1 year experience.",
  };
}

function computeRoleScore(targetRoles: string[], jobTitle: string): number {
  const titleLower = jobTitle.toLowerCase();
  if (targetRoles.length === 0) {
    return 8;
  }

  let best = 4;
  for (const role of targetRoles) {
    const roleLower = role.trim().toLowerCase();
    if (!roleLower) continue;
    if (titleLower.includes(roleLower) || roleLower.includes(titleLower)) {
      return 15;
    }

    const tokens = roleLower
      .split(/[^a-z0-9+#]+/)
      .filter((t) => t.length >= 2 && !ROLE_STOP_WORDS.has(t));
    if (tokens.some((t) => textContainsTerm(titleLower, t))) {
      best = Math.max(best, 12);
    } else if (
      /(developer|engineer|sde|software|analyst|qa|support)/i.test(titleLower)
    ) {
      best = Math.max(best, 8);
    }
  }

  return best;
}

function computeLocationAndEligibilityScore(
  candidate: CandidateMatchInput,
  job: JobMatchInput,
  verdict: FresherVerdict,
): number {
  let score = 0;

  // Location / work mode (up to 7 pts)
  const locationLower = job.location.toLowerCase();
  const cityMatch = candidate.preferredCities.some((city) => {
    const c = city.trim().toLowerCase();
    return c.length > 0 && locationLower.includes(c);
  });

  if (job.workMode === "REMOTE" && candidate.openToRemote) {
    score += 7;
  } else if (cityMatch) {
    score += 7;
  } else if (job.workMode === "HYBRID" && candidate.openToRemote) {
    score += 4;
  } else {
    score += 3;
  }

  // Batch & fresher verdict (up to 8 pts)
  const batchEligible =
    job.eligibleBatches.length === 0 ||
    candidate.graduationYear === null ||
    job.eligibleBatches.includes(candidate.graduationYear);

  if (verdict === "FRESHER_FRIENDLY" && batchEligible) {
    score += 8;
  } else if (verdict === "FRESHER_FRIENDLY" && !batchEligible) {
    score += 4;
  } else if (verdict === "CHECK_CAREFULLY") {
    score += batchEligible ? 4 : 2;
  }

  return score;
}

function buildOutreachPitch(
  candidate: CandidateMatchInput,
  job: JobMatchInput,
  matchedSkills: string[],
): string {
  const sender =
    candidate.fullName.trim() && candidate.fullName !== "Guest Candidate"
      ? candidate.fullName.trim()
      : "";
  const skillHighlights =
    matchedSkills.length > 0
      ? matchedSkills.slice(0, 3).join(", ")
      : dedupeSkills(candidate.skills).slice(0, 3).join(", ");

  const gradNote = candidate.graduationYear
    ? ` (${candidate.graduationYear} batch)`
    : "";
  const degreeNote = candidate.degree.trim()
    ? `${candidate.degree.trim()}${gradNote}`
    : `a final-year tech candidate${gradNote}`;
  const skillsLine = skillHighlights
    ? ` I've built projects using ${skillHighlights}.`
    : "";
  const signOff = sender ? ` — ${sender}` : "";

  return `Hi, I came across the ${job.title} opening at ${job.company}. I'm ${degreeNote}.${skillsLine} Would love to be considered or share my resume if the team is hiring freshers.${signOff}`;
}

export function analyzeJobMatch(
  candidate: CandidateMatchInput,
  job: JobMatchInput,
): MatchInsightDTO {
  const candidateSkills = dedupeSkills([
    ...candidate.skills,
    ...extractSkillsFromText(candidate.resumeText),
  ]);
  const candidateSkillKeys = new Set(candidateSkills.map((s) => s.toLowerCase()));

  const requiredSkills = dedupeSkills(job.requiredSkills);
  const matchedSkills: string[] = [];
  const missingSkills: string[] = [];

  for (const reqSkill of requiredSkills) {
    if (candidateSkillKeys.has(reqSkill.toLowerCase())) {
      matchedSkills.push(reqSkill);
    } else {
      missingSkills.push(reqSkill);
    }
  }

  const skillScore =
    requiredSkills.length > 0
      ? Math.round((matchedSkills.length / requiredSkills.length) * 70)
      : 35;

  const { verdict, reason } = detectExperienceFlag(
    job.experienceLabel,
    job.description,
    job.isFresherFriendly,
    job.hiddenExpFlag,
  );

  const roleScore = computeRoleScore(candidate.targetRoles, job.title);
  const fitScore = computeLocationAndEligibilityScore(candidate, job, verdict);
  const matchScore = Math.max(0, Math.min(100, skillScore + roleScore + fitScore));

  const missingNote =
    missingSkills.length > 0
      ? `Gap to close: ${missingSkills.slice(0, 3).join(", ")}.`
      : "Core required skills match your profile.";

  return {
    matchScore,
    matchedSkills,
    missingSkills,
    fresherVerdict: verdict,
    summary: `Matches ${matchedSkills.length}/${requiredSkills.length} listed skills. ${reason} ${missingNote}`,
    outreachPitch: buildOutreachPitch(candidate, job, matchedSkills),
    engineVersion: MATCH_ENGINE_VERSION,
  };
}