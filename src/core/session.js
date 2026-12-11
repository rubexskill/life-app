// Ablauf eines Lernblocks: starten, verlängern ("noch X Minuten"), beenden, verpasst.
// Alle Funktionen verändern den übergebenen Zustand direkt (der Speicher kümmert sich ums Sichern).
import { addDays, diffDays } from './dates.js';
import { REVIEW_SOURCE_TYPES, REVIEW_STEPS } from './config.js';
import { replan } from './planner.js';
import { uid } from './model.js';

export const findBlock = (state, id) => state.blocks.find((b) => b.id === id);

/** Geplante Blöcke, deren Start + Karenzzeit vorbei ist, gelten als verpasst und werden neu geplant. */
export function markMissed(state, now) {
  let n = 0;
  for (const b of state.blocks) {
    if (b.status !== 'planned') continue;
    const late = b.date < now.date || (b.date === now.date && b.start + state.settings.graceMin <= now.minutes);
    if (late) { b.status = 'missed'; b.missedAt = { ...now }; n++; }
  }
  if (n) replan(state, now);
  return n;
}

/** Ich bestätige: Ich habe angefangen → Timer läuft. */
export function startBlock(state, id, now) {
  const b = findBlock(state, id);
  if (!b || b.status !== 'planned') return null;
  // Heute früher angefangen als geplant? Dann ab jetzt rechnen.
  b.date = now.date;
  b.start = now.minutes;
  b.end = now.minutes + b.minutes;
  b.status = 'running';
  b.startedAt = { ...now };
  replan(state, now); // Rest des Tages ordnet sich neu
  return b;
}

/** "Nein, nicht angefangen" → Block gilt als verpasst und wird neu eingeplant. */
export function declineBlock(state, id, now) {
  const b = findBlock(state, id);
  if (!b || b.status !== 'planned') return null;
  b.status = 'missed';
  b.missedAt = { ...now };
  replan(state, now);
  return b;
}

/** Einmal pro Block: noch X Minuten. Der Rest des Tages rutscht nach hinten. */
export function extendBlock(state, id, extra, now) {
  const b = findBlock(state, id);
  if (!b || b.status !== 'running' || b.extended) return null;
  b.minutes += extra;
  b.end += extra;
  b.extended = true;
  b.extraMin = extra;
  replan(state, now);
  return b;
}

export function finishBlock(state, id, now) {
  const b = findBlock(state, id);
  if (!b || b.status !== 'running') return null;
  b.actualMin = Math.max(1, Math.min(b.minutes, now.minutes - b.start));
  if (now.minutes < b.end) b.end = Math.max(b.start + 1, now.minutes);
  completeBlock(state, b, now);
  return b;
}

/** Gemeinsamer Abschluss: erledigt markieren, Folgen (Verstehen/Wiederholung/Hausaufgabe), Wiederholungen, Neuplanung. */
function completeBlock(state, b, now) {
  b.status = 'done';
  b.doneAt = { ...now };
  delete b.missedAt;
  if (b.type === 'understand') {
    for (const l of state.lessonLogs) if (b.ref?.logIds?.includes(l.id)) l.understood = true;
  }
  if (b.type === 'review') {
    for (const r of state.reviews) if (b.ref?.reviewIds?.includes(r.id)) { r.status = 'done'; r.doneAt = now.date; }
  }
  if (b.type === 'homework') {
    const hw = state.homework.find((h) => h.id === b.ref?.hwId);
    if (hw) {
      const done = state.blocks.filter((x) => x.status === 'done' && x.type === 'homework' && x.ref?.hwId === hw.id)
        .reduce((a, x) => a + (x.actualMin ?? x.minutes), 0);
      if (done >= (hw.minutes || 20)) hw.done = true;
    }
  }
  createReviews(state, b, now.date);
  replan(state, now);
}

/** Ob die Zeit [von, bis] am Tag des Blocks schon vorbei sein kann (nicht in der Zukunft). */
const notFuture = (b, minutes, now) => b.date < now.date || (b.date === now.date && minutes <= now.minutes);

/**
 * "Hab schon angefangen um …": echte Startzeit nachtragen (Block ist geplant, verpasst oder läuft).
 * Läuft der Block ab dieser Zeit noch, läuft er weiter; wäre er schon zu Ende, zählt er als gelernt (volle Blocklänge).
 */
export function startBlockAt(state, id, startMin, now) {
  const b = findBlock(state, id);
  if (!b || b.status === 'done' || !Number.isFinite(startMin)) return null;
  if (!notFuture(b, startMin, now)) return null; // Start in der Zukunft geht nicht
  b.start = startMin;
  b.end = startMin + b.minutes;
  b.startedAt = { date: b.date, minutes: startMin };
  b.retro = true;
  delete b.missedAt;
  if (notFuture(b, b.end, now)) { // schon vorbei → zählt als gelernt
    b.actualMin = b.minutes;
    completeBlock(state, b, now);
  } else {
    b.status = 'running';
    replan(state, now);
  }
  return b;
}

/** "Hab trotzdem gelernt": Start- und Endzeit nachtragen → erledigt, nicht mehr verpasst. */
export function logBlockDone(state, id, startMin, endMin, now) {
  const b = findBlock(state, id);
  if (!b || b.status === 'done' || !Number.isFinite(startMin) || !Number.isFinite(endMin) || endMin <= startMin) return null;
  if (!notFuture(b, endMin, now)) return null;
  b.start = startMin;
  b.end = endMin;
  b.startedAt = { date: b.date, minutes: startMin };
  b.actualMin = endMin - startMin;
  b.retro = true;
  completeBlock(state, b, now);
  return b;
}

/** Nach einem Lernblock entstehen Wiederholungen nach 1, 3 und 7 Tagen (je ca. 5 Min). */
export function createReviews(state, block, today) {
  if (!REVIEW_SOURCE_TYPES.includes(block.type)) return [];
  const exam = state.exams.find((e) => e.id === block.ref?.examId);
  const title = block.topics?.length ? block.topics.join(', ') : block.title.replace(/^.*?[:·]\s*/, '');
  const made = [];
  for (const step of REVIEW_STEPS) {
    const due = addDays(today, step);
    if (exam?.date && due >= exam.date) continue; // nach der Arbeit sinnlos
    const r = { id: uid('r'), subject: block.subject, title, due, step, status: 'open', fromBlock: block.id };
    state.reviews.push(r);
    made.push(r);
  }
  return made;
}

/** Streak: Tage in Folge mit mindestens einem erledigten Block (heute zählt, wenn schon etwas erledigt). */
export function streak(state, today) {
  const days = new Set(state.blocks.filter((b) => b.status === 'done').map((b) => b.date));
  let d = days.has(today) ? today : addDays(today, -1);
  let n = 0;
  while (days.has(d)) { n++; d = addDays(d, -1); }
  return n;
}

export function weekStats(state, from, to) {
  let done = 0, planned = 0;
  for (const b of state.blocks) {
    if (b.date < from || b.date > to) continue;
    if (b.status === 'done') done += b.actualMin ?? b.minutes;
    else if (b.status === 'planned' || b.status === 'running') planned += b.minutes;
  }
  return { done, planned };
}

export function examProgress(state, exam) {
  const mine = state.blocks.filter((b) => b.ref?.examId === exam.id && b.type !== 'reserve');
  const done = mine.filter((b) => b.status === 'done').reduce((a, b) => a + (b.actualMin ?? b.minutes), 0);
  const open = mine.filter((b) => b.status === 'planned' || b.status === 'running').reduce((a, b) => a + b.minutes, 0);
  return { done, open, total: done + open, ratio: done + open ? done / (done + open) : 0 };
}

export { diffDays };
