import "dotenv/config";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readdir } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "pg";

const localHosts = new Set(["localhost", "127.0.0.1", "::1"]);
const migrationsDirectory = fileURLToPath(new URL("../prisma/migrations", import.meta.url));
const repositoryRoot = fileURLToPath(new URL("../", import.meta.url));
const migrationChecksumFiles = new Map([
  [
    "20261207211000_schema_integrity",
    "prisma/migrations/20261207211000_schema_integrity/migration.sql",
  ],
  [
    "20261207230000_actor_based_discovery",
    "prisma/migrations/20261207230000_actor_based_discovery/migration.sql",
  ],
]);
const applicationTables = [
  "User",
  "Profile",
  "Swipe",
  "Match",
  "DiscoveryActor",
  "DemoSession",
];
const integrityObjectsByStage = {
  "phase-1-initial": {
    constraints: [
      "User.User_pkey",
      "Profile.Profile_pkey",
      "Profile.Profile_userId_fkey",
      "Swipe.Swipe_pkey",
      "Swipe.Swipe_swiperId_fkey",
      "Match.Match_pkey",
      "Match.Match_userOneId_fkey",
      "Match.Match_userTwoId_fkey",
    ],
    indexes: [
      "User.User_pkey",
      "User.User_email_key",
      "Profile.Profile_pkey",
      "Profile.Profile_userId_key",
      "Swipe.Swipe_pkey",
      "Swipe.Swipe_swipedId_type_idx",
      "Swipe.Swipe_swiperId_swipedId_key",
      "Match.Match_pkey",
      "Match.Match_userTwoId_idx",
      "Match.Match_userOneId_userTwoId_key",
    ],
  },
  "phase-2-user-based": {
    constraints: [
      "User.User_pkey",
      "Profile.Profile_pkey",
      "Profile.Profile_userId_fkey",
      "Swipe.Swipe_pkey",
      "Swipe.Swipe_swiperId_fkey",
      "Swipe.Swipe_swipedId_fkey",
      "Swipe.Swipe_no_self_swipe_check",
      "Match.Match_pkey",
      "Match.Match_userOneId_fkey",
      "Match.Match_userTwoId_fkey",
      "Match.Match_no_self_match_check",
    ],
    indexes: [
      "User.User_pkey",
      "User.User_email_key",
      "Profile.Profile_pkey",
      "Profile.Profile_userId_key",
      "Profile.Profile_interests_idx",
      "Swipe.Swipe_pkey",
      "Swipe.Swipe_swipedId_type_idx",
      "Swipe.Swipe_swiperId_swipedId_key",
      "Swipe.Swipe_swiperId_type_idx",
      "Match.Match_pkey",
      "Match.Match_userTwoId_idx",
      "Match.Match_userOneId_userTwoId_key",
      "Match.Match_canonical_pair_unique_idx",
    ],
  },
  "phase-3-actor-based": {
    constraints: [
      "User.User_pkey",
      "Profile.Profile_pkey",
      "Profile.Profile_userId_fkey",
      "Swipe.Swipe_pkey",
      "Swipe.Swipe_no_self_swipe_check",
      "Swipe.Swipe_swiperActorId_fkey",
      "Swipe.Swipe_swipedActorId_fkey",
      "Match.Match_pkey",
      "Match.Match_no_self_match_check",
      "Match.Match_actorOneId_fkey",
      "Match.Match_actorTwoId_fkey",
      "DemoSession.DemoSession_pkey",
      "DiscoveryActor.DiscoveryActor_pkey",
      "DiscoveryActor.DiscoveryActor_identity_shape_check",
      "DiscoveryActor.DiscoveryActor_profileId_fkey",
      "DiscoveryActor.DiscoveryActor_demoSessionId_fkey",
    ],
    indexes: [
      "User.User_pkey",
      "User.User_email_key",
      "Profile.Profile_pkey",
      "Profile.Profile_userId_key",
      "Profile.Profile_interests_idx",
      "Swipe.Swipe_pkey",
      "Swipe.Swipe_swiperActorId_swipedActorId_key",
      "Swipe.Swipe_swiperActorId_type_idx",
      "Swipe.Swipe_swipedActorId_type_idx",
      "Match.Match_pkey",
      "Match.Match_actorOneId_actorTwoId_key",
      "Match.Match_actorTwoId_idx",
      "Match.Match_canonical_pair_unique_idx",
      "DemoSession.DemoSession_pkey",
      "DemoSession.DemoSession_tokenHash_key",
      "DemoSession.DemoSession_expiresAt_idx",
      "DiscoveryActor.DiscoveryActor_pkey",
      "DiscoveryActor.DiscoveryActor_profileId_key",
      "DiscoveryActor.DiscoveryActor_demoSessionId_key",
      "DiscoveryActor.DiscoveryActor_kind_idx",
    ],
  },
};

function fail(message) {
  console.error(message);
  process.exitCode = 1;
}


/**
 * @param {Record<string, string | undefined>} [environment]
 */
export function readConnectionString(environment = process.env) {
  const connectionString = environment.PREFLIGHT_DATABASE_URL;
  if (!connectionString) {
    throw new Error("Set PREFLIGHT_DATABASE_URL to the database to inspect.");
  }

  let parsed;
  try {
    parsed = new URL(connectionString);
  } catch {
    throw new Error("PREFLIGHT_DATABASE_URL is not a valid PostgreSQL URL.");
  }

  if (!["postgres:", "postgresql:"].includes(parsed.protocol)) {
    throw new Error("PREFLIGHT_DATABASE_URL must use PostgreSQL.");
  }

  const hostname = parsed.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (!localHosts.has(hostname) && environment.PREFLIGHT_ALLOW_REMOTE !== "1") {
    throw new Error("Remote database preflight requires PREFLIGHT_ALLOW_REMOTE=1.");
  }

  return connectionString;
}

export function computeMigrationChecksum(sql) {
  return createHash("sha256").update(sql, "utf8").digest("hex");
}

export function loadCommittedMigrationChecksums(
  readCommittedSql = (migrationPath) =>
    execFileSync("git", ["show", `HEAD:${migrationPath}`], {
      cwd: repositoryRoot,
      encoding: "utf8",
    }),
) {
  return Object.fromEntries(
    [...migrationChecksumFiles].map(([migrationName, migrationPath]) => [
      migrationName,
      computeMigrationChecksum(readCommittedSql(migrationPath)),
    ]),
  );
}


/**
 * @param {Array<{
 *   migration_name: string,
 *   checksum?: string,
 *   finished_at?: Date | string | null,
 *   rolled_back_at?: Date | string | null
 * }>} migrationRows
 * @param {Record<string, string>} expectedChecksums
 * @param {string[]} issues
 * @returns {Record<string, {
 *   status: "pending" | "match" | "mismatch",
 *   committedChecksum: string,
 *   recordedChecksums: string[],
 *   duplicateRecords?: boolean
 * }>}
 */
export function compareMigrationChecksums(
  migrationRows,
  expectedChecksums,
  issues,
) {
  const checks = {};

  for (const [migrationName, expectedChecksum] of Object.entries(
    expectedChecksums,
  )) {
    const records = migrationRows.filter(
      (row) => row.migration_name === migrationName,
    );

    const activeRecords = records.filter(
      (row) => row.finished_at && !row.rolled_back_at,
    );

    if (activeRecords.length === 0) {
      checks[migrationName] = {
        status: "pending",
        committedChecksum: expectedChecksum,
        recordedChecksums: [],
      };
      continue;
    }

    if (activeRecords.length > 1) {
      issues.push(
        `Duplicate successful migration records found: ${migrationName}`,
      );
    }

    const mismatch = activeRecords.some(
      (row) =>
        typeof row.checksum !== "string" ||
        !/^[a-f0-9]{64}$/i.test(row.checksum) ||
        row.checksum.toLowerCase() !== expectedChecksum.toLowerCase(),
    );

    if (mismatch) {
      issues.push(
        `Migration checksum does not match committed SQL: ${migrationName}`,
      );
    }

    checks[migrationName] = {
      status: mismatch ? "mismatch" : "match",
      committedChecksum: expectedChecksum,
      recordedChecksums: activeRecords.map((row) => row.checksum),
      duplicateRecords: activeRecords.length > 1,
    };
  }

  return checks;
}

export function createReadOnlyClient(client) {
  return {
    query(sql, values) {
      const statement = typeof sql === "string" ? sql.trim() : "";
      if (!/^SELECT\b/i.test(statement) || statement.includes(";")) {
        throw new Error("Preflight blocked a non-SELECT database query.");
      }
      return client.query(sql, values);
    },
  };
}

export async function beginReadOnlyTransaction(client) {
  await client.query("BEGIN READ ONLY");
  const readOnlyClient = createReadOnlyClient(client);
  const result = await readOnlyClient.query(
    "SELECT current_setting('transaction_read_only') AS enabled",
  );
  if (result.rows?.[0]?.enabled !== "on") {
    throw new Error("Database did not enter a read-only transaction.");
  }
  return readOnlyClient;
}

async function getLocalMigrations() {
  const entries = await readdir(migrationsDirectory, { withFileTypes: true });
  return entries
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
}

async function tableColumns(client) {
  const result = await client.query(
    `SELECT table_name, column_name, is_nullable
     FROM information_schema.columns
     WHERE table_schema = current_schema()
       AND table_name = ANY($1::text[])`,
    [applicationTables],
  );

  return mapColumnRows(result.rows);
}

export function mapColumnRows(rows) {
  const columns = new Map();
  columns.nullable = new Map();

  for (const row of rows) {
    if (!columns.has(row.table_name)) {
      columns.set(row.table_name, new Set());
    }

    columns.get(row.table_name).add(row.column_name);

    if (!columns.nullable.has(row.table_name)) {
      columns.nullable.set(row.table_name, new Map());
    }

    if (row.is_nullable !== undefined) {
      columns.nullable
        .get(row.table_name)
        .set(row.column_name, row.is_nullable);
    }
  }

  return columns;
}

export function detectSchemaStage(columns) {
  const has = (table, column) => columns.get(table)?.has(column) ?? false;

  const isNullable = (table, column) =>
    columns.nullable?.get(table)?.get(column) === "YES";

  const profileUserIdRequired =
    has("Profile", "userId") &&
    !isNullable("Profile", "userId");

  const profileUserIdNullable =
    has("Profile", "userId") &&
    isNullable("Profile", "userId");

  const phase2ProfileColumns =
    ["imageUrl", "bio", "location", "interests"].every(
      (column) =>
        has("Profile", column) &&
        !isNullable("Profile", column),
    );

  const userBasedCore =
    has("User", "id") &&
    has("Profile", "userId") &&
    has("Swipe", "swiperId") &&
    has("Swipe", "swipedId") &&
    has("Match", "userOneId") &&
    has("Match", "userTwoId");

  const noActorTables =
    !columns.has("DiscoveryActor") &&
    !columns.has("DemoSession");

  const noActorColumns =
    !has("Swipe", "swiperActorId") &&
    !has("Swipe", "swipedActorId") &&
    !has("Match", "actorOneId") &&
    !has("Match", "actorTwoId");

  if (
    userBasedCore &&
    noActorTables &&
    noActorColumns &&
    profileUserIdRequired
  ) {
    if (!has("Profile", "interests")) {
      return "phase-1-initial";
    }

    if (phase2ProfileColumns) {
      return "phase-2-user-based";
    }
  }

  const actorShape =
    has("User", "id") &&
    has("Profile", "id") &&
    has("Profile", "userId") &&
    has("Profile", "interests") &&
    phase2ProfileColumns &&
    profileUserIdNullable &&
    columns.has("DiscoveryActor") &&
    columns.has("DemoSession") &&
    has("DiscoveryActor", "kind") &&
    has("DiscoveryActor", "profileId") &&
    has("DiscoveryActor", "demoSessionId") &&
    has("DemoSession", "tokenHash") &&
    has("DemoSession", "expiresAt") &&
    has("Swipe", "swiperActorId") &&
    has("Swipe", "swipedActorId") &&
    has("Match", "actorOneId") &&
    has("Match", "actorTwoId") &&
    !has("Swipe", "swiperId") &&
    !has("Swipe", "swipedId") &&
    !has("Match", "userOneId") &&
    !has("Match", "userTwoId");

  return actorShape ? "phase-3-actor-based" : "unknown-or-partial";
}

function readCount(result, name) {
  const count = result?.rows?.[0]?.count;
  if (!Number.isSafeInteger(count) || count < 0) {
    throw new Error(`Preflight ${name} query returned an invalid count.`);
  }
  return count;
}

export async function checkUserBasedData(client, issues) {
  const [
    selfSwipes,
    duplicateSwipes,
    selfMatches,
    duplicateMatches,
    orphanedSwipeTargets,
    swipesWithoutProfileParticipants,
    matchesWithoutProfileParticipants,
  ] =
    await Promise.all([
      client.query(
        `SELECT count(*)::int AS count
         FROM "Swipe" WHERE "swiperId" = "swipedId"`,
      ),
      client.query(
        `SELECT count(*)::int AS count
         FROM (
           SELECT 1
           FROM "Swipe"
           GROUP BY "swiperId", "swipedId"
           HAVING count(*) > 1
         ) AS duplicates`,
      ),
      client.query(
        `SELECT count(*)::int AS count
         FROM "Match" WHERE "userOneId" = "userTwoId"`,
      ),
      client.query(
        `SELECT count(*)::int AS count
         FROM (
           SELECT 1
           FROM "Match"
           GROUP BY LEAST("userOneId", "userTwoId"), GREATEST("userOneId", "userTwoId")
           HAVING count(*) > 1
         ) AS duplicates`,
      ),
      client.query(
        `SELECT count(*)::int AS count
         FROM "Swipe" AS swipe
         LEFT JOIN "User" AS target ON target."id" = swipe."swipedId"
         WHERE target."id" IS NULL`,
      ),
      client.query(
        `SELECT count(*)::int AS count
         FROM "Swipe" AS swipe
         LEFT JOIN "Profile" AS sender ON sender."userId" = swipe."swiperId"
         LEFT JOIN "Profile" AS target ON target."userId" = swipe."swipedId"
         WHERE sender."id" IS NULL OR target."id" IS NULL`,
      ),
      client.query(
        `SELECT count(*)::int AS count
         FROM "Match" AS matched
         LEFT JOIN "Profile" AS first_profile ON first_profile."userId" = matched."userOneId"
         LEFT JOIN "Profile" AS second_profile ON second_profile."userId" = matched."userTwoId"
         WHERE first_profile."id" IS NULL OR second_profile."id" IS NULL`,
      ),
    ]);

  const counts = {
    selfSwipes: readCount(selfSwipes, "self-swipe"),
    duplicateDirectionalSwipes: readCount(duplicateSwipes, "duplicate-swipe"),
    selfMatches: readCount(selfMatches, "self-match"),
    duplicateUnorderedMatches: readCount(duplicateMatches, "duplicate-match"),
    orphanedSwipeTargets: readCount(orphanedSwipeTargets, "orphaned-swipe-target"),
    swipesWithoutProfileParticipants: readCount(
      swipesWithoutProfileParticipants,
      "unmapped-swipe",
    ),
    matchesWithoutProfileParticipants: readCount(
      matchesWithoutProfileParticipants,
      "unmapped-match",
    ),
  };

  for (const [name, count] of Object.entries(counts)) {
    if (count > 0) {
      issues.push(`${name}: ${count}`);
    }
  }
  return counts;
}

export async function checkActorData(client, issues) {
  const [
    selfSwipes,
    duplicateSwipes,
    selfMatches,
    duplicateMatches,
    orphanedSwipes,
    orphanedMatches,
    malformedActors,
  ] =
    await Promise.all([
      client.query(
        `SELECT count(*)::int AS count
         FROM "Swipe" WHERE "swiperActorId" = "swipedActorId"`,
      ),
      client.query(
        `SELECT count(*)::int AS count
         FROM (
           SELECT 1
           FROM "Swipe"
           GROUP BY "swiperActorId", "swipedActorId"
           HAVING count(*) > 1
         ) AS duplicates`,
      ),
      client.query(
        `SELECT count(*)::int AS count
         FROM "Match" WHERE "actorOneId" = "actorTwoId"`,
      ),
      client.query(
        `SELECT count(*)::int AS count
         FROM (
           SELECT 1
           FROM "Match"
           GROUP BY LEAST("actorOneId", "actorTwoId"), GREATEST("actorOneId", "actorTwoId")
           HAVING count(*) > 1
         ) AS duplicates`,
      ),
      client.query(
        `SELECT count(*)::int AS count
         FROM "Swipe" AS swipe
         LEFT JOIN "DiscoveryActor" AS sender ON sender."id" = swipe."swiperActorId"
         LEFT JOIN "DiscoveryActor" AS target ON target."id" = swipe."swipedActorId"
         WHERE sender."id" IS NULL OR target."id" IS NULL`,
      ),
      client.query(
        `SELECT count(*)::int AS count
         FROM "Match" AS matched
         LEFT JOIN "DiscoveryActor" AS first_actor ON first_actor."id" = matched."actorOneId"
         LEFT JOIN "DiscoveryActor" AS second_actor ON second_actor."id" = matched."actorTwoId"
         WHERE first_actor."id" IS NULL OR second_actor."id" IS NULL`,
      ),
      client.query(
        `SELECT count(*)::int AS count
         FROM "DiscoveryActor"
         WHERE NOT (
           ("kind" = 'PROFILE' AND "profileId" IS NOT NULL AND "demoSessionId" IS NULL)
           OR
           ("kind" = 'DEMO_SESSION' AND "profileId" IS NULL AND "demoSessionId" IS NOT NULL)
         )`,
      ),
    ]);

  const counts = {
    selfSwipes: readCount(selfSwipes, "self-swipe"),
    duplicateDirectionalSwipes: readCount(duplicateSwipes, "duplicate-swipe"),
    selfMatches: readCount(selfMatches, "self-match"),
    duplicateUnorderedMatches: readCount(duplicateMatches, "duplicate-match"),
    orphanedSwipeActors: readCount(orphanedSwipes, "orphaned-swipe"),
    orphanedMatchActors: readCount(orphanedMatches, "orphaned-match"),
    malformedActors: readCount(malformedActors, "malformed-actor"),
  };

  for (const [name, count] of Object.entries(counts)) {
    if (count > 0) {
      issues.push(`${name}: ${count}`);
    }
  }
  return counts;
}

export function compareNamedObjects(actualObjects, expectedObjects, objectType, issues) {
  const actual = new Set(actualObjects);
  const expected = new Set(expectedObjects);
  const missing = [...expected].filter((name) => !actual.has(name)).sort();
  const unexpected = [...actual].filter((name) => !expected.has(name)).sort();

  for (const name of missing) {
    issues.push(`Required ${objectType} is missing: ${name}`);
  }
  for (const name of unexpected) {
    issues.push(`Unexpected ${objectType}: ${name}`);
  }

  return { missing, unexpected };
}

export function checkIntegrityObjectSets(
  actualConstraints,
  actualIndexes,
  schemaStage,
  issues,
) {
  const expected = integrityObjectsByStage[schemaStage];
  if (!expected) {
    throw new Error(`Cannot check integrity objects for schema stage: ${schemaStage}`);
  }

  return {
    constraints: compareNamedObjects(
      actualConstraints,
      expected.constraints,
      "constraint",
      issues,
    ),
    indexes: compareNamedObjects(actualIndexes, expected.indexes, "index", issues),
  };
}

async function checkIntegrityObjects(client, schemaStage, issues) {
  const constraintsResult = await client.query(
    `SELECT rel.relname AS table_name, con.conname AS constraint_name
     FROM pg_constraint AS con
     JOIN pg_class AS rel ON rel.oid = con.conrelid
     JOIN pg_namespace AS nsp ON nsp.oid = con.connamespace
     WHERE nsp.nspname = current_schema()
       AND rel.relname = ANY($1::text[])
       AND con.contype <> 'n'`,
    [applicationTables],
  );
  const indexesResult = await client.query(
    `SELECT tablename AS table_name, indexname
     FROM pg_indexes
     WHERE schemaname = current_schema()
       AND tablename = ANY($1::text[])`,
    [applicationTables],
  );
  return checkIntegrityObjectSets(
    constraintsResult.rows.map((row) => `${row.table_name}.${row.constraint_name}`),
    indexesResult.rows.map((row) => `${row.table_name}.${row.indexname}`),
    schemaStage,
    issues,
  );
}

async function main() {
  let connectionString;
  try {
    connectionString = readConnectionString();
  } catch (error) {
    fail(error instanceof Error ? error.message : "Invalid preflight configuration.");
    return;
  }

  let committedChecksums;
  try {
    committedChecksums = loadCommittedMigrationChecksums();
  } catch {
    fail("Unable to read committed migration SQL from Git HEAD.");
    return;
  }

  const client = new Client({ connectionString });
  const issues = [];
  let report;

  try {
    await client.connect();
    const readOnlyClient = await beginReadOnlyTransaction(client);

    const localMigrations = await getLocalMigrations();
    const historyExists = (
      await readOnlyClient.query(
        `SELECT to_regclass('_prisma_migrations') IS NOT NULL AS present`,
      )
    ).rows[0].present;
    const migrationRows = historyExists
      ? (
          await readOnlyClient.query(
            `SELECT migration_name, checksum, started_at, finished_at, rolled_back_at
             FROM "_prisma_migrations"
             ORDER BY started_at, migration_name`,
          )
        ).rows
      : [];

    if (!historyExists) {
      issues.push("Prisma migration history table is missing.");
    }

    const applied = new Set(
      migrationRows
        .filter((row) => row.finished_at && !row.rolled_back_at)
        .map((row) => row.migration_name),
    );
    const pendingMigrations = localMigrations.filter((name) => !applied.has(name));
    const failedMigrations = migrationRows
      .filter((row) => !row.finished_at && !row.rolled_back_at)
      .map((row) => row.migration_name);
    const unknownAppliedMigrations = [...applied].filter(
      (name) => !localMigrations.includes(name),
    );

    if (failedMigrations.length > 0) {
      issues.push(`Unresolved migration records: ${failedMigrations.join(", ")}`);
    }
    if (unknownAppliedMigrations.length > 0) {
      issues.push(`Applied migrations missing from this checkout: ${unknownAppliedMigrations.join(", ")}`);
    }

    const checksumChecks = compareMigrationChecksums(
      migrationRows,
      committedChecksums,
      issues,
    );
    const columns = await tableColumns(readOnlyClient);
    const schemaStage = detectSchemaStage(columns);
    let dataChecks = null;
    const schemaIntegrityMigration = "20261207211000_schema_integrity";
    const actorMigration = "20261207230000_actor_based_discovery";

    if (schemaStage === "phase-1-initial" || schemaStage === "phase-2-user-based") {
      dataChecks = await checkUserBasedData(readOnlyClient, issues);
      await checkIntegrityObjects(readOnlyClient, schemaStage, issues);
      if (schemaStage === "phase-1-initial" && applied.has(schemaIntegrityMigration)) {
        issues.push("Phase 2 migration is recorded as applied but its schema changes are absent.");
      }
      if (schemaStage === "phase-2-user-based" && !applied.has(schemaIntegrityMigration)) {
        issues.push("Phase 2 schema-integrity changes exist but the migration is not recorded as applied.");
      }
      if (applied.has(actorMigration)) {
        issues.push("Actor migration is recorded as applied but actor schema changes are absent.");
      }
    } else if (schemaStage === "phase-3-actor-based") {
      dataChecks = await checkActorData(readOnlyClient, issues);
      await checkIntegrityObjects(readOnlyClient, schemaStage, issues);
      if (!applied.has(actorMigration)) {
        issues.push("Actor-based schema exists but its migration is not recorded as applied.");
      }
      if (!applied.has("20261207151507_init") || !applied.has(schemaIntegrityMigration)) {
        issues.push("The initial schema and integrity migrations must precede the actor migration.");
      }
    } else {
      issues.push("Database schema does not match a recognized Phase 1, Phase 2, or Phase 3 shape.");
    }

    const expectedActorMigrationPending =
      ["phase-1-initial", "phase-2-user-based"].includes(schemaStage) &&
      pendingMigrations.includes(actorMigration);
    const expectedSchemaIntegrityMigrationPending =
      schemaStage === "phase-1-initial" &&
      pendingMigrations.includes(schemaIntegrityMigration);
    const readyForApiIntegration =
      schemaStage === "phase-3-actor-based" && applied.has(actorMigration) &&
      pendingMigrations.length === 0 &&
      failedMigrations.length === 0 &&
      unknownAppliedMigrations.length === 0 &&
      issues.length === 0;

    report = {
      schemaStage,
      migrationHistoryAvailable: historyExists,
      appliedMigrations: [...applied],
      pendingMigrations,
      failedMigrations,
      unknownAppliedMigrations,
      checksumChecks,
      expectedSchemaIntegrityMigrationPending,
      expectedActorMigrationPending,
      dataChecks,
      issues,
      readyForApiIntegration,
      readOnlyTransactionVerified: true,
      databaseWritesPerformed: false,
    };

    await client.query("ROLLBACK");
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch {
      // The original failure is reported below without connection details.
    }
    console.error(
      JSON.stringify({
        error: "Read-only database preflight failed.",
        code: error && typeof error === "object" && "code" in error ? error.code : undefined,
      }),
    );
    process.exitCode = 1;
    return;
  } finally {
    await client.end().catch(() => undefined);
  }

  console.log(JSON.stringify(report, null, 2));
  if (issues.length > 0) {
    process.exitCode = 1;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main();
}
