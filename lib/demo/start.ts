import { setApiHandler } from '../apiFetch';
import { createDemoBackend, type DemoAlbumFile, type DemoCatalog, type DemoState } from './backend';
import { hashPhoto } from './photoHash';

const STATE_KEY = 'sleevesnap:demo';

async function loadFile<T>(path: string): Promise<T> {
  const res = await fetch(`/demo-data/${path}`);
  if (!res.ok) throw new Error(`Demo data answered ${res.status}`);
  return res.json();
}

const albums = new Map<string, Promise<DemoAlbumFile>>();
function loadAlbum(albumId: string): Promise<DemoAlbumFile> {
  const known = albums.get(albumId);
  if (known) return known;
  const loading = loadFile<DemoAlbumFile>(`albums/${encodeURIComponent(albumId)}.json`);
  albums.set(albumId, loading);
  loading.catch(() => albums.delete(albumId));
  return loading;
}

/** Answers every API call from this browser. Changes are kept until the tab is closed. */
export function startDemo(): void {
  setApiHandler(
    createDemoBackend({
      loadCatalog: () => loadFile<DemoCatalog>('catalog.json'),
      loadAlbum,
      hashPhoto,
      readState: () => {
        try {
          return JSON.parse(window.sessionStorage.getItem(STATE_KEY) ?? 'null') as DemoState | null;
        } catch {
          return null;
        }
      },
      saveState: (state) => {
        try {
          window.sessionStorage.setItem(STATE_KEY, JSON.stringify(state));
        } catch {
          // Storage is blocked or full of photos. Changes still last until the page is reloaded.
        }
      },
    }),
  );
}
