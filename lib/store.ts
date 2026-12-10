import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { seedInboundLikes, seedProfiles } from "./seed-profiles";
import type { Profile, Swipe, SwipeAction } from "./types";

type StoreState = {
  version: 1;
  swipes: Swipe[];
};

type StoreRuntime = {
  queue: Promise<void>;
};

type SwipeResult = {
  action: SwipeAction;
  matched: boolean;
  profile?: Profile;
};

export class DatabaseWritesPausedError extends Error {
  constructor() {
    super("DATABASE_WRITES_PAUSED");
    this.name = "DatabaseWritesPausedError";
  }
}

const runtimeGlobal = globalThis as typeof globalThis & {
  __coyDiscoverStore?: StoreRuntime;
};

const runtime = runtimeGlobal.__coyDiscoverStore ?? {
  queue: Promise.resolve(),
};

runtimeGlobal.__coyDiscoverStore = runtime;

const dataDirectory = path.join(process.cwd(), ".data");
const stateFilePath = path.join(dataDirectory, "coy-state.json");
const profilesById = new Map(seedProfiles.map((profile) => [profile.id, profile]));

export function areDatabaseWritesPaused(): boolean {
  return process.env.DATABASE_WRITES_PAUSED === "1";
}

function isStoreState(value: unknown): value is StoreState {
  if (!value || typeof value !== "object") {
    return false;
  }

  const candidate = value as { version?: unknown; swipes?: unknown };
  if (candidate.version !== 1 || !Array.isArray(candidate.swipes)) {
    return false;
  }

  const profileIds = new Set<string>();
  return candidate.swipes.every((swipe: unknown) => {
    if (
      !swipe ||
      typeof swipe !== "object" ||
      typeof (swipe as Swipe).profileId !== "string" ||
      ((swipe as Swipe).action !== "like" && (swipe as Swipe).action !== "pass") ||
      typeof (swipe as Swipe).swipedAt !== "string" ||
      Number.isNaN(Date.parse((swipe as Swipe).swipedAt))
    ) {
      return false;
    }

    const profileId = (swipe as Swipe).profileId;
    if (profileIds.has(profileId)) {
      return false;
    }
    profileIds.add(profileId);
    return true;
  });
}

async function writeState(state: StoreState): Promise<void> {
  await mkdir(dataDirectory, { recursive: true });

  const temporaryPath = `${stateFilePath}.${process.pid}.${randomUUID()}.tmp`;
  await writeFile(temporaryPath, JSON.stringify(state, null, 2), {
    encoding: "utf8",
    flag: "wx",
  });

  try {
    await rename(temporaryPath, stateFilePath);
  } catch (error) {
    try {
      await unlink(temporaryPath);
    } catch (cleanupError) {
      console.error("Unable to remove temporary Coy state file", cleanupError);
    }
    throw error;
  }
}

async function readState(): Promise<{ state: StoreState; isNew: boolean }> {
  try {
    const contents = await readFile(stateFilePath, "utf8");
    let parsed: unknown;
    try {
      parsed = JSON.parse(contents);
    } catch {
      throw new Error(`Persisted Coy state at ${stateFilePath} contains invalid JSON.`);
    }
    if (!isStoreState(parsed)) {
      throw new Error(`Persisted Coy state at ${stateFilePath} has an unsupported or invalid format.`);
    }
    return { state: parsed, isNew: false };
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") {
      const state: StoreState = {
        version: 1,
        swipes: [
          {
            profileId: "p-08",
            action: "like",
            swipedAt: new Date().toISOString(),
          },
        ],
      };
      return { state, isNew: true };
    }
    throw error;
  }
}

function enqueue<T>(operation: () => Promise<T>): Promise<T> {
  const result = runtime.queue.then(operation);
  runtime.queue = result.then(
    () => undefined,
    () => undefined,
  );
  return result;
}

async function withState<T>(
  operation: (state: StoreState) => T | Promise<T>,
  shouldWrite = false,
): Promise<T> {
  return enqueue(async () => {
    if (shouldWrite && areDatabaseWritesPaused()) {
      throw new DatabaseWritesPausedError();
    }

    const { state, isNew } = await readState();
    if (shouldWrite && areDatabaseWritesPaused()) {
      throw new DatabaseWritesPausedError();
    }

    const result = await operation(state);
    if (isNew || shouldWrite) {
      if (areDatabaseWritesPaused()) {
        if (shouldWrite) {
          throw new DatabaseWritesPausedError();
        }
      } else {
        await writeState(state);
      }
    }
    return result;
  });
}

function isMutualMatch(state: StoreState, profileId: string): boolean {
  return (
    seedInboundLikes.includes(profileId) &&
    state.swipes.some((swipe) => swipe.profileId === profileId && swipe.action === "like")
  );
}

export function getFeed(): Promise<Profile[]> {
  return withState((state) => {
    const swipedIds = new Set(state.swipes.map((swipe) => swipe.profileId));
    return seedProfiles.filter((profile) => !swipedIds.has(profile.id));
  });
}

export function getMatches(): Promise<Profile[]> {
  return withState((state) => {
    const matchedIds = new Set(
      state.swipes
        .filter((swipe) => swipe.action === "like" && isMutualMatch(state, swipe.profileId))
        .map((swipe) => swipe.profileId),
    );
    return seedProfiles.filter((profile) => matchedIds.has(profile.id));
  });
}

export async function submitSwipe(
  profileId: string,
  action: SwipeAction,
): Promise<SwipeResult | null> {
  if (areDatabaseWritesPaused()) {
    throw new DatabaseWritesPausedError();
  }

  return withState(
    (state) => {
      const profile = profilesById.get(profileId);
      if (!profile) {
        return null;
      }

      const existingSwipe = state.swipes.find((swipe) => swipe.profileId === profileId);
      if (existingSwipe && existingSwipe.action !== action) {
        throw new Error("PROFILE_ALREADY_SWIPED");
      }

      if (!existingSwipe) {
        state.swipes.push({
          profileId,
          action,
          swipedAt: new Date().toISOString(),
        });
      }

      const matched =
        !existingSwipe && action === "like" && isMutualMatch(state, profileId);
      return matched ? { action, matched, profile } : { action, matched };
    },
    true,
  );
}
