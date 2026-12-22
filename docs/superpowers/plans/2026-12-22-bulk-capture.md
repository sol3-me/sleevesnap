# Bulk Capture Implementation Plan

> **For agentic workers:** implement task by task; steps use checkbox (`- [ ]`) syntax. Commit failing tests before the code that passes them.

**Goal:** Photograph records back to back, have the server identify them, and approve them from a tray that survives a lost phone.

**Architecture:** Photos are saved with a `capture_items` row, and one in-process worker moves rows through AI and MusicBrainz, saving after each paid step. The client only uploads, polls and approves.

**Tech stack:** Express 5, better-sqlite3, Jimp, React 19, TanStack Query, `node:test`.

**Spec:** `docs/superpowers/specs/2026-12-22-bulk-capture-design.md`

**Delivery:** two PRs, each branched off main. PR 1 is the server and changes nothing visible. PR 2 is the camera and tray.

## Global constraints

- Statuses: `queued`, `waiting_for_scans`, `identified`, `ready`, `needs_choice`, `possibly_owned`, `unrecognised`, `failed`.
- `ready` needs confidence >= 0.85 and one unambiguous artist and title match.
- 60 uploads a minute, 500 items per person, 3 attempts, 2 second polling while work is running.
- Every query is scoped to the caller. No emails in logs.
- One AI call per photo, except a crash during the call itself.

## Decisions the spec left open

- The photo match runs during upload, not in the worker. It is free and local, and it means a fingerprint is always stored, so "Not this one" can go straight to AI.
- Two albums with the same artist and title (Weezer) need a choice. An album beats a single of the same name.
- The row keeps the uploader's verified email so that their own limit still applies after a restart. It goes when the row is deleted.
- An owned album is removed from the tray when added, and reported as already owned.
- Failed steps wait 30 seconds, then 60, before the next attempt, so a short outage doesn't use up all three.

## Review focus

- MusicBrainz down for minutes: the photo is retried without a second AI call.
- The same upload sent twice at once: one row, one photo.
- A client id containing a path: rejected, and never used as a filename.
- An item discarded while it is being identified: it does not come back.
- Two photos of one album added together: one record, one "already owned".

## PR 1: server

### Task 1: Confident matching

**Files:** `server/services/captures/matchAlbum.ts`, `matchAlbum.test.ts`

**Produces:** `findConfidentMatch(guess: VisionScanResult, groups: CaptureGroup[]): CaptureGroup | null`

- [ ] Tests: exact match; case, punctuation, accents and leading "The" ignored; confidence 0.84 gives null; different title gives null; two same-named albums give null; album beats single; title with no letters or digits gives null.
- [ ] Implement, run `npm run test:capture-match`, commit.

### Task 2: Storage and worker

**Files:** `server/db.ts` (table), `server/visionQuota.ts` (`todayKey`, moved from `scan.ts`), `server/services/captures/captureStore.ts`, `captureWorker.ts`, `captureWorker.test.ts`

**Produces:** `createCaptureWorker(deps): { kick(): void; drain(): Promise<void>; start(): void }`, where `deps` has `storage`, `identify`, `searchGroups`, and optional `now` and `retryDelayMs`.

- [ ] Tests: ready; unsure; second guess used only when the first finds nothing; not a sleeve; AI called once when MusicBrainz fails then recovers; failed after 3 attempts; unanswered AI call refunded; limit pauses and a reset resumes; a restarted worker finishes the work with the person's own limit; users take turns; discarded mid-flight stays gone.
- [ ] Implement, run `npm run test:capture-worker`, commit.

### Task 3: API

**Files:** `server/routes/captures.ts`, `captures.test.ts`, `server/rateLimiters.ts` (`captureLimiter`), `server/index.ts`

- `POST /` `{ id, photo }` returns 202 and the item
- `GET /` returns `{ items, isRunning }`
- `PATCH /:id` `{ action: 'choose', group } | { action: 'not_this_one' } | { action: 'retry' }`
- `POST /add` `{ ids }` returns `{ added, alreadyOwned, skipped }` as id lists
- `DELETE /:id` returns `{ success: true }`

- [ ] Tests: saved before replying; duplicate upload; bad id; bad image; full tray; photo match; other users' items hidden and untouchable; choosing; rejecting a possible match; adding, already owned, duplicates in one request, not ready; discarding removes the photo.
- [ ] Implement, run `npm run test:captures`, then the whole suite, commit.

## PR 2: camera and tray

### Task 4: Client logic

**Files:** `types.ts`, `services/captureService.ts`, `lib/captureTray.ts`, `lib/uploadQueue.ts`, tests beside each

- `groupTray(items, collection)` sorts items into the tray's sections and flags owned albums.
- `createUploadQueue({ upload, onChange })` uploads two at a time, retries with the same id, and reports taken, uploading and failed.

### Task 5: Screens

**Files:** `components/BulkCapture.tsx`, `views/ReviewView.tsx`, `views/ScanView.tsx`, `components/Layout.tsx` (badge), `router.tsx` (`/review`), `hooks/useCaptures.ts`

- [ ] Check in a browser at phone width with fake AI and MusicBrainz, then by hand on a phone.
