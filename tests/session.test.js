import test from 'node:test';
import assert from 'node:assert/strict';
import {
  replan, startBlock, finishBlock, extendBlock, declineBlock, markMissed, addDays,
  addMistake, answerMistake, practiceSet, getPrompts, analyze, parseTimetableICS, streak,
} from '../src/core/index.js';
import { baseState, addExam, TODAY, now } from './helpers.js';

function setup() {
  const s = baseState(); addExam(s);
  replan(s, now());
  return s;
}
const firstToday = (s) => s.blocks.filter((b) => b.date === TODAY && b.status === 'planned').sort((a, b) => a.start - b.start)[0];

test('Start → läuft; Fertig → Wiederholungen nach 1, 3 und 7 Tagen', () => {
  const s = setup();
  const b = firstToday(s);
  assert.ok(b, 'heute gibt es einen Block');
  startBlock(s, b.id, now(b.start));
  assert.equal(b.status, 'running');
  finishBlock(s, b.id, now(b.start + b.minutes));
  assert.equal(b.status, 'done');
  if (['basics', 'mock', 'understand'].includes(b.type)) {
    const r = s.reviews.filter((x) => x.fromBlock === b.id);
    assert.deepEqual(r.map((x) => x.due), [1, 3, 7].map((n) => addDays(TODAY, n)));
  }
});

test('Reviews entstehen nach Grundlagen-Block (explizit)', () => {
  const s = setup();
  const b = s.blocks.find((x) => x.type === 'basics' && x.date === TODAY) || s.blocks.find((x) => x.type === 'basics');
  b.date = TODAY; b.start = 15 * 60; b.end = b.start + b.minutes;
  startBlock(s, b.id, now(b.start));
  finishBlock(s, b.id, now(b.end));
  assert.equal(s.reviews.filter((r) => r.fromBlock === b.id).length, 3);
});

test('Nicht gestartet → verpasst → neu eingeplant', () => {
  const s = setup();
  const b = firstToday(s);
  const n = markMissed(s, now(b.start + s.settings.graceMin + 1));
  assert.ok(n >= 1);
  assert.equal(b.status, 'missed');
  // Bedarf kommt zurück: es gibt wieder geplante Blöcke
  assert.ok(s.blocks.some((x) => x.status === 'planned'));
  assert.ok(!s.blocks.some((x) => x.status === 'planned' && x.date === TODAY && x.start < b.start + s.settings.graceMin));
});

test('"Nein, nicht angefangen" plant neu', () => {
  const s = setup();
  const b = firstToday(s);
  declineBlock(s, b.id, now(b.start));
  assert.equal(b.status, 'missed');
});

test('"Noch X Minuten": nur einmal, Rest des Tages rutscht nach hinten', () => {
  const s = setup();
  const b = firstToday(s);
  startBlock(s, b.id, now(b.start));
  const oldEnd = b.end;
  const later = () => s.blocks.filter((x) => x.date === TODAY && x.status === 'planned' && x.start >= oldEnd).map((x) => x.start);
  assert.ok(extendBlock(s, b.id, 10, now(b.start + 20)));
  assert.equal(b.end, oldEnd + 10);
  assert.equal(extendBlock(s, b.id, 10, now(b.start + 21)), null, 'nur einmal');
  for (const x of s.blocks.filter((x) => x.date === TODAY && x.status === 'planned')) assert.ok(x.start >= b.end, 'nichts überlappt den verlängerten Block');
  void later;
});

test('Konflikt: Hockeyspiel in der Lernphase wird gewarnt, mit Vorschlag', () => {
  const s = baseState(); addExam(s);
  s.events.push({ id: 'ev1', title: 'Hockeyspiel', date: '2024-12-14', start: 11 * 60, end: 17 * 60, repeat: null });
  const { warnings } = analyze(s, now());
  const w = warnings.find((x) => x.id.startsWith('ev:'));
  assert.ok(w, 'Warnung vorhanden');
  assert.ok(w.suggestions.length >= 1);
});

test('Konflikt: zwei Arbeiten direkt hintereinander', () => {
  const s = baseState(); addExam(s); addExam(s, { subject: 'Bio', date: '2024-12-20' });
  assert.ok(analyze(s, now()).warnings.some((w) => w.id.startsWith('cluster:')));
});

test('Konflikt: Engpass nennt den Termin, dessen Wegfall am meisten bringt', () => {
  const s = baseState();
  s.settings.leisureWeekMin = 7 * 120;
  addExam(s, { date: '2024-12-14' });
  s.events.push({ id: 'big', title: 'Hockeyturnier', date: '2024-12-12', start: 15 * 60, end: 20 * 60 + 30, repeat: null });
  s.events.push({ id: 'big2', title: 'Turnier 2', date: '2024-12-13', start: 15 * 60, end: 20 * 60 + 30, repeat: null });
  const { warnings } = analyze(s, now());
  const w = warnings.find((x) => x.id.startsWith('exam-short:'));
  assert.ok(w, 'Engpass-Warnung');
  assert.ok(w.suggestions.some((t) => /verschieben oder streichen/.test(t)));
});

test('Eine Woche vorher: Rückfrage nach Themenliste und Material', () => {
  const s = baseState();
  addExam(s, { topics: [], material: '', date: '2024-12-17' });
  assert.ok(getPrompts(s, now()).some((p) => p.kind === 'topics'));
  addExam(s, { subject: 'Bio', date: '2024-12-30', topics: [], material: '' });
  assert.equal(getPrompts(s, now()).filter((p) => p.kind === 'topics').length, 1, 'zu weit weg: keine Rückfrage');
});

test('Nach der Stunde: Stoff-Erfassung wird angeboten; nach Arbeit: Note', () => {
  const s = baseState();
  assert.ok(getPrompts(s, now(12 * 60)).some((p) => p.kind === 'log' && p.subject === 'Mathe'));
  s.lessonLogs.push({ id: 'x', subject: 'Mathe', date: TODAY, text: 'a', understood: false });
  assert.ok(!getPrompts(s, now(12 * 60)).some((p) => p.kind === 'log' && p.subject === 'Mathe'));
  addExam(s, { date: '2024-12-09' });
  assert.ok(getPrompts(s, now()).some((p) => p.kind === 'grade'));
});

test('Fehler-Kartei: falsch → zurück auf Stufe 1, vier Mal richtig → gelernt', () => {
  const s = baseState();
  const m = addMistake(s, { subject: 'Mathe', question: '3/4 + 1/8', answer: '7/8' }, TODAY);
  assert.equal(practiceSet(s, 'Mathe', TODAY).length, 1);
  answerMistake(m, true, TODAY); answerMistake(m, false, TODAY);
  assert.equal(m.box, 1);
  for (let i = 0; i < 4; i++) answerMistake(m, true, TODAY);
  assert.ok(m.mastered);
  assert.equal(practiceSet(s, 'Mathe', TODAY).length, 0);
});

test('Fehler-Kartei erzeugt vor der Arbeit einen Übungsblock', () => {
  const s = baseState(); addExam(s);
  addMistake(s, { subject: 'Mathe', question: 'q' }, TODAY);
  replan(s, now());
  assert.ok(s.blocks.some((b) => b.type === 'errors' && b.status === 'planned'));
});

test('ICS-Import (WebUntis-Export) ergibt eine Wochenvorlage', () => {
  const ics = `BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nDTSTART:20241209T080000\r\nDTEND:20241209T084500\r\nSUMMARY:Mathematik\r\nLOCATION:R 204\r\nEND:VEVENT\r\nBEGIN:VEVENT\r\nDTSTART:20241216T080000\r\nDTEND:20241216T084500\r\nSUMMARY:Mathematik\r\nEND:VEVENT\r\nBEGIN:VEVENT\r\nDTSTART;TZID=Europe/Berlin:20241210T094000\r\nDTEND;TZID=Europe/Berlin:20241210T102500\r\nSUMMARY:Englisch - Frau X\r\nEND:VEVENT\r\nEND:VCALENDAR`;
  const t = parseTimetableICS(ics);
  assert.equal(t.length, 2, 'gleiche Stunde in zwei Wochen zählt einmal');
  assert.deepEqual(t[0], { day: 1, start: 480, end: 525, subject: 'Mathematik', room: 'R 204' });
  assert.equal(t[1].subject, 'Englisch');
});

test('Streak zählt Tage in Folge', () => {
  const s = baseState();
  for (const d of ['2024-12-09', '2024-12-10', '2024-12-11']) s.blocks.push({ id: d, date: d, status: 'done', minutes: 20, start: 0, end: 20, type: 'basics' });
  assert.equal(streak(s, TODAY), 3);
  assert.equal(streak(s, addDays(TODAY, 1)), 3, 'morgen noch nicht verloren');
  assert.equal(streak(s, addDays(TODAY, 2)), 0);
});
