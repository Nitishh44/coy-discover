import assert from "node:assert/strict";
import { access, mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";

const originalWorkingDirectory = process.cwd();

test("pauses writes while keeping reads available, then resumes normal persistence", async () => {
  const originalPauseSetting = process.env.DATABASE_WRITES_PAUSED;
  const temporaryDirectory = await mkdtemp(path.join(os.tmpdir(), "coy-write-pause-"));
  const stateFilePath = path.join(temporaryDirectory, ".data", "coy-state.json");

  try {
    process.chdir(temporaryDirectory);
    process.env.DATABASE_WRITES_PAUSED = "1";

    const [{ GET: getFeed }, { GET: getMatches }, { POST: postSwipe }, store] =
      await Promise.all([
        import("../app/api/feed/route"),
        import("../app/api/matches/route"),
        import("../app/api/swipe/route"),
        import("../lib/store"),
      ]);

    const feedResponse = await getFeed();
    const matchesResponse = await getMatches();
    assert.equal(feedResponse.status, 200);
    assert.equal(matchesResponse.status, 200);
    assert.ok(Array.isArray(await feedResponse.json()));
    assert.ok(Array.isArray(await matchesResponse.json()));

    const pausedSwipeResponse = await postSwipe(
      new Request("http://localhost/api/swipe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ profileId: "p-01", action: "like" }),
      }),
    );
    assert.equal(pausedSwipeResponse.status, 503);
    assert.equal(pausedSwipeResponse.headers.get("Cache-Control"), "no-store");
    assert.equal(pausedSwipeResponse.headers.get("Retry-After"), "60");

    await assert.rejects(store.submitSwipe("p-01", "like"), {
      name: "DatabaseWritesPausedError",
    });
    await assert.rejects(access(stateFilePath), { code: "ENOENT" });

    process.env.DATABASE_WRITES_PAUSED = "true";
    const normalFeedResponse = await getFeed();
    assert.equal(normalFeedResponse.status, 200);
    const [profile] = (await normalFeedResponse.json()) as Array<{ id: string }>;
    assert.ok(profile);

    const normalSwipeResponse = await postSwipe(
      new Request("http://localhost/api/swipe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ profileId: profile.id, action: "like" }),
      }),
    );
    assert.equal(normalSwipeResponse.status, 200);

    const persistedState = JSON.parse(await readFile(stateFilePath, "utf8")) as {
      swipes: Array<{ profileId: string; action: string }>;
    };
    assert.ok(
      persistedState.swipes.some(
        (swipe) => swipe.profileId === profile.id && swipe.action === "like",
      ),
    );
  } finally {
    process.chdir(originalWorkingDirectory);
    if (originalPauseSetting === undefined) {
      delete process.env.DATABASE_WRITES_PAUSED;
    } else {
      process.env.DATABASE_WRITES_PAUSED = originalPauseSetting;
    }
    await rm(temporaryDirectory, { recursive: true, force: true });
  }
});
