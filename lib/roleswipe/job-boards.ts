import { extractSkillsFromText } from "./ai-matcher";

export type JobBoardProvider = "greenhouse" | "ashby" | "lever";
export type WorkModeValue = "REMOTE" | "HYBRID" | "ONSITE";

export type LiveJobBoardConfig = {
  provider: JobBoardProvider;
  slug: string;
  company: string;
  tagline: string;
};

export type NormalizedLiveJob = {
  externalId: string;
  title: string;
  company: string;
  companyTagline: string;
  location: string;
  workMode: WorkModeValue;
  salaryText: string;
  minLpa: number | null;
  maxLpa: number | null;
  eligibleBatches: number[];
  eligibleDegrees: string[];
  requiredSkills: string[];
  experienceLabel: string;
  isFresherFriendly: boolean;
  hiddenExpFlag: boolean;
  description: string;
  applyUrl: string;
  source: "ATS_SYNC";
  postedAt: Date | null;
};

/**
 * Starter public ATS boards (no API key required).
 * If any company changes its ATS or slug returns 404, sync skips that board
 * cleanly and reports the error without failing the rest.
 */
export const LIVE_JOB_BOARDS: LiveJobBoardConfig[] = [
  {
    provider: "greenhouse",
    slug: "hackerrank",
    company: "HackerRank",
    tagline: "Developer skills & technical hiring platform",
  },
  {
    provider: "greenhouse",
    slug: "rubrik",
    company: "Rubrik",
    tagline: "Cloud data security & enterprise backup",
  },
  {
    provider: "greenhouse",
    slug: "sonicwall",
    company: "SonicWall",
    tagline: "Network & endpoint cybersecurity",
  },
  {
    provider: "greenhouse",
    slug: "cloudflare",
    company: "Cloudflare",
    tagline: "Global connectivity, CDN & web security",
  },
  {
    provider: "greenhouse",
    slug: "databricks",
    company: "Databricks",
    tagline: "Data intelligence & AI platform",
  },
  {
    provider: "greenhouse",
    slug: "stripe",
    company: "Stripe",
    tagline: "Financial infrastructure for the internet",
  },
  {
    provider: "ashby",
    slug: "aiprise",
    company: "AiPrise",
    tagline: "Global KYC, KYB & fraud orchestration",
  },
  {
    provider: "ashby",
    slug: "sarvam",
    company: "Sarvam AI",
    tagline: "Full-stack generative AI for India",
  },
  // Lever boards can be added here anytime, e.g.:
  // { provider: "lever", slug: "company-slug", company: "Company Name", tagline: "Short tagline" },
];

const MAX_JD_LENGTH = 12_000;
const MAX_TITLE_LENGTH = 140;
const MAX_LOCATION_LENGTH = 120;
const MAX_SKILLS = 16;

const INDIA_LOCATION_REGEX =
  /\b(india|bengaluru|bangalore|pune|hyderabad|mumbai|navi mumbai|delhi|new delhi|ncr|gurugram|gurgaon|noida|greater noida|chennai|kolkata|ahmedabad|jaipur|indore|bhopal|kochi|cochin|thiruvananthapuram|trivandrum|chandigarh|mohali|coimbatore|nagpur|lucknow|surat|vadodara|visakhapatnam|bhubaneswar)\b/i;

const EXCLUDED_ROLE_REGEX =
  /\b(account executive|recruiter|recruiting|talent acquisition|legal|counsel|payroll|accounting|accountant|tax\b|facilities|workplace|human resources|\bhr\b|marketing|brand manager|public relations|executive assistant|office manager|sales development|\bsdr\b|\bbdr\b)\b/i;

const RELEVANT_ROLE_REGEX =
  /\b(software|engineer|developer|frontend|front-end|backend|back-end|full[- ]?stack|web|mobile|android|ios|react|node|java|python|\bqa\b|quality assurance|test|sdet|automation|data|analyst|analytics|support|technical support|devops|cloud|sre|security|solutions|product|ui\b|ux\b|design|intern|internship|trainee|apprentice|graduate|associate|\bit\b|noc|network|systems|database|\bdba\b|\bml\b|\bai\b|machine learning|platform|infrastructure)\b/i;

const SENIOR_TITLE_REGEX =
  /\b(senior|sr\.?|staff|principal|lead|manager|director|vp|vice president|head of|architect|distinguished|fellow|chief|iii|iv|ii)\b/i;

const ENTRY_TITLE_REGEX =
  /\b(intern|internship|fresher|new grad|university grad|campus|graduate|trainee|apprentice|junior|jr\.?|entry[- ]?level|associate|engineer\s*[- ]?(?:1|i)\b|developer\s*[- ]?(?:1|i)\b|sde\s*[- ]?(?:1|i)\b|swe\s*[- ]?(?:1|i)\b)\b/i;

const INTERN_TITLE_REGEX = /\b(intern|internship|apprentice)\b/i;

const NAMED_HTML_ENTITIES: Record<string, string> = {
  nbsp: " ",
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  ndash: "–",
  mdash: "—",
  rsquo: "'",
  lsquo: "'",
  rdquo: '"',
  ldquo: '"',
  bull: "-",
  middot: "·",
};

export function decodeHtmlEntities(input: string): string {
  return input.replace(
    /&(#x[0-9a-f]+|#\d+|[a-z]+);/gi,
    (match, entity: string) => {
      const lower = entity.toLowerCase();
      if (lower.startsWith("#x")) {
        const codePoint = Number.parseInt(lower.slice(2), 16);
        if (codePoint >= 0 && codePoint <= 0x10ffff) {
          return String.fromCodePoint(codePoint);
        }
        return match;
      }
      if (lower.startsWith("#")) {
        const codePoint = Number.parseInt(lower.slice(1), 10);
        if (codePoint >= 0 && codePoint <= 0x10ffff) {
          return String.fromCodePoint(codePoint);
        }
        return match;
      }
      return NAMED_HTML_ENTITIES[lower] ?? match;
    },
  );
}

export function htmlToPlainText(raw: string | null | undefined): string {
  if (!raw) return "";
  // Greenhouse returns HTML-encoded markup (e.g. &lt;p&gt;...&lt;/p&gt;), so decode first.
  let text = decodeHtmlEntities(raw);
  text = text
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|h[1-6]|tr|section|article)>/gi, "\n")
    .replace(/<li\b[^>]*>/gi, "\n- ")
    .replace(/<\/li>/gi, "\n")
    .replace(/<[a-zA-Z/!][^>]*>/g, " ");
  text = decodeHtmlEntities(text);

  const normalized = text
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t\f\v]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  return normalized.slice(0, MAX_JD_LENGTH);
}

export function isIndiaLocation(locations: string[]): boolean {
  return locations.some((loc) => INDIA_LOCATION_REGEX.test(loc));
}

export function pickIndiaLocationLabel(locations: string[]): string {
  const seen = new Set<string>();
  const matched: string[] = [];
  for (const loc of locations) {
    const clean = loc.trim();
    if (!clean || !INDIA_LOCATION_REGEX.test(clean)) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    matched.push(clean);
    if (matched.length >= 3) break;
  }
  return (matched.join(" / ") || "India").slice(0, MAX_LOCATION_LENGTH);
}

export function detectWorkMode(
  workplaceType: string | null | undefined,
  locationText: string,
  title: string,
): WorkModeValue {
  const type = (workplaceType ?? "").toLowerCase();
  if (type.includes("remote")) return "REMOTE";
  if (type.includes("hybrid")) return "HYBRID";
  if (type.includes("on-site") || type.includes("onsite")) return "ONSITE";

  const combined = `${locationText} ${title}`;
  if (/\bremote\b/i.test(combined)) return "REMOTE";
  if (/\bhybrid\b/i.test(combined)) return "HYBRID";
  return "ONSITE";
}

export function isRelevantRoleTitle(title: string): boolean {
  const clean = title.trim();
  if (!clean) return false;
  if (EXCLUDED_ROLE_REGEX.test(clean)) return false;
  return RELEVANT_ROLE_REGEX.test(clean);
}

function extractMinYearsFromText(text: string): {
  minYears: number | null;
  maxYears: number | null;
} {
  const patterns: Array<{ regex: RegExp; isRange: boolean }> = [
    {
      regex:
        /(\d{1,2})\s*(?:-|–|to)\s*(\d{1,2})\s*(?:\+\s*)?(?:years?|yrs?)\b/gi,
      isRange: true,
    },
    {
      regex:
        /\bminimum\s+(?:of\s+)?(\d{1,2})\s*(?:\+\s*)?(?:years?|yrs?)\b/gi,
      isRange: false,
    },
    {
      regex:
        /(\d{1,2})\s*\+\s*(?:years?|yrs?)\s+(?:of\s+)?(?:[\w/,-]+\s+){0,4}?(?:experience|exp)\b/gi,
      isRange: false,
    },
  ];

  const found: Array<{ min: number; max: number | null }> = [];
  for (const { regex, isRange } of patterns) {
    for (const match of text.matchAll(regex)) {
      const first = Number.parseInt(match[1] ?? "", 10);
      if (!Number.isInteger(first) || first < 0 || first > 15) continue;
      if (isRange) {
        const second = Number.parseInt(match[2] ?? "", 10);
        if (!Number.isInteger(second) || second < first || second > 20) {
          continue;
        }
        found.push({ min: first, max: second });
      } else {
        found.push({ min: first, max: null });
      }
    }
  }

  if (found.length === 0) {
    return { minYears: null, maxYears: null };
  }

  found.sort((a, b) => a.min - b.min);
  return { minYears: found[0].min, maxYears: found[0].max };
}

export function classifyExperience(
  title: string,
  description: string,
): {
  skip: boolean;
  experienceLabel: string;
  isFresherFriendly: boolean;
  hiddenExpFlag: boolean;
} {
  const cleanTitle = title.trim();
  const isIntern = INTERN_TITLE_REGEX.test(cleanTitle);
  const isEntryTitle = ENTRY_TITLE_REGEX.test(cleanTitle);

  if (SENIOR_TITLE_REGEX.test(cleanTitle) && !isIntern) {
    return {
      skip: true,
      experienceLabel: "Senior",
      isFresherFriendly: false,
      hiddenExpFlag: false,
    };
  }

  const { minYears, maxYears } = extractMinYearsFromText(
    `${cleanTitle}\n${description}`,
  );

  if (isIntern) {
    return {
      skip: false,
      experienceLabel: "Internship",
      isFresherFriendly: true,
      hiddenExpFlag: false,
    };
  }

  if (minYears !== null) {
    if (minYears >= 4 && !isEntryTitle) {
      return {
        skip: true,
        experienceLabel: `${minYears}+ yrs`,
        isFresherFriendly: false,
        hiddenExpFlag: false,
      };
    }

    const label =
      maxYears !== null ? `${minYears}–${maxYears} yrs` : `${minYears}+ yrs`;

    if (minYears <= 1) {
      return {
        skip: false,
        experienceLabel: label,
        isFresherFriendly: true,
        hiddenExpFlag: false,
      };
    }

    return {
      skip: false,
      experienceLabel: label,
      isFresherFriendly: false,
      hiddenExpFlag: isEntryTitle && minYears >= 2,
    };
  }

  return {
    skip: false,
    experienceLabel: isEntryTitle ? "0–1 yrs / Fresher" : "0–2 yrs / Check JD",
    isFresherFriendly: true,
    hiddenExpFlag: false,
  };
}

export function inferEligibleDegrees(description: string): string[] {
  const mentionsBcaOrFlexible =
    /\b(bca|any graduate|equivalent|related field|related discipline|self[- ]?taught|no degree)\b/i.test(
      description,
    );
  const mentionsStrictCs =
    /\b(b\.?\s*tech|bachelor|b\.?\s*e\.?\b|computer science)\b/i.test(
      description,
    );

  if (mentionsStrictCs && !mentionsBcaOrFlexible) {
    return ["B.Tech / BE", "Computer Science / IT"];
  }
  return ["BCA", "B.Tech / BE", "B.Sc (CS/IT)", "MCA"];
}

export function safeHttpUrl(raw: unknown): string {
  if (typeof raw !== "string") return "";
  const trimmed = raw.trim();
  if (!trimmed) return "";
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return "";
    }
    return parsed.toString();
  } catch {
    return "";
  }
}

export function parseSafeDate(raw: unknown): Date | null {
  if (typeof raw === "number" && Number.isFinite(raw)) {
    const date = new Date(raw);
    return Number.isNaN(date.getTime()) ? null : date;
  }
  if (typeof raw === "string" && raw.trim()) {
    const date = new Date(raw.trim());
    return Number.isNaN(date.getTime()) ? null : date;
  }
  return null;
}

export function parseSalaryInfo(rawText: string | null | undefined): {
  salaryText: string;
  minLpa: number | null;
  maxLpa: number | null;
} {
  const clean = (rawText ?? "").replace(/\s+/g, " ").trim();
  if (!clean) {
    return { salaryText: "Not disclosed", minLpa: null, maxLpa: null };
  }

  // Only convert to LPA when the summary explicitly references INR / Lakhs / LPA.
  const isInr = /\b(inr|lpa|lakhs?)\b|₹/i.test(clean);
  if (isInr) {
    const lpaMatch = clean.match(
      /(\d+(?:\.\d+)?)\s*(?:-|–|to)\s*(\d+(?:\.\d+)?)\s*(?:lpa|l\b|lakhs?)/i,
    );
    if (lpaMatch) {
      const minLpa = Number.parseFloat(lpaMatch[1]);
      const maxLpa = Number.parseFloat(lpaMatch[2]);
      if (Number.isFinite(minLpa) && Number.isFinite(maxLpa)) {
        return {
          salaryText: clean.slice(0, 80),
          minLpa,
          maxLpa,
        };
      }
    }
  }

  return {
    salaryText: clean.slice(0, 80),
    minLpa: null,
    maxLpa: null,
  };
}

function buildBoardJob(
  board: LiveJobBoardConfig,
  params: {
    rawId: string;
    title: string;
    locations: string[];
    workplaceType?: string | null;
    description: string;
    applyUrl: string;
    salaryText?: string | null;
    postedAt: Date | null;
  },
): NormalizedLiveJob | null {
  const title = params.title.trim().slice(0, MAX_TITLE_LENGTH);
  if (!title || !isRelevantRoleTitle(title)) return null;
  if (!isIndiaLocation(params.locations)) return null;

  const description = params.description.trim().slice(0, MAX_JD_LENGTH);
  const experience = classifyExperience(title, description);
  if (experience.skip) return null;

  const applyUrl = safeHttpUrl(params.applyUrl);
  if (!applyUrl) return null;

  const location = pickIndiaLocationLabel(params.locations);
  const workMode = detectWorkMode(params.workplaceType, location, title);
  const salary = parseSalaryInfo(params.salaryText);
  const requiredSkills = extractSkillsFromText(`${title}\n${description}`).slice(
    0,
    MAX_SKILLS,
  );

  return {
    externalId: `${board.provider}:${board.slug}:${params.rawId}`,
    title,
    company: board.company,
    companyTagline: board.tagline,
    location,
    workMode,
    salaryText: salary.salaryText,
    minLpa: salary.minLpa,
    maxLpa: salary.maxLpa,
    eligibleBatches: experience.isFresherFriendly ? [2025, 2026, 2027] : [],
    eligibleDegrees: inferEligibleDegrees(description),
    requiredSkills,
    experienceLabel: experience.experienceLabel,
    isFresherFriendly: experience.isFresherFriendly,
    hiddenExpFlag: experience.hiddenExpFlag,
    description: description || `${title} at ${board.company} (${location}).`,
    applyUrl,
    source: "ATS_SYNC",
    postedAt: params.postedAt,
  };
}

export function getBoardApiUrl(board: LiveJobBoardConfig): string {
  const encodedSlug = encodeURIComponent(board.slug);
  if (board.provider === "greenhouse") {
    return `https://boards-api.greenhouse.io/v1/boards/${encodedSlug}/jobs?content=true`;
  }
  if (board.provider === "ashby") {
    return `https://api.ashbyhq.com/posting-api/job-board/${encodedSlug}?includeCompensation=true`;
  }
  return `https://api.lever.co/v0/postings/${encodedSlug}?mode=json`;
}

export function parseGreenhouseJobs(
  payload: unknown,
  board: LiveJobBoardConfig,
): { rawCount: number; jobs: NormalizedLiveJob[] } {
  const record = payload as { jobs?: unknown } | null;
  if (!record || !Array.isArray(record.jobs)) {
    throw new Error("Invalid Greenhouse response: missing jobs array");
  }

  const jobs: NormalizedLiveJob[] = [];
  for (const item of record.jobs) {
    if (!item || typeof item !== "object") continue;
    const raw = item as {
      id?: string | number;
      title?: string;
      absolute_url?: string;
      updated_at?: string;
      first_published?: string;
      location?: { name?: string };
      content?: string;
    };
    if (raw.id === undefined || raw.id === null || !raw.title) continue;

    const locationName = raw.location?.name?.trim() ?? "";
    const normalized = buildBoardJob(board, {
      rawId: String(raw.id),
      title: raw.title,
      locations: locationName ? [locationName] : [],
      description: htmlToPlainText(raw.content),
      applyUrl: raw.absolute_url ?? "",
      postedAt: parseSafeDate(raw.first_published ?? raw.updated_at),
    });
    if (normalized) jobs.push(normalized);
  }

  return { rawCount: record.jobs.length, jobs };
}

export function parseAshbyJobs(
  payload: unknown,
  board: LiveJobBoardConfig,
): { rawCount: number; jobs: NormalizedLiveJob[] } {
  const record = payload as { jobs?: unknown } | null;
  if (!record || !Array.isArray(record.jobs)) {
    throw new Error("Invalid Ashby response: missing jobs array");
  }

  const jobs: NormalizedLiveJob[] = [];
  for (const item of record.jobs) {
    if (!item || typeof item !== "object") continue;
    const raw = item as {
      id?: string;
      title?: string;
      location?: string;
      secondaryLocations?: Array<{ location?: string }>;
      isRemote?: boolean;
      workplaceType?: string | null;
      jobUrl?: string;
      applyUrl?: string;
      publishedAt?: string;
      descriptionPlain?: string;
      descriptionHtml?: string;
      isListed?: boolean;
      compensation?: { compensationTierSummary?: string } | null;
    };
    if (raw.isListed === false || !raw.id || !raw.title) continue;

    const locations = [
      raw.location ?? "",
      ...(raw.secondaryLocations ?? []).map((sec) => sec.location ?? ""),
    ].filter((loc) => loc.trim().length > 0);

    const workplaceType =
      raw.workplaceType ?? (raw.isRemote ? "remote" : null);

    const normalized = buildBoardJob(board, {
      rawId: raw.id,
      title: raw.title,
      locations,
      workplaceType,
      description:
        raw.descriptionPlain?.trim() || htmlToPlainText(raw.descriptionHtml),
      applyUrl: raw.applyUrl || raw.jobUrl || "",
      salaryText: raw.compensation?.compensationTierSummary ?? null,
      postedAt: parseSafeDate(raw.publishedAt),
    });
    if (normalized) jobs.push(normalized);
  }

  return { rawCount: record.jobs.length, jobs };
}

export function parseLeverJobs(
  payload: unknown,
  board: LiveJobBoardConfig,
): { rawCount: number; jobs: NormalizedLiveJob[] } {
  if (!Array.isArray(payload)) {
    throw new Error("Invalid Lever response: expected postings array");
  }

  const jobs: NormalizedLiveJob[] = [];
  for (const item of payload) {
    if (!item || typeof item !== "object") continue;
    const raw = item as {
      id?: string;
      text?: string;
      hostedUrl?: string;
      applyUrl?: string;
      createdAt?: number;
      workplaceType?: string;
      categories?: {
        location?: string;
        allLocations?: string[];
      };
      descriptionPlain?: string;
      description?: string;
      lists?: Array<{ text?: string; content?: string }>;
      additionalPlain?: string;
      additional?: string;
      salaryRange?: {
        min?: number;
        max?: number;
        currency?: string;
        interval?: string;
      };
    };
    if (!raw.id || !raw.text) continue;

    const locations = [
      raw.categories?.location ?? "",
      ...(raw.categories?.allLocations ?? []),
    ].filter((loc) => loc.trim().length > 0);

    const listSections = (raw.lists ?? [])
      .map((section) => {
        const heading = section.text?.trim() ?? "";
        const body = htmlToPlainText(section.content);
        if (!heading && !body) return "";
        return heading ? `${heading}\n${body}` : body;
      })
      .filter(Boolean);

    const fullDescription = [
      raw.descriptionPlain?.trim() || htmlToPlainText(raw.description),
      ...listSections,
      raw.additionalPlain?.trim() || htmlToPlainText(raw.additional),
    ]
      .filter(Boolean)
      .join("\n\n");

    let salaryText: string | null = null;
    if (raw.salaryRange?.min || raw.salaryRange?.max) {
      const currency = raw.salaryRange.currency ?? "";
      const min = raw.salaryRange.min;
      const max = raw.salaryRange.max;
      const interval = raw.salaryRange.interval
        ? ` / ${raw.salaryRange.interval}`
        : "";
      if (min && max) {
        salaryText = `${currency} ${min.toLocaleString("en-IN")} - ${max.toLocaleString("en-IN")}${interval}`.trim();
      } else if (min) {
        salaryText = `${currency} ${min.toLocaleString("en-IN")}+${interval}`.trim();
      } else if (max) {
        salaryText = `Up to ${currency} ${max.toLocaleString("en-IN")}${interval}`.trim();
      }
    }

    const normalized = buildBoardJob(board, {
      rawId: raw.id,
      title: raw.text,
      locations,
      workplaceType: raw.workplaceType ?? null,
      description: fullDescription,
      applyUrl: raw.applyUrl || raw.hostedUrl || "",
      salaryText,
      postedAt: parseSafeDate(raw.createdAt),
    });
    if (normalized) jobs.push(normalized);
  }

  return { rawCount: payload.length, jobs };
}