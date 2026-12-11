import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseStudyPlan, applyStudyPlan, replan, buildPlan, examBudget, runMigrations, normalizeState, createState,
  INFORMATIK_PLAN, markMissed, startBlock, finishBlock, uid,
} from '../src/core/index.js';
import { baseState, addExam } from './helpers.js';

const NOW = { date: '2026-12-11', minutes: 12 * 60 };
const mkInf = (s) => addExam(s, { subject: 'Informatik', date: '2026-12-15', topics: ['Python'] });

test('Parser liest alle 11 Zeilen aus deinem Plan korrekt', () => {
  const { items, problems } = parseStudyPlan(INFORMATIK_PLAN, { refDate: '2026-12-15' });
  assert.equal(items.length, 11);
  assert.deepEqual(problems, []);
  assert.deepEqual(items.map((i) => i.minutes), [65, 80, 50, 70, 65, 60, 50, 80, 30, 90, 40]);
  assert.equal(items.reduce((a, i) => a + i.minutes, 0), 680);
  assert.deepEqual([items[0].date, items[0].start, items[0].end], ['2026-12-11', 18 * 60, 19 * 60 + 5]);
  assert.deepEqual([items[1].date, items[1].start, items[1].end], ['2026-12-12', 8 * 60 + 40, 10 * 60]);
  assert.equal(items[9].type, 'mock'); assert.equal(items[9].topic, 'Probeklausur');
  assert.equal(items[0].topic, 'Datenbank-Grundlagen + Normalisierung');
  assert.equal(items[0].label, 'Block 1');
});

test('Parser meldet falsche Zeilen, Minuten-Abweichung und falschen Wochentag', () => {
  const r = parseStudyPlan('Fr 11.12. 18:00–19:05 Block 1 · A (60 Min)\nMo 11.12. 18:00-19:00 B\nkaputt\n31.02. 10:00–11:00 C', { refDate: '2026-12-15' });
  assert.equal(r.items.length, 2);
  assert.ok(r.problems.some((p) => !p.fatal && /Uhrzeiten ergeben 65/.test(p.text)));
  assert.ok(r.problems.some((p) => !p.fatal && /passt nicht/.test(p.text)));
  assert.ok(r.problems.filter((p) => p.fatal).length === 2);
});

test('Eintragen: feste Blöcke genau zu den Zeiten, Platzhalter gelöscht, Themen übernommen, Planer lässt alles stehen', () => {
  const s = baseState(); const e = mkInf(s);
  replan(s, NOW);
  assert.ok(s.blocks.some((b) => b.ref?.examId === e.id && !b.fixed), 'vorher: automatische Blöcke');
  const res = applyStudyPlan(s, e, parseStudyPlan(INFORMATIK_PLAN, { refDate: e.date }).items, NOW);
  replan(s, NOW);
  assert.equal(res.created, 11);
  const mine = s.blocks.filter((b) => b.ref?.examId === e.id);
  assert.equal(mine.length, 11, 'keine Platzhalter-/Zusatzblöcke mehr');
  assert.ok(mine.every((b) => b.fixed && b.status === 'planned'));
  assert.equal(mine.filter((b) => b.date === '2026-12-13').length, 5);
  assert.deepEqual(e.topics.slice(0, 1), ['Python']);
  assert.equal(e.topics.length, 1 + 11);
  const b2 = mine.find((b) => b.title.startsWith('Block 2'));
  assert.deepEqual([b2.date, b2.start, b2.end], ['2026-12-12', 520, 600]);
  assert.equal(examBudget(s, e).total, 680);
  assert.match(examBudget(s, e).label, /Aus deinem eingefügten Lernplan \(11 feste Blöcke\)/);
});

test('Nichts doppelt: zweites Einfügen ersetzt statt zu verdoppeln', () => {
  const s = baseState(); const e = mkInf(s);
  const items = parseStudyPlan(INFORMATIK_PLAN, { refDate: e.date }).items;
  applyStudyPlan(s, e, items, NOW); applyStudyPlan(s, e, items, NOW); replan(s, NOW);
  assert.equal(s.blocks.filter((b) => b.ref?.examId === e.id).length, 11);
  assert.equal(e.topics.length, 12, 'Themen nicht doppelt');
});

test('Andere Prüfungen werden um die festen Blöcke herum geplant (keine Überschneidung)', () => {
  const s = baseState(); const e = mkInf(s);
  addExam(s, { subject: 'Wirtschaft', date: '2026-12-17' });
  applyStudyPlan(s, e, parseStudyPlan(INFORMATIK_PLAN, { refDate: e.date }).items, NOW);
  replan(s, NOW);
  const fixed = s.blocks.filter((b) => b.fixed);
  for (const b of s.blocks.filter((x) => !x.fixed && x.status === 'planned')) {
    for (const f of fixed) assert.ok(!(b.date === f.date && b.start < f.end && f.start < b.end), `${b.title} überschneidet ${f.title}`);
  }
  assert.ok(s.blocks.some((b) => b.subject === 'Wirtschaft'));
});

test('Mehrfaches Neuplanen verschiebt feste Blöcke nie', () => {
  const s = baseState(); const e = mkInf(s);
  applyStudyPlan(s, e, parseStudyPlan(INFORMATIK_PLAN, { refDate: e.date }).items, NOW);
  const snap = () => JSON.stringify(s.blocks.filter((b) => b.fixed).map((b) => [b.id, b.date, b.start, b.end]));
  const a = snap(); replan(s, NOW); replan(s, { date: '2026-12-12', minutes: 7 * 60 }); replan(s, NOW);
  assert.equal(snap(), a);
});

test('Verpasster fester Block: Minuten werden zusätzlich nachgeholt, Rest bleibt', () => {
  const s = baseState(); const e = mkInf(s);
  applyStudyPlan(s, e, parseStudyPlan(INFORMATIK_PLAN, { refDate: e.date }).items, NOW);
  replan(s, NOW);
  markMissed(s, { date: '2026-12-11', minutes: 19 * 60 }); // Block 1 (18:00) nicht gestartet
  const missed = s.blocks.find((b) => b.status === 'missed');
  assert.equal(missed.minutes, 65);
  const catchUp = s.blocks.filter((b) => b.ref?.examId === e.id && b.status === 'planned' && !b.fixed);
  const got = catchUp.reduce((a, b) => a + b.minutes, 0);
  const missing = s.plan.shortfalls.find((x) => x.examId === e.id)?.missing || 0;
  assert.ok(got > 0, 'es wird etwas nachgeholt');
  assert.equal(got + missing, 65, 'Rest wird als fehlende Zeit gemeldet statt in die Freizeit gequetscht');
  assert.equal(s.blocks.filter((b) => b.fixed && b.status === 'planned').length, 10);
});

test('Start-Eintrag: Informatik-Plan kommt einmalig aufs Gerät, Altbestand bleibt ohne Doppelte', () => {
  const raw = createState({ seeded: false });
  raw.exams.push({ id: 'mine', subject: 'Informatik', kind: 'Klausur', date: '2026-12-15', topics: ['Eigenes'], time: null });
  const s = runMigrations(normalizeState({ ...raw, migrations: {} }), NOW);
  const mine = s.blocks.filter((b) => b.ref?.examId === 'mine');
  assert.equal(mine.length, 11);
  assert.deepEqual(s.exams.find((e) => e.id === 'mine').topics.slice(0, 1), ['Eigenes']);
  runMigrations(s, NOW);
  assert.equal(s.blocks.filter((b) => b.ref?.examId === 'mine').length, 11, 'zweiter Lauf ändert nichts');
  assert.equal(s.exams.filter((e) => e.subject === 'Informatik').length, 1);
});

test('Bereits vorbeigegangene Blöcke werden übersprungen', () => {
  const s = baseState(); const e = mkInf(s);
  const res = applyStudyPlan(s, e, parseStudyPlan(INFORMATIK_PLAN, { refDate: e.date }).items, { date: '2026-12-11', minutes: 20 * 60 });
  assert.equal(res.created, 10); assert.equal(res.skippedPast.length, 1);
});

test('Feste Blöcke lassen sich starten und beenden wie normale', () => {
  const s = baseState(); const e = mkInf(s);
  applyStudyPlan(s, e, parseStudyPlan(INFORMATIK_PLAN, { refDate: e.date }).items, NOW);
  const b = s.blocks.find((x) => x.title.startsWith('Block 1'));
  startBlock(s, b.id, { date: '2026-12-11', minutes: 18 * 60 });
  finishBlock(s, b.id, { date: '2026-12-11', minutes: 19 * 60 + 5 });
  assert.equal(b.status, 'done');
  assert.equal(s.blocks.filter((x) => x.fixed && x.status === 'planned').length, 10);
});
