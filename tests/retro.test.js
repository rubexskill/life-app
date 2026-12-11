import test from 'node:test';
import assert from 'node:assert/strict';
import { startBlockAt, logBlockDone, finishBlock, markMissed, uid, examProgress } from '../src/core/index.js';
import { baseState, addExam, TODAY, now } from './helpers.js';

function withFixed() {
  const s = baseState(); const e = addExam(s, { fixedPlan: true, topics: ['DB'] });
  const b = { id: uid('b'), date: TODAY, start: 18 * 60, end: 18 * 60 + 65, minutes: 65, status: 'planned', type: 'basics', subject: 'Mathe', title: 'Block 1', fixed: true, source: 'import', topics: ['DB'], ref: { examId: e.id } };
  s.blocks.push(b);
  return { s, b, e };
}

test('Hab schon angefangen um 18:00 → läuft ab 18:00, Ende bleibt 19:05', () => {
  const { s, b } = withFixed();
  markMissed(s, now(18 * 60 + 30));
  assert.equal(b.status, 'missed');
  startBlockAt(s, b.id, 18 * 60, now(18 * 60 + 30));
  assert.equal(b.status, 'running');
  assert.equal(b.start, 18 * 60); assert.equal(b.end, 19 * 60 + 5);
  finishBlock(s, b.id, now(19 * 60 + 5));
  assert.equal(b.status, 'done'); assert.equal(b.actualMin, 65);
});

test('Block schon vorbei → zählt direkt als gelernt, nicht mehr verpasst', () => {
  const { s, b, e } = withFixed();
  markMissed(s, now(21 * 60));
  startBlockAt(s, b.id, 18 * 60, now(21 * 60));
  assert.equal(b.status, 'done'); assert.equal(b.actualMin, 65);
  assert.equal(examProgress(s, e).done, 65);
  assert.equal(s.blocks.filter((x) => x.status === 'missed').length, 0);
});

test('Hab trotzdem gelernt mit Start und Ende; Zukunft und Unsinn werden abgelehnt', () => {
  const { s, b } = withFixed();
  markMissed(s, now(21 * 60));
  assert.equal(logBlockDone(s, b.id, 19 * 60, 18 * 60, now(21 * 60)), null);
  assert.equal(logBlockDone(s, b.id, 20 * 60, 22 * 60, now(21 * 60)), null);
  logBlockDone(s, b.id, 18 * 60 + 10, 18 * 60 + 55, now(21 * 60));
  assert.equal(b.status, 'done'); assert.equal(b.actualMin, 45); assert.equal(b.start, 18 * 60 + 10);
  assert.equal(startBlockAt(s, b.id, 18 * 60, now(21 * 60)), null, 'erledigte Blöcke bleiben erledigt');
});

test('Start in der Zukunft wird abgelehnt; Vergangenheit (Vortag) geht', () => {
  const { s, b } = withFixed();
  assert.equal(startBlockAt(s, b.id, 19 * 60, now(18 * 60 + 10)), null);
  b.date = '2024-12-10'; b.status = 'missed';
  assert.ok(logBlockDone(s, b.id, 18 * 60, 19 * 60, now(8 * 60)));
  assert.equal(b.status, 'done');
});
