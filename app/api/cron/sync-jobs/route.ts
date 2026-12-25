import { timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import type { JobBoardProvider } from "@/lib/roleswipe/job-boards";
import { syncLiveJobs } from "@/lib/roleswipe/live-jobs-sync";

export const maxDuration = 60;

const VALID_PROVIDERS = new Set<JobBoardProvider>([
  "greenhouse",
  "ashby",
  "lever",
]);

function hasValidCronSecret(request: NextRequest): {
  ok: boolean;
  status: number;
  error?: string;
} {
  const configured = process.env.CRON_SECRET?.trim();
  if (!configured) {
    return {
      ok: false,
      status: 503,
      error: "CRON_SECRET is not configured in environment variables.",
    };
  }

  const authHeader = request.headers.get("authorization") ?? "";
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  const provided = match?.[1]?.trim() ?? "";
  if (!provided) {
    return { ok: false, status: 401, error: "Unauthorized." };
  }

  const providedBuf = Buffer.from(provided);
  const expectedBuf = Buffer.from(configured);
  if (
    providedBuf.length !== expectedBuf.length ||
    !timingSafeEqual(providedBuf, expectedBuf)
  ) {
    return { ok: false, status: 401, error: "Unauthorized." };
  }

  return { ok: true, status: 200 };
}

async function handleSync(request: NextRequest) {
  const auth = hasValidCronSecret(request);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const dryRunParam = request.nextUrl.searchParams.get("dryRun");
  const dryRun = dryRunParam === "1" || dryRunParam === "true";

  const providerParam = request.nextUrl.searchParams
    .get("provider")
    ?.trim()
    .toLowerCase();

  let provider: JobBoardProvider | undefined;
  if (providerParam) {
    if (!VALID_PROVIDERS.has(providerParam as JobBoardProvider)) {
      return NextResponse.json(
        { error: "Invalid provider. Use greenhouse, ashby, or lever." },
        { status: 400 },
      );
    }
    provider = providerParam as JobBoardProvider;
  }

  try {
    const summary = await syncLiveJobs({ dryRun, provider });
    return NextResponse.json(summary, {
      status: summary.ok ? 200 : 502,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    console.error("sync-jobs failed:", error);
    return NextResponse.json(
      { error: "Failed to run live jobs sync." },
      { status: 500 },
    );
  }
}

export async function GET(request: NextRequest) {
  return handleSync(request);
}

export async function POST(request: NextRequest) {
  return handleSync(request);
}