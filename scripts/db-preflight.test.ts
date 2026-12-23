
import { describe, expect, it, vi } from "vitest";
import {
  beginReadOnlyTransaction,
  checkActorData,
  checkIntegrityObjectSets,
  checkUserBasedData,
  compareMigrationChecksums,
  computeMigrationChecksum,
  detectSchemaStage,
  loadCommittedMigrationChecksums,
  readConnectionString,
} from "./db-preflight.mjs";

function createCountClient(counts: Array<number | undefined>) {
  const query = vi.fn().mockImplementation(async () => ({
    rows: [{ count: counts.shift() }],
  }));
  return { client: { query }, query };
}

function columnsFor(
  values: Record<string, string[]>,
  nullableColumns: Record<string, string[]> = {},
) {
  const columns = new Map(
    Object.entries(values).map(([table, columnNames]) => [
      table,
      new Set(columnNames),
    ]),
  ) as Map<string, Set<string>> & {
    nullable: Map<string, Map<string, string>>;
  };

  columns.nullable = new Map();

  for (const [table, columnNames] of Object.entries(values)) {
    const nullable = new Map<string, string>();

    for (const column of columnNames) {
      nullable.set(
        column,
        nullableColumns[table]?.includes(column) ? "YES" : "NO",
      );
    }

    columns.nullable.set(table, nullable);
  }

  return columns;
}

const phase2ProfileColumns = [
  "id",
  "userId",
  "imageUrl",
  "bio",
  "location",
  "interests",
];

describe("database preflight configuration", () => {
  it("requires PREFLIGHT_DATABASE_URL without falling back to app URLs", () => {
    expect(() =>
      readConnectionString({
        DATABASE_URL: "postgresql://app:secret@db.example/app",
        DIRECT_URL: "postgresql://direct:secret@db.example/app",
        PREFLIGHT_ALLOW_REMOTE: "1",
      }),
    ).toThrow("Set PREFLIGHT_DATABASE_URL to the database to inspect.");
  });

  it("does not echo connection strings in validation errors", () => {
    const secretUrl = "postgresql://preflight:secret@db.example/app";
    let caughtError: unknown;

    try {
      readConnectionString({
        PREFLIGHT_DATABASE_URL: secretUrl,
        PREFLIGHT_ALLOW_REMOTE: "0",
      });
    } catch (error) {
      caughtError = error;
    }

    expect(caughtError).toBeInstanceOf(Error);
    expect((caughtError as Error).message).toBe(
      "Remote database preflight requires PREFLIGHT_ALLOW_REMOTE=1.",
    );
    expect((caughtError as Error).message).not.toContain(secretUrl);
  });

  it("accepts a local explicit URL without remote opt-in", () => {
    const connectionString = "postgresql://preflight:secret@localhost/app";

    expect(readConnectionString({ PREFLIGHT_DATABASE_URL: connectionString })).toBe(
      connectionString,
    );
  });
});

describe("read-only transaction enforcement", () => {
  it("starts a read-only transaction, verifies it, and blocks non-SELECT queries", async () => {
    const query = vi.fn().mockImplementation(async (sql: string) => ({
      rows: sql.includes("transaction_read_only") ? [{ enabled: "on" }] : [],
    }));

    const readOnlyClient = await beginReadOnlyTransaction({ query });

    expect(query.mock.calls[0][0]).toBe("BEGIN READ ONLY");
    expect(query.mock.calls[1][0]).toContain("transaction_read_only");

    await readOnlyClient.query("SELECT 1");

    expect(() => readOnlyClient.query('DELETE FROM "Profile"')).toThrow(
      "Preflight blocked a non-SELECT database query.",
    );

    expect(() => readOnlyClient.query("SELECT 1; DELETE FROM Profile")).toThrow(
      "Preflight blocked a non-SELECT database query.",
    );

    expect(query.mock.calls.map(([sql]) => sql)).toEqual([
      "BEGIN READ ONLY",
      expect.stringContaining("transaction_read_only"),
      "SELECT 1",
    ]);
  });

  it("fails closed if the transaction is not reported read-only", async () => {
    const query = vi.fn().mockResolvedValue({ rows: [{ enabled: "off" }] });

    await expect(beginReadOnlyTransaction({ query })).rejects.toThrow(
      "Database did not enter a read-only transaction.",
    );

    expect(query).toHaveBeenCalledTimes(2);
  });
});

describe("migration checksum checks", () => {
 it("hashes the committed migration 2 and 3 SQL files", () => {
  expect(loadCommittedMigrationChecksums()).toEqual({
    "20261207211000_schema_integrity":
      "cf1c48854d190171cd43a128c378ac983c87be78712110d442cb78a7c9a268c6",
    "20261207230000_actor_based_discovery":
      "ac5bf2358e6f69afeaa35ccd0b956f2441e407ff5151287ae50b733286374a0f",
  });

  expect(computeMigrationChecksum("SELECT 1;")).toMatch(/^[a-f0-9]{64}$/);
});

  it("distinguishes matching, mismatched, and pending migration records", () => {
    const expected = {
      migration2: "a".repeat(64),
      migration3: "b".repeat(64),
    };

    const issues: string[] = [];

    const checks = compareMigrationChecksums(
      [
        {
          migration_name: "migration2",
          checksum: expected.migration2,
          finished_at: new Date(),
          rolled_back_at: null,
        },
        {
          migration_name: "migration3",
          checksum: "c".repeat(64),
          finished_at: new Date(),
          rolled_back_at: null,
        },
      ],
      expected,
      issues,
    );

    expect(checks.migration2.status).toBe("match");
    expect(checks.migration3.status).toBe("mismatch");

    expect(issues).toEqual([
      "Migration checksum does not match committed SQL: migration3",
    ]);
  });

  it("reports migrations with no recorded checksum as pending", () => {
    const checks = compareMigrationChecksums(
      [],
      { migration2: "a".repeat(64) },
      [],
    );

    expect(checks.migration2).toEqual({
      status: "pending",
      committedChecksum: "a".repeat(64),
      recordedChecksums: [],
    });
  });

  it("ignores rolled-back migration records", () => {
    const issues: string[] = [];

    const checks = compareMigrationChecksums(
      [
        {
          migration_name: "migration2",
          checksum: "a".repeat(64),
          finished_at: new Date(),
          rolled_back_at: new Date(),
        },
      ],
      { migration2: "a".repeat(64) },
      issues,
    );

    expect(checks.migration2.status).toBe("pending");
    expect(issues).toEqual([]);
  });

  it("detects duplicate successful migration records", () => {
    const issues: string[] = [];
    const checksum = "a".repeat(64);

    const checks = compareMigrationChecksums(
      [
        {
          migration_name: "migration2",
          checksum,
          finished_at: new Date(),
          rolled_back_at: null,
        },
        {
          migration_name: "migration2",
          checksum,
          finished_at: new Date(),
          rolled_back_at: null,
        },
      ],
      { migration2: checksum },
      issues,
    );

    expect(checks.migration2.status).toBe("match");
    expect(checks.migration2.duplicateRecords).toBe(true);

    expect(issues).toContain(
      "Duplicate successful migration records found: migration2",
    );
  });

  it("does not count unfinished migration records as successful", () => {
    const issues: string[] = [];

    const checks = compareMigrationChecksums(
      [
        {
          migration_name: "migration2",
          checksum: "a".repeat(64),
          finished_at: null,
          rolled_back_at: null,
        },
      ],
      { migration2: "a".repeat(64) },
      issues,
    );

    expect(checks.migration2.status).toBe("pending");
    expect(issues).toEqual([]);
  });
});

describe("schema-stage detection", () => {
  const userSchema = {
    User: ["id"],
    Profile: ["id", "userId", "imageUrl", "bio", "location"],
    Swipe: ["swiperId", "swipedId"],
    Match: ["userOneId", "userTwoId"],
  };

  it("recognizes the pre-integrity initial schema", () => {
    expect(detectSchemaStage(columnsFor(userSchema))).toBe("phase-1-initial");
  });

  it("recognizes the user-based schema after migration 2", () => {
    expect(
      detectSchemaStage(
        columnsFor({
          ...userSchema,
          Profile: phase2ProfileColumns,
        }),
      ),
    ).toBe("phase-2-user-based");
  });

  it("recognizes the actor schema after migration 3", () => {
    expect(
      detectSchemaStage(
        columnsFor(
          {
            User: ["id"],
            Profile: phase2ProfileColumns,
            Swipe: ["swiperActorId", "swipedActorId"],
            Match: ["actorOneId", "actorTwoId"],
            DiscoveryActor: ["kind", "profileId", "demoSessionId"],
            DemoSession: ["tokenHash", "expiresAt"],
          },
          {
            Profile: ["userId"],
          },
        ),
      ),
    ).toBe("phase-3-actor-based");
  });

  it("rejects actor schema if a legacy swipe column remains", () => {
    expect(
      detectSchemaStage(
        columnsFor(
          {
            User: ["id"],
            Profile: phase2ProfileColumns,
            Swipe: ["swiperActorId", "swipedActorId", "swipedId"],
            Match: ["actorOneId", "actorTwoId"],
            DiscoveryActor: ["kind", "profileId", "demoSessionId"],
            DemoSession: ["tokenHash", "expiresAt"],
          },
          {
            Profile: ["userId"],
          },
        ),
      ),
    ).toBe("unknown-or-partial");
  });

  it("rejects actor schema if a legacy match column remains", () => {
    expect(
      detectSchemaStage(
        columnsFor(
          {
            User: ["id"],
            Profile: phase2ProfileColumns,
            Swipe: ["swiperActorId", "swipedActorId"],
            Match: ["actorOneId", "actorTwoId", "userTwoId"],
            DiscoveryActor: ["kind", "profileId", "demoSessionId"],
            DemoSession: ["tokenHash", "expiresAt"],
          },
          {
            Profile: ["userId"],
          },
        ),
      ),
    ).toBe("unknown-or-partial");
  });

  it("rejects actor schema if Profile.userId is still NOT NULL", () => {
    expect(
      detectSchemaStage(
        columnsFor({
          User: ["id"],
          Profile: phase2ProfileColumns,
          Swipe: ["swiperActorId", "swipedActorId"],
          Match: ["actorOneId", "actorTwoId"],
          DiscoveryActor: ["kind", "profileId", "demoSessionId"],
          DemoSession: ["tokenHash", "expiresAt"],
        }),
      ),
    ).toBe("unknown-or-partial");
  });

  it("rejects phase 2 if a required profile column is nullable", () => {
    expect(
      detectSchemaStage(
        columnsFor(
          {
            ...userSchema,
            Profile: phase2ProfileColumns,
          },
          {
            Profile: ["bio"],
          },
        ),
      ),
    ).toBe("unknown-or-partial");
  });

  it("rejects partial or unrecognized schemas", () => {
    expect(detectSchemaStage(columnsFor({ Profile: ["id"] }))).toBe(
      "unknown-or-partial",
    );
  });
});

describe("user-based migration data checks", () => {
  it("maps all seven integrity queries and avoids actor tables before migration 3", async () => {
    const { client, query } = createCountClient([1, 2, 3, 4, 5, 6, 7]);
    const issues: string[] = [];

    const result = await checkUserBasedData(client, issues);
    const sql = query.mock.calls.map(([statement]) => statement as string);

    expect(result).toEqual({
      selfSwipes: 1,
      duplicateDirectionalSwipes: 2,
      selfMatches: 3,
      duplicateUnorderedMatches: 4,
      orphanedSwipeTargets: 5,
      swipesWithoutProfileParticipants: 6,
      matchesWithoutProfileParticipants: 7,
    });

    expect(sql).toHaveLength(7);
    expect(sql.every((statement) => /^\s*SELECT\b/i.test(statement))).toBe(true);
    expect(sql.join("\n")).not.toContain("DiscoveryActor");
    expect(issues).toHaveLength(7);
  });
});

describe("actor data checks", () => {
  it("maps all seven query results to their corresponding checks", async () => {
    const { client, query } = createCountClient([1, 2, 3, 4, 5, 6, 7]);
    const issues: string[] = [];

    const result = await checkActorData(client, issues);
    const sql = query.mock.calls.map(([statement]) => statement as string);

    expect(result).toEqual({
      selfSwipes: 1,
      duplicateDirectionalSwipes: 2,
      selfMatches: 3,
      duplicateUnorderedMatches: 4,
      orphanedSwipeActors: 5,
      orphanedMatchActors: 6,
      malformedActors: 7,
    });

    expect(sql).toHaveLength(7);
    expect(sql.every((statement) => /^\s*SELECT\b/i.test(statement))).toBe(true);
    expect(issues).toHaveLength(7);
  });
});

describe("schema integrity object checks", () => {
  it("reports both missing and unexpected constraints and indexes", () => {
    const issues: string[] = [];

    const result = checkIntegrityObjectSets(
      ["Swipe.Swipe_pkey", "Extra.extra_check"],
      ["User.User_pkey", "Swipe.unexpected_idx"],
      "phase-1-initial",
      issues,
    );

    expect(result.constraints.missing).toContain("User.User_pkey");
    expect(result.constraints.unexpected).toEqual(["Extra.extra_check"]);
    expect(result.indexes.unexpected).toEqual(["Swipe.unexpected_idx"]);

    expect(issues).toContain("Unexpected constraint: Extra.extra_check");
    expect(issues).toContain("Unexpected index: Swipe.unexpected_idx");
  });
});
