// Backup als Datei: alles (Daten + Fotos) in einer JSON-Datei.
import { normalizeState } from '../core/index.js';
import { allImages, clearImages, putImage } from './storage.js';

export async function buildBackup(state) {
  return JSON.stringify({ app: 'life-app', version: 1, exportedAt: new Date().toISOString(), state, images: await allImages() });
}
export async function exportBackup(state) {
  const json = await buildBackup(state);
  const name = `life-app-backup-${new Date().toISOString().slice(0, 10)}.json`;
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
  return normalizeState(data.state);
}
