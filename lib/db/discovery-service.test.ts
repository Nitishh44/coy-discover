import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const database = vi.hoisted(() => ({
  $transaction: vi.fn(),
  discoveryActor: { findUnique: vi.fn() },
  profile: { findUnique: vi.fn() },
  swipe: { findUnique: vi.fn(), create: vi.fn() },
  match: { findFirst: vi.fn(), create: vi.fn() },
  demoSession: { findUnique: vi.fn() },
}));

vi.mock("@/lib/prisma", () => ({ prisma: database }));

import { Prisma, SwipeType } from "@/generated/prisma/client";
import { DatabaseWritesPausedError } from "./write-pause";
import {
  createDemoSession,
  findDemoSession,
  getDiscoveryFeed,
  submitSwipe,
} from "./discovery-service";

type TestSwipe = {
  id: string;
  swiperActorId: string;
  swipedActorId: string;
  type: SwipeType;
  createdAt: Date;
};

type TestMatch = {
  id: string;
  actorOneId: string;
  actorTwoId: string;
  createdAt: Date;
};

const profileA = {
  id: "p-a",
  name: "A",
  age: 25,
  photo: "",
  bio: "",
  location: "",
  interests: [],
  discoveryActor: { id: "actor-a" },
};

const profileB = {
  id: "p-b",
  name: "B",
  age: 26,
  photo: "",
  bio: "",
  location: "",
  interests: [],
  discoveryActor: { id: "actor-b" },
};

describe("database discovery services", () => {
  let swipes: TestSwipe[];
  let matches: TestMatch[];

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  beforeEach(() => {
    swipes = [];
    matches = [];
    vi.clearAllMocks();
    vi.stubEnv("DATABASE_WRITES_PAUSED", "0");

    let transactionTail = Promise.resolve();
    database.$transaction.mockImplementation(async (work) => {
      const previous = transactionTail;
      let release: () => void = () => undefined;
      transactionTail = new Promise<void>((resolve) => {
        release = resolve;
      });

      await previous;
      try {
        return await work(database);
      } finally {
        release();
      }
    });

    database.discoveryActor.findUnique.mockImplementation(async ({ where }) => ({
      id: where.id,
      kind: where.id === "expired-demo" ? "DEMO_SESSION" : "PROFILE",
      demoSession:
        where.id === "expired-demo" ? { expiresAt: new Date("2000-01-01T00:00:00.000Z") } : null,
    }));

    database.profile.findUnique.mockImplementation(async ({ where }) => {
      if (where.id === profileA.id) return profileA;
      if (where.id === profileB.id) return profileB;
      return null;
    });

    database.swipe.findUnique.mockImplementation(async ({ where }) => {
      const pair = where.swiperActorId_swipedActorId;
      return (
        swipes.find(
          (swipe) =>
            swipe.swiperActorId === pair.swiperActorId &&
            swipe.swipedActorId === pair.swipedActorId,
        ) ?? null
      );
    });

    database.swipe.create.mockImplementation(async ({ data }) => {
      const duplicate = swipes.some(
        (swipe) =>
          swipe.swiperActorId === data.swiperActorId &&
          swipe.swipedActorId === data.swipedActorId,
      );
      if (duplicate) {
        throw new Prisma.PrismaClientKnownRequestError(
          "Unique constraint failed on the fields: (swiperActorId, swipedActorId)",
          { code: "P2002", clientVersion: "test" },
        );
      }
      swipes.push(data);
      return data;
    });

    database.match.findFirst.mockImplementation(async ({ where }) => {
      return (
        matches.find((match) =>
          where.OR.some(
            (pair: { actorOneId: string; actorTwoId: string }) =>
              match.actorOneId === pair.actorOneId &&
              match.actorTwoId === pair.actorTwoId,
          ),
        ) ?? null
      );
    });

    database.match.create.mockImplementation(async ({ data }) => {
      matches.push(data);
      return data;
    });

    database.demoSession.findUnique.mockResolvedValue(null);
  });

  it("rejects swipe writes before opening a transaction while paused", async () => {
    vi.stubEnv("DATABASE_WRITES_PAUSED", "1");

    await expect(submitSwipe("actor-a", profileB.id, "like")).rejects.toBeInstanceOf(
      DatabaseWritesPausedError,
    );

    expect(database.$transaction).not.toHaveBeenCalled();
    expect(database.discoveryActor.findUnique).not.toHaveBeenCalled();
  });

  it("rejects demo-session writes before seeding or opening a transaction while paused", async () => {
    vi.stubEnv("DATABASE_WRITES_PAUSED", "1");

    await expect(
      createDemoSession(new Date(Date.now() + 60_000)),
    ).rejects.toBeInstanceOf(DatabaseWritesPausedError);

    expect(database.$transaction).not.toHaveBeenCalled();
  });

  it("returns an existing match for a repeated identical like", async () => {
    swipes.push(
      {
        id: "swipe-a-b",
        swiperActorId: "actor-a",
        swipedActorId: "actor-b",
        type: SwipeType.LIKE,
        createdAt: new Date(),
      },
      {
        id: "swipe-b-a",
        swiperActorId: "actor-b",
        swipedActorId: "actor-a",
        type: SwipeType.LIKE,
        createdAt: new Date(),
      },
    );
    matches.push({
      id: "match-1",
      actorOneId: "actor-b",
      actorTwoId: "actor-a",
      createdAt: new Date(),
    });

    const result = await submitSwipe("actor-a", profileB.id, "like");

    expect(result).toMatchObject({ action: "like", matched: true, profile: { id: "p-b" } });
    expect(database.swipe.create).toHaveBeenCalledOnce();
    expect(swipes).toHaveLength(2);
    expect(database.match.create).not.toHaveBeenCalled();
  });

  it("does not create another match when the stored pair is reversed", async () => {
    swipes.push({
      id: "swipe-b-a",
      swiperActorId: "actor-b",
      swipedActorId: "actor-a",
      type: SwipeType.LIKE,
      createdAt: new Date(),
    });
    matches.push({
      id: "match-1",
      actorOneId: "actor-b",
      actorTwoId: "actor-a",
      createdAt: new Date(),
    });

    const result = await submitSwipe("actor-a", profileB.id, "like");

    expect(result.matched).toBe(true);
    expect(database.match.create).not.toHaveBeenCalled();
    expect(matches).toHaveLength(1);
  });

  it("rejects an expired demo actor", async () => {
    await expect(getDiscoveryFeed("expired-demo")).rejects.toMatchObject({
      code: "DEMO_SESSION_EXPIRED",
    });
  });

  it("rejects a token whose stored demo session has expired", async () => {
    database.demoSession.findUnique.mockResolvedValue({
      id: "session-expired",
      expiresAt: new Date("2000-01-01T00:00:00.000Z"),
      discoveryActor: { id: "expired-demo" },
    });

    await expect(findDemoSession("a".repeat(43))).resolves.toBeNull();
  });

  it("rejects invalid and unknown session tokens", async () => {
    await expect(findDemoSession("short")).resolves.toBeNull();
    expect(database.demoSession.findUnique).not.toHaveBeenCalled();

    await expect(findDemoSession("a".repeat(43))).resolves.toBeNull();
    expect(database.demoSession.findUnique).toHaveBeenCalledOnce();
  });

  it("creates only one match for concurrent opposite-direction likes", async () => {
    const results = await Promise.all([
      submitSwipe("actor-a", profileB.id, "like"),
      submitSwipe("actor-b", profileA.id, "like"),
    ]);

    expect(results.some((result) => result.matched)).toBe(true);
    expect(swipes).toHaveLength(2);
    expect(matches).toHaveLength(1);
    expect(database.match.create).toHaveBeenCalledOnce();
  });
});
