import { describe, expect, it, vi } from "vitest";
import {
  assertWindowsLocalPostgresServiceListener,
  getSafeLocalTestDatabaseUrl,
} from "./test-database";

describe("local integration database guard", () => {
  it("requires an explicitly configured local test database", () => {
    expect(() => getSafeLocalTestDatabaseUrl(undefined)).toThrow(
      "TEST_DATABASE_URL must be explicitly configured.",
    );
  });

  it.each([
    "postgresql://user:password@db.example.test/coy_discover_test",
    "postgresql://user:password@203.0.113.10/coy_discover_test",
  ])("rejects non-local hosts: %s", (databaseUrl) => {
    expect(() => getSafeLocalTestDatabaseUrl(databaseUrl)).toThrow(
      "Integration tests are restricted to local loopback PostgreSQL hosts.",
    );
  });

  it.each([
    "postgresql://user:password@localhost/coy_discover_test?host=db.example.test",
    "postgresql://user:password@localhost/coy_discover_test?host=localhost",
    "postgresql://user:password@localhost/coy_discover_test?hostaddr=203.0.113.10",
    "postgresql://user:password@localhost/coy_discover_test?service=production",
    "postgresql://user:password@localhost:5432/coy_discover_test?port=5432",
    "postgresql://user:password@localhost:5432/coy_discover_test?port=6543",
    "postgresql://user:password@localhost/coy_discover_test?host=%2Fvar%2Frun%2Fpostgresql",
  ])("rejects connection-target overrides: %s", (databaseUrl) => {
    expect(() => getSafeLocalTestDatabaseUrl(databaseUrl)).toThrow(
      "TEST_DATABASE_URL must not override the PostgreSQL connection target.",
    );
  });

  it.each([
    "postgresql://user:password@localhost:5432",
    "postgresql://user:password@localhost:5432/",
  ])("rejects an empty database name: %s", (databaseUrl) => {
    expect(() => getSafeLocalTestDatabaseUrl(databaseUrl)).toThrow(
      "The local integration database must be named coy_discover_test.",
    );
  });

  it.each(["other_test", "test", "coy-discover-test"])(
    "rejects a database name other than coy_discover_test: %s",
    (databaseName) => {
      expect(() =>
        getSafeLocalTestDatabaseUrl(
          `postgresql://user:password@localhost:5432/${databaseName}`,
        ),
      ).toThrow("The local integration database must be named coy_discover_test.");
    },
  );

  it.each([
    "postgresql://user:password@localhost/coy_discover_test",
    "postgresql://user:password@localhost:5433/coy_discover_test",
  ])("rejects a missing or incorrect PostgreSQL port: %s", (databaseUrl) => {
    expect(() => getSafeLocalTestDatabaseUrl(databaseUrl)).toThrow(
      "The local integration database must use PostgreSQL port 5432.",
    );
  });

  it("rejects production-like database names even on localhost", () => {
    expect(() =>
      getSafeLocalTestDatabaseUrl(
        "postgresql://user:password@localhost:5432/coy_prod_test",
      ),
    ).toThrow("The local integration database must be named coy_discover_test.");
  });

  it.each([
    "postgresql://user:password@localhost:5432/coy_discover_test",
    "postgresql://user:password@127.0.0.1:5432/coy_discover_test",
    "postgresql://user:password@[::1]:5432/coy_discover_test",
  ])("accepts the exact local test target: %s", (databaseUrl) => {
    expect(getSafeLocalTestDatabaseUrl(databaseUrl)).toBe(databaseUrl);
  });
});

describe("Windows local PostgreSQL listener preflight", () => {
  it("verifies the expected service and listener before proceeding", () => {
    const runScript = vi.fn(() => "VERIFIED");

    expect(() => assertWindowsLocalPostgresServiceListener(runScript, "win32")).not.toThrow();
    expect(runScript).toHaveBeenCalledWith(
      expect.stringContaining("postgresql-x64-17"),
    );
    expect(runScript).toHaveBeenCalledWith(
      expect.stringContaining("Get-NetTCPConnection -State Listen -LocalPort 5432"),
    );
  });

  it.each(["", "UNVERIFIED"])(
    "fails closed when the service/listener is missing or unverifiable: %s",
    (output) => {
      expect(() =>
        assertWindowsLocalPostgresServiceListener(() => output, "win32"),
      ).toThrow(
        "Unable to verify that the PostgreSQL 17 service owns the loopback listener on port 5432.",
      );
    },
  );

  it("fails closed when the PowerShell ownership query cannot run", () => {
    expect(() =>
      assertWindowsLocalPostgresServiceListener(() => {
        throw new Error("query unavailable");
      }, "win32"),
    ).toThrow(
      "Unable to verify that the PostgreSQL 17 service owns the loopback listener on port 5432.",
    );
  });

  it("fails closed on platforms where Windows service ownership cannot be checked", () => {
    expect(() =>
      assertWindowsLocalPostgresServiceListener(() => "VERIFIED", "linux"),
    ).toThrow("Local PostgreSQL service ownership can only be verified on Windows.");
  });
});
