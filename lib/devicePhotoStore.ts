import type { PhotoStore } from './keptPhoto';

const STORE = 'photos';

async function run<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const opening = indexedDB.open('sleevesnap', 1);
    opening.onupgradeneeded = () => opening.result.createObjectStore(STORE);
    opening.onsuccess = () => resolve(opening.result);
    opening.onerror = () => reject(opening.error);
  });
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = db.transaction(STORE, mode);
      const request = action(transaction.objectStore(STORE));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    db.close();
  }
}

/** Photos in this browser's own storage. IndexedDB, because localStorage is too small for an uploaded photo. */
export const devicePhotoStore: PhotoStore = {
  get: (key) => run<string | undefined>('readonly', (store) => store.get(key)),
  set: async (key, photo) => void (await run('readwrite', (store) => store.put(photo, key))),
  delete: async (key) => void (await run('readwrite', (store) => store.delete(key))),
};
