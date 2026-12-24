-- CreateEnum
CREATE TYPE "WorkMode" AS ENUM ('REMOTE', 'HYBRID', 'ONSITE');

-- CreateEnum
CREATE TYPE "JobSource" AS ENUM ('CURATED', 'USER_PASTED', 'ATS_SYNC');

-- CreateEnum
CREATE TYPE "JobSwipeAction" AS ENUM ('SAVE', 'SKIP');

-- CreateEnum
CREATE TYPE "SavedJobStatus" AS ENUM ('SAVED', 'APPLIED', 'INTERVIEW', 'OFFER', 'REJECTED');

-- CreateEnum
CREATE TYPE "FresherVerdict" AS ENUM ('FRESHER_FRIENDLY', 'CHECK_CAREFULLY', 'HIDDEN_EXPERIENCE');

-- CreateTable
CREATE TABLE "CandidateProfile" (
    "id" TEXT NOT NULL,
    "userId" TEXT,
    "demoSessionId" TEXT,
    "fullName" TEXT NOT NULL DEFAULT 'Guest Candidate',
    "degree" TEXT NOT NULL DEFAULT '',
    "graduationYear" INTEGER,
    "targetRoles" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "skills" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "preferredCities" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "openToRemote" BOOLEAN NOT NULL DEFAULT true,
    "resumeText" TEXT NOT NULL DEFAULT '',
    "resumeHash" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CandidateProfile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "JobRole" (
    "id" TEXT NOT NULL,
    "externalId" TEXT,
    "createdByCandidateId" TEXT,
    "title" TEXT NOT NULL,
    "company" TEXT NOT NULL,
    "companyTagline" TEXT NOT NULL DEFAULT '',
    "location" TEXT NOT NULL,
    "workMode" "WorkMode" NOT NULL DEFAULT 'ONSITE',
    "salaryText" TEXT NOT NULL DEFAULT 'Not disclosed',
    "minLpa" DOUBLE PRECISION,
    "maxLpa" DOUBLE PRECISION,
    "eligibleBatches" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
    "eligibleDegrees" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "requiredSkills" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "experienceLabel" TEXT NOT NULL DEFAULT 'Fresher',
    "isFresherFriendly" BOOLEAN NOT NULL DEFAULT true,
    "hiddenExpFlag" BOOLEAN NOT NULL DEFAULT false,
    "description" TEXT NOT NULL,
    "applyUrl" TEXT NOT NULL DEFAULT '',
    "source" "JobSource" NOT NULL DEFAULT 'CURATED',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "postedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "JobRole_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "JobSwipe" (
    "id" TEXT NOT NULL,
    "candidateId" TEXT NOT NULL,
    "jobId" TEXT NOT NULL,
    "action" "JobSwipeAction" NOT NULL,
    "skipReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "JobSwipe_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SavedJob" (
    "id" TEXT NOT NULL,
    "candidateId" TEXT NOT NULL,
    "jobId" TEXT NOT NULL,
    "status" "SavedJobStatus" NOT NULL DEFAULT 'SAVED',
    "notes" TEXT NOT NULL DEFAULT '',
    "outreachDraft" TEXT NOT NULL DEFAULT '',
    "appliedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SavedJob_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "JobMatchInsight" (
    "id" TEXT NOT NULL,
    "candidateId" TEXT NOT NULL,
    "jobId" TEXT NOT NULL,
    "resumeHash" TEXT NOT NULL,
    "matchScore" INTEGER NOT NULL,
    "matchedSkills" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "missingSkills" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "fresherVerdict" "FresherVerdict" NOT NULL DEFAULT 'FRESHER_FRIENDLY',
    "summary" TEXT NOT NULL DEFAULT '',
    "outreachPitch" TEXT NOT NULL DEFAULT '',
    "engineVersion" TEXT NOT NULL DEFAULT 'rule-v1',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "JobMatchInsight_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CandidateProfile_userId_key" ON "CandidateProfile"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "CandidateProfile_demoSessionId_key" ON "CandidateProfile"("demoSessionId");

-- CreateIndex
CREATE INDEX "CandidateProfile_skills_idx" ON "CandidateProfile" USING GIN ("skills");

-- CreateIndex
CREATE UNIQUE INDEX "JobRole_externalId_key" ON "JobRole"("externalId");

-- CreateIndex
CREATE INDEX "JobRole_isActive_source_idx" ON "JobRole"("isActive", "source");

-- CreateIndex
CREATE INDEX "JobRole_workMode_isFresherFriendly_idx" ON "JobRole"("workMode", "isFresherFriendly");

-- CreateIndex
CREATE INDEX "JobRole_requiredSkills_idx" ON "JobRole" USING GIN ("requiredSkills");

-- CreateIndex
CREATE INDEX "JobRole_eligibleBatches_idx" ON "JobRole" USING GIN ("eligibleBatches");

-- CreateIndex
CREATE INDEX "JobRole_createdByCandidateId_idx" ON "JobRole"("createdByCandidateId");

-- CreateIndex
CREATE INDEX "JobSwipe_candidateId_action_idx" ON "JobSwipe"("candidateId", "action");

-- CreateIndex
CREATE INDEX "JobSwipe_jobId_action_idx" ON "JobSwipe"("jobId", "action");

-- CreateIndex
CREATE UNIQUE INDEX "JobSwipe_candidateId_jobId_key" ON "JobSwipe"("candidateId", "jobId");

-- CreateIndex
CREATE INDEX "SavedJob_candidateId_status_idx" ON "SavedJob"("candidateId", "status");

-- CreateIndex
CREATE INDEX "SavedJob_jobId_idx" ON "SavedJob"("jobId");

-- CreateIndex
CREATE UNIQUE INDEX "SavedJob_candidateId_jobId_key" ON "SavedJob"("candidateId", "jobId");

-- CreateIndex
CREATE INDEX "JobMatchInsight_candidateId_matchScore_idx" ON "JobMatchInsight"("candidateId", "matchScore");

-- CreateIndex
CREATE INDEX "JobMatchInsight_jobId_idx" ON "JobMatchInsight"("jobId");

-- CreateIndex
CREATE UNIQUE INDEX "JobMatchInsight_candidateId_jobId_key" ON "JobMatchInsight"("candidateId", "jobId");

-- AddForeignKey
ALTER TABLE "CandidateProfile" ADD CONSTRAINT "CandidateProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CandidateProfile" ADD CONSTRAINT "CandidateProfile_demoSessionId_fkey" FOREIGN KEY ("demoSessionId") REFERENCES "DemoSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JobRole" ADD CONSTRAINT "JobRole_createdByCandidateId_fkey" FOREIGN KEY ("createdByCandidateId") REFERENCES "CandidateProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JobSwipe" ADD CONSTRAINT "JobSwipe_candidateId_fkey" FOREIGN KEY ("candidateId") REFERENCES "CandidateProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JobSwipe" ADD CONSTRAINT "JobSwipe_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "JobRole"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SavedJob" ADD CONSTRAINT "SavedJob_candidateId_fkey" FOREIGN KEY ("candidateId") REFERENCES "CandidateProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SavedJob" ADD CONSTRAINT "SavedJob_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "JobRole"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JobMatchInsight" ADD CONSTRAINT "JobMatchInsight_candidateId_fkey" FOREIGN KEY ("candidateId") REFERENCES "CandidateProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JobMatchInsight" ADD CONSTRAINT "JobMatchInsight_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "JobRole"("id") ON DELETE CASCADE ON UPDATE CASCADE;
