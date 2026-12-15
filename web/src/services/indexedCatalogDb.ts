import { IptvVodItem, MediaItem } from '../types';

const DB_NAME = 'fluxhub_catalog_db';
const DB_VERSION = 1;
const STORE_IPTV = 'iptv_catalog';
const STORE_SERVER = 'server_catalog';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_IPTV)) {
        db.createObjectStore(STORE_IPTV, { keyPath: 'key' });
      }
      if (!db.objectStoreNames.contains(STORE_SERVER)) {
        db.createObjectStore(STORE_SERVER, { keyPath: 'serverType' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('IndexedDB open failed'));
  });
}

export async function saveIptvCatalogToDb(items: IptvVodItem[]): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_IPTV, 'readwrite');
      tx.objectStore(STORE_IPTV).put({
        key: 'default',
        items,
        syncedAt: Date.now(),
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore storage errors
  }
}

export async function loadIptvCatalogFromDb(): Promise<{
  items: IptvVodItem[];
  syncedAt: number | null;
}> {
  try {
    const db = await openDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE_IPTV, 'readonly');
      const req = tx.objectStore(STORE_IPTV).get('default');
      req.onsuccess = () => {
        const res = req.result as { items?: IptvVodItem[]; syncedAt?: number } | undefined;
        resolve({
          items: Array.isArray(res?.items) ? res.items : [],
          syncedAt: res?.syncedAt ?? null,
        });
      };
      req.onerror = () => resolve({ items: [], syncedAt: null });
    });
  } catch {
    return { items: [], syncedAt: null };
  }
}

export async function saveServerCatalogToDb(
  serverType: string,
  items: MediaItem[]
): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_SERVER, 'readwrite');
      tx.objectStore(STORE_SERVER).put({
        serverType,
        items,
        syncedAt: Date.now(),
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore
  }
}

export async function loadServerCatalogFromDb(serverType: string): Promise<{
  items: MediaItem[];
  syncedAt: number | null;
}> {
  try {
    const db = await openDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE_SERVER, 'readonly');
      const req = tx.objectStore(STORE_SERVER).get(serverType);
      req.onsuccess = () => {
        const res = req.result as { items?: MediaItem[]; syncedAt?: number } | undefined;
        resolve({
          items: Array.isArray(res?.items) ? res.items : [],
          syncedAt: res?.syncedAt ?? null,
        });
      };
      req.onerror = () => resolve({ items: [], syncedAt: null });
    });
  } catch {
    return { items: [], syncedAt: null };
  }
}

export async function loadAllServerCatalogsFromDb(): Promise<MediaItem[]> {
  try {
    const db = await openDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE_SERVER, 'readonly');
      const req = tx.objectStore(STORE_SERVER).getAll();
      req.onsuccess = () => {
        const rows = (req.result as Array<{ items?: MediaItem[] }>) || [];
        resolve(rows.flatMap((r) => (Array.isArray(r.items) ? r.items : [])));
      };
      req.onerror = () => resolve([]);
    });
  } catch {
    return [];
  }
}
