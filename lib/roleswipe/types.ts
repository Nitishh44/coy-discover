import type {
  FresherVerdict,
  JobSource,
  JobSwipeAction,
  SavedJobStatus,
  WorkMode,
} from "@/generated/prisma/client";

export type {
  FresherVerdict,
  JobSource,
  JobSwipeAction,
  SavedJobStatus,
  WorkMode,
};

export type CandidateProfileDTO = {
  id: string;
  fullName: string;
  degree: string;
  graduationYear: number | null;
  targetRoles: string[];
  skills: string[];
  preferredCities: string[];
  openToRemote: boolean;
  resumeText: string;
  resumeHash: string;
  isGuest: boolean;
  avatarUrl: string;
  resumeFileName: string;
  resumeFileUrl: string;
  resumeMimeType: string;
  resumeSizeBytes: number | null;
  resumeUploadedAt: string | null;
};

export type MatchInsightDTO = {
  matchScore: number;
  matchedSkills: string[];
  missingSkills: string[];
  fresherVerdict: FresherVerdict;
  summary: string;
  outreachPitch: string;
  engineVersion: string;
};

export type JobCardDTO = {
  id: string;
  title: string;
  company: string;
  companyTagline: string;
  location: string;
  workMode: WorkMode;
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
  source: JobSource;
  postedAt: string | null;
  insight: MatchInsightDTO;
};

export type SavedJobDTO = {
  id: string;
  jobId: string;
  status: SavedJobStatus;
  notes: string;
  outreachDraft: string;
  appliedAt: string | null;
  createdAt: string;
  updatedAt: string;
  job: JobCardDTO;
};

export type RoleSwipeDashboardStats = {
  totalJobs: number;
  remainingJobs: number;
  savedCount: number;
  skippedCount: number;
  appliedCount: number;
  interviewCount: number;
  offerCount: number;
  rejectedCount: number;
  avgMatchScore: number;
  hiddenExpCount: number;
  topMissingSkills: Array<{ skill: string; count: number }>;
  recentSaved: SavedJobDTO[];
};
export type ResumeScanDTO = {
  id: string;
  jobId: string | null;
  jobTitle: string | null;
  jobCompany: string | null;
  resumeHash: string;
  targetRole: string;
  jdTextHash: string;
  overallScore: number;
  keywordScore: number;
  structureScore: number;
  impactScore: number;
  readabilityScore: number;
  matchedKeywords: string[];
  missingKeywords: string[];
  detectedSections: string[];
  missingSections: string[];
  suggestions: string[];
  engineVersion: string;
  createdAt: string;
};