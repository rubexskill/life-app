// Anpassungen alter Daten und einmalig einzutragende Termine.
import { normalizeKind } from './budget.js';
import { ensureSubject, uid } from './model.js';
import { nowParts } from './dates.js';
import { parseStudyPlan, applyStudyPlan } from './studyplan.js';

/** Termine, die einmalig auf jedem Gerät ergänzt werden (ohne Doppelte). date:null = Termin noch offen. */
export const SEED_EXAMS = [
  { subject: 'Informatik', kind: 'Klausur', date: '2026-12-15', time: 7 * 60 + 45, note: '' },
  { subject: 'Wirtschaft', kind: 'Klausur', date: '2026-12-17', time: 7 * 60 + 45, note: '' },
  { subject: 'Sport',      kind: 'Klausur', date: '2027-01-18', time: 15 * 60 + 40, note: '' },
  { subject: 'Englisch',   kind: 'Test',    date: '2027-01-19', time: 14 * 60, note: 'Vokabeltest' },
  { subject: 'Englisch',   kind: 'Klausur', date: null,         time: null, note: 'Nachschreiben' },
];
const SEED_FLAG = 'seedExams202612';

/** Dein Lernplan für die Informatik-Klausur (Di 15.12.2026): feste Blöcke, werden einmalig eingetragen. */
export const INFORMATIK_PLAN = `Fr 11.12. 18:00–19:05  Block 1 · Datenbank-Grundlagen + Normalisierung (65 Min)
Sa 12.12. 08:40–10:00  Block 2 · ERM + Kardinalitäten + Relationenmodell (80 Min)
Sa 12.12. 10:10–11:00  Block 3 · SQL Grundlagen, Operatoren, Sortierung (50 Min)
Sa 12.12. 11:10–12:20  Block 4 · SQL Joins + Aggregation (70 Min)
So 13.12. 10:25–11:30  Block 5 · Zahlensysteme + Zweierkomplement (65 Min)
So 13.12. 11:40–12:40  Block 6 · Huffman-Codierung (60 Min)
So 13.12. 14:00–14:50  Block 7 · Unicode + UTF-8 (50 Min)
So 13.12. 15:05–16:25  Block 8 · Algorithmen, Struktogramm, Java (80 Min)
So 13.12. 16:40–17:10  Block 9 · Klausur-Mix / Schwachstellen (30 Min)
Mo 14.12. 17:40–19:10  Block 10 · Probeklausur (90 Min)
Mo 14.12. 19:40–20:20  Block 11 · Auswertung + letzte Lücken (40 Min)`;
const PLAN_FLAG = 'seedPlanInformatik202612';
const CLEAN_FLAG = 'cleanPlaceholders202612b';

/** Ersetzt das alte Wort in allen Texten (Namen, Notizen, Titel). Schlüssel und IDs bleiben unberührt. */
export function replaceLegacyWords(value) {
  if (typeof value === 'string') return value.replace(/Klassenarbeiten/g, 'Klausuren').replace(/Klassenarbeit/g, 'Klausur');
  if (Array.isArray(value)) { for (let i = 0; i < value.length; i++) value[i] = replaceLegacyWords(value[i]); return value; }
  if (value && typeof value === 'object') { for (const k of Object.keys(value)) value[k] = replaceLegacyWords(value[k]); }
  return value;
}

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
export function runMigrations(state, now = nowParts()) {
  state.migrations ||= {};
  for (const e of state.exams) {
    e.kind = normalizeKind(e.kind);
    e.topics ||= []; e.topicFiles ||= []; e.materials ||= [];
    if (e.date === undefined || e.date === '') e.date = null;
    if (e.time === undefined) e.time = null;
    e.note ||= ''; e.material ||= ''; if (e.studyMin === undefined) e.studyMin = null;
  }
  replaceLegacyWords(state.exams); replaceLegacyWords(state.blocks); replaceLegacyWords(state.topics); replaceLegacyWords(state.events);
  replaceLegacyWords(state.homework); replaceLegacyWords(state.mistakes); replaceLegacyWords(state.reviews); replaceLegacyWords(state.lessonLogs);
  if (!state.migrations[SEED_FLAG]) { seedExams(state); state.migrations[SEED_FLAG] = true; }
  if (!state.migrations[PLAN_FLAG]) {
    const exam = state.exams.find((e) => e.subject.toLowerCase() === 'informatik' && e.date === '2026-12-15');
    if (exam) applyStudyPlan(state, exam, parseStudyPlan(INFORMATIK_PLAN, { refDate: exam.date }).items, now);
    state.migrations[PLAN_FLAG] = true;
  }
  // Einmalig: alle bisherigen automatischen Platzhalter-/"neu geplant"-Blöcke von Prüfungen löschen.
  // Erledigte und laufende Blöcke sowie noch offene feste Blöcke bleiben.
  if (!state.migrations[CLEAN_FLAG]) {
    state.blocks = state.blocks.filter((b) => !b.ref?.examId || b.status === 'done' || b.status === 'running' || (b.status === 'planned' && b.fixed));
    state.migrations[CLEAN_FLAG] = true;
  }
  return state;
}
