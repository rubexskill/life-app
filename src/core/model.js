// Datenmodell: leerer Zustand, IDs, Fächer. Kein Browser nötig.
import { DEFAULT_SETTINGS, SUBJECT_COLOR_COUNT } from './config.js';

export const STATE_VERSION = 1;

let counter = 0;
export function uid(prefix = 'id') {
  counter = (counter + 1) % 1e6;
  return `${prefix}_${Date.now().toString(36)}${counter.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

export function createState() {
  return {
    v: STATE_VERSION,
    settings: structuredClone(DEFAULT_SETTINGS),
    subjects: [],      // { name, color }
    timetable: [],     // { id, day:1-7, start, end, subject, room }
    events: [],        // { id, title, date, start, end, repeat:null|'weekly', until, kind }
    exams: [],         // { id, subject, date, kind, topics:[], material, result:null|{grade,good,bad,imageId} }
    topics: [],        // { id, subject, title, date, source, logId }
    lessonLogs: [],    // { id, subject, date, text, imageId, understood }
    homework: [],      // { id, subject, title, due, minutes, imageId, done }
    blocks: [],        // siehe planner.js
    reviews: [],       // { id, subject, title, due, step, status, fromBlock }
    mistakes: [],      // { id, subject, examId, question, answer, note, imageId, box, due, mastered }
    plan: { shortfalls: [], warnings: [] },
    onboarding: { dismissed: false },
  };
}

/** Ergänzt fehlende Felder (z. B. nach Import älterer Backups). */
export function normalizeState(raw) {
  const base = createState();
  const s = { ...base, ...raw };
  s.settings = { ...base.settings, ...(raw.settings || {}) };
  s.settings.windows = { ...base.settings.windows, ...(raw.settings?.windows || {}) };
  s.settings.leisureOverrides = { ...(raw.settings?.leisureOverrides || {}) };
  for (const k of Object.keys(base)) if (s[k] === undefined) s[k] = base[k];
  s.v = STATE_VERSION;
  return s;
}

export function ensureSubject(state, name) {
  name = (name || '').trim();
  if (!name) return null;
  let s = state.subjects.find((x) => x.name.toLowerCase() === name.toLowerCase());
  if (!s) {
    const used = new Set(state.subjects.map((x) => x.color));
    let color = 0;
    while (used.has(color) && color < SUBJECT_COLOR_COUNT) color++;
    if (color >= SUBJECT_COLOR_COUNT) color = state.subjects.length % SUBJECT_COLOR_COUNT;
    s = { name, color };
    state.subjects.push(s);
  }
  return s;
}
export function subjectColor(state, name) {
  return state.subjects.find((s) => s.name === name)?.color ?? 0;
}
export function subjectNames(state) {
  return state.subjects.map((s) => s.name).sort((a, b) => a.localeCompare(b, 'de'));
}
