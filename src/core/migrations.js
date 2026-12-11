// Anpassungen alter Daten und einmalig einzutragende Termine.
import { normalizeKind } from './budget.js';
import { ensureSubject, uid } from './model.js';

/** Termine, die einmalig auf jedem Gerät ergänzt werden (ohne Doppelte). date:null = Termin noch offen. */
export const SEED_EXAMS = [
  { subject: 'Informatik', kind: 'Klausur', date: '2026-12-15', time: 7 * 60 + 45, note: '' },
  { subject: 'Wirtschaft', kind: 'Klausur', date: '2026-12-17', time: 7 * 60 + 45, note: '' },
  { subject: 'Sport',      kind: 'Klausur', date: '2027-01-18', time: 15 * 60 + 40, note: '' },
  { subject: 'Englisch',   kind: 'Test',    date: '2027-01-19', time: 14 * 60, note: 'Vokabeltest' },
  { subject: 'Englisch',   kind: 'Klausur', date: null,         time: null, note: 'Nachschreiben' },
];
const SEED_FLAG = 'seedExams202612';

export function newExam(data) {
  return { id: uid('e'), subject: '', kind: 'Klausur', date: null, time: null, note: '', topics: [], topicFiles: [], materials: [], material: '', studyMin: null, result: null, ...data };
}

/** Fügt die Termine hinzu, sofern es zum selben Fach und Datum (bzw. offen) noch keinen Eintrag gibt. Gibt die Zahl neuer Einträge zurück. */
export function seedExams(state) {
  let added = 0;
  for (const seed of SEED_EXAMS) {
    const same = state.exams.find((e) => e.subject.trim().toLowerCase() === seed.subject.toLowerCase()
      && (seed.date ? e.date === seed.date : !e.date && e.kind === seed.kind));
    if (same) { if (same.time == null && seed.time != null) same.time = seed.time; continue; }
    ensureSubject(state, seed.subject);
    state.exams.push(newExam(seed));
    added++;
  }
  return added;
}

/** Wird bei jedem Laden aufgerufen. Idempotent. */
export function runMigrations(state) {
  state.migrations ||= {};
  for (const e of state.exams) {
    e.kind = normalizeKind(e.kind);
    e.topics ||= []; e.topicFiles ||= []; e.materials ||= [];
    if (e.date === undefined || e.date === '') e.date = null;
    if (e.time === undefined) e.time = null;
    e.note ||= ''; e.material ||= ''; if (e.studyMin === undefined) e.studyMin = null;
  }
  if (!state.migrations[SEED_FLAG]) { seedExams(state); state.migrations[SEED_FLAG] = true; }
  return state;
}
