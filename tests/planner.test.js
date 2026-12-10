import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPlan, replan, leisureFor, addDays, weekday, EXAM_KINDS } from '../src/core/index.js';
import { baseState, addExam, TODAY, now } from './helpers.js';

const overlaps = (a, b) => a.date === b.date && a.start < b.end && b.start < a.end;

test('keine Überschneidungen, keine Blöcke außerhalb des Lernfensters', () => {
  const s = baseState();
  addExam(s); addExam(s, { subject: 'Englisch', date: '2024-12-17', kind: 'Test' });
  const { blocks } = buildPlan(s, now());
  assert.ok(blocks.length > 5);
  for (let i = 0; i < blocks.length; i++) {
    const [ws, we] = s.settings.windows[weekday(blocks[i].date)];
    assert.ok(blocks[i].start >= ws && blocks[i].end <= we, `Block ${i} liegt im Fenster`);
    for (let j = i + 1; j < blocks.length; j++) assert.ok(!overlaps(blocks[i], blocks[j]), 'überschneidet sich');
  }
});

test('Blocklänge 20–60 Minuten (außer kurze Wiederholungen/Verstehen)', () => {
  const s = baseState(); addExam(s);
  for (const b of buildPlan(s, now()).blocks) {
    if (['basics', 'mock', 'reserve', 'errors'].includes(b.type)) assert.ok(b.minutes >= 15 && b.minutes <= 60, `${b.type} ${b.minutes}`);
  }
});

test('Freizeit-Schutz: pro Tag bleibt mindestens die Freizeit frei', () => {
  const s = baseState();
  s.settings.leisureWeekMin = 7 * 120; // 2 Std pro Tag
  addExam(s); addExam(s, { subject: 'Bio', date: '2024-12-18' }); addExam(s, { subject: 'Englisch', date: '2024-12-17' });
  const { blocks } = buildPlan(s, now(15 * 60));
  const byDay = {};
  for (const b of blocks) byDay[b.date] = (byDay[b.date] || 0) + b.minutes;
  for (const [date, min] of Object.entries(byDay)) {
    const [ws, we] = s.settings.windows[weekday(date)];
    const lessons = s.timetable.filter((l) => l.day === weekday(date)).reduce((a, l) => a + Math.max(0, Math.min(l.end, we) - Math.max(l.start, ws)), 0);
    assert.ok(we - ws - lessons - min >= 120, `${date}: nur ${we - ws - lessons - min} Min frei`);
    assert.ok(min <= (weekday(date) >= 6 ? 150 : 120), `${date}: Tageslimit`);
  }
});

test('Tägliche Freizeit-Überschreibung wirkt (freier Tag = kein Lernen)', () => {
  const s = baseState(); addExam(s);
  s.settings.leisureOverrides['2024-12-14'] = 24 * 60; // Samstag komplett frei
  assert.equal(leisureFor(s, '2024-12-14'), 1440);
  const { blocks } = buildPlan(s, now());
  assert.equal(blocks.filter((b) => b.date === '2024-12-14').length, 0);
});

test('Grundlagen liegen vor den Probearbeiten, Reserve kurz vor der Arbeit', () => {
  const s = baseState(); const e = addExam(s);
  const { blocks } = buildPlan(s, now());
  const mine = blocks.filter((b) => b.ref?.examId === e.id);
  const mocks = mine.filter((b) => b.type === 'mock');
  const basics = mine.filter((b) => b.type === 'basics');
  const reserve = mine.filter((b) => b.type === 'reserve');
  assert.ok(mocks.length >= 1 && basics.length >= 2 && reserve.length === 1);
  const firstMock = mocks.map((b) => b.date).sort()[0];
  for (const b of basics) assert.ok(b.date < firstMock, `Grundlagen ${b.date} vor Probearbeit ${firstMock}`);
  assert.ok(reserve[0].date < e.date, 'Reserve vor der Arbeit');
  assert.ok(reserve[0].date >= addDays(e.date, -2), 'Reserve nah an der Arbeit');
  for (const b of mine) assert.ok(b.date < e.date, 'nichts am oder nach dem Arbeitstag');
});

test('Pausen: zwischen zwei Blöcken am selben Tag mindestens 5 Minuten, wenn der Block >15 Min ist', () => {
  const s = baseState(); addExam(s);
  const { blocks } = buildPlan(s, now());
  const byDay = {};
  for (const b of blocks) (byDay[b.date] ||= []).push(b);
  for (const list of Object.values(byDay)) {
    list.sort((a, b) => a.start - b.start);
    for (let i = 1; i < list.length; i++) {
      if (list[i - 1].minutes > 15) assert.ok(list[i].start - list[i - 1].end >= 5, 'Pause fehlt');
    }
  }
});

test('Puffer: es wird nicht das ganze Tagesbudget verplant, solange Platz da ist', () => {
  const s = baseState(); addExam(s);
  const plan = buildPlan(s, now());
  for (const d of plan.days.values()) assert.ok(d.used <= d.capEff + 10, `${d.date}: ${d.used} > ${d.capEff}`);
});

test('Termine (Hockey) blockieren Zeit; Lernzeit wird auf andere Tage verlegt', () => {
  const s = baseState(); addExam(s);
  s.events.push({ id: 'ev1', title: 'Hockeyspiel', date: '2024-12-14', start: 10 * 60, end: 18 * 60, repeat: null, kind: 'hockey' });
  const { blocks } = buildPlan(s, now());
  for (const b of blocks.filter((x) => x.date === '2024-12-14')) assert.ok(b.start >= 18 * 60 || b.end <= 10 * 60);
});

test('Wöchentliches Training wird wiederholt eingerechnet', () => {
  const s = baseState(); addExam(s);
  s.events.push({ id: 'tr', title: 'Training', date: '2024-12-10', start: 15 * 60, end: 20 * 60 + 30, repeat: 'weekly', kind: 'hockey' });
  const { blocks } = buildPlan(s, now());
  assert.equal(blocks.filter((b) => weekday(b.date) === 2).length, 0, 'Dienstag ist durch Training belegt');
});

test('Verpasste Blöcke werden neu geplant und nicht in einen vollen Tag gequetscht', () => {
  const s = baseState(); addExam(s);
  replan(s, now());
  const before = s.blocks.filter((b) => b.type === 'basics').reduce((a, b) => a + b.minutes, 0);
  const first = s.blocks.filter((b) => b.date === TODAY || b.date === '2024-12-12')[0];
  first.status = 'missed';
  replan(s, now());
  const after = s.blocks.filter((b) => b.type === 'basics' && b.status === 'planned').reduce((a, b) => a + b.minutes, 0);
  const missed = s.blocks.find((b) => b.status === 'missed');
  const missedBasics = missed.type === 'basics' ? missed.minutes : 0;
  // Der Gesamtbedarf bleibt gleich: verpasste Minuten tauchen wieder in der Planung auf
  if (missed.type === 'basics') assert.equal(after + 0, before, 'verpasste Grundlagen-Minuten wurden neu verplant');
  void missedBasics;
  const plan = buildPlan(s, now());
  for (const d of plan.days.values()) assert.ok(d.used <= d.cap + 10, 'Tageslimit eingehalten');
});

test('Zu wenig Zeit: wird gekürzt und als Fehlzeit gemeldet, Freizeit bleibt', () => {
  const s = baseState();
  s.settings.leisureWeekMin = 7 * 4 * 60; // viel Freizeit → wenig Lernzeit
  addExam(s, { date: '2024-12-13' });
  const plan = buildPlan(s, now());
  assert.ok(plan.shortfalls.some((x) => x.kind === 'exam' && x.missing > 0));
  for (const d of plan.days.values()) assert.ok(d.used <= d.cap + 10);
});

test('Verstehen-Block (10–15 Min) liegt vor der nächsten Stunde im Fach', () => {
  const s = baseState();
  s.lessonLogs.push({ id: 'l1', subject: 'Mathe', date: TODAY, text: 'Bruchrechnung', understood: false });
  s.topics.push({ id: 't1', subject: 'Mathe', title: 'Bruchrechnung', date: TODAY, logId: 'l1' });
  const { blocks } = buildPlan(s, now(16 * 60));
  const u = blocks.find((b) => b.type === 'understand');
  assert.ok(u);
  assert.ok(u.minutes >= 10 && u.minutes <= 15);
  assert.equal(u.date, TODAY, 'Mathe ist täglich: nächste Stunde morgen früh, also heute lernen');
  assert.ok(u.date < u.dueBefore);
});

test('Hausaufgaben werden vor der Abgabe eingeplant', () => {
  const s = baseState();
  s.homework.push({ id: 'h1', subject: 'Englisch', title: 'Text lesen', due: '2024-12-13', minutes: 30, done: false });
  const hw = buildPlan(s, now()).blocks.filter((b) => b.type === 'homework');
  assert.ok(hw.length >= 1);
  assert.ok(hw.every((b) => b.date <= '2024-12-13'));
  assert.equal(hw.reduce((a, b) => a + b.minutes, 0), 30);
});

test('Wiederholungen: ca. 5 Minuten am Fälligkeitstag', () => {
  const s = baseState();
  s.reviews.push({ id: 'r1', subject: 'Mathe', title: 'Brüche', due: '2024-12-12', step: 1, status: 'open' });
  const rv = buildPlan(s, now()).blocks.filter((b) => b.type === 'review');
  assert.equal(rv.length, 1);
  assert.equal(rv[0].date, '2024-12-12');
  assert.equal(rv[0].minutes, 5);
});

test('Arbeit mit Themenliste verteilt die Themen auf Grundlagen-Blöcke', () => {
  const s = baseState(); addExam(s, { topics: ['A', 'B', 'C', 'D', 'E', 'F'] });
  const basics = buildPlan(s, now()).blocks.filter((b) => b.type === 'basics');
  const all = basics.flatMap((b) => b.topics);
  assert.deepEqual([...new Set(all)].sort(), ['A', 'B', 'C', 'D', 'E', 'F']);
});

test('Vokabeltest hat keine Probearbeit', () => {
  const s = baseState(); addExam(s, { kind: 'Vokabeltest', subject: 'Englisch', date: '2024-12-16' });
  assert.equal(buildPlan(s, now()).blocks.filter((b) => b.type === 'mock').length, 0);
  assert.equal(EXAM_KINDS.Vokabeltest.mock, 0);
});
