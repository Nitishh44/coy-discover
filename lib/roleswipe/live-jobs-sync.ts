import { prisma } from "@/lib/prisma";
import {
  LIVE_JOB_BOARDS,
  getBoardApiUrl,
  parseAshbyJobs,
  parseGreenhouseJobs,
  parseLeverJobs,
  type JobBoardProvider,
  type LiveJobBoardConfig,
  type NormalizedLiveJob,
} from "./job-boards";

const FETCH_TIMEOUT_MS = 12_000;
const BOARD_CONCURRENCY = 3;
const MAX_JOBS_PER_BOARD = 40;

export type BoardSyncResult = {
  provider: JobBoardProvider;
  slug: string;
  company: string;
  ok: boolean;
  fetchedRaw: number;
  kept: number;
  created: number;
  updated: number;
  deactivated: number;
  error?: string;
};

export type LiveJobsSyncSummary = {
  ok: boolean;
  dryRun: boolean;
  startedAt: string;
  finishedAt: string;
  totals: {
    boardsAttempted: number;
    boardsSucceeded: number;
    boardsFailed: number;
    fetchedRaw: number;
    kept: number;
    created: number;
    updated: number;
    deactivated: number;
  };
  boards: BoardSyncResult[];
};

function sortAndCapJobs(jobs: NormalizedLiveJob[]): NormalizedLiveJob[] {
  return [...jobs]
    .sort((a, b) => {
      const aTime = a.postedAt?.getTime() ?? 0;
      const bTime = b.postedAt?.getTime() ?? 0;
      return bTime - aTime;
    })
    .slice(0, MAX_JOBS_PER_BOARD);
}

async function fetchBoardJobs(
  board: LiveJobBoardConfig,
): Promise<{ rawCount: number; jobs: NormalizedLiveJob[] }> {
  const url = getBoardApiUrl(board);
  const response = await fetch(url, {
    headers: {
      Accept: "application/json",
      "User-Agent": "RoleSwipe-JobSync/1.0",
    },
    cache: "no-store",
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });

  if (!response.ok) {
    throw new Error(`HTTP ${response.status} from ${board.provider} (${board.slug})`);
  }

  const payload: unknown = await response.json();
  if (board.provider === "greenhouse") {
    return parseGreenhouseJobs(payload, board);
  }
  if (board.provider === "ashby") {
    return parseAshbyJobs(payload, board);
  }
  return parseLeverJobs(payload, board);
}

async function syncSingleBoard(
  board: LiveJobBoardConfig,
  dryRun: boolean,
): Promise<BoardSyncResult> {
  try {
    const { rawCount, jobs } = await fetchBoardJobs(board);
    const cappedJobs = sortAndCapJobs(jobs);

    if (dryRun) {
      return {
        provider: board.provider,
        slug: board.slug,
        company: board.company,
        ok: true,
        fetchedRaw: rawCount,
        kept: cappedJobs.length,
        created: 0,
        updated: 0,
        deactivated: 0,
      };
    }

    const activeExternalIds = cappedJobs.map((job) => job.externalId);
    const existingRows =
      activeExternalIds.length > 0
        ? await prisma.jobRole.findMany({
            where: { externalId: { in: activeExternalIds } },
            select: { externalId: true },
          })
        : [];

    const existingSet = new Set(
      existingRows
        .map((row) => row.externalId)
        .filter((value): value is string => Boolean(value)),
    );

    let created = 0;
    let updated = 0;

    for (const job of cappedJobs) {
      const data = {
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
        source: "ATS_SYNC" as const,
        isActive: true,
        postedAt: job.postedAt,
      };

      await prisma.jobRole.upsert({
        where: { externalId: job.externalId },
        create: {
          externalId: job.externalId,
          ...data,
        },
        update: data,
      });

      if (existingSet.has(job.externalId)) {
        updated += 1;
      } else {
        created += 1;
      }
    }

    // Only deactivate jobs for THIS board after a confirmed 200 OK fetch.
    const boardPrefix = `${board.provider}:${board.slug}:`;
    const deactivateResult = await prisma.jobRole.updateMany({
      where: {
        source: "ATS_SYNC",
        externalId: {
          startsWith: boardPrefix,
          ...(activeExternalIds.length > 0
            ? { notIn: activeExternalIds }
            : {}),
        },
        isActive: true,
      },
      data: { isActive: false },
    });

    return {
      provider: board.provider,
      slug: board.slug,
      company: board.company,
      ok: true,
      fetchedRaw: rawCount,
      kept: cappedJobs.length,
      created,
      updated,
      deactivated: deactivateResult.count,
    };
  } catch (error) {
    return {
      provider: board.provider,
      slug: board.slug,
      company: board.company,
      ok: false,
      fetchedRaw: 0,
      kept: 0,
      created: 0,
      updated: 0,
      deactivated: 0,
      error: error instanceof Error ? error.message : "Unknown sync error",
    };
  }
}

export async function syncLiveJobs(options?: {
  provider?: JobBoardProvider;
  dryRun?: boolean;
  boards?: LiveJobBoardConfig[];
}): Promise<LiveJobsSyncSummary> {
  const startedAt = new Date().toISOString();
  const dryRun = options?.dryRun ?? false;
  const sourceBoards = options?.boards ?? LIVE_JOB_BOARDS;
  const targetBoards = options?.provider
    ? sourceBoards.filter((board) => board.provider === options.provider)
    : sourceBoards;

  const results: BoardSyncResult[] = [];
  for (let i = 0; i < targetBoards.length; i += BOARD_CONCURRENCY) {
    const chunk = targetBoards.slice(i, i + BOARD_CONCURRENCY);
    const chunkResults = await Promise.all(
      chunk.map((board) => syncSingleBoard(board, dryRun)),
    );
    results.push(...chunkResults);
  }

  const boardsSucceeded = results.filter((row) => row.ok).length;
  const boardsFailed = results.length - boardsSucceeded;

  return {
    ok: results.length === 0 || boardsSucceeded > 0,
    dryRun,
    startedAt,
    finishedAt: new Date().toISOString(),
    totals: {
      boardsAttempted: results.length,
      boardsSucceeded,
      boardsFailed,
      fetchedRaw: results.reduce((sum, row) => sum + row.fetchedRaw, 0),
      kept: results.reduce((sum, row) => sum + row.kept, 0),
      created: results.reduce((sum, row) => sum + row.created, 0),
      updated: results.reduce((sum, row) => sum + row.updated, 0),
      deactivated: results.reduce((sum, row) => sum + row.deactivated, 0),
    },
    boards: results,
  };
}