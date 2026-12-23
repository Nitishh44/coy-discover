import { randomBytes, randomUUID } from "node:crypto";
import { Prisma, SwipeType } from "@/generated/prisma/client";
import type { Profile, Swipe, SwipeAction } from "@/lib/types";
import { prisma } from "@/lib/prisma";
import { seedInboundLikes } from "@/lib/seed-profiles";
import { canonicalizeActorPair, hashDemoToken } from "./identity";
import { DiscoveryServiceError } from "./errors";
import { seedDemoProfiles } from "./seed-service";
import { assertDatabaseWritesEnabled } from "./write-pause";

const profileSelect = {
  id: true,
  name: true,
  age: true,
  photo: true,
  bio: true,
  location: true,
  interests: true,
} satisfies Prisma.ProfileSelect;

type ProfileRecord = Prisma.ProfileGetPayload<{ select: typeof profileSelect }>;
type DiscoveryDatabase = Prisma.TransactionClient;

export type DemoSessionIdentity = {
  id: string;
  actorId: string;
  expiresAt: Date;
  token: string;
};

export type DemoSessionLookup = Omit<DemoSessionIdentity, "token">;

export type SwipeResult = {
  action: SwipeAction;
  matched: boolean;
  profile?: Profile;
};

function toProfileDto(profile: ProfileRecord): Profile {
  return {
    id: profile.id,
    name: profile.name,
    age: profile.age,
    photo: profile.photo,
    bio: profile.bio,
    location: profile.location,
    interests: profile.interests,
  };
}

async function assertActiveActor(
  database: DiscoveryDatabase,
  actorId: string,
  now: Date,
): Promise<void> {
  const actor = await database.discoveryActor.findUnique({
    where: { id: actorId },
    select: {
      id: true,
      kind: true,
      demoSession: { select: { expiresAt: true } },
    },
  });

  if (!actor) {
    throw new DiscoveryServiceError("ACTOR_NOT_FOUND", "Discovery actor was not found.");
  }

  if (
    actor.kind === "DEMO_SESSION" &&
    (!actor.demoSession || actor.demoSession.expiresAt <= now)
  ) {
    throw new DiscoveryServiceError(
      "DEMO_SESSION_EXPIRED",
      "Demo session is missing or has expired.",
    );
  }
}

async function findMatchForActors(
  database: DiscoveryDatabase,
  actorA: string,
  actorB: string,
) {
  const [actorOneId, actorTwoId] = canonicalizeActorPair(actorA, actorB);
  return database.match.findFirst({
    where: {
      OR: [
        { actorOneId, actorTwoId },
        { actorOneId: actorTwoId, actorTwoId: actorOneId },
      ],
    },
  });
}

function toSwipeAction(type: SwipeType): SwipeAction {
  return type === SwipeType.LIKE ? "like" : "pass";
}

function isRetryableTransactionError(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    (error.code === "P2034" || error.code === "P2002")
  );
}

function isKnownPrismaError(
  error: unknown,
  code: string,
): error is Prisma.PrismaClientKnownRequestError {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === code;
}

export async function getProfile(profileId: string): Promise<Profile | null> {
  const profile = await prisma.profile.findUnique({
    where: { id: profileId },
    select: profileSelect,
  });
  return profile ? toProfileDto(profile) : null;
}

export async function getProfileActorForUser(
  userId: string,
): Promise<{ actorId: string; profileId: string } | null> {
  const actor = await prisma.discoveryActor.findFirst({
    where: {
      kind: "PROFILE",
      profile: { is: { userId } },
    },
    select: { id: true, profileId: true },
  });

  return actor?.profileId ? { actorId: actor.id, profileId: actor.profileId } : null;
}

export async function getDiscoveryFeed(
  actorId: string,
  take = 30,
): Promise<Profile[]> {
  if (!Number.isInteger(take) || take < 1 || take > 100) {
    throw new DiscoveryServiceError(
      "INVALID_FEED_LIMIT",
      "Feed limit must be an integer between 1 and 100.",
    );
  }

  await assertActiveActor(prisma, actorId, new Date());
  const profiles = await prisma.profile.findMany({
    where: {
      discoveryActor: {
        is: {
          id: { not: actorId },
          swipesReceived: { none: { swiperActorId: actorId } },
        },
      },
    },
    select: profileSelect,
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    take,
  });

  return profiles.map(toProfileDto);
}

export async function getOutgoingSwipes(actorId: string): Promise<Swipe[]> {
  await assertActiveActor(prisma, actorId, new Date());
  const swipes = await prisma.swipe.findMany({
    where: { swiperActorId: actorId },
    include: { swiped: { select: { profile: { select: profileSelect } } } },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });

  return swipes.flatMap((swipe) =>
    swipe.swiped.profile
      ? [
          {
            profileId: swipe.swiped.profile.id,
            action: toSwipeAction(swipe.type),
            swipedAt: swipe.createdAt.toISOString(),
          },
        ]
      : [],
  );
}

export async function getIncomingLikes(actorId: string): Promise<Profile[]> {
  await assertActiveActor(prisma, actorId, new Date());
  const swipes = await prisma.swipe.findMany({
    where: { swipedActorId: actorId, type: SwipeType.LIKE },
    include: { swiper: { select: { profile: { select: profileSelect } } } },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });

  return swipes.flatMap((swipe) =>
    swipe.swiper.profile ? [toProfileDto(swipe.swiper.profile)] : [],
  );
}

export async function getMatches(actorId: string): Promise<Profile[]> {
  await assertActiveActor(prisma, actorId, new Date());
  const matches = await prisma.match.findMany({
    where: { OR: [{ actorOneId: actorId }, { actorTwoId: actorId }] },
    include: {
      actorOne: { select: { profile: { select: profileSelect } } },
      actorTwo: { select: { profile: { select: profileSelect } } },
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
  });

  return matches.flatMap((match) => {
    const otherActor = match.actorOneId === actorId ? match.actorTwo : match.actorOne;
    return otherActor.profile ? [toProfileDto(otherActor.profile)] : [];
  });
}

export async function submitSwipe(
  actorId: string,
  profileId: string,
  action: SwipeAction,
  options?: { skipActorCheck?: boolean },
): Promise<SwipeResult> {
  assertDatabaseWritesEnabled();

  if (action !== "like" && action !== "pass") {
    throw new DiscoveryServiceError(
      "INVALID_SWIPE_ACTION",
      "Swipe action must be 'like' or 'pass'.",
    );
  }

  const type = action === "like" ? SwipeType.LIKE : SwipeType.PASS;
  const maxAttempts = 3;

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    try {
      return await prisma.$transaction(
        async (transaction) => {
          const now = new Date();
          if (!options?.skipActorCheck) {
            await assertActiveActor(transaction, actorId, now);
          }

          const target = await transaction.profile.findUnique({
            where: { id: profileId },
            select: { ...profileSelect, discoveryActor: { select: { id: true } } },
          });
          if (!target?.discoveryActor) {
            throw new DiscoveryServiceError(
              "PROFILE_NOT_DISCOVERABLE",
              "Profile does not have a discovery identity.",
            );
          }
          if (target.discoveryActor.id === actorId) {
            throw new DiscoveryServiceError("SELF_SWIPE", "An actor cannot swipe on itself.");
          }

          await transaction.swipe.create({
            data: {
              id: randomUUID(),
              swiperActorId: actorId,
              swipedActorId: target.discoveryActor.id,
              type,
              createdAt: now,
            },
          });

          if (type !== SwipeType.LIKE) {
            return { action, matched: false };
          }

          const reverseSwipe = await transaction.swipe.findUnique({
            where: {
              swiperActorId_swipedActorId: {
                swiperActorId: target.discoveryActor.id,
                swipedActorId: actorId,
              },
            },
          });
          if (!reverseSwipe || reverseSwipe.type !== SwipeType.LIKE) {
            return { action, matched: false };
          }

          const existingMatch = await findMatchForActors(
            transaction,
            actorId,
            target.discoveryActor.id,
          );

          if (!existingMatch) {
            const [actorOneId, actorTwoId] = canonicalizeActorPair(
              actorId,
              target.discoveryActor.id,
            );
            await transaction.match.create({
              data: {
                id: randomUUID(),
                actorOneId,
                actorTwoId,
                createdAt: now,
              },
            });
          }

          return { action, matched: true, profile: toProfileDto(target) };
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
    } catch (error) {
      if (isKnownPrismaError(error, "P2002")) {
        const target = await prisma.profile.findUnique({
          where: { id: profileId },
          select: { ...profileSelect, discoveryActor: { select: { id: true } } },
        });
        if (target?.discoveryActor) {
          const existingSwipe = await prisma.swipe.findUnique({
            where: {
              swiperActorId_swipedActorId: {
                swiperActorId: actorId,
                swipedActorId: target.discoveryActor.id,
              },
            },
          });
          if (existingSwipe) {
            if (existingSwipe.type !== type) {
              throw new DiscoveryServiceError(
                "PROFILE_ALREADY_SWIPED",
                "This profile has already been swiped on.",
              );
            }
            if (
              type === SwipeType.LIKE &&
              (await findMatchForActors(prisma, actorId, target.discoveryActor.id))
            ) {
              return { action, matched: true, profile: toProfileDto(target) };
            }
            return { action, matched: false };
          }
        }
      }

      if (isRetryableTransactionError(error) && attempt < maxAttempts - 1) {
        continue;
      }

      throw error;
    }
  }

  throw new Error("Swipe transaction retry limit exceeded.");
}

export async function createDemoSession(expiresAt: Date): Promise<DemoSessionIdentity> {
  assertDatabaseWritesEnabled();

  if (!Number.isFinite(expiresAt.getTime()) || expiresAt <= new Date()) {
    throw new DiscoveryServiceError(
      "INVALID_DEMO_SESSION",
      "Demo session expiry must be a future date.",
    );
  }

  await seedDemoProfiles();

  const token = randomBytes(32).toString("base64url");
  const tokenHash = hashDemoToken(token);
  const id = randomUUID();
  const actorId = randomUUID();

  await prisma.$transaction(async (transaction) => {
    await transaction.demoSession.create({
      data: {
        id,
        tokenHash,
        expiresAt,
        discoveryActor: {
          create: {
            id: actorId,
            kind: "DEMO_SESSION",
          },
        },
      },
    });

    const profileActors = await transaction.discoveryActor.findMany({
      where: {
        kind: "PROFILE",
        profileId: { in: seedInboundLikes },
      },
      select: { id: true, profileId: true },
    });
    const actorByProfileId = new Map(
      profileActors.flatMap((actor) =>
        actor.profileId ? [[actor.profileId, actor.id] as const] : [],
      ),
    );
    if (actorByProfileId.size !== seedInboundLikes.length) {
      throw new DiscoveryServiceError(
        "PROFILE_NOT_DISCOVERABLE",
        "Demo likes could not be initialized because a seeded profile actor is missing.",
      );
    }

    const swipes: Prisma.SwipeCreateManyInput[] = seedInboundLikes.map((inboundProfileId) => {
      const swiperActorId = actorByProfileId.get(inboundProfileId);
      if (!swiperActorId) {
        throw new DiscoveryServiceError(
          "PROFILE_NOT_DISCOVERABLE",
          "A seeded profile actor is missing.",
        );
      }
      return {
        id: randomUUID(),
        swiperActorId,
        swipedActorId: actorId,
        type: SwipeType.LIKE,
        createdAt: new Date(),
      };
    });
    const julesActorId = actorByProfileId.get("p-08");
    if (!julesActorId) {
      throw new DiscoveryServiceError(
        "PROFILE_NOT_DISCOVERABLE",
        "The initial demo match profile actor is missing.",
      );
    }
    swipes.push({
      id: randomUUID(),
      swiperActorId: actorId,
      swipedActorId: julesActorId,
      type: SwipeType.LIKE,
      createdAt: new Date(),
    });

    await transaction.swipe.createMany({ data: swipes });

    const [actorOneId, actorTwoId] = canonicalizeActorPair(actorId, julesActorId);
    await transaction.match.create({
      data: {
        id: randomUUID(),
        actorOneId,
        actorTwoId,
      },
    });
  });

  return { id, actorId, expiresAt, token };
}

export async function findDemoSession(token: string): Promise<DemoSessionLookup | null> {
  if (token.length < 32 || token.length > 256) {
    return null;
  }

  const tokenHash = hashDemoToken(token);
  const session = await prisma.demoSession.findUnique({
    where: { tokenHash },
    select: {
      id: true,
      expiresAt: true,
      discoveryActor: { select: { id: true } },
    },
  });
  if (!session || session.expiresAt <= new Date() || !session.discoveryActor) {
    return null;
  }

  return { id: session.id, actorId: session.discoveryActor.id, expiresAt: session.expiresAt };
}
