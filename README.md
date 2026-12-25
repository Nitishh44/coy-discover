# Coy Discover

Coy Discover is a responsive, swipe-based people discovery app built as a standalone Coy-inspired experience. Browse a feed of mock profiles, like or pass, and see a match only when the interest is mutual.

## Features

- Mobile-first Discover feed with one profile at a time
- Swipe with touch or pointer gestures, or use the Like and Pass buttons
- Keyboard swiping with the left and right arrow keys
- Responsive desktop sidebar and mobile bottom navigation
- Accessible mutual-match dialog with Escape-key dismissal
- Profile-image fallbacks for unavailable external portraits
- UI labels clearly distinguish seeded demonstration profiles and sample locations
- Smooth card transitions, match celebration, loading feedback, and empty states
- Home placeholder, Discover, and Matches navigation
- Thirty seeded profiles with bios, locations, interests, and portrait placeholders
- Seeded inbound likes, kept private until a like becomes mutual
- Persistent swipes and deduplicated mutual matches
- Validated API requests and explicit loading and error states

## Technology

- Next.js App Router and Route Handlers
- React 19 and TypeScript
- Tailwind CSS 4 (with application-specific responsive styles)
- PostgreSQL persistence through Prisma ORM 7 and Neon
- Neon serverless Prisma adapter and Upstash Redis rate limiting

The app currently provides anonymous demo sessions rather than account signup or login. Portrait placeholders are loaded from Random User.

## Requirements

- Node.js 20.9 or newer (Node.js 22 recommended)
- npm

## Install and run

Prerequisites:

- Node.js 20.9 or newer (Node.js 22 recommended)
- npm

From Windows PowerShell, run:

```bash
npm install
npm run dev
```

Or perform a clean dependency install:

```bash
npm ci
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

Available quality checks:

```bash
npm run lint
npx tsc --noEmit
npm run build
```

Start the production build locally:

```bash
npm start
```

## Database and deployment configuration

The demo-session, feed, swipe, and matches APIs use PostgreSQL through Prisma 7. Demo sessions, seeded demo profiles, swipes, and matches are stored in the database. The API routes do not use the JSON store. Existing JSON files and backups are retained; old JSON swipe or match history is not imported into PostgreSQL.

Configure these variable names in the appropriate Vercel environment scopes without committing their values:

- `DATABASE_URL` — required at runtime; use Neon's pooled connection endpoint for the serverless Prisma client.
- `DIRECT_URL` — use Neon's direct, unpooled endpoint for controlled Prisma CLI migrations. The Prisma CLI config falls back to `DATABASE_URL` if this variable is absent, so verify `DIRECT_URL` is set before running production migrations. The application runtime uses `DATABASE_URL`.
- `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` — required for distributed rate limiting.

Vercel supplies `NODE_ENV` and `VERCEL`; do not treat them as application secrets. `TEST_DATABASE_URL` and `RUN_POSTGRES_INTEGRATION_TESTS` are test-only and must not be configured for production. Local `.env` files are excluded from Git.

Before the first production release, use a reviewed deployment or operator workflow to apply committed migrations with `prisma migrate deploy` using `DIRECT_URL`, and confirm the production schema is ready before routing traffic. Do not run production migrations from `postinstall` or as part of the application build. The repository's `db:test:migrate` command is only for the guarded local test database and must not be used for production.

### Temporary production write pause

The server-side `DATABASE_WRITES_PAUSED` flag blocks `POST /api/swipe` and `POST /api/demo-session` when set to `1`. Those requests return `503` with `Retry-After`; the GET feed and matches routes are not gated. The check runs before session lookup and rate limiting, and the database write services enforce it again before writes.

Set the flag in the Vercel Production environment before deploying the gate-enabled build. Verify both POST routes return `503` and GET behavior is appropriate for the deployed schema before starting migrations. After migration verification and smoke tests, set the flag to `0` or remove it and deploy the resumed build. Environment changes alone do not add the guard to an already deployed build.

### Sessions, cookies, and rate limiting

`POST /api/demo-session` creates or reuses a PostgreSQL-backed anonymous demo session. A random opaque token is returned only in the `coy-discover-demo` cookie; the database stores its hash and expiry. The cookie is `HttpOnly`, `SameSite=Lax`, `Path=/`, expires after 30 days, and is marked `Secure` in production.

Upstash applies limits of 5 new-session requests per IP per 10 minutes and 20 per IP per hour, plus 30 swipes per validated session per minute. Requests over the limit receive `429`; if Upstash is unavailable or its required variables are missing, rate-limited endpoints fail closed with `503`.

In production, IP-based session limits are enabled only when `VERCEL=1` and a valid `x-vercel-forwarded-for` IP address is present. [Vercel documents this header](https://vercel.com/docs/headers/request-headers) as identical to `x-forwarded-for`; the application intentionally does not trust a plain client-supplied `x-forwarded-for` header. If a proxy is placed in front of Vercel, configure Vercel Trusted Proxy support (available on Enterprise plans) as appropriate and verify the resulting client IP: otherwise the proxy address may be used for rate limiting, or the request may fail closed. Non-Vercel production deployments require a separately reviewed trusted-IP implementation.

Prisma setup checks:

```bash
npx prisma validate
npx prisma generate
```

The read-only database preflight is available as `npm run db:preflight`. It requires `PREFLIGHT_DATABASE_URL`, reads migration history and schema/data checks in a read-only transaction, and never applies migrations or changes records. Remote hosts are rejected unless `PREFLIGHT_ALLOW_REMOTE=1` is explicitly set. This command was not run as part of this implementation.

PostgreSQL integration tests are opt-in and test-only. They require the dedicated, disposable local database named exactly `coy_discover_test` on port `5432`. Configure `TEST_DATABASE_URL` in the current PowerShell session only; the safety validator permits `localhost`, `127.0.0.1`, or `::1` and rejects connection-target overrides. On Windows, both the integration test setup and guarded test migration config verify that the `postgresql-x64-17` service owns the loopback listener on port `5432`. The check fails closed if PowerShell cannot verify the service, process ancestry, or listener; it does not request elevation.

Do not use an SSH tunnel, Windows port proxy, container port forward, or other local-to-remote forwarding for this workflow. A local hostname alone cannot prove that a port forward does not lead to a remote database, so use the local PostgreSQL service directly. Never use the normal Prisma config for local test migrations. The guarded `db:test:migrate` command uses only `TEST_DATABASE_URL`, validates its exact target, and runs the Windows service/listener preflight before applying local migrations. Once the local test database is prepared, run the integration tests in the same PowerShell session:

```powershell
npm run db:test:migrate
$env:RUN_POSTGRES_INTEGRATION_TESTS = "1"
npm run test:postgres
Remove-Item Env:TEST_DATABASE_URL
Remove-Item Env:RUN_POSTGRES_INTEGRATION_TESTS
```

The integration tests create and clean up their own test fixtures; seeded demo profiles may remain in the disposable test database. Never point `TEST_DATABASE_URL` at Neon, production, or a local tunnel to a remote database. `RUN_POSTGRES_INTEGRATION_TESTS` enables tests only; `test:postgres` does not run migrations. Do not configure either test-only variable in Vercel production.

The previous `.data/coy-state.json` file and other JSON backups are retained and are not read or imported by the PostgreSQL API routes. New sessions use fresh PostgreSQL state; old JSON swipe and match history is intentionally not migrated.

## API

All endpoints are implemented as Next.js App Router Route Handlers. Profile responses use this shape:

```ts
type Profile = {
  id: string;
  name: string;
  age: number;
  photo: string;
  bio: string;
  location: string;
  interests: string[];
};
```

### `POST /api/demo-session`

Creates or reuses an anonymous database-backed demo session and returns `204 No Content`. The opaque token is set only in the `coy-discover-demo` cookie, with `HttpOnly`, `SameSite=Lax`, `Path=/`, and an expiry 30 days in the future. The cookie is marked `Secure` in production. Valid existing sessions are reused without consuming the new-session rate limit.

### `GET /api/feed`

Requires the valid demo-session cookie and returns an array of profiles that session has not already swiped on. Previously liked and passed profiles are excluded. Inbound-like status is never included. Missing or expired sessions return `401`.

```json
[
  {
    "id": "p-01",
    "name": "Maya",
    "age": 24,
    "photo": "https://randomuser.me/api/portraits/women/11.jpg",
    "bio": "Collecting little bookstores, big playlists, and reasons to stay for one more coffee.",
    "location": "Brooklyn, NY",
    "interests": ["Indie films", "Coffee", "Bookstores"]
  }
]
```

### `POST /api/swipe`

Request:

```json
{
  "profileId": "p-02",
  "action": "like"
}
```

`action` must be `"like"` or `"pass"`. A successful non-match returns:

```json
{
  "action": "like",
  "matched": false
}
```

A mutual like returns the matched profile only when the match is established:

```json
{
  "action": "like",
  "matched": true,
  "profile": {
    "id": "p-02",
    "name": "Ethan",
    "age": 26,
    "photo": "https://randomuser.me/api/portraits/men/12.jpg",
    "bio": "Weekend climber, weeknight cook. Looking for a plus-one for the best tacos in the city.",
    "location": "NYU · Manhattan",
    "interests": ["Bouldering", "Cooking", "Live music"]
  }
}
```

Repeating the same swipe is idempotent and does not create another database record. If the repeated like already has a mutual match, the response reports `matched: true` and includes the matched profile. A conflicting second action returns `409`; malformed requests return `400`; profiles that are missing or not discoverable return `404`.

Swipes require the valid HttpOnly demo-session cookie bootstrapped by the frontend. The JSON request and success response formats are unchanged. Missing or expired sessions return `401`; rate-limited requests return `429`; an unavailable limiter returns `503`.

Status codes:

- `200` — request succeeded
- `400` — invalid JSON, invalid `profileId` / `action`, or an attempt to swipe on your own profile
- `401` — demo-session cookie is missing, invalid, or expired
- `404` — profile is missing or not discoverable
- `409` — profile was already swiped with a different action
- `429` — rate limit exceeded
- `500` — session lookup or database/API operation failed
- `503` — rate limiter is unavailable

Example API checks:

```bash
curl -c cookies.txt -X POST http://localhost:3000/api/demo-session
curl -b cookies.txt http://localhost:3000/api/feed
curl -b cookies.txt http://localhost:3000/api/matches
curl -b cookies.txt -X POST http://localhost:3000/api/swipe ^
  -H "Content-Type: application/json" ^
  -d "{\"profileId\":\"p-02\",\"action\":\"like\"}"
```

### `GET /api/matches`

Requires the valid demo-session cookie and returns an array of that session's profiles with mutual likes. Profiles are unique; no one-sided inbound-like data is exposed. Missing or expired sessions return `401`.

## Project structure

```text
app/
  api/
    demo-session/route.ts  # POST create or reuse a PostgreSQL demo session
    feed/route.ts          # GET discovery feed
    matches/route.ts       # GET mutual matches
    swipe/route.ts         # POST like/pass
  components/
    DiscoverApp.tsx        # Navigation and application views
    Icon.tsx               # Shared inline icons
    MatchDialog.tsx        # Mutual-match celebration
    ProfileCard.tsx        # Profile and pointer swipe gestures
  globals.css              # Responsive design system and animations
  layout.tsx               # Root layout and metadata
  page.tsx                 # App entry point
lib/
  db/                      # Prisma discovery services and demo-profile seed service
  seed-profiles.ts         # Mock profiles and private inbound likes
  store.ts                 # Retained JSON store; not used by the PostgreSQL API routes
  types.ts                 # Shared profile and swipe types
```

## Screenshots

The interface is designed for both desktop and mobile layouts. To capture screenshots, run the app locally and save images in `docs/screenshots/` (for example, `discover-desktop.png` and `discover-mobile.png`).
---

Built by [Nitish Gupta](https://github.com/Nitishh44) · [LinkedIn](https://www.linkedin.com/in/nitish-gupta-062333386)