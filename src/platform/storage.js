// Speicher auf dem Gerät: Zustand in localStorage, Bilder in IndexedDB. Nichts verlässt das Gerät.
import { createState, normalizeState } from '../core/index.js';

const KEY = 'lifeapp.state.v1';
const DB = 'lifeapp-images';

export function loadState() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return normalizeState(JSON.parse(raw));
  } catch (e) { console.warn('Zustand nicht lesbar', e); }
  return createState();
}
export function saveState(state) {
  try { localStorage.setItem(KEY, JSON.stringify(state)); return true; }
  catch (e) { console.warn('Speichern fehlgeschlagen', e); return false; }
}
export function wipeState() { localStorage.removeItem(KEY); }

// ---- Bilder ----
function db() {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore('img');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function tx(mode, fn) {
  const d = await db();
  return new Promise((res, rej) => {
    const t = d.transaction('img', mode);
    const out = fn(t.objectStore('img'));
    t.oncomplete = () => res(out.result);
    t.onerror = () => rej(t.error);
  });
}
export const putImage = (id, dataUrl) => tx('readwrite', (s) => s.put(dataUrl, id));
export const getImage = (id) => tx('readonly', (s) => s.get(id));
export const deleteImage = (id) => tx('readwrite', (s) => s.delete(id));
export const allImages = async () => {
  const d = await db();
  return new Promise((res, rej) => {
    const out = {};
    const c = d.transaction('img').objectStore('img').openCursor();
    c.onsuccess = () => { const cur = c.result; if (cur) { out[cur.key] = cur.value; cur.continue(); } else res(out); };
    c.onerror = () => rej(c.error);
  });
};
export const clearImages = () => tx('readwrite', (s) => s.clear());

/** Foto verkleinern (max. 1400 px, JPEG) und speichern. Gibt die Bild-ID zurück. */
export async function saveImageFile(file) {
  const url = await new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = rej; fr.readAsDataURL(file); });
  const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
  const k = Math.min(1, 1400 / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  const id = 'img_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  await putImage(id, c.toDataURL('image/jpeg', 0.8));
  return id;
}
