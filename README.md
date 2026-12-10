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
- JSON file persistence using Node.js filesystem APIs

No additional runtime packages or external authentication are required. Portrait placeholders are loaded from Random User.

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

No environment variables are required. The persistent `coy-state.json` file is stored in the project's `.data/` directory, which is ignored by Git. To reset the local demo state, stop the server and remove that specific file. On its next request, the app creates fresh state with a seeded mutual match for profile `p-08`.

Set `DATABASE_WRITES_PAUSED=1` to temporarily reject `POST /api/swipe` with `503 Service Unavailable` (`Cache-Control: no-store`, `Retry-After: 60`). Feed and matches reads continue to work; if no state file exists, reads use the seeded state in memory without creating it. Other values do not pause writes.

The JSON store serializes requests within the Node.js process and writes updates to a temporary file before atomically replacing the state file. It is intended for this single-user, single-instance assignment app. A multi-instance or serverless deployment should use a shared transactional database instead.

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

### `GET /api/feed`

Returns an array of profiles the current user has not already swiped on. Previously liked and passed profiles are excluded. Inbound-like status is never included.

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

Repeating the same swipe is idempotent. A conflicting second action returns `409`; malformed requests return `400`; unknown profile IDs return `404`.
Repeating an already-recorded like does not re-trigger the match result. The matches endpoint remains the
source of truth for the deduplicated list of mutual matches.

Status codes:

- `200` — request succeeded
- `400` — invalid JSON or invalid `profileId` / `action`
- `404` — `profileId` is not a seeded profile
- `409` — profile was already swiped with a different action
- `503` — swipe writes are temporarily paused
- `500` — feed, match, or persistence operation failed

Example API checks:

```bash
curl http://localhost:3000/api/feed
curl http://localhost:3000/api/matches
curl -X POST http://localhost:3000/api/swipe ^
  -H "Content-Type: application/json" ^
  -d "{\"profileId\":\"p-02\",\"action\":\"like\"}"
```

### `GET /api/matches`

Returns an array of profiles with mutual likes. Profiles are unique; no one-sided inbound-like data is exposed.

## Project structure

```text
app/
  api/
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
  seed-profiles.ts         # Mock profiles and private inbound likes
  store.ts                 # Validated JSON persistence and match logic
  types.ts                 # Shared profile and swipe types
```

## Screenshots

The interface is designed for both desktop and mobile layouts. To capture screenshots, run the app locally and save images in `docs/screenshots/` (for example, `discover-desktop.png` and `discover-mobile.png`).
