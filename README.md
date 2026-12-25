# sleevesnap

Point your phone at a record sleeve and it lands in your collection — title, artist, year, and artwork identified automatically, with an AI vision fallback when a straightforward lookup doesn't find a match.

## Tech Stack

- **Frontend:** [React 19](https://react.dev/) + [TanStack Router](https://tanstack.com/router) on [Vite](https://vitejs.dev/), styled with [Tailwind CSS 4](https://tailwindcss.com/)
- **Backend:** [Express 5](https://expressjs.com/) + [better-sqlite3](https://github.com/WiseLibs/better-sqlite3)
- **Auth:** [Firebase Authentication](https://firebase.google.com/docs/auth) (Google, GitHub, email/password), verified server-side per request
- **Catalog data:** [MusicBrainz](https://musicbrainz.org/), with optional [Discogs](https://www.discogs.com/developers) and [Last.fm](https://www.last.fm/api) enrichment
- **AI vision fallback:** [Gemini](https://ai.google.dev/), then [OpenRouter](https://openrouter.ai/), used only when a direct catalog match fails
- **Storage:** local filesystem for cover art (a Docker volume), no external object storage
- **Deployment:** Docker → self-hosted runner via GitHub Actions, with PR-labeled [automatic versioned releases](.github/workflows/auto-release.yml)

## Getting Started

### Prerequisites

- Node.js
- A [Firebase](https://console.firebase.google.com/) project with Authentication enabled
- Optional: a [Discogs](https://www.discogs.com/settings/developers) token, [Last.fm](https://www.last.fm/api/account/create) API key, and/or [Gemini](https://aistudio.google.com/apikey)/[OpenRouter](https://openrouter.ai/settings/keys) API key for enrichment and the AI vision fallback

### Installation

```bash
git clone https://github.com/sol3-me/sleevesnap.git
cd sleevesnap
npm install
```

### Configuration

Copy the example env file and fill in your values:

```bash
cp .env.example .env
```

See [`.env.example`](.env.example) for the full list of variables and what each does — only `FIREBASE_PROJECT_ID` and the `VITE_FIREBASE_*` web app config are required; everything else (Discogs, Last.fm, vision APIs) is optional and degrades gracefully when left blank.

### Development

Run the frontend and API as two separate processes:

```bash
npm run dev:server   # API on :3001 (terminal 1)
npm run dev          # frontend on :3000, proxies /api and /covers (terminal 2)
```

#### Firebase Auth Emulator (optional)

By default, local dev talks to the real Firebase project — fine for most work, but signing in as a test account means creating one for real. To test sign-in flows (including a signup you can freely break) without touching production Auth:

```bash
npm run dev:emulators   # Auth emulator on :9099, Emulator UI on :4000 (its own terminal)
```

Then set `VITE_USE_FIREBASE_EMULATOR=true` and `FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099` in `.env` and restart `dev`/`dev:server`. Google and GitHub sign-in both fall back to a local fake account picker in emulator mode — no real OAuth credentials needed. User data persists across restarts in `.firebase-emulator-data/` (gitignored); delete that directory to start fresh.

### Live config (optional)

Scan limits, admins, the AI models and feature rollouts can be changed in the Firebase console and take effect within about a minute, with no redeploy.

1. Create a service account with only the **Firebase Remote Config Viewer** role, download its JSON key, and set `FIREBASE_SERVICE_ACCOUNT_B64` to the base64 of that file.
2. In Remote Config, switch to the **Server** template (it's separate from the client one) and add any of these string or JSON parameters:

| Parameter | Example | If missing |
|---|---|---|
| `scan_limits` | `{"default": 5, "adminLimit": 500, "admins": ["you@example.com"], "people": {"tester@example.com": 100}}` | `VISION_DAILY_LIMIT`, no admins |
| `gemini_model` | `gemini-3.5-flash-lite` | `gemini-3.5-flash-lite` |
| `openrouter_model` | `anthropic/claude-haiku-5.5` | `openai/gpt-6-luna` |
| `live_lookup` | `off`, `admins` or `everyone` | `off` |
| `sleeve_straightening` | `off`, `admins` or `everyone` | `everyone` |

Admin and per-person rules only apply to accounts with a verified email. An invalid value is ignored and the last good one stays in use.

### Production Build

```bash
npm run build
npm start
```

### Docker

```bash
docker build -t sleevesnap .
```

See [`Dockerfile`](Dockerfile) for build-arg and runtime env var details.

### Testing

```bash
npm test
```

## License

[PolyForm Noncommercial License 1.0.0](LICENSE) — free for personal/noncommercial use; commercial use requires a separate license from the author.
