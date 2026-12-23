import { PrismaPg } from "@prisma/adapter-pg";
import {
  DiscoveryActorKind,
  PrismaClient,
  SwipeType,
} from "@/generated/prisma/client";
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import {
  assertWindowsLocalPostgresServiceListener,
  getSafeLocalTestDatabaseUrl,
} from "./test-database";
import { seedInboundLikes, seedProfiles } from "@/lib/seed-profiles";

const integrationPrisma = vi.hoisted(() => ({ client: null as unknown }));
vi.mock("@/lib/prisma", () => ({
  get prisma() {
    if (!integrationPrisma.client) {
      throw new Error("The isolated integration Prisma client is not initialized.");
    }
    return integrationPrisma.client;
  },
}));

const enabled = process.env.RUN_POSTGRES_INTEGRATION_TESTS === "1";
const testDatabaseUrl = enabled
  ? getSafeLocalTestDatabaseUrl(process.env.TEST_DATABASE_URL)
  : null;
const integrationDescribe = enabled ? describe : describe.skip;

integrationDescribe("local PostgreSQL integration", () => {
  let database: PrismaClient;
  let getDiscoveryFeed: typeof import("./discovery-service").getDiscoveryFeed;
  let getDatabaseMatches: typeof import("./discovery-service").getMatches;
  let createDemoSession: typeof import("./discovery-service").createDemoSession;
  let submitSwipe: typeof import("./discovery-service").submitSwipe;
  let seedDemoProfiles: typeof import("./seed-service").seedDemoProfiles;
  let fixtureProfileIds: string[] = [];
  let fixtureActorIds: string[] = [];

  beforeAll(async () => {
    if (!testDatabaseUrl) {
      return;
    }

    assertWindowsLocalPostgresServiceListener();
    database = new PrismaClient({
      adapter: new PrismaPg({ connectionString: testDatabaseUrl }),
    });
    integrationPrisma.client = database;
    await database.$queryRaw`SELECT 1`;

    const discoveryService = await import("./discovery-service");
    const seedService = await import("./seed-service");
    getDiscoveryFeed = discoveryService.getDiscoveryFeed;
    getDatabaseMatches = discoveryService.getMatches;
    createDemoSession = discoveryService.createDemoSession;
    submitSwipe = discoveryService.submitSwipe;
    seedDemoProfiles = seedService.seedDemoProfiles;
  });

  afterAll(async () => {
    if (database) {
      await database.$disconnect();
    }
  });

  afterEach(async () => {
    if (!database || (fixtureActorIds.length === 0 && fixtureProfileIds.length === 0)) {
      return;
    }

    await database.discoveryActor.deleteMany({ where: { id: { in: fixtureActorIds } } });
    await database.profile.deleteMany({ where: { id: { in: fixtureProfileIds } } });
    fixtureActorIds = [];
    fixtureProfileIds = [];
  });

  async function createProfileActor(name: string) {
    const profileId = `test-profile-${randomUUID()}`;
    const actorId = `test-actor-${randomUUID()}`;
    fixtureProfileIds.push(profileId);
    fixtureActorIds.push(actorId);
    await database.profile.create({
      data: {
        id: profileId,
        name,
        age: 30,
        photo: "",
        bio: "",
        location: "",
        interests: [],
      },
    });
    await database.discoveryActor.create({
      data: { id: actorId, kind: DiscoveryActorKind.PROFILE, profileId },
    });
    return { profileId, actorId };
  }

  describe("prepared local test database", () => {
    it("seeds all demo profiles and profile actors idempotently", async () => {
      await seedDemoProfiles();
      await seedDemoProfiles();

      const profileIds = seedProfiles.map(({ id }) => id);
      const [profiles, actors] = await Promise.all([
        database.profile.count({ where: { id: { in: profileIds } } }),
        database.discoveryActor.count({ where: { profileId: { in: profileIds } } }),
      ]);

      expect(profiles).toBe(seedProfiles.length);
      expect(actors).toBe(seedProfiles.length);
    });

    it("creates the seeded demo interactions with the intended direction", async () => {
      const session = await createDemoSession(new Date(Date.now() + 60_000));
      try {
        const inbound = await database.swipe.findMany({
          where: { swipedActorId: session.actorId, type: SwipeType.LIKE },
          select: { swiper: { select: { profile: { select: { id: true } } } } },
        });
        const outbound = await database.swipe.findUnique({
          where: {
            swiperActorId_swipedActorId: {
              swiperActorId: session.actorId,
              swipedActorId: "profile:p-08",
            },
          },
        });
        const match = await database.match.findFirst({
          where: {
            OR: [
              { actorOneId: session.actorId, actorTwoId: "profile:p-08" },
              { actorOneId: "profile:p-08", actorTwoId: session.actorId },
            ],
          },
        });

        expect(inbound.map((swipe) => swipe.swiper.profile?.id).sort()).toEqual(
          [...seedInboundLikes].sort(),
        );
        expect(outbound?.type).toBe(SwipeType.LIKE);
        expect(match).not.toBeNull();
      } finally {
        await database.demoSession.delete({ where: { id: session.id } });
      }
    });

    it("returns available database profiles and excludes the actor's own or swiped profiles", async () => {
      const actor = await createProfileActor("Feed actor");
      const target = await createProfileActor("Feed target");

      const initialFeed = await getDiscoveryFeed(actor.actorId, 100);
      expect(initialFeed.map((profile) => profile.id)).toContain(target.profileId);
      expect(initialFeed.map((profile) => profile.id)).not.toContain(actor.profileId);

      await submitSwipe(actor.actorId, target.profileId, "pass");
      const updatedFeed = await getDiscoveryFeed(actor.actorId, 100);
      expect(updatedFeed.map((profile) => profile.id)).not.toContain(target.profileId);
    });

    it("returns matches for both participating actors", async () => {
      const profileA = await createProfileActor("Match actor A");
      const profileB = await createProfileActor("Match actor B");

      await submitSwipe(profileA.actorId, profileB.profileId, "like");
      const result = await submitSwipe(profileB.actorId, profileA.profileId, "like");

      expect(result).toMatchObject({
        action: "like",
        matched: true,
        profile: { id: profileA.profileId },
      });
      expect((await getDatabaseMatches(profileA.actorId)).map((profile) => profile.id)).toContain(
        profileB.profileId,
      );
      expect((await getDatabaseMatches(profileB.actorId)).map((profile) => profile.id)).toContain(
        profileA.profileId,
      );
    });

    it("keeps repeated swipes idempotent and rejects a conflicting action", async () => {
      const profileA = await createProfileActor("Repeat actor A");
      const profileB = await createProfileActor("Repeat actor B");

      await expect(
        submitSwipe(profileA.actorId, profileB.profileId, "like"),
      ).resolves.toMatchObject({ action: "like", matched: false });
      await expect(
        submitSwipe(profileA.actorId, profileB.profileId, "like"),
      ).resolves.toMatchObject({ action: "like", matched: false });

      expect(
        await database.swipe.count({
          where: {
            swiperActorId: profileA.actorId,
            swipedActorId: profileB.actorId,
          },
        }),
      ).toBe(1);

      await expect(
        submitSwipe(profileA.actorId, profileB.profileId, "pass"),
      ).rejects.toMatchObject({ code: "PROFILE_ALREADY_SWIPED" });

      await expect(
        submitSwipe(profileB.actorId, profileA.profileId, "like"),
      ).resolves.toMatchObject({
        action: "like",
        matched: true,
        profile: { id: profileA.profileId },
      });
      await expect(
        submitSwipe(profileB.actorId, profileA.profileId, "like"),
      ).resolves.toMatchObject({
        action: "like",
        matched: true,
        profile: { id: profileA.profileId },
      });
      expect(
        await database.match.count({
          where: {
            OR: [
              { actorOneId: profileA.actorId, actorTwoId: profileB.actorId },
              { actorOneId: profileB.actorId, actorTwoId: profileA.actorId },
            ],
          },
        }),
      ).toBe(1);
    });

    it("creates only one match for concurrent opposite-direction likes", async () => {
      const profileA = await createProfileActor("Integration A");
      const profileB = await createProfileActor("Integration B");

      const results = await Promise.all([
        submitSwipe(profileA.actorId, profileB.profileId, "like"),
        submitSwipe(profileB.actorId, profileA.profileId, "like"),
      ]);
      const matches = await database.match.count({
        where: {
          OR: [
            { actorOneId: profileA.actorId, actorTwoId: profileB.actorId },
            { actorOneId: profileB.actorId, actorTwoId: profileA.actorId },
          ],
        },
      });

      expect(results.some((result) => result.matched)).toBe(true);
      expect(matches).toBe(1);
    });
  });
});
