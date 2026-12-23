import { describe, expect, it } from "vitest";
import { canonicalizeActorPair, hashDemoToken } from "./identity";

describe("canonicalizeActorPair", () => {
  it("uses the same order regardless of the input order", () => {
    expect(canonicalizeActorPair("actor-b", "actor-a")).toEqual(["actor-a", "actor-b"]);
    expect(canonicalizeActorPair("actor-a", "actor-b")).toEqual(["actor-a", "actor-b"]);
  });

  it("rejects a self-match", () => {
    expect(() => canonicalizeActorPair("actor-a", "actor-a")).toThrow(
      "A match requires two distinct actor IDs.",
    );
  });
});

describe("hashDemoToken", () => {
  it("stores a stable digest instead of the opaque session token", () => {
    const token = "random-opaque-demo-session-token-000000000000";
    const firstHash = hashDemoToken(token);

    expect(firstHash).toBe(hashDemoToken(token));
    expect(firstHash).not.toBe(token);
    expect(firstHash).toMatch(/^[a-f0-9]{64}$/);
  });

  it("rejects tokens that do not have enough entropy", () => {
    expect(() => hashDemoToken("short")).toThrow(
      "Demo session tokens must contain between 32 and 256 characters.",
    );
  });
});
