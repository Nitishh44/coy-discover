export type DiscoveryServiceErrorCode =
  | "ACTOR_NOT_FOUND"
  | "DEMO_SESSION_EXPIRED"
  | "INVALID_DEMO_SESSION"
  | "INVALID_FEED_LIMIT"
  | "INVALID_SWIPE_ACTION"
  | "PROFILE_ALREADY_SWIPED"
  | "PROFILE_NOT_DISCOVERABLE"
  | "SELF_SWIPE";

export class DiscoveryServiceError extends Error {
  constructor(
    readonly code: DiscoveryServiceErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "DiscoveryServiceError";
  }
}
