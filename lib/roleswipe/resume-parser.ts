import { extractText, getDocumentProxy } from "unpdf";

export const MAX_RESUME_TEXT_LENGTH = 12_000;
const MIN_READABLE_TEXT_LENGTH = 40;

export type ResumeParseErrorCode =
  | "ENCRYPTED_PDF"
  | "EMPTY_PDF_TEXT"
  | "INVALID_PDF";

export class ResumeParseError extends Error {
  code: ResumeParseErrorCode;

  constructor(code: ResumeParseErrorCode, message: string) {
    super(message);
    this.name = "ResumeParseError";
    this.code = code;
  }
}

export type ResumeSectionKey =
  | "contact"
  | "summary"
  | "education"
  | "experience"
  | "projects"
  | "skills"
  | "certifications"
  | "achievements";

export type ParsedResumeSignals = {
  text: string;
  pageCount: number;
  wordCount: number;
  detectedSections: ResumeSectionKey[];
  missingCoreSections: ResumeSectionKey[];
  hasEmail: boolean;
  hasPhone: boolean;
  hasProfileLink: boolean;
  quantifiedBulletCount: number;
  bulletCount: number;
  suggestedGraduationYear: number | null;
  suggestedDegree: string;
};

const SECTION_PATTERNS: Array<{ key: ResumeSectionKey; regex: RegExp }> = [
  {
    key: "summary",
    regex: /^\s*(professional\s+)?(summary|objective|profile|about(\s+me)?)\s*:?\s*$/im,
  },
  {
    key: "education",
    regex: /^\s*(education|academic(\s+background)?|qualifications?)\s*:?\s*$/im,
  },
  {
    key: "experience",
    regex:
      /^\s*((work|professional|internship)\s+)?experience|internships?|employment(\s+history)?\s*:?\s*$/im,
  },
  {
    key: "projects",
    regex: /^\s*(academic\s+|personal\s+|key\s+|selected\s+)?projects?\s*:?\s*$/im,
  },
  {
    key: "skills",
    regex:
      /^\s*(technical\s+|core\s+|key\s+)?skills(\s*(&|and)\s*tools)?|tech\s+stack\s*:?\s*$/im,
  },
  {
    key: "certifications",
    regex: /^\s*(certifications?|licenses?(\s*(&|and)\s*certifications?)?|courses?)\s*:?\s*$/im,
  },
  {
    key: "achievements",
    regex:
      /^\s*(achievements?|honors?(\s*(&|and)\s*awards?)?|awards?|accomplishments?)\s*:?\s*$/im,
  },
];

const CORE_SECTIONS: ResumeSectionKey[] = [
  "contact",
  "education",
  "experience",
  "projects",
  "skills",
];

const DEGREE_PATTERNS: Array<{ regex: RegExp; label: string }> = [
  { regex: /\b(b\.?\s*tech|bachelor\s+of\s+technology)\b/i, label: "B.Tech" },
  { regex: /\b(b\.?\s*e\.?|bachelor\s+of\s+engineering)\b/i, label: "B.E." },
  { regex: /\b(m\.?\s*tech|master\s+of\s+technology)\b/i, label: "M.Tech" },
  { regex: /\b(mca|master\s+of\s+computer\s+applications?)\b/i, label: "MCA" },
  { regex: /\b(bca|bachelor\s+of\s+computer\s+applications?)\b/i, label: "BCA" },
  { regex: /\b(b\.?\s*sc|bachelor\s+of\s+science)\b/i, label: "B.Sc" },
  { regex: /\b(m\.?\s*sc|master\s+of\s+science)\b/i, label: "M.Sc" },
  { regex: /\b(mba|master\s+of\s+business\s+administration)\b/i, label: "MBA" },
];

export function normalizeResumeText(raw: string): string {
  return raw
    .replace(/\u0000/g, "")
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t\f\v]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, MAX_RESUME_TEXT_LENGTH);
}

export function analyzeResumeTextSignals(
  rawText: string,
  pageCount = 1,
): ParsedResumeSignals {
  const text = normalizeResumeText(rawText);
  const wordCount = text ? text.split(/\s+/).filter(Boolean).length : 0;

  const hasEmail = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/.test(text);
  const hasPhone = /(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{3,5}\)?[\s.-]?)?\d{3,5}[\s.-]?\d{4}\b/.test(
    text,
  );
  const hasProfileLink = /(github\.com|linkedin\.com|gitlab\.com|portfolio|vercel\.app|netlify\.app)/i.test(
    text,
  );

  const detectedSet = new Set<ResumeSectionKey>();
  if (hasEmail || hasPhone) {
    detectedSet.add("contact");
  }
  for (const section of SECTION_PATTERNS) {
    if (section.regex.test(text)) {
      detectedSet.add(section.key);
    }
  }

  const detectedSections = Array.from(detectedSet);
  const missingCoreSections = CORE_SECTIONS.filter(
    (section) => !detectedSet.has(section),
  );

  const lines = text.split("\n").map((line) => line.trim()).filter(Boolean);
  const bulletLines = lines.filter(
    (line) => /^([•\-–—*▪◦]|\d+[.)])\s+/.test(line) || line.length >= 55,
  );
  const quantifiedPattern =
    /\b\d+(?:\.\d+)?\s*(%|x|ms|s|sec|mins?|hrs?|k|m|b|\+|users?|requests?|req|queries?|rows?|pages?|bugs?|issues?|apis?|lpa)\b/i;
  const quantifiedBulletCount = bulletLines.filter((line) =>
    quantifiedPattern.test(line),
  ).length;

  const yearMatches = Array.from(text.matchAll(/\b(201[5-9]|202[0-9]|203[0-2])\b/g)).map(
    (match) => Number(match[1]),
  );
  const suggestedGraduationYear =
    yearMatches.length > 0 ? Math.max(...yearMatches) : null;

  let suggestedDegree = "";
  for (const pattern of DEGREE_PATTERNS) {
    if (pattern.regex.test(text)) {
      suggestedDegree = pattern.label;
      break;
    }
  }

  return {
    text,
    pageCount,
    wordCount,
    detectedSections,
    missingCoreSections,
    hasEmail,
    hasPhone,
    hasProfileLink,
    quantifiedBulletCount,
    bulletCount: bulletLines.length,
    suggestedGraduationYear,
    suggestedDegree,
  };
}

export async function extractResumeSignalsFromPdf(
  bytes: Uint8Array,
): Promise<ParsedResumeSignals> {
  let pdf: Awaited<ReturnType<typeof getDocumentProxy>> | null = null;

  try {
    pdf = await getDocumentProxy(new Uint8Array(bytes), { verbosity: 0 });
    const result = await extractText(pdf, { mergePages: true });
    const mergedText = Array.isArray(result.text)
      ? result.text.join("\n\n")
      : result.text;
    const normalized = normalizeResumeText(mergedText ?? "");

    if (normalized.length < MIN_READABLE_TEXT_LENGTH) {
      throw new ResumeParseError(
        "EMPTY_PDF_TEXT",
        "No readable text found in this PDF. It may be a scanned image — upload a text-selectable PDF or paste your resume text.",
      );
    }

    return analyzeResumeTextSignals(normalized, result.totalPages || 1);
  } catch (error) {
    if (error instanceof ResumeParseError) {
      throw error;
    }

    const message = error instanceof Error ? error.message.toLowerCase() : "";
    if (message.includes("password") || message.includes("encrypt")) {
      throw new ResumeParseError(
        "ENCRYPTED_PDF",
        "This PDF is password-protected. Please upload an unlocked PDF.",
      );
    }

    throw new ResumeParseError(
      "INVALID_PDF",
      "Could not read this PDF file. Please upload a valid resume PDF or paste your resume text.",
    );
  } finally {
    if (pdf && "destroy" in pdf && typeof pdf.destroy === "function") {
      try {
        await (pdf.destroy as () => Promise<void> | void).call(pdf);
      } catch {
        // Ignore PDF proxy cleanup errors.
      }
    }
  }
}