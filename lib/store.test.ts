import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createJsonSessionStore } from "./store";

describe("session-scoped JSON discovery store", () => {
  let directory: string;
  let legacyFilePath: string;
  let stateFilePath: string;
  let legacyContents: string;
  let store: ReturnType<typeof createJsonSessionStore>;

  beforeEach(async () => {
    directory = await mkdtemp(path.join(os.tmpdir(), "coy-discover-store-"));
    legacyFilePath = path.join(directory, "coy-state.json");
    stateFilePath = path.join(directory, "coy-session-state.json");
    legacyContents = JSON.stringify({
      version: 1,
      swipes: [{ profileId: "p-03", action: "pass", swipedAt: "2026-01-01T00:00:00.000Z" }],
    });
    await writeFile(legacyFilePath, legacyContents, "utf8");
    store = createJsonSessionStore(stateFilePath);
  });

  afterEach(async () => {
    await rm(directory, { recursive: true, force: true });
  });

  it("keeps the profile catalog common while isolating visitor likes and passes", async () => {
    const [visitorAInitialFeed, visitorBInitialFeed] = await Promise.all([
      store.getFeed("visitor-a"),
      store.getFeed("visitor-b"),
    ]);

    expect(visitorAInitialFeed).toEqual(visitorBInitialFeed);
    expect(visitorAInitialFeed).toHaveLength(29);

    await store.submitSwipe("visitor-a", "p-02", "like");
    await store.submitSwipe("visitor-b", "p-01", "pass");

    const [visitorAFeed, visitorBFeed] = await Promise.all([
      store.getFeed("visitor-a"),
      store.getFeed("visitor-b"),
    ]);
    const visitorAIds = visitorAFeed.map((profile) => profile.id);
    const visitorBIds = visitorBFeed.map((profile) => profile.id);

    expect(visitorAIds).not.toContain("p-02");
    expect(visitorAIds).toContain("p-01");
    expect(visitorBIds).not.toContain("p-01");
    expect(visitorBIds).toContain("p-02");
  });

  it("keeps match lists independent and seeds the initial match per visitor", async () => {
    await store.submitSwipe("visitor-a", "p-05", "like");

    const visitorAMatches = await store.getMatches("visitor-a");
    const visitorBMatches = await store.getMatches("visitor-b");

    expect(visitorAMatches.map((profile) => profile.id)).toEqual(["p-05", "p-08"]);
    expect(visitorBMatches.map((profile) => profile.id)).toEqual(["p-08"]);
  });

  it("writes new session data separately without changing the legacy JSON backup", async () => {
    await store.getFeed("visitor-a");

    await expect(readFile(legacyFilePath, "utf8")).resolves.toBe(legacyContents);
    const state = JSON.parse(await readFile(stateFilePath, "utf8")) as {
      version: number;
      sessions: Record<string, unknown>;
    };
    expect(state.version).toBe(1);
    expect(Object.keys(state.sessions)).toHaveLength(1);
    expect((await readdir(directory)).some((name) => name.endsWith(".tmp"))).toBe(false);
  });
});
