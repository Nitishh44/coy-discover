BEGIN;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM "Swipe" AS swipe
    LEFT JOIN "Profile" AS senderProfile
      ON senderProfile."userId" = swipe."swiperId"
    LEFT JOIN "Profile" AS targetProfile
      ON targetProfile."userId" = swipe."swipedId"
    WHERE senderProfile."id" IS NULL OR targetProfile."id" IS NULL
  ) THEN
    RAISE EXCEPTION
      'Cannot migrate swipes: every existing participant must have a profile.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM "Match" AS matched
    LEFT JOIN "Profile" AS firstProfile
      ON firstProfile."userId" = matched."userOneId"
    LEFT JOIN "Profile" AS secondProfile
      ON secondProfile."userId" = matched."userTwoId"
    WHERE firstProfile."id" IS NULL OR secondProfile."id" IS NULL
  ) THEN
    RAISE EXCEPTION
      'Cannot migrate matches: every existing participant must have a profile.';
  END IF;
END
$$;

CREATE TYPE "DiscoveryActorKind" AS ENUM ('PROFILE', 'DEMO_SESSION');

CREATE TABLE "DemoSession" (
  "id" TEXT NOT NULL,
  "tokenHash" TEXT NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "DemoSession_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "DiscoveryActor" (
  "id" TEXT NOT NULL,
  "kind" "DiscoveryActorKind" NOT NULL,
  "profileId" TEXT,
  "demoSessionId" TEXT,
  CONSTRAINT "DiscoveryActor_pkey" PRIMARY KEY ("id")
);

INSERT INTO "DiscoveryActor" ("id", "kind", "profileId")
SELECT 'profile:' || profile."id", 'PROFILE', profile."id"
FROM "Profile" AS profile;

ALTER TABLE "Swipe"
  ADD COLUMN "swiperActorId" TEXT,
  ADD COLUMN "swipedActorId" TEXT;

UPDATE "Swipe" AS swipe
SET
  "swiperActorId" = senderActor."id",
  "swipedActorId" = targetActor."id"
FROM "Profile" AS senderProfile,
     "Profile" AS targetProfile,
     "DiscoveryActor" AS senderActor,
     "DiscoveryActor" AS targetActor
WHERE senderProfile."userId" = swipe."swiperId"
  AND targetProfile."userId" = swipe."swipedId"
  AND senderActor."profileId" = senderProfile."id"
  AND targetActor."profileId" = targetProfile."id";

ALTER TABLE "Match"
  ADD COLUMN "actorOneId" TEXT,
  ADD COLUMN "actorTwoId" TEXT;

UPDATE "Match" AS matched
SET
  "actorOneId" = firstActor."id",
  "actorTwoId" = secondActor."id"
FROM "Profile" AS firstProfile,
     "Profile" AS secondProfile,
     "DiscoveryActor" AS firstActor,
     "DiscoveryActor" AS secondActor
WHERE firstProfile."userId" = matched."userOneId"
  AND secondProfile."userId" = matched."userTwoId"
  AND firstActor."profileId" = firstProfile."id"
  AND secondActor."profileId" = secondProfile."id";

ALTER TABLE "Swipe"
  DROP CONSTRAINT "Swipe_swiperId_fkey",
  DROP CONSTRAINT "Swipe_swipedId_fkey",
  DROP CONSTRAINT "Swipe_no_self_swipe_check";
DROP INDEX "Swipe_swiperId_swipedId_key";
DROP INDEX "Swipe_swipedId_type_idx";
DROP INDEX "Swipe_swiperId_type_idx";
ALTER TABLE "Swipe"
  DROP COLUMN "swiperId",
  DROP COLUMN "swipedId",
  ALTER COLUMN "swiperActorId" SET NOT NULL,
  ALTER COLUMN "swipedActorId" SET NOT NULL;

ALTER TABLE "Match"
  DROP CONSTRAINT "Match_userOneId_fkey",
  DROP CONSTRAINT "Match_userTwoId_fkey",
  DROP CONSTRAINT "Match_no_self_match_check";
DROP INDEX "Match_userOneId_userTwoId_key";
DROP INDEX "Match_userTwoId_idx";
DROP INDEX "Match_canonical_pair_unique_idx";
ALTER TABLE "Match"
  DROP COLUMN "userOneId",
  DROP COLUMN "userTwoId",
  ALTER COLUMN "actorOneId" SET NOT NULL,
  ALTER COLUMN "actorTwoId" SET NOT NULL;

ALTER TABLE "Profile"
  ALTER COLUMN "userId" DROP NOT NULL;

ALTER TABLE "DiscoveryActor"
  ADD CONSTRAINT "DiscoveryActor_identity_shape_check"
  CHECK (
    ("kind" = 'PROFILE' AND "profileId" IS NOT NULL AND "demoSessionId" IS NULL)
    OR
    ("kind" = 'DEMO_SESSION' AND "profileId" IS NULL AND "demoSessionId" IS NOT NULL)
  ),
  ADD CONSTRAINT "DiscoveryActor_profileId_fkey"
  FOREIGN KEY ("profileId") REFERENCES "Profile"("id")
  ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "DiscoveryActor_demoSessionId_fkey"
  FOREIGN KEY ("demoSessionId") REFERENCES "DemoSession"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Swipe"
  ADD CONSTRAINT "Swipe_no_self_swipe_check"
  CHECK ("swiperActorId" <> "swipedActorId"),
  ADD CONSTRAINT "Swipe_swiperActorId_fkey"
  FOREIGN KEY ("swiperActorId") REFERENCES "DiscoveryActor"("id")
  ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "Swipe_swipedActorId_fkey"
  FOREIGN KEY ("swipedActorId") REFERENCES "DiscoveryActor"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Match"
  ADD CONSTRAINT "Match_no_self_match_check"
  CHECK ("actorOneId" <> "actorTwoId"),
  ADD CONSTRAINT "Match_actorOneId_fkey"
  FOREIGN KEY ("actorOneId") REFERENCES "DiscoveryActor"("id")
  ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "Match_actorTwoId_fkey"
  FOREIGN KEY ("actorTwoId") REFERENCES "DiscoveryActor"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

CREATE UNIQUE INDEX "DemoSession_tokenHash_key" ON "DemoSession"("tokenHash");
CREATE INDEX "DemoSession_expiresAt_idx" ON "DemoSession"("expiresAt");
CREATE UNIQUE INDEX "DiscoveryActor_profileId_key" ON "DiscoveryActor"("profileId");
CREATE UNIQUE INDEX "DiscoveryActor_demoSessionId_key" ON "DiscoveryActor"("demoSessionId");
CREATE INDEX "DiscoveryActor_kind_idx" ON "DiscoveryActor"("kind");
CREATE UNIQUE INDEX "Swipe_swiperActorId_swipedActorId_key"
  ON "Swipe"("swiperActorId", "swipedActorId");
CREATE INDEX "Swipe_swiperActorId_type_idx"
  ON "Swipe"("swiperActorId", "type");
CREATE INDEX "Swipe_swipedActorId_type_idx"
  ON "Swipe"("swipedActorId", "type");
CREATE UNIQUE INDEX "Match_actorOneId_actorTwoId_key"
  ON "Match"("actorOneId", "actorTwoId");
CREATE INDEX "Match_actorTwoId_idx" ON "Match"("actorTwoId");
CREATE UNIQUE INDEX "Match_canonical_pair_unique_idx"
  ON "Match" (
    LEAST("actorOneId", "actorTwoId"),
    GREATEST("actorOneId", "actorTwoId")
  );

COMMIT;
