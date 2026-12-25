-- AlterTable
ALTER TABLE "CandidateProfile" ADD COLUMN     "avatarStorageKey" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "avatarUrl" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "resumeFileName" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "resumeFileUrl" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "resumeMimeType" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "resumeSizeBytes" INTEGER,
ADD COLUMN     "resumeStorageKey" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "resumeUploadedAt" TIMESTAMP(3);
