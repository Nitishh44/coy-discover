DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM "Match"
    WHERE "userOneId" = "userTwoId"
  ) THEN
    RAISE EXCEPTION 'Cannot add match constraints while self-matches exist.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM "Match"
    GROUP BY LEAST("userOneId", "userTwoId"), GREATEST("userOneId", "userTwoId")
    HAVING COUNT(*) > 1
  ) THEN
    RAISE EXCEPTION 'Cannot add match constraints while duplicate unordered matches exist.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM "Swipe"
    WHERE "swiperId" = "swipedId"
  ) THEN
    RAISE EXCEPTION 'Cannot add swipe constraints while self-swipes exist.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM "Swipe" AS swipe
    LEFT JOIN "User" AS target ON target."id" = swipe."swipedId"
    WHERE target."id" IS NULL
  ) THEN
    RAISE EXCEPTION 'Cannot add swipe target relation while orphaned swipes exist.';
  END IF;
END
$$;

UPDATE "Profile" SET "imageUrl" = '' WHERE "imageUrl" IS NULL;
UPDATE "Profile" SET "bio" = '' WHERE "bio" IS NULL;
UPDATE "Profile" SET "location" = '' WHERE "location" IS NULL;

ALTER TABLE "Profile"
  ALTER COLUMN "imageUrl" SET DEFAULT '',
  ALTER COLUMN "imageUrl" SET NOT NULL,
  ALTER COLUMN "bio" SET DEFAULT '',
  ALTER COLUMN "bio" SET NOT NULL,
  ALTER COLUMN "location" SET DEFAULT '',
  ALTER COLUMN "location" SET NOT NULL,
  ADD COLUMN "interests" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

ALTER TABLE "Swipe"
  ADD CONSTRAINT "Swipe_no_self_swipe_check"
  CHECK ("swiperId" <> "swipedId"),
  ADD CONSTRAINT "Swipe_swipedId_fkey"
  FOREIGN KEY ("swipedId") REFERENCES "User"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Match"
  ADD CONSTRAINT "Match_no_self_match_check"
  CHECK ("userOneId" <> "userTwoId");

CREATE UNIQUE INDEX "Match_canonical_pair_unique_idx"
  ON "Match" (
    LEAST("userOneId", "userTwoId"),
    GREATEST("userOneId", "userTwoId")
  );

CREATE INDEX "Swipe_swiperId_type_idx"
  ON "Swipe" ("swiperId", "type");

CREATE INDEX "Profile_interests_idx"
  ON "Profile" USING GIN ("interests");
