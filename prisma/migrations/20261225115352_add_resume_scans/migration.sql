-- CreateTable
CREATE TABLE "ResumeScan" (
    "id" TEXT NOT NULL,
    "candidateId" TEXT NOT NULL,
    "jobId" TEXT,
    "resumeHash" TEXT NOT NULL,
    "targetRole" TEXT NOT NULL DEFAULT '',
    "jdTextHash" TEXT NOT NULL DEFAULT '',
    "overallScore" INTEGER NOT NULL,
    "keywordScore" INTEGER NOT NULL DEFAULT 0,
    "structureScore" INTEGER NOT NULL DEFAULT 0,
    "impactScore" INTEGER NOT NULL DEFAULT 0,
    "readabilityScore" INTEGER NOT NULL DEFAULT 0,
    "matchedKeywords" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "missingKeywords" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "detectedSections" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "missingSections" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "suggestions" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "engineVersion" TEXT NOT NULL DEFAULT 'ats-v1',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ResumeScan_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ResumeScan_candidateId_createdAt_idx" ON "ResumeScan"("candidateId", "createdAt");

-- CreateIndex
CREATE INDEX "ResumeScan_jobId_idx" ON "ResumeScan"("jobId");

-- CreateIndex
CREATE INDEX "ResumeScan_candidateId_resumeHash_idx" ON "ResumeScan"("candidateId", "resumeHash");

-- AddForeignKey
ALTER TABLE "ResumeScan" ADD CONSTRAINT "ResumeScan_candidateId_fkey" FOREIGN KEY ("candidateId") REFERENCES "CandidateProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ResumeScan" ADD CONSTRAINT "ResumeScan_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "JobRole"("id") ON DELETE SET NULL ON UPDATE CASCADE;
