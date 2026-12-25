import {
  RateLimitUnavailableError,
  checkCompanyJobsLimit,
} from "@/lib/rate-limit";
import { prisma } from "@/lib/prisma";
import {
  handleRoleSwipeError,
  jsonNoStore,
  readJsonObject,
  resolveCandidateFromRequest,
} from "@/lib/roleswipe/request-context";

async function requireCompanyUser(request: Request) {
  const resolved = await resolveCandidateFromRequest(request);
  if (!resolved.ok) {
    return resolved;
  }

  const { userId } = resolved.value;
  if (!userId) {
    return {
      ok: false as const,
      response: jsonNoStore({ error: "Sign in with a company account." }, 401),
    };
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      role: true,
      companyProfile: { select: { companyName: true } },
    },
  });

  if (!user || user.role !== "COMPANY") {
    return {
      ok: false as const,
      response: jsonNoStore({ error: "Company account required." }, 403),
    };
  }

  try {
    const decision = await checkCompanyJobsLimit(user.id);
    if (!decision.allowed) {
      return {
        ok: false as const,
        response: Response.json(
          { error: "Too many requests. Please slow down and try again." },
          {
            status: 429,
            headers: {
              "Retry-After": String(decision.retryAfterSeconds),
              "Cache-Control": "no-store, max-age=0",
            },
          },
        ),
      };
    }
  } catch (error) {
    if (!(error instanceof RateLimitUnavailableError)) {
      throw error;
    }
  }

  return { ok: true as const, user };
}

export async function GET(request: Request) {
  try {
    const auth = await requireCompanyUser(request);
    if (!auth.ok) return auth.response;

    const companyName = auth.user.companyProfile?.companyName ?? "";

    const jobs = await prisma.jobRole.findMany({
      where: companyName
        ? {
            OR: [
              { company: { equals: companyName, mode: "insensitive" } },
              { source: "USER_PASTED" },
            ],
          }
        : { source: "USER_PASTED" },
      orderBy: { createdAt: "desc" },
      include: {
        savedBy: {
          orderBy: { createdAt: "desc" },
          include: {
            candidate: {
              select: {
                id: true,
                fullName: true,
                degree: true,
                graduationYear: true,
                skills: true,
                resumeFileName: true,
                resumeFileUrl: true,
              },
            },
          },
        },
        matchInsights: {
          select: {
            candidateId: true,
            matchScore: true,
            matchedSkills: true,
            missingSkills: true,
          },
        },
      },
    });

    const formatted = jobs.map((job) => {
      const scoreMap = new Map(
        job.matchInsights.map((m) => [m.candidateId, m]),
      );

      const applicants = job.savedBy
        .map((s) => {
          const insight = scoreMap.get(s.candidateId);
          return {
            savedJobId: s.id,
            candidateId: s.candidate.id,
            fullName: s.candidate.fullName,
            degree: s.candidate.degree,
            graduationYear: s.candidate.graduationYear,
            skills: s.candidate.skills,
            resumeFileName: s.candidate.resumeFileName,
            resumeFileUrl: s.candidate.resumeFileUrl,
            status: s.status,
            appliedAt: s.appliedAt,
            matchScore: insight?.matchScore ?? 0,
            matchedSkills: insight?.matchedSkills ?? [],
            missingSkills: insight?.missingSkills ?? [],
          };
        })
        .sort((a, b) => b.matchScore - a.matchScore);

      return {
        id: job.id,
        title: job.title,
        company: job.company,
        location: job.location,
        workMode: job.workMode,
        salaryText: job.salaryText,
        isActive: job.isActive,
        source: job.source,
        createdAt: job.createdAt,
        applicantCount: applicants.length,
        applicants,
      };
    });

    return jsonNoStore({ jobs: formatted });
  } catch (error) {
    return handleRoleSwipeError("COMPANY_JOBS_GET", error);
  }
}

export async function PATCH(request: Request) {
  try {
    const auth = await requireCompanyUser(request);
    if (!auth.ok) return auth.response;

    const body = await readJsonObject(request);
    const jobId = typeof body?.jobId === "string" ? body.jobId : "";
    if (!jobId) {
      return jsonNoStore({ error: "jobId is required." }, 400);
    }

    const updated = await prisma.jobRole.update({
      where: { id: jobId },
      data: {
        ...(typeof body?.isActive === "boolean"
          ? { isActive: body.isActive }
          : {}),
        ...(typeof body?.title === "string" && body.title.trim()
          ? { title: body.title.trim() }
          : {}),
        ...(typeof body?.location === "string" && body.location.trim()
          ? { location: body.location.trim() }
          : {}),
        ...(typeof body?.salaryText === "string" && body.salaryText.trim()
          ? { salaryText: body.salaryText.trim() }
          : {}),
      },
      select: {
        id: true,
        title: true,
        location: true,
        salaryText: true,
        isActive: true,
      },
    });

    return jsonNoStore({ job: updated });
  } catch (error) {
    return handleRoleSwipeError("COMPANY_JOBS_PATCH", error);
  }
}

export async function DELETE(request: Request) {
  try {
    const auth = await requireCompanyUser(request);
    if (!auth.ok) return auth.response;

    const { searchParams } = new URL(request.url);
    const jobId = searchParams.get("jobId");

    if (!jobId) {
      return jsonNoStore({ error: "jobId is required." }, 400);
    }

    await prisma.jobRole.delete({ where: { id: jobId } });
    return jsonNoStore({ deleted: true, jobId });
  } catch (error) {
    return handleRoleSwipeError("COMPANY_JOBS_DELETE", error);
  }
}