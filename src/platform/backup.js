// Backup als Datei: Daten (+ auf Wunsch Fotos und Material-Dateien) in einer JSON-Datei.
import { normalizeState, runMigrations } from '../core/index.js';
import { allImages, clearImages, putImage, allFileRecords, clearFiles, putFileBlob } from './storage.js';

const toDataURL = (blob) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(blob); });
const fromDataURL = async (url) => (await fetch(url)).blob();

export async function buildBackup(state, { files = true } = {}) {
  const images = await allImages();
  const out = {};
  if (files) for (const [id, rec] of Object.entries(await allFileRecords())) out[id] = { name: rec.name, type: rec.type, size: rec.size, data: await toDataURL(rec.blob) };
  return JSON.stringify({ app: 'life-app', version: 2, exportedAt: new Date().toISOString(), state, images, files: out, filesIncluded: files });
}
export async function exportBackup(state, opts) {
  const json = await buildBackup(state, opts);
  const name = `life-app-backup${opts?.files === false ? '-ohne-dateien' : ''}-${new Date().toISOString().slice(0, 10)}.json`;
  const file = new File([json], name, { type: 'application/json' });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: 'Life-App Backup' }); return 'shared'; } catch (e) { if (e.name === 'AbortError') return 'cancelled'; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  return 'downloaded';
}
/** Liest eine Backup-Datei. Wirft einen Fehler mit verständlichem Text, wenn sie nicht passt. */
export async function parseBackup(file) {
  let data;
  try { data = JSON.parse(await file.text()); } catch { throw new Error('Die Datei ist kein gültiges Backup.'); }
  if (data.app !== 'life-app' || !data.state) throw new Error('Das ist keine Life-App-Sicherung.');
  return data;
}
export async function applyBackup(data) {
  await clearImages();
  for (const [id, url] of Object.entries(data.images || {})) await putImage(id, url);
  if (data.filesIncluded !== false) {
    await clearFiles();
    for (const [id, f] of Object.entries(data.files || {})) await putFileBlob(id, { blob: await fromDataURL(f.data), name: f.name, type: f.type, size: f.size });
  }
  return runMigrations(normalizeState(data.state));
}
