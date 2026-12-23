import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { seedProfiles } from "@/lib/seed-profiles";
import { DiscoveryServiceError } from "./errors";
import { assertDatabaseWritesEnabled } from "./write-pause";

export type SeedDemoProfilesResult = {
  profilesCreated: number;
  actorsCreated: number;
};

export async function seedDemoProfiles(): Promise<SeedDemoProfilesResult> {
  assertDatabaseWritesEnabled();

  const profileIds = seedProfiles.map(({ id }) => id);
  const now = new Date();

  return prisma.$transaction(async (transaction) => {
    const existingProfiles = await transaction.profile.findMany({
      where: { id: { in: profileIds } },
      select: { id: true, userId: true },
    });

    if (existingProfiles.some((profile) => profile.userId !== null)) {
      throw new DiscoveryServiceError(
        "PROFILE_NOT_DISCOVERABLE",
        "A demo seed profile ID is already owned by a registered user.",
      );
    }

    const existingProfileIds = new Set(existingProfiles.map(({ id }) => id));
    const newProfiles: Prisma.ProfileCreateManyInput[] = seedProfiles
      .filter(({ id }) => !existingProfileIds.has(id))
      .map((profile) => ({
        id: profile.id,
        userId: null,
        name: profile.name,
        age: profile.age,
        photo: profile.photo,
        bio: profile.bio,
        location: profile.location,
        interests: profile.interests,
        createdAt: now,
        updatedAt: now,
      }));

    const profilesCreated = newProfiles.length
      ? (await transaction.profile.createMany({ data: newProfiles, skipDuplicates: true })).count
      : 0;

    const existingActors = await transaction.discoveryActor.findMany({
      where: { profileId: { in: profileIds } },
      select: { profileId: true, kind: true },
    });

    if (existingActors.some((actor) => actor.kind !== "PROFILE")) {
      throw new DiscoveryServiceError(
        "PROFILE_NOT_DISCOVERABLE",
        "A demo seed profile is associated with a non-profile discovery actor.",
      );
    }

    const actorProfileIds = new Set(
      existingActors.flatMap((actor) => (actor.profileId ? [actor.profileId] : [])),
    );
    const missingActors: Prisma.DiscoveryActorCreateManyInput[] = profileIds
      .filter((profileId) => !actorProfileIds.has(profileId))
      .map((profileId) => ({
        id: `profile:${profileId}`,
        kind: "PROFILE",
        profileId,
      }));

    const actorsCreated = missingActors.length
      ? (
          await transaction.discoveryActor.createMany({
            data: missingActors,
            skipDuplicates: true,
          })
        ).count
      : 0;

    const persistedActors = await transaction.discoveryActor.findMany({
      where: { profileId: { in: profileIds } },
      select: { profileId: true, kind: true },
    });
    const persistedProfiles = await transaction.profile.findMany({
      where: { id: { in: profileIds } },
      select: { id: true, userId: true },
    });

    if (
      persistedActors.length !== profileIds.length ||
      persistedActors.some((actor) => actor.kind !== "PROFILE") ||
      persistedProfiles.length !== profileIds.length ||
      persistedProfiles.some((profile) => profile.userId !== null)
    ) {
      throw new DiscoveryServiceError(
        "PROFILE_NOT_DISCOVERABLE",
        "Demo seed profiles and their discovery actors could not be verified.",
      );
    }

    return { profilesCreated, actorsCreated };
  });
}
