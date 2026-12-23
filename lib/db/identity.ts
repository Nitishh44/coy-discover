import { createHash } from "node:crypto";

export function canonicalizeActorPair(actorA: string, actorB: string): [string, string] {
  if (!actorA || !actorB || actorA === actorB) {
    throw new Error("A match requires two distinct actor IDs.");
  }

  return actorA < actorB ? [actorA, actorB] : [actorB, actorA];
}

export function hashDemoToken(token: string): string {
  if (token.length < 32 || token.length > 256) {
    throw new Error("Demo session tokens must contain between 32 and 256 characters.");
  }

  return createHash("sha256").update(token, "utf8").digest("hex");
}
