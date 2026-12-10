// Fehler-Kartei (Leitner-System): falsch beantwortete Aufgaben kommen wieder, bis sie sitzen.
import { addDays } from './dates.js';
import { uid } from './model.js';

const INTERVALS = { 1: 1, 2: 2, 3: 4, 4: 8 };

export function addMistake(state, { subject, examId = null, question, answer = '', note = '', imageId = null }, today) {
  const m = { id: uid('m'), subject, examId, question, answer, note, imageId, box: 1, due: today, mastered: false, createdAt: today };
  state.mistakes.push(m);
  return m;
}

/** Karte beantwortet. Richtig → eine Stufe höher (nach Stufe 4 gilt sie als gelernt), falsch → zurück auf 1. */
export function answerMistake(m, correct, today) {
  if (correct) {
    if (m.box >= 4) { m.mastered = true; return m; }
    m.box += 1;
  } else {
    m.box = 1;
  }
  m.due = addDays(today, INTERVALS[m.box]);
  return m;
}

/** Karten, die jetzt geübt werden sollten. */
export function practiceSet(state, subject, today, limit = 12) {
  return state.mistakes
    .filter((m) => m.subject === subject && !m.mastered && m.due <= today)
    .sort((a, b) => a.box - b.box || a.due.localeCompare(b.due))
    .slice(0, limit);
}

export function mistakeCounts(state) {
  const by = {};
  for (const m of state.mistakes) {
    if (m.mastered) continue;
    by[m.subject] = (by[m.subject] || 0) + 1;
  }
  return by;
}
