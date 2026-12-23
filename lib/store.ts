import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { seedInboundLikes, seedProfiles } from "./seed-profiles";
import type { Profile, Swipe, SwipeAction } from "./types";

type StoreState = {
  version: 1;
  sessions: Record<string, Swipe[]>;
};

type StoreRuntime = {
  queue: Promise<void>;
};

type SwipeResult = {
  action: SwipeAction;
  matched: boolean;
  profile?: Profile;
};

export type JsonSessionStore = {
  getFeed(actorId: string): Promise<Profile[]>;
  getMatches(actorId: string): Promise<Profile[]>;
  submitSwipe(
    actorId: string,
    profileId: string,
    action: SwipeAction,
  ): Promise<SwipeResult | null>;
};

const runtimeGlobal = globalThis as typeof globalThis & {
  __coyDiscoverStore?: StoreRuntime;
};

const runtime = runtimeGlobal.__coyDiscoverStore ?? {
  queue: Promise.resolve(),
};

runtimeGlobal.__coyDiscoverStore = runtime;

const profilesById = new Map(seedProfiles.map((profile) => [profile.id, profile]));

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isSwipe(value: unknown): value is Swipe {
  if (!isRecord(value)) {
    return false;
  }

  return (
    typeof value.profileId === "string" &&
    value.profileId.length > 0 &&
    (value.action === "like" || value.action === "pass") &&
    typeof value.swipedAt === "string" &&
    !Number.isNaN(Date.parse(value.swipedAt))
  );
}

function isSwipeList(value: unknown): value is Swipe[] {
  if (!Array.isArray(value)) {
    return false;
  }

  const profileIds = new Set<string>();
  return value.every((swipe: unknown) => {
    if (!isSwipe(swipe) || profileIds.has(swipe.profileId)) {
      return false;
    }

    profileIds.add(swipe.profileId);
    return true;
  });
}

function isStoreState(value: unknown): value is StoreState {
  if (
    !isRecord(value) ||
    value.version !== 1 ||
    !isRecord(value.sessions)
  ) {
    return false;
  }

  return Object.values(value.sessions).every(isSwipeList);
}

function getSessionKey(actorId: string): string {
  if (typeof actorId !== "string" || actorId.length === 0) {
    throw new Error("A validated session actor is required.");
  }

  return createHash("sha256").update(actorId).digest("hex");
}

async function writeState(stateFilePath: string, state: StoreState): Promise<void> {
  await mkdir(path.dirname(stateFilePath), { recursive: true });

  const temporaryPath = `${stateFilePath}.${process.pid}.${randomUUID()}.tmp`;
  try {
    await writeFile(temporaryPath, JSON.stringify(state, null, 2), {
      encoding: "utf8",
      flag: "wx",
    });
    await rename(temporaryPath, stateFilePath);
  } catch (error) {
    try {
      await unlink(temporaryPath);
    } catch (cleanupError) {
      if (
        !cleanupError ||
        typeof cleanupError !== "object" ||
        !("code" in cleanupError) ||
        cleanupError.code !== "ENOENT"
      ) {
        console.error("Unable to remove temporary Coy state file", cleanupError);
      }
    }
    throw error;
  }
}

async function readState(
  stateFilePath: string,
): Promise<{ state: StoreState; isNew: boolean }> {
  await mkdir(path.dirname(stateFilePath), { recursive: true });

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
      return { state: { version: 1, sessions: {} }, isNew: true };
    }
    throw error;
  }
}

function enqueue<T>(runtimeState: StoreRuntime, operation: () => Promise<T>): Promise<T> {
  const result = runtimeState.queue.then(operation);
  runtimeState.queue = result.then(
    () => undefined,
    () => undefined,
  );
  return result;
}

function createStore(
  stateFilePath: string,
  runtimeState: StoreRuntime,
): JsonSessionStore {
  async function withSession<T>(
    actorId: string,
    operation: (swipes: Swipe[]) => T | Promise<T>,
    shouldWrite = false,
  ): Promise<T> {
    const sessionKey = getSessionKey(actorId);
    return enqueue(runtimeState, async () => {
      const { state, isNew } = await readState(stateFilePath);
      const hasSession = Object.prototype.hasOwnProperty.call(
        state.sessions,
        sessionKey,
      );
      const swipes = hasSession
        ? state.sessions[sessionKey]
        : [
            {
              profileId: "p-08",
              action: "like" as const,
              swipedAt: new Date().toISOString(),
            },
          ];

      if (!hasSession) {
        state.sessions[sessionKey] = swipes;
      }

      const result = await operation(swipes);
      if (isNew || !hasSession || shouldWrite) {
        await writeState(stateFilePath, state);
      }
      return result;
    });
  }

  return {
    getFeed(actorId) {
      return withSession(actorId, (swipes) => {
        const swipedIds = new Set(swipes.map((swipe) => swipe.profileId));
        return seedProfiles.filter((profile) => !swipedIds.has(profile.id));
      });
    },

    getMatches(actorId) {
      return withSession(actorId, (swipes) => {
        const matchedIds = new Set(
          swipes
            .filter(
              (swipe) =>
                swipe.action === "like" &&
                seedInboundLikes.includes(swipe.profileId),
            )
            .map((swipe) => swipe.profileId),
        );
        return seedProfiles.filter((profile) => matchedIds.has(profile.id));
      });
    },

    submitSwipe(actorId, profileId, action) {
      return withSession(
        actorId,
        (swipes) => {
          const profile = profilesById.get(profileId);
          if (!profile) {
            return null;
          }

          const existingSwipe = swipes.find((swipe) => swipe.profileId === profileId);
          if (existingSwipe && existingSwipe.action !== action) {
            throw new Error("PROFILE_ALREADY_SWIPED");
          }

          if (!existingSwipe) {
            swipes.push({
              profileId,
              action,
              swipedAt: new Date().toISOString(),
            });
          }

          const matched =
            !existingSwipe &&
            action === "like" &&
            seedInboundLikes.includes(profileId);
          return matched ? { action, matched, profile } : { action, matched };
        },
        true,
      );
    },
  };
}

export function createJsonSessionStore(stateFilePath: string): JsonSessionStore {
  return createStore(stateFilePath, { queue: Promise.resolve() });
}

const store = createStore(
  path.join(process.cwd(), ".data", "coy-session-state.json"),
  runtime,
);

export function getFeed(actorId: string): Promise<Profile[]> {
  return store.getFeed(actorId);
}

export function getMatches(actorId: string): Promise<Profile[]> {
  return store.getMatches(actorId);
}

export function submitSwipe(
  actorId: string,
  profileId: string,
  action: SwipeAction,
): Promise<SwipeResult | null> {
  return store.submitSwipe(actorId, profileId, action);
}
