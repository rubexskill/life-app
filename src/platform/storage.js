// Speicher auf dem Gerät: Zustand in localStorage, Bilder in IndexedDB. Nichts verlässt das Gerät.
import { createState, normalizeState, runMigrations } from '../core/index.js';

const KEY = 'lifeapp.state.v1';
const DB = 'lifeapp-images';

export function loadState() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return runMigrations(normalizeState(JSON.parse(raw)));
  } catch (e) { console.warn('Zustand nicht lesbar', e); }
  return runMigrations(createState({ seeded: false })); // erster Start: Start-Termine eintragen
}
export function saveState(state) {
  try { localStorage.setItem(KEY, JSON.stringify(state)); return true; }
  catch (e) { console.warn('Speichern fehlgeschlagen', e); return false; }
}
export function wipeState() { localStorage.removeItem(KEY); }

// ---- Bilder ----
function db() {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 2);
    r.onupgradeneeded = () => {
      for (const name of ['img', 'file']) if (!r.result.objectStoreNames.contains(name)) r.result.createObjectStore(name);
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function tx(mode, fn, store = 'img') {
  const d = await db();
  return new Promise((res, rej) => {
    const t = d.transaction(store, mode);
    const out = fn(t.objectStore(store));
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

// ---- Dateien (Material, Themenlisten, PDFs, Fotos – auch große) ----
// Gespeichert werden die Original-Bytes in IndexedDB. Nur eine kleine Beschreibung ({id,name,type,size}) steht im Zustand.
export const putFileBlob = (id, rec) => tx('readwrite', (s) => s.put(rec, id), 'file');
export const getFileRecord = (id) => tx('readonly', (s) => s.get(id), 'file');
export const deleteFile = (id) => tx('readwrite', (s) => s.delete(id), 'file');
export const clearFiles = () => tx('readwrite', (s) => s.clear(), 'file');
export async function allFileRecords() {
  const d = await db();
  return new Promise((res, rej) => {
    const out = {};
    const c = d.transaction('file').objectStore('file').openCursor();
    c.onsuccess = () => { const cur = c.result; if (cur) { out[cur.key] = cur.value; cur.continue(); } else res(out); };
    c.onerror = () => rej(c.error);
  });
}

/** Mehrere Dateien auf einmal speichern. Gibt die Beschreibungen zurück; Fehler pro Datei landen in `failed`. */
export async function saveFiles(fileList) {
  navigator.storage?.persist?.(); // bittet iOS, die Daten nicht automatisch zu löschen
  const metas = [], failed = [];
  for (const f of Array.from(fileList)) {
    const id = 'file_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
    try {
      await putFileBlob(id, { blob: f, name: f.name, type: f.type || 'application/octet-stream', size: f.size });
      metas.push({ id, name: f.name, type: f.type || 'application/octet-stream', size: f.size });
    } catch (e) { failed.push(f.name); }
  }
  return { metas, failed };
}
/** Datei öffnen (neuer Tab bzw. Vorschau auf dem iPhone). */
export async function openFile(meta) {
  const rec = await getFileRecord(meta.id);
  if (!rec) return false;
  const url = URL.createObjectURL(rec.blob);
  const w = window.open(url, '_blank');
  if (!w) { const a = document.createElement('a'); a.href = url; a.download = meta.name; a.click(); }
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  return true;
}
export function fmtSize(n) {
  return n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : n < 1024 ** 3 ? `${(n / 1024 / 1024).toFixed(n < 1e7 ? 1 : 0)} MB` : `${(n / 1024 ** 3).toFixed(1)} GB`;
}
