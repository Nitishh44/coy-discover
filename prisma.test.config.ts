import "dotenv/config";
import { defineConfig } from "prisma/config";
import {
  assertWindowsLocalPostgresServiceListener,
  getSafeLocalTestDatabaseUrl,
} from "./lib/db/test-database";

const testDatabaseUrl = getSafeLocalTestDatabaseUrl(process.env["TEST_DATABASE_URL"]);
assertWindowsLocalPostgresServiceListener();

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  datasource: {
    url: testDatabaseUrl,
  },
});
