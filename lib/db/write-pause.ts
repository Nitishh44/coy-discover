const RETRY_AFTER_SECONDS = "60";
const PAUSED_MESSAGE = "Database writes are temporarily paused for maintenance.";

export class DatabaseWritesPausedError extends Error {
  constructor() {
    super(PAUSED_MESSAGE);
    this.name = "DatabaseWritesPausedError";
  }
}

export function isDatabaseWritesPaused(): boolean {
  return process.env.DATABASE_WRITES_PAUSED === "1";
}

export function assertDatabaseWritesEnabled(): void {
  if (isDatabaseWritesPaused()) {
    throw new DatabaseWritesPausedError();
  }
}

export function databaseWritesPausedResponse(): Response {
  return Response.json(
    { error: PAUSED_MESSAGE },
    {
      status: 503,
      headers: {
        "Cache-Control": "no-store",
        "Retry-After": RETRY_AFTER_SECONDS,
      },
    },
  );
}
