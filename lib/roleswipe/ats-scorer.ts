import { createHash } from "node:crypto";
import { dedupeSkills, extractSkillsFromText } from "./ai-matcher";
import {
  analyzeResumeTextSignals,
  normalizeResumeText,
  type ResumeSectionKey,
} from "./resume-parser";

export const ATS_ENGINE_VERSION = "ats-v1";

export type AtsScoreInput = {
  resumeText: string;
  targetRole?: string;
  jobDescription?: string;
  requiredSkills?: string[];
  pageCount?: number;
};

export type AtsScanStats = {
  wordCount: number;
  pageCount: number;
  bulletCount: number;
  quantifiedBulletCount: number;
  actionVerbCount: number;
  hasEmail: boolean;
  hasPhone: boolean;
  hasProfileLink: boolean;
};

export type AtsScanResult = {
  resumeHash: string;
  jdTextHash: string;
  targetRole: string;
  overallScore: number;
  keywordScore: number;
  structureScore: number;
  impactScore: number;
  readabilityScore: number;
  matchedKeywords: string[];
  missingKeywords: string[];
  detectedSections: ResumeSectionKey[];
  missingSections: ResumeSectionKey[];
  suggestions: string[];
  engineVersion: string;
  stats: AtsScanStats;
};

const STRONG_ACTION_VERBS = [
  "architected",
  "automated",
  "built",
  "created",
  "debugged",
  "deployed",
  "designed",
  "developed",
  "engineered",
  "fixed",
  "implemented",
  "improved",
  "integrated",
  "launched",
  "led",
  "mentored",
  "migrated",
  "optimized",
  "reduced",
  "refactored",
  "scaled",
  "shipped",
  "tested",
];

const ROLE_SKILL_PRESETS: Array<{ pattern: RegExp; skills: string[] }> = [
  {
    pattern: /(full[\s-]?stack|mern)/i,
    skills: [
      "JavaScript",
      "TypeScript",
      "React",
      "Next.js",
      "Node.js",
      "Express.js",
      "SQL",
      "REST APIs",
      "Git",
    ],
  },
  {
    pattern: /(front[\s-]?end|\bui\b)/i,
    skills: [
      "HTML",
      "CSS",
      "JavaScript",
      "TypeScript",
      "React",
      "Next.js",
      "Tailwind CSS",
      "Git",
    ],
  },
  {
    pattern: /(back[\s-]?end|\bapi\b)/i,
    skills: [
      "Node.js",
      "Express.js",
      "REST APIs",
      "SQL",
      "PostgreSQL",
      "JWT",
      "Docker",
      "Git",
    ],
  },
  {
    pattern: /(java|spring)/i,
    skills: ["Java", "Spring Boot", "OOP", "SQL", "REST APIs", "DSA", "Git"],
  },
  {
    pattern: /(python|django|flask|fastapi)/i,
    skills: ["Python", "SQL", "REST APIs", "Git", "Docker", "pytest"],
  },
  {
    pattern: /(qa|test|sdet)/i,
    skills: [
      "Manual Testing",
      "QA Testing",
      "Postman",
      "SQL",
      "Playwright",
      "Cypress",
      "Selenium",
      "Git",
    ],
  },
  {
    pattern: /(\bai\b|\bml\b|machine learning|data)/i,
    skills: [
      "Python",
      "Pandas",
      "NumPy",
      "Scikit-learn",
      "SQL",
      "Machine Learning",
      "Git",
    ],
  },
  {
    pattern: /(sde|software\s+(?:developer|engineer))/i,
    skills: [
      "DSA",
      "OOP",
      "DBMS",
      "SQL",
      "Git",
      "Java",
      "JavaScript",
      "REST APIs",
    ],
  },
];

const JD_STOP_WORDS = new Set([
  "about",
  "above",
  "across",
  "after",
  "against",
  "along",
  "among",
  "apply",
  "around",
  "being",
  "below",
  "between",
  "both",
  "build",
  "candidate",
  "company",
  "degree",
  "description",
  "design",
  "develop",
  "developer",
  "engineer",
  "environment",
  "experience",
  "familiar",
  "freshers",
  "from",
  "good",
  "great",
  "have",
  "having",
  "hiring",
  "ideal",
  "into",
  "join",
  "knowledge",
  "level",
  "looking",
  "must",
  "need",
  "nice",
  "only",
  "opportunity",
  "other",
  "plus",
  "position",
  "preferred",
  "problem",
  "product",
  "proficiency",
  "projects",
  "qualification",
  "required",
  "requirements",
  "responsibilities",
  "role",
  "should",
  "skills",
  "software",
  "solving",
  "strong",
  "team",
  "technical",
  "technologies",
  "that",
  "their",
  "them",
  "then",
  "these",
  "they",
  "this",
  "through",
  "tools",
  "understanding",
  "using",
  "very",
  "will",
  "with",
  "within",
  "work",
  "working",
  "write",
  "year",
  "years",
  "your",
]);

function sha256Text(text: string): string {
  const normalized = text.trim().replace(/\s+/g, " ").toLowerCase();
  if (!normalized) {
    return "";
  }
  return createHash("sha256").update(normalized, "utf8").digest("hex");
}

function clampScore(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value)));
}

function extractFallbackJdTerms(jdText: string): string[] {
  const tokens = jdText
    .toLowerCase()
    .split(/[^a-z0-9+#.-]+/)
    .map((token) => token.replace(/^[-.]+|[-.]+$/g, ""))
    .filter((token) => token.length >= 4 && !JD_STOP_WORDS.has(token));

  const seen = new Set<string>();
  const terms: string[] = [];
  for (const token of tokens) {
    if (seen.has(token)) continue;
    seen.add(token);
    terms.push(token);
    if (terms.length >= 15) break;
  }
  return terms;
}

function countActionVerbs(text: string): number {
  let count = 0;
  for (const verb of STRONG_ACTION_VERBS) {
    const pattern = new RegExp(`\\b${verb}\\b`, "i");
    if (pattern.test(text)) {
      count += 1;
    }
  }
  return count;
}

function getRolePresetSkills(targetRole: string): string[] {
  const cleaned = targetRole.trim();
  if (!cleaned) {
    return [];
  }
  for (const preset of ROLE_SKILL_PRESETS) {
    if (preset.pattern.test(cleaned)) {
      return preset.skills;
    }
  }
  return [];
}

function computeStructureScore(
  signals: ReturnType<typeof analyzeResumeTextSignals>,
): number {
  const detectedSet = new Set<ResumeSectionKey>(signals.detectedSections);
  const coreKeys: ResumeSectionKey[] = [
    "contact",
    "education",
    "experience",
    "projects",
    "skills",
  ];
  let score = 0;

  for (const key of coreKeys) {
    if (detectedSet.has(key)) {
      score += 15;
    }
  }

  if (signals.hasEmail) score += 4;
  if (signals.hasPhone) score += 3;
  if (signals.hasProfileLink) score += 3;

  const bonusKeys: ResumeSectionKey[] = [
    "summary",
    "certifications",
    "achievements",
  ];
  for (const key of bonusKeys) {
    if (detectedSet.has(key)) {
      score += 5;
    }
  }

  return clampScore(score);
}

function computeImpactScore(
  quantifiedBulletCount: number,
  actionVerbCount: number,
): number {
  let quantPoints = 0;
  if (quantifiedBulletCount >= 4) quantPoints = 60;
  else if (quantifiedBulletCount === 3) quantPoints = 48;
  else if (quantifiedBulletCount === 2) quantPoints = 36;
  else if (quantifiedBulletCount === 1) quantPoints = 20;

  const verbPoints = Math.min(40, actionVerbCount * 8);
  return clampScore(quantPoints + verbPoints);
}

function computeReadabilityScore(
  text: string,
  wordCount: number,
  pageCount: number,
  bulletCount: number,
): number {
  let score = 0;

  if (wordCount >= 250 && wordCount <= 750) score += 45;
  else if ((wordCount >= 150 && wordCount < 250) || (wordCount > 750 && wordCount <= 1000)) {
    score += 30;
  } else {
    score += 15;
  }

  if (pageCount <= 1) score += 25;
  else if (pageCount === 2) score += 20;
  else score += 10;

  if (bulletCount >= 4) score += 20;
  else if (bulletCount >= 1) score += 12;
  else score += 4;

  const longestLine = text
    .split("\n")
    .reduce((max, line) => Math.max(max, line.length), 0);
  if (longestLine <= 350) score += 10;
  else if (longestLine <= 500) score += 5;

  return clampScore(score);
}

function buildSuggestions(params: {
  hasJd: boolean;
  targetRole: string;
  missingKeywords: string[];
  missingSections: ResumeSectionKey[];
  hasEmail: boolean;
  hasPhone: boolean;
  hasProfileLink: boolean;
  quantifiedBulletCount: number;
  actionVerbCount: number;
  wordCount: number;
  pageCount: number;
  bulletCount: number;
}): string[] {
  const suggestions: string[] = [];

  if (params.missingKeywords.length > 0) {
    const label = params.hasJd
      ? "job description"
      : `${params.targetRole || "target role"}`;
    suggestions.push(
      `Add missing ${label} keywords naturally where truthful: ${params.missingKeywords.slice(0, 6).join(", ")}.`,
    );
  } else if (!params.hasJd && !params.targetRole.trim()) {
    suggestions.push(
      "Paste a target job description to check exact keyword gaps for that role.",
    );
  }

  if (!params.hasEmail || !params.hasPhone) {
    suggestions.push(
      "Include both an active email address and phone number in your top header.",
    );
  }
  if (!params.hasProfileLink) {
    suggestions.push(
      "Add clickable links to your GitHub, LinkedIn, or portfolio so recruiters can verify projects.",
    );
  }

  if (params.missingSections.includes("skills")) {
    suggestions.push("Add a dedicated Technical Skills section grouped by category.");
  }
  if (params.missingSections.includes("projects")) {
    suggestions.push("Add a Projects section with tech stack, live links, and your specific contribution.");
  }
  if (params.missingSections.includes("experience")) {
    suggestions.push(
      "Include an Experience or Internships section (virtual internships or open-source work also count for freshers).",
    );
  }
  if (params.missingSections.includes("education")) {
    suggestions.push("Add an Education section listing degree, college, graduation year, and CGPA.");
  }

  if (params.quantifiedBulletCount < 3) {
    suggestions.push(
      "Quantify at least 3 bullet points with concrete metrics (e.g., latency reduced by 35%, 500+ users, 100% test pass rate).",
    );
  }
  if (params.actionVerbCount < 4) {
    suggestions.push(
      "Start bullet points with strong action verbs like Built, Developed, Optimized, Automated, or Deployed.",
    );
  }

  if (params.wordCount > 0 && params.wordCount < 200) {
    suggestions.push(
      "Your resume text looks brief; expand project impact bullets and technical details (aim for roughly 250–750 words).",
    );
  } else if (params.wordCount > 900) {
    suggestions.push(
      "Trim older or repetitive bullets to stay scannable (typically 250–750 words for a 1-page fresher resume).",
    );
  }

  if (params.pageCount > 2) {
    suggestions.push("Keep your resume to 1 page (max 2 pages if you have substantial experience).");
  }
  if (params.bulletCount < 4) {
    suggestions.push("Break dense paragraphs into crisp bullet points for faster ATS and recruiter scanning.");
  }

  return suggestions.slice(0, 8);
}

export function scoreResumeAts(input: AtsScoreInput): AtsScanResult {
  const cleanedResume = normalizeResumeText(input.resumeText ?? "");
  const cleanedJd = normalizeResumeText(input.jobDescription ?? "");
  const targetRole = (input.targetRole ?? "").trim().slice(0, 80);
  const pageCount = Math.max(1, Math.min(20, input.pageCount ?? 1));

  const resumeHash = sha256Text(cleanedResume);
  const jdTextHash = sha256Text(cleanedJd);

  const signals = analyzeResumeTextSignals(cleanedResume, pageCount);
  const resumeSkills = extractSkillsFromText(cleanedResume);
  const resumeSkillSet = new Set(resumeSkills.map((skill) => skill.toLowerCase()));
  const resumeLower = cleanedResume.toLowerCase();

  const hasJdInput =
    cleanedJd.length > 0 || (input.requiredSkills?.length ?? 0) > 0;
  let targetKeywords: string[] = [];
  let usedFallbackTerms = false;

  if (hasJdInput) {
    const jdSkills = dedupeSkills([
      ...(input.requiredSkills ?? []),
      ...extractSkillsFromText(cleanedJd),
    ]);
    if (jdSkills.length > 0) {
      targetKeywords = jdSkills;
    } else if (cleanedJd.length > 0) {
      targetKeywords = extractFallbackJdTerms(cleanedJd);
      usedFallbackTerms = true;
    }
  } else {
    targetKeywords = getRolePresetSkills(targetRole);
  }

  const matchedKeywords: string[] = [];
  const missingKeywords: string[] = [];

  for (const keyword of targetKeywords) {
    const isMatched = usedFallbackTerms
      ? resumeLower.includes(keyword.toLowerCase())
      : resumeSkillSet.has(keyword.toLowerCase());
    if (isMatched) {
      matchedKeywords.push(keyword);
    } else {
      missingKeywords.push(keyword);
    }
  }

  const keywordScore =
    targetKeywords.length > 0
      ? clampScore((matchedKeywords.length / targetKeywords.length) * 100)
      : clampScore((resumeSkills.length / 10) * 100);

  const actionVerbCount = countActionVerbs(cleanedResume);
  const structureScore = computeStructureScore(signals);
  const impactScore = computeImpactScore(
    signals.quantifiedBulletCount,
    actionVerbCount,
  );
  const readabilityScore = computeReadabilityScore(
    cleanedResume,
    signals.wordCount,
    pageCount,
    signals.bulletCount,
  );

  const overallScore = clampScore(
    keywordScore * 0.4 +
      structureScore * 0.25 +
      impactScore * 0.2 +
      readabilityScore * 0.15,
  );

  const suggestions = buildSuggestions({
    hasJd: hasJdInput,
    targetRole,
    missingKeywords,
    missingSections: signals.missingCoreSections,
    hasEmail: signals.hasEmail,
    hasPhone: signals.hasPhone,
    hasProfileLink: signals.hasProfileLink,
    quantifiedBulletCount: signals.quantifiedBulletCount,
    actionVerbCount,
    wordCount: signals.wordCount,
    pageCount,
    bulletCount: signals.bulletCount,
  });

  return {
    resumeHash,
    jdTextHash,
    targetRole,
    overallScore,
    keywordScore,
    structureScore,
    impactScore,
    readabilityScore,
    matchedKeywords,
    missingKeywords,
    detectedSections: signals.detectedSections,
    missingSections: signals.missingCoreSections,
    suggestions,
    engineVersion: ATS_ENGINE_VERSION,
    stats: {
      wordCount: signals.wordCount,
      pageCount,
      bulletCount: signals.bulletCount,
      quantifiedBulletCount: signals.quantifiedBulletCount,
      actionVerbCount,
      hasEmail: signals.hasEmail,
      hasPhone: signals.hasPhone,
      hasProfileLink: signals.hasProfileLink,
    },
  };
}