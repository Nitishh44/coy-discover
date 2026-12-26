import { prisma } from "@/lib/prisma";
import { jsonNoStore } from "@/lib/roleswipe/request-context";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function isAuthorizedCron(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return process.env.NODE_ENV !== "production";
  }
  const authHeader = request.headers.get("authorization");
  return authHeader === `Bearer ${secret}`;
}

async function sendResendEmail(params: {
  to: string;
  subject: string;
  html: string;
}): Promise<{ ok: boolean; skipped?: boolean; error?: string }> {
  const apiKey = process.env.RESEND_API_KEY;
  const from =
    process.env.ALERT_EMAIL_FROM ||
    "RoleSwipe by Nitish Gupta <alerts@onboarding.resend.dev>";

  if (!apiKey) {
    return { ok: true, skipped: true };
  }

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from,
      to: [params.to],
      subject: params.subject,
      html: params.html,
    }),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => "Unknown Resend error");
    return { ok: false, error: text };
  }

  return { ok: true };
}

export async function GET(request: Request) {
  if (!isAuthorizedCron(request)) {
    return jsonNoStore({ error: "Unauthorized cron request." }, 401);
  }

  try {
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000);

    const recentJobs = await prisma.jobRole.findMany({
      where: {
        isActive: true,
        isFresherFriendly: true,
        createdAt: { gte: since },
      },
      orderBy: { createdAt: "desc" },
      take: 10,
      select: {
        id: true,
        title: true,
        company: true,
        location: true,
        workMode: true,
        salaryText: true,
      },
    });

    if (recentJobs.length === 0) {
      return jsonNoStore({
        ok: true,
        message: "No new fresher-friendly jobs in the last 24 hours.",
        sent: 0,
        skipped: 0,
      });
    }

    const candidates = await prisma.user.findMany({
      where: { role: "CANDIDATE" },
      select: {
        email: true,
        candidateProfile: {
          select: {
            fullName: true,
            skills: true,
          },
        },
      },
    });

    let sent = 0;
    let skipped = 0;
    const errors: string[] = [];

    for (const user of candidates) {
      const name = user.candidateProfile?.fullName || "there";
      const topJobs = recentJobs.slice(0, 5);

      const listHtml = topJobs
        .map(
          (job) => `
          <li style="margin-bottom:12px;">
            <strong>${job.title}</strong> at ${job.company}<br/>
            <span style="color:#6b635c;font-size:13px;">
              ${job.location} · ${job.workMode} · ${job.salaryText}
            </span>
          </li>`,
        )
        .join("");

      const html = `
        <div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;color:#292725;">
          <h2 style="margin-bottom:4px;">Fresh matches on RoleSwipe</h2>
          <p style="color:#6b635c;margin-top:0;">Hi ${name}, here are ${topJobs.length} new fresher-friendly openings from the last 24 hours:</p>
          <ul style="padding-left:18px;line-height:1.5;">${listHtml}</ul>
          <p style="font-size:12px;color:#8a827b;margin-top:20px;">
            Open RoleSwipe to swipe, check your ATS match score, and generate an outreach draft.
          </p>
          <hr style="border:none;border-top:1px solid #eee5df;margin:18px 0;" />
          <p style="font-size:12px;color:#8a827b;margin:0;">
            Sent by <strong>RoleSwipe</strong> · Built by <strong>Nitish Gupta</strong>
          </p>
        </div>
      `;

      const result = await sendResendEmail({
        to: user.email,
        subject: `${topJobs.length} new fresher jobs on RoleSwipe`,
        html,
      });

      if (result.skipped) {
        skipped += 1;
      } else if (result.ok) {
        sent += 1;
      } else {
        errors.push(`${user.email}: ${result.error}`);
      }
    }

    return jsonNoStore({
      ok: true,
      jobsCount: recentJobs.length,
      candidatesChecked: candidates.length,
      sent,
      skipped,
      errors: errors.length > 0 ? errors : undefined,
      mode: process.env.RESEND_API_KEY ? "live" : "dry-run (no RESEND_API_KEY)",
    });
  } catch (error) {
    console.error("[CRON_JOB_ALERTS]", error);
    return jsonNoStore(
      { error: "Failed to process daily job alerts." },
      500,
    );
  }
}