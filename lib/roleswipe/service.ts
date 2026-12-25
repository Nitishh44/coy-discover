import { randomUUID } from "node:crypto";
import {
  JobSwipeAction,
  Prisma,
  SavedJobStatus,
  WorkMode,
} from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import {
  assertDatabaseWritesEnabled,
  isDatabaseWritesPaused,
} from "@/lib/db/write-pause";
import {
  MATCH_ENGINE_VERSION,
  analyzeJobMatch,
  computeResumeHash,
  dedupeSkills,
  extractSkillsFromText,
} from "./ai-matcher";
import { RoleSwipeError } from "./errors";
import { DEMO_CANDIDATE_DEFAULTS, SEED_JOB_ROLES } from "./seed-jobs";
import type {
  CandidateProfileDTO,
  JobCardDTO,
  MatchInsightDTO,
  RoleSwipeDashboardStats,
  SavedJobDTO,
} from "./types";

export const candidateSelect = {
  id: true,
  userId: true,
  demoSessionId: true,
  fullName: true,
  degree: true,
  graduationYear: true,
  targetRoles: true,
  skills: true,
  preferredCities: true,
  openToRemote: true,
  resumeText: true,
  resumeHash: true,
  avatarUrl: true,
  resumeFileName: true,
  resumeFileUrl: true,
  resumeMimeType: true,
  resumeSizeBytes: true,
  resumeUploadedAt: true,
} satisfies Prisma.CandidateProfileSelect;

const jobSelect = {
  id: true,
  title: true,
  company: true,
  companyTagline: true,
  location: true,
  workMode: true,
  salaryText: true,
  minLpa: true,
  maxLpa: true,
  eligibleBatches: true,
  eligibleDegrees: true,
  requiredSkills: true,
  experienceLabel: true,
  isFresherFriendly: true,
  hiddenExpFlag: true,
  description: true,
  applyUrl: true,
  source: true,
  postedAt: true,
  createdAt: true,
} satisfies Prisma.JobRoleSelect;

type CandidateRecord = Prisma.CandidateProfileGetPayload<{
  select: typeof candidateSelect;
}>;
type JobRecord = Prisma.JobRoleGetPayload<{ select: typeof jobSelect }>;

const VALID_SWIPE_ACTIONS = new Set<JobSwipeAction>(["SAVE", "SKIP"]);
const VALID_SAVED_STATUSES = new Set<SavedJobStatus>([
  "SAVED",
  "APPLIED",
  "INTERVIEW",
  "OFFER",
  "REJECTED",
]);
const VALID_WORK_MODES = new Set<WorkMode>(["REMOTE", "HYBRID", "ONSITE"]);

function isKnownPrismaError(
  error: unknown,
  code: string,
): error is Prisma.PrismaClientKnownRequestError {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === code
  );
}

export function toCandidateDto(record: CandidateRecord): CandidateProfileDTO {
  return {
    id: record.id,
    fullName: record.fullName,
    degree: record.degree,
    graduationYear: record.graduationYear,
    targetRoles: record.targetRoles,
    skills: record.skills,
    preferredCities: record.preferredCities,
    openToRemote: record.openToRemote,
    resumeText: record.resumeText,
    resumeHash: record.resumeHash,
    avatarUrl: record.avatarUrl,
    resumeFileName: record.resumeFileName,
    resumeFileUrl: record.resumeFileUrl,
    resumeMimeType: record.resumeMimeType,
    resumeSizeBytes: record.resumeSizeBytes,
    resumeUploadedAt: record.resumeUploadedAt
      ? record.resumeUploadedAt.toISOString()
      : null,
    isGuest: record.userId === null,
  };
}

function toJobCardDto(job: JobRecord, insight: MatchInsightDTO): JobCardDTO {
  return {
    id: job.id,
    title: job.title,
    company: job.company,
    companyTagline: job.companyTagline,
    location: job.location,
    workMode: job.workMode,
    salaryText: job.salaryText,
    minLpa: job.minLpa,
    maxLpa: job.maxLpa,
    eligibleBatches: job.eligibleBatches,
    eligibleDegrees: job.eligibleDegrees,
    requiredSkills: job.requiredSkills,
    experienceLabel: job.experienceLabel,
    isFresherFriendly: job.isFresherFriendly,
    hiddenExpFlag: job.hiddenExpFlag,
    description: job.description,
    applyUrl: job.applyUrl,
    source: job.source,
    postedAt: job.postedAt ? job.postedAt.toISOString() : null,
    insight,
  };
}

function sanitizeStringList(
  values: string[] | undefined,
  maxItems: number,
  maxLength: number,
): string[] {
  if (!values) {
    return [];
  }

  const seen = new Set<string>();
  const cleaned: string[] = [];

  for (const raw of values) {
    const trimmed = raw.trim().replace(/\s+/g, " ").slice(0, maxLength);
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    cleaned.push(trimmed);
    if (cleaned.length >= maxItems) break;
  }

  return cleaned;
}

function sanitizeApplyUrl(raw: string | undefined): string {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) {
    return "";
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      throw new RoleSwipeError(
        "INVALID_INPUT",
        "Apply URL must start with http:// or https://.",
      );
    }
    return parsed.toString();
  } catch (error) {
    if (error instanceof RoleSwipeError) {
      throw error;
    }
    throw new RoleSwipeError("INVALID_INPUT", "Apply URL is not valid.");
  }
}

function visibleJobsWhere(candidateId: string): Prisma.JobRoleWhereInput {
  return {
    isActive: true,
    OR: [
      { createdByCandidateId: null },
      { createdByCandidateId: candidateId },
    ],
  };
}

async function resolveInsightsForJobs(
  candidate: CandidateRecord,
  jobs: JobRecord[],
) {
  const insightMap = new Map<string, MatchInsightDTO>();
  if (jobs.length === 0) {
    return insightMap;
  }

  const effectiveResumeHash =
    candidate.resumeHash || computeResumeHash(candidate);
  const jobIds = jobs.map((job) => job.id);

  const cachedRows = await prisma.jobMatchInsight.findMany({
    where: {
      candidateId: candidate.id,
      jobId: { in: jobIds },
    },
  });

  const cachedByJobId = new Map(cachedRows.map((row) => [row.jobId, row]));
  const staleIds: string[] = [];
  const rowsToInsert: Prisma.JobMatchInsightCreateManyInput[] = [];

  for (const job of jobs) {
    const cached = cachedByJobId.get(job.id);
    if (
      cached &&
      cached.resumeHash === effectiveResumeHash &&
      cached.engineVersion === MATCH_ENGINE_VERSION
    ) {
      insightMap.set(job.id, {
        matchScore: cached.matchScore,
        matchedSkills: cached.matchedSkills,
        missingSkills: cached.missingSkills,
        fresherVerdict: cached.fresherVerdict,
        summary: cached.summary,
        outreachPitch: cached.outreachPitch,
        engineVersion: cached.engineVersion,
      });
      continue;
    }

    const computed = analyzeJobMatch(candidate, job);
    insightMap.set(job.id, computed);

    if (cached) {
      staleIds.push(cached.id);
    }

    rowsToInsert.push({
      id: randomUUID(),
      candidateId: candidate.id,
      jobId: job.id,
      resumeHash: effectiveResumeHash,
      matchScore: computed.matchScore,
      matchedSkills: computed.matchedSkills,
      missingSkills: computed.missingSkills,
      fresherVerdict: computed.fresherVerdict,
      summary: computed.summary,
      outreachPitch: computed.outreachPitch,
      engineVersion: computed.engineVersion,
    });
  }

  if (rowsToInsert.length > 0 && !isDatabaseWritesPaused()) {
    try {
      await prisma.$transaction(async (tx) => {
        if (staleIds.length > 0) {
          await tx.jobMatchInsight.deleteMany({
            where: { id: { in: staleIds } },
          });
        }
        await tx.jobMatchInsight.createMany({
          data: rowsToInsert,
          skipDuplicates: true,
        });
      });
    } catch (error) {
      console.error(
        "RoleSwipe insight cache write skipped",
        error instanceof Error ? error.name : "UnknownError",
      );
    }
  }

  return insightMap;
}

async function getCandidateRecordOrThrow(
  candidateId: string,
): Promise<CandidateRecord> {
  const candidate = await prisma.candidateProfile.findUnique({
    where: { id: candidateId },
    select: candidateSelect,
  });
  if (!candidate) {
    throw new RoleSwipeError(
      "CANDIDATE_NOT_FOUND",
      "Candidate profile was not found.",
    );
  }
  return candidate;
}

export async function seedCuratedJobs(): Promise<void> {
  if (process.env.SEED_SAMPLE_JOBS !== "true" || isDatabaseWritesPaused()) {
    return;
  }

  const externalIds = SEED_JOB_ROLES.map((job) => job.externalId);
  const existing = await prisma.jobRole.findMany({
    where: { externalId: { in: externalIds } },
    select: { externalId: true },
  });
  const existingSet = new Set(
    existing
      .map((row) => row.externalId)
      .filter((id): id is string => id !== null),
  );

  const missingJobs = SEED_JOB_ROLES.filter(
    (job) => !existingSet.has(job.externalId),
  );
  if (missingJobs.length === 0) {
    return;
  }

  const now = new Date();
  await prisma.jobRole.createMany({
    data: missingJobs.map((job, index) => ({
      id: randomUUID(),
      externalId: job.externalId,
      title: job.title,
      company: job.company,
      companyTagline: job.companyTagline,
      location: job.location,
      workMode: job.workMode,
      salaryText: job.salaryText,
      minLpa: job.minLpa,
      maxLpa: job.maxLpa,
      eligibleBatches: job.eligibleBatches,
      eligibleDegrees: job.eligibleDegrees,
      requiredSkills: job.requiredSkills,
      experienceLabel: job.experienceLabel,
      isFresherFriendly: job.isFresherFriendly,
      hiddenExpFlag: job.hiddenExpFlag,
      description: job.description,
      applyUrl: job.applyUrl,
      source: job.source,
      isActive: true,
      postedAt: new Date(now.getTime() - index * 6 * 60 * 60 * 1000),
    })),
    skipDuplicates: true,
  });
}

export async function ensureCandidateForDemoSession(
  demoSessionId: string,
): Promise<CandidateProfileDTO> {
  const existing = await prisma.candidateProfile.findUnique({
    where: { demoSessionId },
    select: candidateSelect,
  });
  if (existing) {
    return toCandidateDto(existing);
  }

  assertDatabaseWritesEnabled();
  const resumeHash = computeResumeHash(DEMO_CANDIDATE_DEFAULTS);

  try {
    const created = await prisma.candidateProfile.create({
      data: {
        id: randomUUID(),
        demoSessionId,
        fullName: DEMO_CANDIDATE_DEFAULTS.fullName,
        degree: DEMO_CANDIDATE_DEFAULTS.degree,
        graduationYear: DEMO_CANDIDATE_DEFAULTS.graduationYear,
        targetRoles: DEMO_CANDIDATE_DEFAULTS.targetRoles,
        skills: DEMO_CANDIDATE_DEFAULTS.skills,
        preferredCities: DEMO_CANDIDATE_DEFAULTS.preferredCities,
        openToRemote: DEMO_CANDIDATE_DEFAULTS.openToRemote,
        resumeText: DEMO_CANDIDATE_DEFAULTS.resumeText,
        resumeHash,
      },
      select: candidateSelect,
    });
    return toCandidateDto(created);
  } catch (error) {
    if (isKnownPrismaError(error, "P2002")) {
      const refetched = await prisma.candidateProfile.findUnique({
        where: { demoSessionId },
        select: candidateSelect,
      });
      if (refetched) {
        return toCandidateDto(refetched);
      }
    }
    throw error;
  }
}

export type UpdateCandidateProfileInput = {
  fullName?: string;
  degree?: string;
  graduationYear?: number | null;
  targetRoles?: string[];
  skills?: string[];
  preferredCities?: string[];
  openToRemote?: boolean;
  resumeText?: string;
};

export async function updateCandidateProfile(
  candidateId: string,
  input: UpdateCandidateProfileInput,
): Promise<CandidateProfileDTO> {
  assertDatabaseWritesEnabled();
  const current = await getCandidateRecordOrThrow(candidateId);

  const graduationYear =
    input.graduationYear === undefined
      ? current.graduationYear
      : input.graduationYear === null
        ? null
        : Number.isInteger(input.graduationYear) &&
            input.graduationYear >= 2015 &&
            input.graduationYear <= 2032
          ? input.graduationYear
          : (() => {
              throw new RoleSwipeError(
                "INVALID_INPUT",
                "Graduation year must be between 2015 and 2032.",
              );
            })();

  const nextState = {
    fullName:
      input.fullName !== undefined
        ? input.fullName.trim().slice(0, 80) || "Guest Candidate"
        : current.fullName,
    degree:
      input.degree !== undefined
        ? input.degree.trim().slice(0, 80)
        : current.degree,
    graduationYear,
    targetRoles:
      input.targetRoles !== undefined
        ? sanitizeStringList(input.targetRoles, 8, 60)
        : current.targetRoles,
    skills:
      input.skills !== undefined
        ? dedupeSkills(sanitizeStringList(input.skills, 40, 40))
        : current.skills,
    preferredCities:
      input.preferredCities !== undefined
        ? sanitizeStringList(input.preferredCities, 10, 40)
        : current.preferredCities,
    openToRemote:
      input.openToRemote !== undefined
        ? Boolean(input.openToRemote)
        : current.openToRemote,
    resumeText:
      input.resumeText !== undefined
        ? input.resumeText.trim().slice(0, 12_000)
        : current.resumeText,
  };

  const nextHash = computeResumeHash(nextState);
  const updated = await prisma.$transaction(async (tx) => {
    const record = await tx.candidateProfile.update({
      where: { id: candidateId },
      data: {
        ...nextState,
        resumeHash: nextHash,
      },
      select: candidateSelect,
    });

    if (nextHash !== current.resumeHash) {
      await tx.jobMatchInsight.deleteMany({ where: { candidateId } });
    }

    return record;
  });

  return toCandidateDto(updated);
}

export type JobFeedFilters = {
  limit?: number;
  workMode?: WorkMode;
  fresherOnly?: boolean;
  search?: string;
};

export async function getJobFeed(
  candidateId: string,
  filters: JobFeedFilters = {},
): Promise<JobCardDTO[]> {
  const limit = filters.limit ?? 30;
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
    throw new RoleSwipeError(
      "INVALID_FEED_LIMIT",
      "Feed limit must be an integer between 1 and 100.",
    );
  }
  if (filters.workMode && !VALID_WORK_MODES.has(filters.workMode)) {
    throw new RoleSwipeError("INVALID_INPUT", "Invalid work mode filter.");
  }

  await seedCuratedJobs();
  const candidate = await getCandidateRecordOrThrow(candidateId);

  const andConditions: Prisma.JobRoleWhereInput[] = [
    visibleJobsWhere(candidateId),
    { swipes: { none: { candidateId } } },
  ];

  if (filters.workMode) {
    andConditions.push({ workMode: filters.workMode });
  }
  if (filters.fresherOnly) {
    andConditions.push({ isFresherFriendly: true, hiddenExpFlag: false });
  }
  const searchTerm = filters.search?.trim();
  if (searchTerm) {
    andConditions.push({
      OR: [
        { title: { contains: searchTerm, mode: "insensitive" } },
        { company: { contains: searchTerm, mode: "insensitive" } },
        { location: { contains: searchTerm, mode: "insensitive" } },
      ],
    });
  }

  const jobs = await prisma.jobRole.findMany({
    where: { AND: andConditions },
    select: jobSelect,
    orderBy: [{ postedAt: "desc" }, { createdAt: "desc" }],
    take: limit,
  });

  const insights = await resolveInsightsForJobs(candidate, jobs);
  return jobs
    .map((job) => {
      const insight = insights.get(job.id) ?? analyzeJobMatch(candidate, job);
      return toJobCardDto(job, insight);
    })
    .sort((a, b) => b.insight.matchScore - a.insight.matchScore);
}

export type SubmitJobSwipeResult = {
  jobId: string;
  action: JobSwipeAction;
  savedJobId: string | null;
};

export async function submitJobSwipe(
  candidateId: string,
  jobId: string,
  action: JobSwipeAction,
  skipReason?: string,
): Promise<SubmitJobSwipeResult> {
  assertDatabaseWritesEnabled();

  if (!VALID_SWIPE_ACTIONS.has(action)) {
    throw new RoleSwipeError(
      "INVALID_SWIPE_ACTION",
      "Action must be SAVE or SKIP.",
    );
  }

  const candidate = await getCandidateRecordOrThrow(candidateId);
  const job = await prisma.jobRole.findFirst({
    where: { AND: [{ id: jobId }, visibleJobsWhere(candidateId)] },
    select: jobSelect,
  });
  if (!job) {
    throw new RoleSwipeError("JOB_NOT_FOUND", "Job opening was not found.");
  }

  const insight = analyzeJobMatch(candidate, job);
  const cleanedReason =
    action === "SKIP" && skipReason ? skipReason.trim().slice(0, 80) : null;

  return prisma.$transaction(async (tx) => {
    await tx.jobSwipe.upsert({
      where: {
        candidateId_jobId: { candidateId, jobId },
      },
      create: {
        id: randomUUID(),
        candidateId,
        jobId,
        action,
        skipReason: cleanedReason,
      },
      update: {
        action,
        skipReason: cleanedReason,
      },
    });

    if (action === "SAVE") {
      const saved = await tx.savedJob.upsert({
        where: {
          candidateId_jobId: { candidateId, jobId },
        },
        create: {
          id: randomUUID(),
          candidateId,
          jobId,
          status: "SAVED",
          outreachDraft: insight.outreachPitch,
        },
        update: {},
        select: { id: true },
      });

      return { jobId, action, savedJobId: saved.id };
    }

    await tx.savedJob.deleteMany({
      where: { candidateId, jobId, status: "SAVED" },
    });

    return { jobId, action, savedJobId: null };
  });
}

export async function undoLastJobSwipe(
  candidateId: string,
): Promise<{ undoneJobId: string; job: JobCardDTO } | null> {
  assertDatabaseWritesEnabled();
  const candidate = await getCandidateRecordOrThrow(candidateId);

  const lastSwipe = await prisma.jobSwipe.findFirst({
    where: { candidateId },
    include: { job: { select: jobSelect } },
    orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
  });
  if (!lastSwipe) {
    return null;
  }

  await prisma.$transaction(async (tx) => {
    await tx.jobSwipe.delete({ where: { id: lastSwipe.id } });
    if (lastSwipe.action === "SAVE") {
      await tx.savedJob.deleteMany({
        where: { candidateId, jobId: lastSwipe.jobId, status: "SAVED" },
      });
    }
  });

  const insights = await resolveInsightsForJobs(candidate, [lastSwipe.job]);
  const insight =
    insights.get(lastSwipe.jobId) ?? analyzeJobMatch(candidate, lastSwipe.job);

  return {
    undoneJobId: lastSwipe.jobId,
    job: toJobCardDto(lastSwipe.job, insight),
  };
}

export async function resetCandidateSwipes(candidateId: string): Promise<void> {
  assertDatabaseWritesEnabled();
  await getCandidateRecordOrThrow(candidateId);

  await prisma.$transaction(async (tx) => {
    await tx.savedJob.deleteMany({ where: { candidateId } });
    await tx.jobSwipe.deleteMany({ where: { candidateId } });
  });
}

export async function getSavedJobs(
  candidateId: string,
  status?: SavedJobStatus,
): Promise<SavedJobDTO[]> {
  if (status && !VALID_SAVED_STATUSES.has(status)) {
    throw new RoleSwipeError(
      "INVALID_SAVED_STATUS",
      "Invalid saved job status filter.",
    );
  }

  const candidate = await getCandidateRecordOrThrow(candidateId);
  const rows = await prisma.savedJob.findMany({
    where: {
      candidateId,
      ...(status ? { status } : {}),
    },
    include: { job: { select: jobSelect } },
    orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
  });

  const insights = await resolveInsightsForJobs(
    candidate,
    rows.map((row) => row.job),
  );

  return rows.map((row) => {
    const insight = insights.get(row.jobId) ?? analyzeJobMatch(candidate, row.job);
    return {
      id: row.id,
      jobId: row.jobId,
      status: row.status,
      notes: row.notes,
      outreachDraft: row.outreachDraft || insight.outreachPitch,
      appliedAt: row.appliedAt ? row.appliedAt.toISOString() : null,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
      job: toJobCardDto(row.job, insight),
    };
  });
}

export type UpdateSavedJobInput = {
  status?: SavedJobStatus;
  notes?: string;
  outreachDraft?: string;
};

export async function updateSavedJob(
  candidateId: string,
  jobId: string,
  input: UpdateSavedJobInput,
): Promise<SavedJobDTO> {
  assertDatabaseWritesEnabled();
  const candidate = await getCandidateRecordOrThrow(candidateId);

  const existing = await prisma.savedJob.findUnique({
    where: { candidateId_jobId: { candidateId, jobId } },
    include: { job: { select: jobSelect } },
  });
  if (!existing) {
    throw new RoleSwipeError(
      "SAVED_JOB_NOT_FOUND",
      "Saved job was not found.",
    );
  }

  if (input.status !== undefined && !VALID_SAVED_STATUSES.has(input.status)) {
    throw new RoleSwipeError("INVALID_SAVED_STATUS", "Invalid job status.");
  }

  const nextStatus = input.status ?? existing.status;
  const shouldStampAppliedAt = nextStatus === "APPLIED" && !existing.appliedAt;

  const updated = await prisma.savedJob.update({
    where: { id: existing.id },
    data: {
      status: nextStatus,
      notes:
        input.notes !== undefined
          ? input.notes.slice(0, 2_000)
          : existing.notes,
      outreachDraft:
        input.outreachDraft !== undefined
          ? input.outreachDraft.slice(0, 2_000)
          : existing.outreachDraft,
      ...(shouldStampAppliedAt ? { appliedAt: new Date() } : {}),
    },
    include: { job: { select: jobSelect } },
  });

  const insights = await resolveInsightsForJobs(candidate, [updated.job]);
  const insight =
    insights.get(updated.jobId) ?? analyzeJobMatch(candidate, updated.job);

  return {
    id: updated.id,
    jobId: updated.jobId,
    status: updated.status,
    notes: updated.notes,
    outreachDraft: updated.outreachDraft || insight.outreachPitch,
    appliedAt: updated.appliedAt ? updated.appliedAt.toISOString() : null,
    createdAt: updated.createdAt.toISOString(),
    updatedAt: updated.updatedAt.toISOString(),
    job: toJobCardDto(updated.job, insight),
  };
}

export async function removeSavedJob(
  candidateId: string,
  jobId: string,
): Promise<boolean> {
  const cleanedJobId = jobId.trim();
  if (!cleanedJobId) {
    return false;
  }

  const deleted = await prisma.savedJob.deleteMany({
    where: {
      candidateId,
      jobId: cleanedJobId,
    },
  });

  return deleted.count > 0;
}

export type CreatePastedJobInput = {
  title: string;
  company: string;
  location?: string;
  workMode?: WorkMode;
  salaryText?: string;
  experienceLabel?: string;
  applyUrl?: string;
  description: string;
  requiredSkills?: string[];
};

export async function createPastedJob(
  candidateId: string,
  input: CreatePastedJobInput,
): Promise<JobCardDTO> {
  assertDatabaseWritesEnabled();
  const candidate = await getCandidateRecordOrThrow(candidateId);

  const title = input.title.trim().slice(0, 120);
  const company = input.company.trim().slice(0, 100);
  const description = input.description.trim().slice(0, 10_000);
  if (!title || !company || description.length < 20) {
    throw new RoleSwipeError(
      "INVALID_INPUT",
      "Title, company, and a job description (at least 20 characters) are required.",
    );
  }

  const workMode = input.workMode ?? "REMOTE";
  if (!VALID_WORK_MODES.has(workMode)) {
    throw new RoleSwipeError("INVALID_INPUT", "Invalid work mode.");
  }

  const applyUrl = sanitizeApplyUrl(input.applyUrl);
  const extractedSkills = dedupeSkills([
    ...sanitizeStringList(input.requiredSkills, 25, 40),
    ...extractSkillsFromText(description),
  ]);

  const preliminaryInput = {
    title,
    company,
    location: (input.location ?? "India").trim().slice(0, 100) || "India",
    workMode,
    eligibleBatches: [] as number[],
    eligibleDegrees: [] as string[],
    requiredSkills: extractedSkills,
    experienceLabel: (input.experienceLabel ?? "Not specified")
      .trim()
      .slice(0, 60),
    isFresherFriendly: true,
    hiddenExpFlag: false,
    description,
  };

  const insight = analyzeJobMatch(candidate, preliminaryInput);
  const isFresherFriendly = insight.fresherVerdict === "FRESHER_FRIENDLY";
  const hiddenExpFlag = insight.fresherVerdict === "HIDDEN_EXPERIENCE";

  const created = await prisma.jobRole.create({
    data: {
      id: randomUUID(),
      createdByCandidateId: candidateId,
      title: preliminaryInput.title,
      company: preliminaryInput.company,
      companyTagline: "Added from pasted job description",
      location: preliminaryInput.location,
      workMode: preliminaryInput.workMode,
      salaryText:
        (input.salaryText ?? "Not disclosed").trim().slice(0, 60) ||
        "Not disclosed",
      requiredSkills: extractedSkills,
      experienceLabel: preliminaryInput.experienceLabel,
      isFresherFriendly,
      hiddenExpFlag,
      description: preliminaryInput.description,
      applyUrl,
      source: "USER_PASTED",
      isActive: true,
      postedAt: new Date(),
    },
    select: jobSelect,
  });

  await resolveInsightsForJobs(candidate, [created]);
  return toJobCardDto(created, insight);
}

export async function getDashboardStats(
  candidateId: string,
): Promise<RoleSwipeDashboardStats> {
  await seedCuratedJobs();
  const candidate = await getCandidateRecordOrThrow(candidateId);

  const [activeJobs, swipes, savedRows] = await Promise.all([
    prisma.jobRole.findMany({
      where: visibleJobsWhere(candidateId),
      select: jobSelect,
      orderBy: [{ postedAt: "desc" }, { createdAt: "desc" }],
    }),
    prisma.jobSwipe.findMany({
      where: { candidateId },
      select: { jobId: true, action: true },
    }),
    prisma.savedJob.findMany({
      where: { candidateId },
      include: { job: { select: jobSelect } },
      orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
    }),
  ]);

  const swipedIds = new Set(swipes.map((s) => s.jobId));
  const remainingJobs = activeJobs.filter((job) => !swipedIds.has(job.id));
  const skippedCount = swipes.filter((s) => s.action === "SKIP").length;

  let appliedCount = 0;
  let interviewCount = 0;
  let offerCount = 0;
  let rejectedCount = 0;

  for (const row of savedRows) {
    if (row.status === "APPLIED") appliedCount += 1;
    else if (row.status === "INTERVIEW") interviewCount += 1;
    else if (row.status === "OFFER") offerCount += 1;
    else if (row.status === "REJECTED") rejectedCount += 1;
  }

  const jobsForInsights =
    savedRows.length > 0 ? savedRows.map((r) => r.job) : remainingJobs;
  const insights = await resolveInsightsForJobs(candidate, jobsForInsights);

  let scoreTotal = 0;
  const missingCounts = new Map<string, number>();

  for (const job of jobsForInsights) {
    const insight = insights.get(job.id) ?? analyzeJobMatch(candidate, job);
    scoreTotal += insight.matchScore;
    for (const skill of insight.missingSkills) {
      missingCounts.set(skill, (missingCounts.get(skill) ?? 0) + 1);
    }
  }

  const avgMatchScore =
    savedRows.length > 0 ? Math.round(scoreTotal / savedRows.length) : 0;

  const topMissingSkills = Array.from(missingCounts.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 5)
    .map(([skill, count]) => ({ skill, count }));

  const recentSaved: SavedJobDTO[] = savedRows.slice(0, 4).map((row) => {
    const insight = insights.get(row.jobId) ?? analyzeJobMatch(candidate, row.job);
    return {
      id: row.id,
      jobId: row.jobId,
      status: row.status,
      notes: row.notes,
      outreachDraft: row.outreachDraft || insight.outreachPitch,
      appliedAt: row.appliedAt ? row.appliedAt.toISOString() : null,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
      job: toJobCardDto(row.job, insight),
    };
  });

  return {
    totalJobs: activeJobs.length,
    remainingJobs: remainingJobs.length,
    savedCount: savedRows.length,
    skippedCount,
    appliedCount,
    interviewCount,
    offerCount,
    rejectedCount,
    avgMatchScore,
    hiddenExpCount: activeJobs.filter((j) => j.hiddenExpFlag).length,
    topMissingSkills,
    recentSaved,
  };
}

export async function ensureCandidateForUser(
  userId: string,
): Promise<CandidateProfileDTO> {
  const existing = await prisma.candidateProfile.findUnique({
    where: { userId },
    select: candidateSelect,
  });
  if (existing) {
    return toCandidateDto(existing);
  }

  assertDatabaseWritesEnabled();

  try {
    const created = await prisma.candidateProfile.create({
      data: {
        id: randomUUID(),
        userId,
        fullName: "Candidate",
      },
      select: candidateSelect,
    });
    return toCandidateDto(created);
  } catch (error) {
    if (isKnownPrismaError(error, "P2002")) {
      const refetched = await prisma.candidateProfile.findUnique({
        where: { userId },
        select: candidateSelect,
      });
      if (refetched) {
        return toCandidateDto(refetched);
      }
    }
    throw error;
  }
}
