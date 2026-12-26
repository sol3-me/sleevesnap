import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import cors from 'cors';
import path from 'path';
import { fileURLToPath } from 'url';
import { initDb } from './db.js';
import { createAuthMiddleware } from './auth.js';
import { createFirebaseVerifier } from './firebaseVerifier.js';
import { collectionRouter } from './routes/collection.js';
import { settingsRouter } from './routes/settings.js';
import { scanRouter } from './routes/scan.js';
import { searchGroupsByIntent, searchRouter, searchSimilarGroups, widerSleeveSearches } from './routes/search.js';
import { createCoverMatchesRouter } from './routes/coverMatches.js';
import { createCoversRouter } from './routes/covers.js';
import { createScanHistoryRouter } from './routes/scanHistory.js';
import { createLiveLookupRouter } from './routes/liveLookup.js';
import { createLandingRouter } from './routes/landing.js';
import { createArtistsRouter } from './routes/artists.js';
import { featuresRouter } from './routes/features.js';
import { createFirebaseConfigSource } from './firebaseConfigSource.js';
import { accessFor, startLiveConfig } from './liveConfig.js';
import { startLandingWarmup } from './services/landingCovers.js';
import { createStorageProvider } from './storage/index.js';
import { createCapturesRouter } from './routes/captures.js';
import { createOwnedArtistsRouter } from './routes/ownedArtists.js';
import { createOwnedArtistFiller } from './services/ownedArtists.js';
import { createSimilarAlbumsRouter } from './routes/similarAlbums.js';
import { createSimilarAlbums } from './services/similarAlbums.js';
import { createSimilarArtists } from './services/similarArtists.js';
import { createAlbumGenreFiller } from './services/albumGenres.js';
import { createRecordDetailsRouter } from './routes/recordDetails.js';
import { createCaptureWorker } from './services/captures/captureWorker.js';
import { fetchCover, fetchFrontCover } from './services/coverMatch.js';
import { createSwatchFiller } from './services/coverSwatches.js';
import { fetchArtistsOfAlbums, fetchBestKnownAlbums, fetchRecordDetails, fetchReleaseGroupArtist, fetchReleaseGroupGenres, fetchStudioAlbums } from './services/search/musicbrainzCatalogGateway.js';
import { identifyVinyl } from './services/visionProvider/index.js';
import { apiLimiter, createSignedInGuards } from './rateLimiters.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
// SERVER_PORT is the backend's own listen port for local dev, where the
// frontend (Vite, always :3000) and this server run as two separate
// processes — vite.config.ts's dev proxy already targets SERVER_PORT.
// PORT is the single-process port used in production/Docker (frontend and
// backend served together); it must NOT double as the local dev backend
// port, or it collides with Vite's hardcoded :3000.
const PORT = Number(process.env.SERVER_PORT ?? process.env.PORT ?? 3001);
const NODE_ENV = process.env.NODE_ENV ?? 'development';

// Core middleware
app.use(cors());
app.use(express.json({ limit: '20mb' }));

// Initialise database
initDb();

// Initialise storage provider
const storage = createStorageProvider();

// Serve locally stored cover art. Deliberately NOT behind auth: cover and
// scan images are loaded via <img> tags, which cannot send Authorization
// headers. Keys are unguessable UUIDs; signed URLs are the future upgrade.
// Deliberately NOT behind apiLimiter either: these are immutable static
// files, and the landing wall legitimately preloads the whole pool (~150
// small thumbnails) on a first visit, which would trip the 100/min API
// budget. Long-lived immutable caching means repeat visits and refreshes
// serve from the browser cache and don't re-request them.
const coversPath = process.env.STORAGE_LOCAL_PATH ?? path.join(process.cwd(), 'data', 'covers');
app.use('/covers', express.static(coversPath, { maxAge: '30d', immutable: true }));

// Every API route requires a signed-in user; verification only needs the
// Firebase project id (no service-account credentials).
const FIREBASE_PROJECT_ID = process.env.FIREBASE_PROJECT_ID;
if (!FIREBASE_PROJECT_ID) {
  console.error(
    '[server] FIREBASE_PROJECT_ID is not set. All API routes require Firebase Authentication — set it in .env to your Firebase project id.',
  );
  process.exit(1);
}
const signedIn = createSignedInGuards(createAuthMiddleware(createFirebaseVerifier(FIREBASE_PROJECT_ID)));

// Live limits and feature rollouts, editable in the Firebase console without
// a redeploy. Optional: without a key the app runs on its built-in defaults.
let liveConfigLoaded: Promise<void> = Promise.resolve();
const serviceAccountKey = process.env.FIREBASE_SERVICE_ACCOUNT_B64?.trim();
if (serviceAccountKey) {
  try {
    liveConfigLoaded = startLiveConfig(createFirebaseConfigSource(serviceAccountKey));
  } catch {
    // The error could quote part of the key, so it isn't logged.
    console.error('[server] FIREBASE_SERVICE_ACCOUNT_B64 is not a valid base64 service-account key; using default limits.');
  }
}

// Enough results to notice two albums sharing a name, which need a person to choose.
const CAPTURE_SEARCH_LIMIT = 10;
const captureWorker = createCaptureWorker({
  storage,
  identify: identifyVinyl,
  searchGroups: async (intent) => (await searchGroupsByIntent(intent, CAPTURE_SEARCH_LIMIT)).groups,
  searchSimilar: searchSimilarGroups,
});
// Resumes unfinished photos once everyone's real limits are known.
void liveConfigLoaded.finally(() => captureWorker.start());

const musicBrainzAppName = process.env.MUSICBRAINZ_APP_NAME ?? 'sleevesnap';

// Opening the collection fills in the genres of any new albums, for the record shelf.
const albumGenreFiller = createAlbumGenreFiller({
  fetchGenres: (releaseGroupId) => fetchReleaseGroupGenres(releaseGroupId, musicBrainzAppName),
});

// And what else its artists have made, to show what's missing.
const ownedArtistFiller = createOwnedArtistFiller({
  findArtists: (albumIds) => fetchArtistsOfAlbums(albumIds, musicBrainzAppName),
  fetchStudioAlbums: (artistId) => fetchStudioAlbums(artistId, musicBrainzAppName),
});

/** Enough that someone who has an artist's best-known album still gets a suggestion. */
const BEST_ALBUMS_PER_ARTIST = 3;
const findSimilarArtists = createSimilarArtists();
const findSimilarAlbums = createSimilarAlbums({
  findArtist: (albumId) => fetchReleaseGroupArtist(albumId, musicBrainzAppName),
  similarTo: findSimilarArtists,
  fetchBestAlbums: (artistIds) => fetchBestKnownAlbums(artistIds, BEST_ALBUMS_PER_ARTIST, musicBrainzAppName),
});

// Opening the collection also gets its covers ready for live lookup, so there's no wait at the shop.
const swatchFiller = createSwatchFiller({
  readPhoto: (key) => storage.get(key),
  fetchArt: (path) => fetchFrontCover(path, musicBrainzAppName),
});

// API routes
app.use(
  '/api/collection',
  signedIn.api,
  (req: Request, _res: Response, next: NextFunction) => {
    albumGenreFiller.kick();
    ownedArtistFiller.kick();
    if (req.user && accessFor(req.user).features.liveLookup) swatchFiller.kick(req.user.uid);
    next();
  },
  collectionRouter,
);
app.use(
  '/api/records',
  signedIn.api,
  createRecordDetailsRouter({ fetchDetails: (source) => fetchRecordDetails(source, musicBrainzAppName) }),
);
app.use('/api/settings', signedIn.api, settingsRouter);
app.use('/api/scan', signedIn.scan, scanRouter);
app.use('/api/scan-history', signedIn.api, createScanHistoryRouter(storage));
app.use('/api/search', signedIn.api, searchRouter);
app.use('/api/owned-artists', signedIn.api, createOwnedArtistsRouter(ownedArtistFiller));
app.use('/api/artists', signedIn.api, createArtistsRouter(findSimilarArtists));
app.use('/api/similar-albums', signedIn.api, createSimilarAlbumsRouter(findSimilarAlbums));
app.use('/api/features', signedIn.api, featuresRouter);
app.use('/api/live-lookup', signedIn.api, createLiveLookupRouter(swatchFiller));
app.use('/api/captures', signedIn.captures, createCapturesRouter(storage, captureWorker));
app.use('/api/covers', signedIn.api, createCoversRouter(storage));
app.use(
  '/api/cover-matches',
  signedIn.api,
  createCoverMatchesRouter({
    storage,
    fetchCover: (releaseGroupId) => fetchCover(releaseGroupId, musicBrainzAppName),
    widerSearches: widerSleeveSearches,
  }),
);

// Deliberately public: the logged-out landing page's cover wall. Serves
// only covers from the curated landing pool (never user data) and lazily
// warms that pool in the background on first hit.
app.use('/api/landing', apiLimiter, createLandingRouter(() => startLandingWarmup(storage)));

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok' });
});

// In production serve the built Vite frontend from the same process
if (NODE_ENV === 'production') {
  const distPath = path.join(__dirname, '..', 'dist');
  app.use(express.static(distPath));
  // Express 5/path-to-regexp rejects bare '*' routes; use middleware fallback instead.
  app.use(apiLimiter, (_req, res) => {
    res.sendFile(path.join(distPath, 'index.html'));
  });
}

app.listen(PORT, '0.0.0.0', () => {
  console.log(`[server] Listening on http://0.0.0.0:${PORT} (${NODE_ENV})`);
});
