# sleevesnap TODO

Ben's running backlog of next-up ideas — not exhaustively planned, just captured so nothing gets lost between sessions. For implemented/in-progress work with more design detail, see `project-roadmap.md` and `ux-improvement-plan.md`.

_Captured 2026-07-16, right after Firebase Authentication merged to main. Reorganized 2026-07-21 by expected implementation effort (was previously grouped by topic — topic is now a bracketed tag per item instead) so the quickest wins are easy to grab first._

## Current direction (2026-12-22)

SleeveSnap is a field guide for records: "do I own this album?", answered in the shop. Albums, not pressings. MusicBrainz is the source of truth, except for albums it doesn't have or that couldn't be found: those are saved as unmatched, under a title and artist the user approves, and matched later from the album page. Discogs is an outbound link. The audience for now is Ben plus a small test group.

1. **Live scan limits and reset**: `docs/superpowers/specs/2026-12-22-live-scan-limits-design.md` (closes #3)
2. **"Do I own this?" answer when checking one sleeve**: the scanner only recognises an owned album if the photo matches a stored one. Results should also say "Owned" when the album is in the collection.
3. **Bulk capture and review tray**: `docs/superpowers/specs/2026-12-22-bulk-capture-design.md`
4. **Real-world test**: Ben and testers capture real crates; try shelf and floor photos through the same tray. Use the phone test page to measure live outline detection on the same records.
5. **Live lookup**: point the camera at a sleeve and see whether you own it, with no photo and no AI. Built, behind the `live_lookup` rollout setting (`off` until changed): Ben only (`admins`) first, then `everyone` when he decides.
   - The phone finds the sleeve, straightens it and compares it with a tiny copy of each owned cover (`lib/liveLookup.ts`). OpenCV isn't needed, so `feature/auto-capture-poc` is only of interest for its auto-fire and phone test page.
   - Owned: green outline and "You've got this". Not recognised: "Not sure about this one". Never say "you don't own this" from a failed match alone.
   - Measured on imitation photos only, half of them of albums not owned. Outlined in 61 to 81% of frames, then recognised in 75 to 93%. The only wrong ticks shared the owned cover's artwork, such as a single and its album.
   - Missing: the same figures from real sleeves in a real shop, and recognising sleeves whose edges blend into what's behind them.
   - Photos are straightened to the sleeve's corners after the shot (`lib/sleeveCorners.ts`), for everyone. A toggle on the camera switches it off. Next: draggable corners for the ones it misses.
   - The scan's own first check still uses the older 64-bit fingerprint. Live lookup's comparison could replace it.
6. **Tick off an artist's albums**: shipped. One tap per album, any edition counts, studio albums first. "Add all" may come later, on the artist page only, behind an "Are you sure?" that states how many albums will be added.
7. **Similar artists**: shipped on the artist page, from ListenBrainz (`server/routes/artists.ts`). Its labs server gives no promises about staying up, so the page works without it. Albums by similar artists are also on the album page ("If you like X") and on Discover, next to the artists you're closest to finishing. Possible next step: a "Not interested" option for suggestions.
8. **Matching by cover art**: the scan and "Find a match" compare the user's photo with official covers on the server (`server/services/coverMatch.ts`), and search wider until one matches. A cover that doesn't match is never called wrong. Missing: the "Add many" tray, and accuracy figures from real photos of real sleeves.
9. **Imports from other services**, then an **admin dashboard** once user numbers justify it.

Ideas for later:

- **Special editions as "foil cards"**: a shiny extra on an album you've ticked off, never a separate thing to complete. Owning either the standard or the special edition counts as having the album.
- **"New" on a finished artist's next album**: when a finished artist releases something, they come back on Discover as "12 of 13" with nothing to say why. Needs the app to remember who was finished.
- **Spinning record loader**: a cartoon record player instead of the progress bar while scanning and searching. Polish before going live.

## Recently shipped

- [x] Landing follow-up (b): About page (2026-07-23) — new `/about` route (public router only, same as `/login`/`/signup`), linked from an "About" entry in the landing header nav (next to Sign in/Scan, not the footer). Shares the landing page's cover-wall background (extracted the fetch/tile logic into `hooks/useLandingWall.ts` + `components/LandingWallBackground.tsx` so both views use the same thing); logo/title in the page header now links back home. Covers the record-store use case ("can't remember if I already own this") plus the ownership-ethos paragraph, and explains the project is open source on GitHub, designed/built by sol3uk, with links to both. No em dashes in the copy per Ben's ask. Note: the original cut paragraph text was never committed anywhere (not in the repo, not in this TODO), so the copy is freshly drafted in the established brand voice (see `landing-page-design.md`) — Ben should review/edit it, it's not a recovered original.
- [x] Let the user pick their own collection cover image (2026-07-23, PR #15, merged to main) — upload-from-device or revert-to-MusicBrainz per record via a new `cover_source` column, `PATCH /api/collection/:id/cover` endpoint, and a cover-picker modal on each collection card. Crop/position adjustment for the uploaded photo remains a separate deferred item (see Large below).
- [x] User settings/preferences page (2026-07-22) — grew the existing `/settings` stub (previously just Danger Zone) with: a read-only Account section (avatar/name/email/provider, reusing `getProviderLabel`, now extracted to `lib/authProviderLabel.ts`); the collection card-size preference (S/M/L) moved from localStorage to a new server-side `user_settings` table so it follows the account across devices; and a Data section with collection Export (downloads a JSON backup) and Import (restores from that file via a new bulk `POST /api/collection/import` endpoint — client-side looping individual POSTs would have blown through `apiLimiter`'s 100 req/min cap for any real collection). Verified live against the Firebase Auth Emulator (see Emulator item below) — signed up, changed card size, reloaded and confirmed it persisted, exported, and re-imported successfully.
- [x] Local Firebase Emulator Suite for dev (found already shipped as `#8` on 2026-07-22 while verifying the settings page above — this TODO entry was stale) — `lib/firebase.ts` connects to the Auth Emulator when `VITE_USE_FIREBASE_EMULATOR=true`; the server side also needs `FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099` set (firebase-admin picks this up automatically) or every request 401s even with a valid emulator token — worth documenting somewhere more visible than this note. Firestore emulator remains unneeded/unexplored (still no Firestore usage anywhere).
- [x] Clear collection with confirm (2026-07-21, `#7`, merged to main) — confirm dialog before clearing the whole collection.
- [x] Redo the card "size" slider (2026-07-21, `#6`, merged to main) — replaced with an S/M/L control.
- [x] "Show releases" one click too many (2026-07-16/2026-07-22) — quick-add (collect straight from the collapsed group card) shipped on `feature/group-releases-by-format-year`. The auto-expand-single-release half shipped first (`#5`, merged to main) but was then removed on that same branch (2026-07-22) as a side effect of deferring format/release-count fetching to expand-time — `totalReleases` isn't known before a group is expanded anymore, so there's nothing to auto-expand on. If single-release groups still feel like friction, revisit as its own idea once the new lazy-search data model has settled.
- [x] Show the site's release/version number somewhere (2026-07-21) — shipped as part of going public: build-time `__APP_VERSION__` (from `package.json`, injected via Vite) as a fallback, live-fetched from the GitHub Releases API once a release exists. See sidebar credit block in `components/Layout.tsx`.
- [x] Show auth provider type (Google/GitHub/email) next to the user's email in the UI (2026-07-21) — shipped in the same pass, reads `user.providerData[0].providerId`.
- [x] Add "made by sol3uk" next to the "powered by musicbrainz" credit line (2026-07-21) — shipped in the sidebar credit block (desktop only; left the mobile header alone since it was already tight after the squish fix).
- [x] Make the "snap" capture animation clearer/more noticeable and let it linger longer (2026-07-16, not previously checked off here) — slowed further and given ~500ms more linger; outline reworked twice since (text-stroke → stacked-text → text-shadow) for evenness.

## Trivial (single file/line, no design decisions)

_(none currently outstanding — this tier gets drained fast, check back after the next planning pass)_

## Quick (small, scoped, single feature area)

_(none currently outstanding — see Recently shipped below)_

## Medium

- [ ] **[Account & user management]** Delete account request flow
- [ ] **[Legal/trust]** T&Cs and privacy policy
- [ ] **[Branding]** Standardise and improve the looks of the validation emails the user gets, as well as the landing page after validation, they're currently all very generic

## Large

- [ ] **[Collection & UI polish]** Detail page for a release and for a release group (ties to `ux-improvement-plan.md` §3.2's planned `/collection/:id` detail view)
- [ ] **[Collection & UI polish]** Basic crop/position adjustment for the self-picked collection cover image (nothing fancy, but image-manipulation UI is fiddly even so)
- [ ] **[Observability]** General custom-event telemetry: scans (success/fail), MusicBrainz timeouts/errors, etc. — `services/telemetry.ts` today is just a `console.log` shim (mirrors `server/logger.ts`'s bracket-tag style), not a real event pipeline, so this is new infra, not an upgrade
- [ ] **[Observability]** Telemetry for which accounts are using AI vision tokens (cost/usage attribution per user — the daily vision quota is now per-user, so this is about spend visibility, not fairness) — depends on the general telemetry item above existing first
- [ ] **[Observability]** Consider adding back a deployment-wide vision-spend ceiling — moving the AI-scan quota to per-user (2026-07-16) removed the old shared counter's hard cap on total vision-API spend; VISION_DAILY_LIMIT now bounds each user individually, so spend scales with active users
- [ ] **[Observability]** Uptime alerts + health checks (Ben mentioned "pangolin?" as a possible tool to look into)

## Undecided / blocked on other work

- [ ] **[Scan & capture]** Auto-capture the sleeve on detection instead of manual align-and-press (2026-07-23) — research done, see `auto-capture-research.md`. Recommendation: prototype with jscanify against real sleeves first to validate detection reliability, then (if it holds up) replace with a hand-rolled OpenCV.js contour pipeline on a custom-trimmed `core`+`imgproc`-only build to keep bundle size sane; manual shutter stays as a fallback either way. Now part of **Live lookup** in Current direction above.
- [ ] **[Growth & onboarding]** Landing follow-up (a): "Try a demo scan" currently scrolls to the looping animation — re-point it at real guest mode when that ships (blocked on guest mode below, not a sizing issue)
- [ ] **[Growth & onboarding]** Demo/guest-mode-with-transfer-on-signup — agreed direction, needs its own design pass (see `ux-improvement-plan.md`'s Firebase Auth update note)
- [ ] **[Growth & onboarding]** Import collection in batch *from another source* (format/approach still undecided — Discogs CSV import was floated in `ux-improvement-plan.md` §3.5 as one option). Note: this is distinct from the JSON export/import shipped in the settings page (see Recently Shipped) — that's a sleevesnap-to-sleevesnap backup/restore format, not an ingest path for a Discogs/Spotify/etc. export.
- [ ] **[Developer experience]** Firestore as a data store — exploratory only, not decided. We currently have zero persistence inside Firebase (SQLite via better-sqlite3 handles collection/scan-history/quota); this is just a "how would local dev even look" question raised in passing, not a plan to migrate. If it ever becomes real, it rides on the same Emulator Suite already shipped (see Recently Shipped) — Firestore emulator specifically is still unexplored.
- [ ] **[Social]** Share collections with other users
- [ ] **[Social]** Public profiles

## Growth & onboarding — already shipped (kept for history)

- [x] Improved landing page with a feature demo (2026-07-16) — shipped: logged-out front door with an album-art wall (randomised from a curated 36-album pool in `server/services/landingPool.ts`, served self-hosted by the public `/api/landing/covers` endpoint riding the existing cover cache), ownership-ethos hero ("Your music. Actually yours."), scripted phone scan-demo loop, and trust-chip footer. Design chosen from three pitched concepts: manifesto-led hero + chip footer.
- [x] Landing pool one-off grab (2026-07-16) — pool grown to 158 albums; `npm run warm:landing` fetches every uncached cover once (idempotent, 1.2s spacing) into our own storage, so the wall never touches MusicBrainz at page-view time; covers persist on the `sleevesnap_data` Docker volume in prod (run the warm script once there, lazy request-time warmup remains as backstop). Wall selection is now client-side: one fetch of the pool, RNG-into-hash-set picks unique covers, 20/30/40 tiles by viewport breakpoint
