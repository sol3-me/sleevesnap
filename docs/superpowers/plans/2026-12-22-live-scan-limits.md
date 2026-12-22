# Live scan limits implementation plan

**Goal:** change AI-scan limits, admins, the Gemini model and feature rollouts from Firebase Remote Config, with no redeploy.
**Spec:** `docs/superpowers/specs/2026-12-22-live-scan-limits-design.md`
**Architecture:** `server/liveConfig.ts` owns parsing, fallback and per-user access and knows nothing about Firebase. `server/firebaseConfigSource.ts` is the only Remote Config code. Routes ask `accessFor(user)`.
**Execution:** inline, one branch off main (`feat/live-scan-limits`), red commit then green.

## Constraints

- Reload every 60 seconds. A failed load or invalid value keeps the last good one; nothing loaded means env/default values and **no admins**.
- Admin and per-person rules need a **verified** email, matched case-insensitively.
- Limit order: person, then admin, then default.
- Feature rollouts are `off`, `admins` or `everyone`; anything else means the last good value, initially `off`.

## Tasks

1. **Config core.** `getLiveConfig()`, `refreshLiveConfig(source)`, `startLiveConfig(source)`, `accessFor(user): { limit, isAdmin, features: { liveLookup } }`. Tests in `server/liveConfig.test.ts`.
2. **Quota.** `db.ts` gains `refundUserVisionCall` and `resetUserVisionCalls`. `scan.ts` checks before counting, returns `limitReached`, refunds when no provider answered, adds `canReset` and `POST /quota/reset`. Removes `X-Vision-Admin-Key`.
3. **Features.** `GET /api/features` returns `{ liveLookup }`. Tests cover admin, ordinary user, unverified email and signed out.
4. **Firebase source and deploy.** `FIREBASE_SERVICE_ACCOUNT_B64` in `deploy.yml`, `docker-compose.yml`, `.env.example`.
5. **Client.** Settings shows today's usage and, for admins, the reset button. The scanner explains a reached limit with the local reset time.

## Review focus

- Unverified account using an admin's email: treated as an ordinary user.
- Parameter deleted in the console: returns to the default, not the old value.
- Limit of 0: blocks AI scans, and isn't read as "unset".
- Lowered limit below today's usage: remaining shows 0, never negative.
- Reset while a scan is in flight that then fails: count stays at 0.
