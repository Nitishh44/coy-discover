import { randomUUID } from "node:crypto";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { assertDatabaseWritesEnabled } from "@/lib/db/write-pause";
import {
  computeResumeHash,
  dedupeSkills,
  extractSkillsFromText,
} from "./ai-matcher";
import { scoreResumeAts, type AtsScanStats } from "./ats-scorer";
import { RoleSwipeError } from "./errors";
import { candidateSelect, toCandidateDto } from "./service";
import type { CandidateProfileDTO, ResumeScanDTO } from "./types";

const resumeScanSelect = {
  id: true,
  jobId: true,
  resumeHash: true,
  targetRole: true,
  jdTextHash: true,
  overallScore: true,
  keywordScore: true,
  structureScore: true,
  impactScore: true,
  readabilityScore: true,
  matchedKeywords: true,
  missingKeywords: true,
  detectedSections: true,
  missingSections: true,
  suggestions: true,
  engineVersion: true,
  createdAt: true,
  job: {
    select: {
      title: true,
      company: true,
    },
  },
} satisfies Prisma.ResumeScanSelect;

type ResumeScanRecord = Prisma.ResumeScanGetPayload<{
  select: typeof resumeScanSelect;
}>;

function toResumeScanDto(record: ResumeScanRecord): ResumeScanDTO {
  return {
    id: record.id,
    jobId: record.jobId,
    jobTitle: record.job?.title ?? null,
    jobCompany: record.job?.company ?? null,
    resumeHash: record.resumeHash,
    targetRole: record.targetRole,
    jdTextHash: record.jdTextHash,
    overallScore: record.overallScore,
    keywordScore: record.keywordScore,
    structureScore: record.structureScore,
    impactScore: record.impactScore,
    readabilityScore: record.readabilityScore,
    matchedKeywords: record.matchedKeywords,
    missingKeywords: record.missingKeywords,
    detectedSections: record.detectedSections,
    missingSections: record.missingSections,
    suggestions: record.suggestions,
    engineVersion: record.engineVersion,
    createdAt: record.createdAt.toISOString(),
  };
}

export async function getCandidateStorageKeys(candidateId: string): Promise<{
  avatarStorageKey: string;
  resumeStorageKey: string;
  resumeFileName: string;
  resumeMimeType: string;
} | null> {
  const row = await prisma.candidateProfile.findUnique({
    where: { id: candidateId },
    select: {
      avatarStorageKey: true,
      resumeStorageKey: true,
      resumeFileName: true,
      resumeMimeType: true,
    },
  });
  return row;
}

export async function saveCandidateAvatar(
  candidateId: string,
  storageKey: string,
): Promise<{ candidate: CandidateProfileDTO; previousStorageKey: string }> {
  assertDatabaseWritesEnabled();

  const current = await prisma.candidateProfile.findUnique({
    where: { id: candidateId },
    select: { id: true, avatarStorageKey: true },
  });
  if (!current) {
    throw new RoleSwipeError(
      "CANDIDATE_NOT_FOUND",
      "Candidate profile was not found.",
    );
  }

  const avatarUrl = `/api/roleswipe/avatar?v=${Date.now()}`;
  const updated = await prisma.candidateProfile.update({
    where: { id: candidateId },
    data: {
      avatarUrl,
      avatarStorageKey: storageKey,
    },
    select: candidateSelect,
  });

  return {
    candidate: toCandidateDto(updated),
    previousStorageKey: current.avatarStorageKey,
  };
}

export async function clearCandidateAvatar(
  candidateId: string,
): Promise<{ candidate: CandidateProfileDTO; previousStorageKey: string }> {
  assertDatabaseWritesEnabled();

  const current = await prisma.candidateProfile.findUnique({
    where: { id: candidateId },
    select: { id: true, avatarStorageKey: true },
  });
  if (!current) {
    throw new RoleSwipeError(
      "CANDIDATE_NOT_FOUND",
      "Candidate profile was not found.",
    );
  }

  const updated = await prisma.candidateProfile.update({
    where: { id: candidateId },
    data: {
      avatarUrl: "",
      avatarStorageKey: "",
    },
    select: candidateSelect,
  });

  return {
    candidate: toCandidateDto(updated),
    previousStorageKey: current.avatarStorageKey,
  };
}

export type SaveResumeUploadInput = {
  storageKey: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  extractedText: string;
  suggestedDegree: string;
  suggestedGraduationYear: number | null;
};

export async function saveCandidateResumeUpload(
  candidateId: string,
  input: SaveResumeUploadInput,
): Promise<{ candidate: CandidateProfileDTO; previousStorageKey: string }> {
  assertDatabaseWritesEnabled();

  const current = await prisma.candidateProfile.findUnique({
    where: { id: candidateId },
    select: {
      id: true,
      fullName: true,
      degree: true,
      graduationYear: true,
      targetRoles: true,
      skills: true,
      preferredCities: true,
      openToRemote: true,
      resumeHash: true,
      resumeStorageKey: true,
    },
  });
  if (!current) {
    throw new RoleSwipeError(
      "CANDIDATE_NOT_FOUND",
      "Candidate profile was not found.",
    );
  }

  const cleanedText = input.extractedText.trim().slice(0, 12_000);
  const mergedSkills = dedupeSkills([
    ...current.skills,
    ...extractSkillsFromText(cleanedText),
  ]).slice(0, 40);

  const nextDegree = current.degree.trim()
    ? current.degree
    : input.suggestedDegree.trim().slice(0, 80);

  const nextGraduationYear =
    current.graduationYear !== null
      ? current.graduationYear
      : input.suggestedGraduationYear !== null &&
          input.suggestedGraduationYear >= 2015 &&
          input.suggestedGraduationYear <= 2032
        ? input.suggestedGraduationYear
        : null;

  const nextHash = computeResumeHash({
    fullName: current.fullName,
    degree: nextDegree,
    graduationYear: nextGraduationYear,
    targetRoles: current.targetRoles,
    skills: mergedSkills,
    preferredCities: current.preferredCities,
    openToRemote: current.openToRemote,
    resumeText: cleanedText,
  });

  const resumeFileUrl = `/api/roleswipe/resume?v=${Date.now()}`;

  const updated = await prisma.$transaction(async (tx) => {
    const record = await tx.candidateProfile.update({
      where: { id: candidateId },
      data: {
        resumeFileName: input.fileName.slice(0, 120),
        resumeFileUrl,
        resumeStorageKey: input.storageKey,
        resumeMimeType: input.mimeType.slice(0, 60),
        resumeSizeBytes: input.sizeBytes,
        resumeUploadedAt: new Date(),
        resumeText: cleanedText,
        skills: mergedSkills,
        degree: nextDegree,
        graduationYear: nextGraduationYear,
        resumeHash: nextHash,
      },
      select: candidateSelect,
    });

    if (nextHash !== current.resumeHash) {
      await tx.jobMatchInsight.deleteMany({ where: { candidateId } });
    }

    return record;
  });

  return {
    candidate: toCandidateDto(updated),
    previousStorageKey: current.resumeStorageKey,
  };
}

export async function clearCandidateResumeUpload(
  candidateId: string,
  clearText: boolean,
): Promise<{ candidate: CandidateProfileDTO; previousStorageKey: string }> {
  assertDatabaseWritesEnabled();

  const current = await prisma.candidateProfile.findUnique({
    where: { id: candidateId },
    select: {
      id: true,
      fullName: true,
      degree: true,
      graduationYear: true,
      targetRoles: true,
      skills: true,
      preferredCities: true,
      openToRemote: true,
      resumeText: true,
      resumeHash: true,
      resumeStorageKey: true,
    },
  });
  if (!current) {
    throw new RoleSwipeError(
      "CANDIDATE_NOT_FOUND",
      "Candidate profile was not found.",
    );
  }

  const nextResumeText = clearText ? "" : current.resumeText;
  const nextHash = clearText
    ? computeResumeHash({
        fullName: current.fullName,
        degree: current.degree,
        graduationYear: current.graduationYear,
        targetRoles: current.targetRoles,
        skills: current.skills,
        preferredCities: current.preferredCities,
        openToRemote: current.openToRemote,
        resumeText: "",
      })
    : current.resumeHash;

  const updated = await prisma.$transaction(async (tx) => {
    const record = await tx.candidateProfile.update({
      where: { id: candidateId },
      data: {
        resumeFileName: "",
        resumeFileUrl: "",
        resumeStorageKey: "",
        resumeMimeType: "",
        resumeSizeBytes: null,
        resumeUploadedAt: null,
        ...(clearText ? { resumeText: nextResumeText, resumeHash: nextHash } : {}),
      },
      select: candidateSelect,
    });

    if (clearText && nextHash !== current.resumeHash) {
      await tx.jobMatchInsight.deleteMany({ where: { candidateId } });
    }

    return record;
  });

  return {
    candidate: toCandidateDto(updated),
    previousStorageKey: current.resumeStorageKey,
  };
}

export type RunAtsScanInput = {
  jobId?: string;
  targetRole?: string;
  jobDescription?: string;
  resumeTextOverride?: string;
  pageCount?: number;
};

export async function runAndSaveAtsScan(
  candidateId: string,
  input: RunAtsScanInput,
): Promise<{ scan: ResumeScanDTO; stats: AtsScanStats }> {
  assertDatabaseWritesEnabled();

  const candidate = await prisma.candidateProfile.findUnique({
    where: { id: candidateId },
    select: {
      id: true,
      targetRoles: true,
      resumeText: true,
    },
  });
  if (!candidate) {
    throw new RoleSwipeError(
      "CANDIDATE_NOT_FOUND",
      "Candidate profile was not found.",
    );
  }

  const resumeText = (
    input.resumeTextOverride !== undefined
      ? input.resumeTextOverride
      : candidate.resumeText
  )
    .trim()
    .slice(0, 12_000);

  if (resumeText.length < 20) {
    throw new RoleSwipeError(
      "INVALID_INPUT",
      "Upload a resume PDF or paste at least 20 characters of resume text before running an ATS scan.",
    );
  }

  let linkedJobId: string | null = null;
  let targetRole = (input.targetRole ?? "").trim().slice(0, 80);
  let jobDescription = (input.jobDescription ?? "").trim().slice(0, 12_000);
  let requiredSkills: string[] | undefined;

  if (input.jobId?.trim()) {
    const job = await prisma.jobRole.findFirst({
      where: {
        AND: [
          { id: input.jobId.trim() },
          {
            isActive: true,
            OR: [
              { createdByCandidateId: null },
              { createdByCandidateId: candidateId },
            ],
          },
        ],
      },
      select: {
        id: true,
        title: true,
        description: true,
        requiredSkills: true,
      },
    });
    if (!job) {
      throw new RoleSwipeError("JOB_NOT_FOUND", "Job opening was not found.");
    }

    linkedJobId = job.id;
    targetRole = targetRole || job.title.slice(0, 80);
    jobDescription = job.description.slice(0, 12_000);
    requiredSkills = job.requiredSkills;
  } else if (!targetRole && candidate.targetRoles.length > 0) {
    targetRole = candidate.targetRoles[0].slice(0, 80);
  }

  const result = scoreResumeAts({
    resumeText,
    targetRole,
    jobDescription,
    requiredSkills,
    pageCount: input.pageCount,
  });

  const saved = await prisma.resumeScan.create({
    data: {
      id: randomUUID(),
      candidateId,
      jobId: linkedJobId,
      resumeHash: result.resumeHash,
      targetRole: result.targetRole,
      jdTextHash: result.jdTextHash,
      overallScore: result.overallScore,
      keywordScore: result.keywordScore,
      structureScore: result.structureScore,
      impactScore: result.impactScore,
      readabilityScore: result.readabilityScore,
      matchedKeywords: result.matchedKeywords,
      missingKeywords: result.missingKeywords,
      detectedSections: result.detectedSections,
      missingSections: result.missingSections,
      suggestions: result.suggestions,
      engineVersion: result.engineVersion,
    },
    select: resumeScanSelect,
  });

  return {
    scan: toResumeScanDto(saved),
    stats: result.stats,
  };
}

export async function listResumeScans(
  candidateId: string,
  limit = 10,
): Promise<ResumeScanDTO[]> {
  const safeLimit = Math.max(1, Math.min(30, Math.trunc(limit)));

  const rows = await prisma.resumeScan.findMany({
    where: { candidateId },
    select: resumeScanSelect,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: safeLimit,
  });

  return rows.map(toResumeScanDto);
}