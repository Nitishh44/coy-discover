import { afterEach, describe, expect, it, vi } from "vitest";

const database = vi.hoisted(() => ({
  $transaction: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({ prisma: database }));

import { DatabaseWritesPausedError } from "./write-pause";
import { seedDemoProfiles } from "./seed-service";

describe("seedDemoProfiles", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.clearAllMocks();
  });

  it("rejects before opening a transaction while database writes are paused", async () => {
    vi.stubEnv("DATABASE_WRITES_PAUSED", "1");

    await expect(seedDemoProfiles()).rejects.toBeInstanceOf(
      DatabaseWritesPausedError,
    );

    expect(database.$transaction).not.toHaveBeenCalled();
  });
});
