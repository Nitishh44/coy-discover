import { prisma } from "@/lib/prisma";
import {
  AUTH_TOKEN_PATTERN,
  MAX_PASSWORD_LENGTH,
  MIN_PASSWORD_LENGTH,
  generateOpaqueToken,
  hashAuthToken,
  hashPassword,
  isValidEmailFormat,
  normalizeEmail,
  verifyPassword,
} from "./crypto";

export const AUTH_SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
export const PASSWORD_RESET_TTL_MS = 30 * 60 * 1000; // 30 minutes
const MAX_FULL_NAME_LENGTH = 80;
const DEFAULT_GUEST_NAME = "Guest Candidate";

export type AuthErrorCode =
  | "INVALID_EMAIL"
  | "INVALID_PASSWORD"
  | "EMAIL_ALREADY_IN_USE"
  | "INVALID_CREDENTIALS"
  | "INVALID_RESET_TOKEN";

export class AuthError extends Error {
  readonly code: AuthErrorCode;
  readonly status: number;

  constructor(code: AuthErrorCode, message: string, status: number) {
    super(message);
    this.name = "AuthError";
    this.code = code;
    this.status = status;
  }
}

export type AuthUserDTO = {
  id: string;
  email: string;
  role: "CANDIDATE" | "COMPANY";
  companyName?: string | null;
  createdAt: string;
};

export type AuthSessionLookup = {
  id: string;
  userId: string;
  expiresAt: Date;
  user: AuthUserDTO;
};

export type AuthResult = {
  user: AuthUserDTO;
  token: string;
  expiresAt: Date;
  mergedGuestData: boolean;
};

export type PasswordResetTokenIssued = {
  userId: string;
  email: string;
  token: string;
  expiresAt: Date;
};

let dummyHashPromise: Promise<string> | null = null;

function getDummyPasswordHash(): Promise<string> {
  if (!dummyHashPromise) {
    dummyHashPromise = hashPassword("dummy-password-for-timing-parity");
  }
  return dummyHashPromise;
}

function isPrismaUniqueConstraintError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "P2002"
  );
}

function sanitizeFullName(raw?: string): string | null {
  if (typeof raw !== "string") {
    return null;
  }
  const trimmed = raw.trim().slice(0, MAX_FULL_NAME_LENGTH);
  return trimmed.length > 0 ? trimmed : null;
}

function parseOptionalDemoTokenHash(rawDemoToken?: string | null): string | null {
  if (!rawDemoToken || !AUTH_TOKEN_PATTERN.test(rawDemoToken)) {
    return null;
  }
  return hashAuthToken(rawDemoToken);
}

function mergeUniqueStrings(primary: string[], secondary: string[]): string[] {
  const seen = new Set<string>();
  const merged: string[] = [];

  for (const item of [...primary, ...secondary]) {
    const trimmed = item.trim();
    if (!trimmed) {
      continue;
    }
    const key = trimmed.toLowerCase();
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    merged.push(trimmed);
  }

  return merged;
}

function toAuthUserDTO(user: {
  id: string;
  email: string;
  role: "CANDIDATE" | "COMPANY";
  companyProfile?: { companyName: string } | null;
  createdAt: Date;
}): AuthUserDTO {
  return {
    id: user.id,
    email: user.email,
    role: user.role,
    companyName: user.companyProfile?.companyName ?? null,
    createdAt: user.createdAt.toISOString(),
  };
}

function hasMeaningfulCandidateData(
  candidate: {
    fullName: string;
    degree: string;
    graduationYear: number | null;
    targetRoles: string[];
    skills: string[];
    preferredCities: string[];
    resumeText: string;
    swipes: { length: number };
    savedJobs: { length: number };
    matchInsights: { length: number };
  },
  createdJobCount: number,
): boolean {
  const trimmedName = candidate.fullName.trim();
  return (
    candidate.swipes.length > 0 ||
    candidate.savedJobs.length > 0 ||
    candidate.matchInsights.length > 0 ||
    createdJobCount > 0 ||
    candidate.skills.length > 0 ||
    candidate.targetRoles.length > 0 ||
    candidate.preferredCities.length > 0 ||
    candidate.degree.trim().length > 0 ||
    candidate.resumeText.trim().length > 0 ||
    candidate.graduationYear !== null ||
    (trimmedName.length > 0 && trimmedName !== DEFAULT_GUEST_NAME)
  );
}

export async function signupWithEmailPassword(input: {
  email: string;
  password: string;
  fullName?: string;
  role?: "CANDIDATE" | "COMPANY";
  companyName?: string;
  demoToken?: string | null;
}): Promise<AuthResult> {
  const email = normalizeEmail(input.email);
  if (!isValidEmailFormat(email)) {
    throw new AuthError(
      "INVALID_EMAIL",
      "Please enter a valid email address.",
      400,
    );
  }

  if (
    typeof input.password !== "string" ||
    input.password.length < MIN_PASSWORD_LENGTH ||
    input.password.length > MAX_PASSWORD_LENGTH
  ) {
    throw new AuthError(
      "INVALID_PASSWORD",
      `Password must be between ${MIN_PASSWORD_LENGTH} and ${MAX_PASSWORD_LENGTH} characters.`,
      400,
    );
  }

  const providedName = sanitizeFullName(input.fullName);
  const role = input.role === "COMPANY" ? "COMPANY" : "CANDIDATE";
  const cleanedCompanyName =
    sanitizeFullName(input.companyName) ?? providedName ?? "Company";
  const passwordHash = await hashPassword(input.password);
  const sessionToken = generateOpaqueToken();
  const sessionTokenHash = hashAuthToken(sessionToken);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + AUTH_SESSION_TTL_MS);
  const demoTokenHash =
    role === "CANDIDATE" ? parseOptionalDemoTokenHash(input.demoToken) : null;

  try {
    const result = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email,
          password: passwordHash,
          role,
        },
        select: {
          id: true,
          email: true,
          role: true,
          companyProfile: { select: { companyName: true } },
          createdAt: true,
        },
      });

      let mergedGuestData = false;

      if (role === "COMPANY") {
        await tx.companyProfile.create({
          data: {
            userId: user.id,
            companyName: cleanedCompanyName,
          },
        });
      } else {
        const demoSession = demoTokenHash
          ? await tx.demoSession.findUnique({
              where: { tokenHash: demoTokenHash },
              include: {
                candidateProfile: {
                  include: {
                    swipes: { select: { id: true } },
                    savedJobs: { select: { id: true } },
                    matchInsights: { select: { id: true } },
                  },
                },
              },
            })
          : null;

        const activeDemoSession =
          demoSession && demoSession.expiresAt.getTime() > now.getTime()
            ? demoSession
            : null;

        if (activeDemoSession?.candidateProfile) {
          const guestCandidate = activeDemoSession.candidateProfile;
          const guestCreatedJobCount = await tx.jobRole.count({
            where: { createdByCandidateId: guestCandidate.id },
          });
          mergedGuestData = hasMeaningfulCandidateData(
            guestCandidate,
            guestCreatedJobCount,
          );

          const nextName =
            providedName &&
            (!guestCandidate.fullName.trim() ||
              guestCandidate.fullName.trim() === DEFAULT_GUEST_NAME)
              ? providedName
              : guestCandidate.fullName;

          // Detach from demoSession before deleting it so onDelete: Cascade does not drop the profile.
          await tx.candidateProfile.update({
            where: { id: guestCandidate.id },
            data: {
              userId: user.id,
              demoSessionId: null,
              fullName: nextName,
            },
          });
        } else {
          await tx.candidateProfile.create({
            data: {
              userId: user.id,
              fullName: providedName ?? "Candidate",
            },
          });
        }

        if (activeDemoSession) {
          await tx.demoSession.deleteMany({
            where: { id: activeDemoSession.id },
          });
        }
      }

      await tx.authSession.create({
        data: {
          userId: user.id,
          tokenHash: sessionTokenHash,
          expiresAt,
        },
      });

      const companyNameForDto =
        role === "COMPANY"
          ? cleanedCompanyName
          : (user.companyProfile?.companyName ?? null);

      return {
        user: {
          ...user,
          companyProfile: companyNameForDto
            ? { companyName: companyNameForDto }
            : null,
        },
        mergedGuestData,
      };
    });

    return {
      user: toAuthUserDTO(result.user),
      token: sessionToken,
      expiresAt,
      mergedGuestData: result.mergedGuestData,
    };
  } catch (error) {
    if (isPrismaUniqueConstraintError(error)) {
      throw new AuthError(
        "EMAIL_ALREADY_IN_USE",
        "An account with this email already exists.",
        409,
      );
    }
    throw error;
  }
}

export async function loginWithEmailPassword(input: {
  email: string;
  password: string;
  demoToken?: string | null;
}): Promise<AuthResult> {
  const email = normalizeEmail(input.email);
  if (
    !isValidEmailFormat(email) ||
    typeof input.password !== "string" ||
    input.password.length === 0 ||
    input.password.length > MAX_PASSWORD_LENGTH
  ) {
    throw new AuthError(
      "INVALID_CREDENTIALS",
      "Invalid email or password.",
      401,
    );
  }

  const user = await prisma.user.findUnique({
    where: { email },
    select: {
      id: true,
      email: true,
      password: true,
      role: true,
      companyProfile: { select: { companyName: true } },
      createdAt: true,
    },
  });

  const hashToCheck = user ? user.password : await getDummyPasswordHash();
  const passwordMatches = await verifyPassword(input.password, hashToCheck);

  if (!user || !passwordMatches) {
    throw new AuthError(
      "INVALID_CREDENTIALS",
      "Invalid email or password.",
      401,
    );
  }

  const sessionToken = generateOpaqueToken();
  const sessionTokenHash = hashAuthToken(sessionToken);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + AUTH_SESSION_TTL_MS);
  const demoTokenHash =
    user.role === "CANDIDATE"
      ? parseOptionalDemoTokenHash(input.demoToken)
      : null;

  const mergedGuestData = await prisma.$transaction(async (tx) => {
    let didMerge = false;

    const demoSession = demoTokenHash
      ? await tx.demoSession.findUnique({
          where: { tokenHash: demoTokenHash },
          include: {
            candidateProfile: {
              include: {
                swipes: true,
                savedJobs: true,
                matchInsights: true,
              },
            },
          },
        })
      : null;

    const activeDemoSession =
      demoSession && demoSession.expiresAt.getTime() > now.getTime()
        ? demoSession
        : null;

    if (activeDemoSession?.candidateProfile) {
      const guestCandidate = activeDemoSession.candidateProfile;
      const guestCreatedJobCount = await tx.jobRole.count({
        where: { createdByCandidateId: guestCandidate.id },
      });
      didMerge = hasMeaningfulCandidateData(
        guestCandidate,
        guestCreatedJobCount,
      );

      const userCandidate = await tx.candidateProfile.findUnique({
        where: { userId: user.id },
        include: {
          swipes: { select: { jobId: true } },
          savedJobs: { select: { jobId: true } },
          matchInsights: { select: { jobId: true } },
        },
      });

      if (!userCandidate) {
        // Detach before deleting demoSession to avoid cascade-deleting the transferred profile.
        await tx.candidateProfile.update({
          where: { id: guestCandidate.id },
          data: {
            userId: user.id,
            demoSessionId: null,
          },
        });
      } else {
        // Move user-pasted JDs before deleting guestCandidate to avoid cascading them away.
        if (guestCreatedJobCount > 0) {
          await tx.jobRole.updateMany({
            where: { createdByCandidateId: guestCandidate.id },
            data: { createdByCandidateId: userCandidate.id },
          });
        }

        const existingSwipeJobIds = new Set(
          userCandidate.swipes.map((item) => item.jobId),
        );
        const newSwipes = guestCandidate.swipes
          .filter((item) => !existingSwipeJobIds.has(item.jobId))
          .map((item) => ({
            candidateId: userCandidate.id,
            jobId: item.jobId,
            action: item.action,
            skipReason: item.skipReason,
          }));
        if (newSwipes.length > 0) {
          await tx.jobSwipe.createMany({
            data: newSwipes,
            skipDuplicates: true,
          });
        }

        const existingSavedJobIds = new Set(
          userCandidate.savedJobs.map((item) => item.jobId),
        );
        const newSavedJobs = guestCandidate.savedJobs
          .filter((item) => !existingSavedJobIds.has(item.jobId))
          .map((item) => ({
            candidateId: userCandidate.id,
            jobId: item.jobId,
            status: item.status,
            notes: item.notes,
            outreachDraft: item.outreachDraft,
            appliedAt: item.appliedAt,
          }));
        if (newSavedJobs.length > 0) {
          await tx.savedJob.createMany({
            data: newSavedJobs,
            skipDuplicates: true,
          });
        }

        const existingInsightJobIds = new Set(
          userCandidate.matchInsights.map((item) => item.jobId),
        );
        const newInsights = guestCandidate.matchInsights
          .filter((item) => !existingInsightJobIds.has(item.jobId))
          .map((item) => ({
            candidateId: userCandidate.id,
            jobId: item.jobId,
            resumeHash: item.resumeHash,
            matchScore: item.matchScore,
            matchedSkills: item.matchedSkills,
            missingSkills: item.missingSkills,
            fresherVerdict: item.fresherVerdict,
            summary: item.summary,
            outreachPitch: item.outreachPitch,
            engineVersion: item.engineVersion,
          }));
        if (newInsights.length > 0) {
          await tx.jobMatchInsight.createMany({
            data: newInsights,
            skipDuplicates: true,
          });
        }

        const userNameTrimmed = userCandidate.fullName.trim();
        const guestNameTrimmed = guestCandidate.fullName.trim();
        const mergedFullName =
          (!userNameTrimmed || userNameTrimmed === DEFAULT_GUEST_NAME) &&
          guestNameTrimmed &&
          guestNameTrimmed !== DEFAULT_GUEST_NAME
            ? guestCandidate.fullName
            : userCandidate.fullName;

        const copyGuestResume =
          !userCandidate.resumeText.trim() &&
          guestCandidate.resumeText.trim().length > 0;

        await tx.candidateProfile.update({
          where: { id: userCandidate.id },
          data: {
            fullName: mergedFullName,
            degree: userCandidate.degree.trim()
              ? userCandidate.degree
              : guestCandidate.degree,
            graduationYear:
              userCandidate.graduationYear ?? guestCandidate.graduationYear,
            targetRoles: mergeUniqueStrings(
              userCandidate.targetRoles,
              guestCandidate.targetRoles,
            ),
            skills: mergeUniqueStrings(
              userCandidate.skills,
              guestCandidate.skills,
            ),
            preferredCities: mergeUniqueStrings(
              userCandidate.preferredCities,
              guestCandidate.preferredCities,
            ),
            ...(copyGuestResume
              ? {
                  resumeText: guestCandidate.resumeText,
                  resumeHash: guestCandidate.resumeHash,
                }
              : {}),
          },
        });

        await tx.candidateProfile.deleteMany({
          where: { id: guestCandidate.id },
        });
      }
    }

    if (activeDemoSession) {
      await tx.demoSession.deleteMany({
        where: { id: activeDemoSession.id },
      });
    }

    await tx.authSession.create({
      data: {
        userId: user.id,
        tokenHash: sessionTokenHash,
        expiresAt,
      },
    });

    return didMerge;
  });

  return {
    user: toAuthUserDTO(user),
    token: sessionToken,
    expiresAt,
    mergedGuestData,
  };
}

export async function findAuthSession(
  token: string,
): Promise<AuthSessionLookup | null> {
  if (!AUTH_TOKEN_PATTERN.test(token)) {
    return null;
  }

  const tokenHash = hashAuthToken(token);
  const session = await prisma.authSession.findUnique({
    where: { tokenHash },
    select: {
      id: true,
      userId: true,
      expiresAt: true,
      user: {
        select: {
          id: true,
          email: true,
          createdAt: true,
          role: true,
companyProfile: { select: { companyName: true } },
        },
      },
    },
  });

  if (!session) {
    return null;
  }

  if (session.expiresAt.getTime() <= Date.now()) {
    await prisma.authSession.deleteMany({ where: { id: session.id } });
    return null;
  }

  return {
    id: session.id,
    userId: session.userId,
    expiresAt: session.expiresAt,
    user: toAuthUserDTO(session.user),
  };
}

export async function revokeAuthSession(token: string | null): Promise<void> {
  if (!token || !AUTH_TOKEN_PATTERN.test(token)) {
    return;
  }

  await prisma.authSession.deleteMany({
    where: { tokenHash: hashAuthToken(token) },
  });
}

export async function createPasswordResetToken(
  rawEmail: string,
): Promise<PasswordResetTokenIssued | null> {
  const email = normalizeEmail(rawEmail);
  if (!isValidEmailFormat(email)) {
    return null;
  }

  const user = await prisma.user.findUnique({
    where: { email },
    select: { id: true, email: true },
  });

  if (!user) {
    return null;
  }

  const token = generateOpaqueToken();
  const tokenHash = hashAuthToken(token);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + PASSWORD_RESET_TTL_MS);

  await prisma.$transaction(async (tx) => {
    await tx.passwordResetToken.deleteMany({
      where: {
        userId: user.id,
        usedAt: null,
      },
    });

    await tx.passwordResetToken.create({
      data: {
        userId: user.id,
        tokenHash,
        expiresAt,
      },
    });
  });

  return {
    userId: user.id,
    email: user.email,
    token,
    expiresAt,
  };
}

export async function resetPasswordWithToken(
  rawToken: string,
  newPassword: string,
): Promise<{ userId: string }> {
  if (!AUTH_TOKEN_PATTERN.test(rawToken)) {
    throw new AuthError(
      "INVALID_RESET_TOKEN",
      "This password reset link is invalid or has expired.",
      400,
    );
  }

  if (
    typeof newPassword !== "string" ||
    newPassword.length < MIN_PASSWORD_LENGTH ||
    newPassword.length > MAX_PASSWORD_LENGTH
  ) {
    throw new AuthError(
      "INVALID_PASSWORD",
      `Password must be between ${MIN_PASSWORD_LENGTH} and ${MAX_PASSWORD_LENGTH} characters.`,
      400,
    );
  }

  const passwordHash = await hashPassword(newPassword);
  const tokenHash = hashAuthToken(rawToken);
  const now = new Date();

  return prisma.$transaction(async (tx) => {
    const claimed = await tx.passwordResetToken.updateMany({
      where: {
        tokenHash,
        usedAt: null,
        expiresAt: { gt: now },
      },
      data: {
        usedAt: now,
      },
    });

    if (claimed.count !== 1) {
      throw new AuthError(
        "INVALID_RESET_TOKEN",
        "This password reset link is invalid or has expired.",
        400,
      );
    }

    const record = await tx.passwordResetToken.findUnique({
      where: { tokenHash },
      select: { userId: true },
    });

    if (!record) {
      throw new AuthError(
        "INVALID_RESET_TOKEN",
        "This password reset link is invalid or has expired.",
        400,
      );
    }

    await tx.user.update({
      where: { id: record.userId },
      data: { password: passwordHash },
    });

    await tx.passwordResetToken.deleteMany({
      where: {
        userId: record.userId,
        usedAt: null,
      },
    });

    // Force re-authentication across all existing devices after a password reset.
    await tx.authSession.deleteMany({
      where: { userId: record.userId },
    });

    return { userId: record.userId };
  });
}