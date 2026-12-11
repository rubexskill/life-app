// Wie viel Lernzeit wird für eine Prüfung eingeplant? Alles nachvollziehbar und änderbar.
import { EXAM_KINDS, EXTRA_PER_TOPIC, FREE_TOPICS, RESERVE_SHARE, RESERVE_MIN } from './config.js';
import { round5 } from './dates.js';

export const KIND_ALIASES = { Klassenarbeit: 'Klausur', Vokabeltest: 'Test' };
export const normalizeKind = (k) => (EXAM_KINDS[k] ? k : KIND_ALIASES[k] || 'Klausur');

/** Hat die Prüfung einen Plan? Ja, wenn ein Lernplan eingefügt wurde oder Themen eingetragen sind (dann wird die Lernzeit verteilt). */
export const hasPlan = (exam) => !!(exam.fixedPlan || exam.topics?.length);

/**
 * Lernzeit einer Prüfung.
 * Reihenfolge: eigene Festlegung der Prüfung → Standard der Art (aus den Einstellungen) + Zuschlag je Thema.
 * Liefert auch einen Satz, der erklärt, woher die Zahl kommt (für die Anzeige in der App).
 */
export function examBudget(state, exam) {
  const kind = normalizeKind(exam.kind);
  const def = EXAM_KINDS[kind];
  if (exam.fixedPlan) {
    const fixed = (state?.blocks || []).filter((b) => b.fixed && b.ref?.examId === exam.id);
    const total = fixed.reduce((a, b) => a + b.minutes, 0);
    const mock = fixed.filter((b) => b.type === 'mock').reduce((a, b) => a + b.minutes, 0);
    return { kind, base: def.base, extra: 0, total, basics: total - mock, mock, reserve: 0, manual: true, fixedPlan: true,
      label: `Aus deinem eingefügten Lernplan (${fixed.length} feste Blöcke)`, standard: round5(state?.settings?.examBase?.[kind] ?? def.base) };
  }
  const base = state?.settings?.examBase?.[kind] ?? def.base;
  const n = exam.topics?.length || 0;
  const extra = Math.max(0, n - FREE_TOPICS) * EXTRA_PER_TOPIC;
  const manual = exam.studyMin > 0;
  const total = round5(manual ? exam.studyMin : base + extra);
  const reserve = Math.max(RESERVE_MIN, round5(total * RESERVE_SHARE));
  const mock = round5(total * def.mockShare);
  const basics = Math.max(0, total - reserve - mock);
  let label;
  if (manual) label = 'Von dir festgelegt';
  else if (n === 0) label = `Standard für ${kind} ohne Themen${exam.topicFiles?.length ? ' (Themenliste als Datei, noch nicht ausgewertet)' : ''}`;
  else if (extra === 0) label = `Standard für ${kind} mit ${n} ${n === 1 ? 'Thema' : 'Themen'}`;
  else label = `Standard für ${kind} (${base} Min) + ${EXTRA_PER_TOPIC} Min je Thema ab dem ${FREE_TOPICS + 1}. (${n} Themen)`;
  return { kind, base, extra, total, basics, mock, reserve, manual, label, standard: round5(base + extra) };
}
