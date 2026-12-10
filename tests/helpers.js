import { createState, ensureSubject, uid } from '../src/core/index.js';

// Mittwoch, 11.12.2024 ist ein fester Bezugstag für alle Tests.
export const TODAY = '2024-12-11';
export const now = (minutes = 14 * 60) => ({ date: TODAY, minutes });

export function baseState() {
  const s = createState();
  ensureSubject(s, 'Mathe'); ensureSubject(s, 'Englisch'); ensureSubject(s, 'Bio');
  for (const day of [1, 2, 3, 4, 5]) {
    s.timetable.push({ id: uid('t'), day, start: 8 * 60, end: 8 * 60 + 45, subject: 'Mathe', room: '' });
    s.timetable.push({ id: uid('t'), day, start: 9 * 60, end: 9 * 60 + 45, subject: day % 2 ? 'Englisch' : 'Bio', room: '' });
  }
  return s;
}
export function addExam(s, patch = {}) {
  const e = { id: uid('e'), subject: 'Mathe', date: '2024-12-19', kind: 'Klassenarbeit', topics: ['Brüche', 'Dreisatz', 'Prozent'], material: 'Heft', result: null, ...patch };
  s.exams.push(e);
  return e;
}
