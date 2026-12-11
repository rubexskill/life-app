import test from 'node:test';
import assert from 'node:assert/strict';
import {
  EXAM_KIND_NAMES, examBudget, hasPlan, buildPlan, normalizeState, runMigrations, seedExams, createState, getPrompts, analyze, SEED_EXAMS,
} from '../src/core/index.js';
import { baseState, addExam, now } from './helpers.js';

test('Nur noch zwei Arten: Klausur und Test', () => {
  assert.deepEqual(EXAM_KIND_NAMES, ['Klausur', 'Test']);
});

test('Alte Arten werden umbenannt (Klassenarbeit → Klausur, Vokabeltest → Test)', () => {
  const raw = createState(); raw.migrations = {};
  raw.exams.push({ id: 'a', subject: 'Mathe', kind: 'Klassenarbeit', date: '2026-12-20', topics: [] });
  raw.exams.push({ id: 'b', subject: 'Englisch', kind: 'Vokabeltest', date: '2026-12-21', topics: [] });
  const s = runMigrations(normalizeState(raw));
  assert.equal(s.exams.find((e) => e.id === 'a').kind, 'Klausur');
  assert.equal(s.exams.find((e) => e.id === 'b').kind, 'Test');
});

test('Lernzeit: Erklärung, Zuschlag je Thema, eigene Festlegung, Einstellungs-Standard', () => {
  const s = baseState();
  const e0 = addExam(s, { topics: [] });
  const b0 = examBudget(s, e0);
  assert.equal(b0.total, 300);
  assert.match(b0.label, /Standard für Klausur ohne Themen/);
  assert.equal(b0.basics + b0.mock + b0.reserve, b0.total, 'Teile ergeben die Gesamtzeit');

  const e6 = addExam(s, { topics: ['1', '2', '3', '4', '5', '6'] });
  assert.equal(examBudget(s, e6).total, 340);
  assert.match(examBudget(s, e6).label, /20 Min je Thema ab dem 5/);

  e0.studyMin = 120;
  const m = examBudget(s, e0);
  assert.equal(m.total, 120); assert.equal(m.label, 'Von dir festgelegt'); assert.equal(m.standard, 300);

  s.settings.examBase.Test = 90;
  assert.equal(examBudget(s, addExam(s, { kind: 'Test', topics: [] })).total, 90);
});

test('Geplante Lernzeit entspricht der angezeigten Lernzeit (eigene Festlegung wirkt)', () => {
  const s = baseState();
  const e = addExam(s, { topics: ['A'], studyMin: 150 });
  const plan = buildPlan(s, now());
  const mine = plan.blocks.filter((b) => b.ref?.examId === e.id);
  const sum = mine.reduce((a, b) => a + b.minutes, 0);
  const bud = examBudget(s, e);
  assert.ok(sum <= bud.total + 15 + 30, `geplant ${sum} ≤ Budget ${bud.total} + Reserve-Toleranz`);
  assert.ok(sum >= bud.total - 40, `geplant ${sum} nahe am Budget ${bud.total}`);
});

test('Ohne Plan keine Blöcke: Prüfung ohne Themen bekommt nichts eingeplant; mit Themen schon', () => {
  const s = baseState(); const e = addExam(s, { topics: [] });
  assert.equal(hasPlan(e), false);
  assert.equal(buildPlan(s, now()).blocks.filter((b) => b.ref?.examId === e.id).length, 0);
  e.topics = ['Brüche', 'Dreisatz'];
  assert.equal(hasPlan(e), true);
  const blocks = buildPlan(s, now()).blocks.filter((b) => b.ref?.examId === e.id);
  assert.ok(blocks.length > 0 && blocks.every((b) => !b.needsTopics));
});

test('Keine Zeit-wird-knapp-Warnung ohne Plan', () => {
  const s = baseState(); s.settings.leisureWeekMin = 7 * 6 * 60;
  const e = addExam(s, { topics: [], date: '2024-12-13' });
  assert.ok(!analyze(s, now()).warnings.some((w) => /knapp/.test(w.title)));
  e.topics = ['A', 'B'];
  assert.ok(analyze(s, now()).warnings.some((w) => /knapp/.test(w.title)), 'mit Plan, der nicht reinpasst: Warnung');
});

test('Rückfrage „Was kommt dran?“ verschwindet mit eingefügtem Lernplan', () => {
  const s = baseState();
  const e = addExam(s, { topics: [], date: '2024-12-16', material: '' });
  assert.ok(getPrompts(s, now()).some((p) => p.kind === 'topics'));
  e.fixedPlan = true;
  assert.ok(!getPrompts(s, now()).some((p) => p.kind === 'topics'));
});

test('Aufräumen: alte Platzhalter- und „neu geplant“-Blöcke von Prüfungen werden einmalig gelöscht, Erledigtes und feste Blöcke bleiben', () => {
  const raw = createState(); raw.migrations = { seedExams202612: true, seedPlanInformatik202612: true };
  raw.exams.push({ id: 'w', subject: 'Wirtschaft', kind: 'Klausur', date: '2026-12-17', topics: [] });
  const blk = (id, status, extra = {}) => ({ id, date: '2026-12-11', start: 900, end: 945, minutes: 45, status, type: 'basics', subject: 'Wirtschaft', title: 't', ref: { examId: 'w' }, ...extra });
  raw.blocks.push(blk('ph', 'planned', { needsTopics: true }), blk('m1', 'missed'), blk('m2', 'missed', { fixed: true }), blk('d', 'done'), blk('f', 'planned', { fixed: true }),
    { id: 'hw', date: '2026-12-11', start: 1000, end: 1020, minutes: 20, status: 'missed', type: 'homework', subject: 'Deutsch', title: 'x', ref: { hwId: 'h' } });
  const s = runMigrations(normalizeState(raw), now());
  assert.deepEqual(s.blocks.map((b) => b.id).sort(), ['d', 'f', 'hw']);
  runMigrations(s, now());
  assert.equal(s.blocks.length, 3, 'zweiter Lauf ändert nichts');
});

test('„Klassenarbeit“ wird überall im Text durch „Klausur“ ersetzt', () => {
  const raw = createState(); raw.migrations = { seedExams202612: true, seedPlanInformatik202612: true, cleanPlaceholders202612b: true };
  raw.exams.push({ id: 'x', subject: 'Mathe', kind: 'Klassenarbeit', date: '2026-12-20', topics: ['Klassenarbeit-Stoff'], note: 'Nachschreiben der Klassenarbeit', material: 'alte Klassenarbeiten' });
  const e = runMigrations(normalizeState(raw), now()).exams[0];
  assert.equal(e.kind, 'Klausur'); assert.equal(e.note, 'Nachschreiben der Klausur'); assert.equal(e.material, 'alte Klausuren'); assert.deepEqual(e.topics, ['Klausur-Stoff']);
});

test('Termine ohne Datum werden nicht geplant und stören nichts', () => {
  const s = baseState(); addExam(s, { date: null, subject: 'Englisch' });
  assert.equal(buildPlan(s, now()).blocks.length, 0);
  assert.doesNotThrow(() => analyze(s, now()));
  assert.doesNotThrow(() => getPrompts(s, now()));
});

test('Rückfrage: Datei zählt als Themenliste/Material', () => {
  const s = baseState();
  const e = addExam(s, { topics: [], date: '2024-12-16', material: '' });
  assert.ok(getPrompts(s, now()).some((p) => p.kind === 'topics'));
  e.topicFiles = [{ id: 'f1', name: 'themen.pdf' }]; e.materials = [{ id: 'f2', name: 'blatt.pdf' }];
  assert.ok(!getPrompts(s, now()).some((p) => p.kind === 'topics'));
});

test('Start-Termine: werden eingetragen, nie doppelt, bestehende bleiben', () => {
  const s = createState({ seeded: false });
  s.exams.push({ id: 'mine', subject: 'Informatik', kind: 'Klassenarbeit', date: '2026-12-15', topics: ['x'] });
  runMigrations(normalizeState(s));
  const out = runMigrations(normalizeState({ ...s, migrations: {} }));
  const inf = out.exams.filter((e) => e.subject === 'Informatik');
  assert.equal(inf.length, 1, 'Informatik nicht doppelt');
  assert.equal(inf[0].id, 'mine'); assert.deepEqual(inf[0].topics.slice(0, 1), ['x']); assert.equal(inf[0].time, 7 * 60 + 45);
  assert.equal(out.exams.length, SEED_EXAMS.length);
  assert.equal(seedExams(out), 0, 'zweiter Lauf fügt nichts hinzu');
  const eng = out.exams.filter((e) => e.subject === 'Englisch');
  assert.ok(eng.some((e) => e.kind === 'Test' && e.date === '2027-01-19' && e.time === 14 * 60));
  assert.ok(eng.some((e) => e.kind === 'Klausur' && e.date === null));
});

test('Start-Termine kommen nicht zurück, wenn man sie gelöscht hat', () => {
  const s = runMigrations(normalizeState({ ...createState({ seeded: false }), migrations: {} }));
  s.exams = [];
  runMigrations(s);
  assert.equal(s.exams.length, 0);
});
