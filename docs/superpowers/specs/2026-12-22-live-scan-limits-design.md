# Live scan limits and reset

**Status:** approved by Ben 2026-12-22.

## Why

Production allows every account 5 AI scans a day. That blocks bulk capture, and changing it means a redeploy. Ben wants to change limits live, give himself and a small test group more, and reset his own usage whenever he likes. Also closes issue #3 (visible limit, blocked at zero, explained).

**Goals:** change limits from a dashboard with no redeploy; per-person limits; one-tap reset for admins; a clear message at zero.
**Not now:** our own admin dashboard, paid tiers, a deployment-wide spend cap (stays on the backlog).
**Must not happen:** a config outage stops scanning, or removes all limits.

## Approaches

| Option | For | Against |
|---|---|---|
| **Firebase Remote Config (chosen)** | Same console and SDK we already use; free up to 100,000 fetches a day; has a publish button and defaults for outages | Server support is labelled Preview; needs a service-account key; the server polls rather than being pushed changes |
| Hosted flag service (ConfigCat, PostHog, Statsig) | Built for this; free tiers | Another vendor and account for a handful of values |
| Self-hosted flags (Unleash, Flagsmith, GrowthBook) | Full control | Another service to run and update |
| GitHub variables/secrets | Already there | Needs a redeploy, which rules it out |

A `getConfig()` wrapper is the only code that knows about Firebase, so switching later touches one file.

## Behaviour

Remote Config holds three parameters:

- `scan_limits` (JSON): `{ "default": 5, "admins": ["…"], "adminLimit": 500, "people": { "tester@example.com": 100 } }`
- `gemini_model` (string): the vision model name. `gemini-2.5-flash` is hardcoded today and reportedly retired on 1 Dec 2026; this makes the next change a config edit.
- `live_lookup` (string): `off`, `admins` or `everyone`. Who sees the live capture prototype. Missing or never loaded means `off`. The client reads it from `GET /api/features`.

Rules:

- The server reloads the template every 60 seconds (1,440 fetches a day), so "live" means within about a minute.
- A failed reload keeps the last good values. If nothing has ever loaded, use `VISION_DAILY_LIMIT` and the built-in model name, with no admins.
- Invalid JSON or a negative or non-numeric limit is ignored and logged; the last good value stays.
- Emails match case-insensitively, and only when Firebase says the email is **verified**. Otherwise anyone could sign up with Ben's address and become admin.
- `GET /api/scan/quota` adds `canReset`.
- `POST /api/scan/quota/reset` clears the caller's own count for today. Non-admins get 403.
- Settings shows "Reset my AI scans" only when `canReset` is true. Hiding the button is cosmetic; the server check is the protection.
- At zero, a scan returns `limitReached: true` and does not increase the count. The scanner says so, explains that each AI scan costs money, gives the reset time (midnight UTC), and still offers manual search. Matching against your own collection still works, because it costs nothing.
- If both AI providers fail, the scan is refunded.
- The unused `X-Vision-Admin-Key` bypass is removed.

## Setup Ben does

1. Create a service account that can only read Remote Config, and download its key. The role is **Firebase Remote Config Viewer** (`roles/cloudconfig.viewer`).
2. Save the key, base64-encoded, as the GitHub secret `FIREBASE_SERVICE_ACCOUNT_B64`. Base64 because the deploy writes a one-line-per-value env file. This needs one last deploy.
3. Create the parameters in the Firebase console, in the **Server** template (it's separate from the client one).

Without the key, for example in local dev, the app runs on defaults.

## Tests first

Limit lookup (default, person, admin, unverified email, mixed case, bad JSON); fallback when the fetch fails; reset by admin, non-admin and across users; the count not rising at zero; refund when both providers fail.

## Left to the builder

File layout, log wording, exact copy.
