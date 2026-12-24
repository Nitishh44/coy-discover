export type RoleSwipeErrorCode =
  | "CANDIDATE_NOT_FOUND"
  | "INVALID_FEED_LIMIT"
  | "INVALID_INPUT"
  | "INVALID_SAVED_STATUS"
  | "INVALID_SWIPE_ACTION"
  | "JOB_NOT_FOUND"
  | "SAVED_JOB_NOT_FOUND";

export class RoleSwipeError extends Error {
  constructor(
    readonly code: RoleSwipeErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "RoleSwipeError";
  }
}