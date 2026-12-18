// Photos des activités ajoutées à la main.
// - la photo en bonne qualité reste sur l'appareil (IndexedDB) ;
// - une miniature légère est synchronisée avec le code de synchro (élément « photo:<id> »),
//   pour que l'autre appareil voie aussi la photo (en plus petit).
// Une activité référence ses photos par « photo:<id> » dans media[].url.
import { useEffect, useState } from 'react';
import { usePrefs } from './prefs';
import { generateId } from './dateUtils';

const DB = 'PlannerPhotos';
const STORE = 'photos';
export const PHOTO_PREFIX = 'photo:';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idb<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const req = fn(tx.objectStore(STORE));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    tx.oncomplete = () => db.close();
  });
}

/** Redimensionne une image (côté le plus long = max px) et la renvoie en JPEG */
async function resize(file: Blob, max: number, quality: number): Promise<Blob> {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bmp.width * k);
  canvas.height = Math.round(bmp.height * k);
  canvas.getContext('2d')!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close?.();
  return new Promise((resolve, reject) => canvas.toBlob(b => (b ? resolve(b) : reject(new Error('image'))), 'image/jpeg', quality));
}

const toDataUrl = (b: Blob) => new Promise<string>((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(String(r.result));
  r.onerror = () => reject(r.error);
  r.readAsDataURL(b);
});

/** Enregistre une photo : renvoie sa référence « photo:<id> » */
export async function addPhoto(file: File): Promise<string> {
  const id = generateId();
  const full = await resize(file, 1600, 0.82);
  await idb('readwrite', s => s.put(full, id));
  // Miniature synchronisée : on baisse la qualité jusqu'à tenir sous la limite d'un élément (≈ 18 Ko)
  let thumb = '';
  for (const [px, q] of [[420, 0.6], [360, 0.5], [300, 0.45], [240, 0.4]] as const) {
    thumb = await toDataUrl(await resize(file, px, q));
    if (thumb.length < 18_000) break;
  }
  usePrefs.getState().put(`${PHOTO_PREFIX}${id}`, { thumb });
  return `${PHOTO_PREFIX}${id}`;
}

export async function removePhoto(ref: string) {
  const id = ref.slice(PHOTO_PREFIX.length);
  try { await idb('readwrite', s => s.delete(id)); } catch { /* rien */ }
  usePrefs.getState().put(`${PHOTO_PREFIX}${id}`, null);
}

const thumbOf = (ref: string) => (usePrefs.getState().items[ref]?.data as { thumb?: string } | null)?.thumb ?? null;

/** Adresse affichable d'une photo : URL normale, ou photo de l'appareil (pleine qualité si demandé), sinon miniature */
export function usePhotoSrc(url: string, full = false): string | null {
  const isRef = url.startsWith(PHOTO_PREFIX);
  const thumb = usePrefs(s => (isRef ? (s.items[url]?.data as { thumb?: string } | null)?.thumb ?? null : null));
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!isRef || !full) return;
    let live = true; let made: string | null = null;
    idb<Blob | undefined>('readonly', s => s.get(url.slice(PHOTO_PREFIX.length)) as IDBRequest<Blob | undefined>)
      .then(b => { if (live && b) { made = URL.createObjectURL(b); setBlobUrl(made); } })
      .catch(() => { /* pas sur cet appareil : miniature */ });
    return () => { live = false; if (made) URL.revokeObjectURL(made); };
  }, [url, full, isRef]);
  if (!isRef) return url;
  return blobUrl ?? thumb ?? thumbOf(url);
}
