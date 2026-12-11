// Planungslogik (feste Regeln, keine KI). Reine Funktionen ohne Oberfläche.
//
// buildPlan(state, now) liest den Zustand und erzeugt eine NEUE Liste geplanter Blöcke.
// Bereits erledigte / laufende / verpasste Blöcke werden nie angefasst. Verpasstes
// zählt als "nicht gelernt" und taucht dadurch automatisch wieder im Bedarf auf –
// es wird neu verteilt statt in einen vollen Tag gequetscht.
//
// Grundprinzipien:
//  * Freizeit ist heilig: pro Tag gibt es ein Lernbudget = freie Zeit – Freizeit (und ein Tageslimit).
//  * Puffer: zuerst wird nur ~85 % des Budgets genutzt, der Rest bleibt für Verpasstes frei.
//  * Rückwärtsplanung ab dem Arbeitstermin: Reserve → Probearbeiten → Fehler üben → Grundlagen.
//    Grundlagen liegen immer VOR den Probearbeiten.
//  * Was nicht reinpasst, wird gekürzt und als "Fehlzeit" gemeldet – nie in die Freizeit geschoben.

import { addDays, diffDays, weekday, round5, ceil5 } from './dates.js';
import {
  EXAM_KINDS, HORIZON_DAYS, MIN_BLOCK, MAX_BLOCK, BLOCK_TYPES,
} from './config.js';
import { examBudget } from './budget.js';
import { uid } from './model.js';

// ---------- Hilfen ----------

export const breakAfter = (min) => (min <= 15 ? 0 : min <= 30 ? 5 : 10);

function subtractInterval(free, b0, b1) {
  const out = [];
  for (const iv of free) {
    if (b1 <= iv.start || b0 >= iv.end) { out.push(iv); continue; }
    if (b0 > iv.start) out.push({ start: iv.start, end: b0 });
    if (b1 < iv.end) out.push({ start: b1, end: iv.end });
  }
  return out;
}
const sumLen = (free) => free.reduce((a, iv) => a + (iv.end - iv.start), 0);

/** Termine inkl. wöchentlicher Wiederholung für einen Datumsbereich auflösen. */
export function expandEvents(state, from, to) {
  const out = [];
  for (const e of state.events) {
    if (!e.repeat) {
      if (e.date >= from && e.date <= to) out.push({ ...e, instanceDate: e.date });
    } else if (e.repeat === 'weekly') {
      let d = e.date;
      while (diffDays(d, from) > 0) d = addDays(d, 7);
      for (; d <= to; d = addDays(d, 7)) {
        if (e.until && d > e.until) break;
        out.push({ ...e, instanceDate: d });
      }
    }
  }
  return out;
}

export function nextLessonDate(state, subject, afterDate, limit = 21) {
  const days = new Set(state.timetable.filter((l) => l.subject === subject).map((l) => l.day));
  if (!days.size) return null;
  for (let i = 1; i <= limit; i++) {
    const d = addDays(afterDate, i);
    if (days.has(weekday(d))) return d;
  }
  return null;
}

export function leisureFor(state, date) {
  const o = state.settings.leisureOverrides?.[date];
  if (o !== undefined && o !== null) return o;
  return round5(state.settings.leisureWeekMin / 7);
}

// ---------- Tagesmodell ----------

function makeDay(state, date, now, eventsByDate) {
  const s = state.settings;
  const wd = weekday(date);
  const [ws, we] = s.windows[wd];
  const isToday = date === now.date;
  const startMin = isToday ? Math.max(ws, ceil5(now.minutes + 5)) : ws;

  const busy = [];
  for (const l of state.timetable) if (l.day === wd) busy.push([l.start, l.end]);
  for (const e of eventsByDate.get(date) || []) busy.push([e.start ?? 0, e.end ?? 24 * 60]);
  let studiedToday = 0;
  let fixedMin = 0;
  for (const b of state.blocks) {
    if (b.date !== date) continue;
    if (b.status === 'done' || b.status === 'running') {
      busy.push([b.start, b.end]);
      studiedToday += b.status === 'done' ? (b.actualMin ?? b.minutes) : b.minutes;
    } else if (b.status === 'planned' && b.fixed) { // feste Blöcke bleiben genau dort, wo sie sind
      busy.push([b.start, b.end]);
      fixedMin += b.minutes;
    }
  }

  let free = startMin < we ? [{ start: startMin, end: we }] : [];
  for (const [b0, b1] of busy) free = subtractInterval(free, b0, b1);

  // Wie viel Freizeit hatte man heute schon (vor "jetzt")? Das zählt zur Freizeit.
  let leisure = Math.min(leisureFor(state, date), 24 * 60);
  if (isToday && startMin > ws) {
    let past = [{ start: ws, end: startMin }];
    for (const [b0, b1] of busy) past = subtractInterval(past, b0, b1);
    leisure = Math.max(0, leisure - Math.max(0, sumLen(past) - studiedToday));
  }
  const freeTotal = sumLen(free);
  const maxStudy = wd >= 6 ? s.maxStudyWeekend : s.maxStudyWeekday;
  const cap = Math.max(0, Math.min(freeTotal - leisure, maxStudy - studiedToday - fixedMin));
  return {
    date, wd, free, cap, freeTotal, ws, we,
    capEff: Math.floor(cap * (1 - s.bufferShare)),
    used: 0, leisure, studiedToday, blocks: [],
  };
}

function limitOf(day, buffer) { return buffer ? day.cap : day.capEff; }

function fits(day, minutes, buffer) {
  const cost = minutes + breakAfter(minutes);
  if (day.used + cost > limitOf(day, buffer) + breakAfter(minutes)) return false; // letzte Pause zählt nicht
  return day.free.some((iv) => iv.end - iv.start >= minutes);
}

function place(day, minutes, buffer) {
  if (!fits(day, minutes, buffer)) return null;
  const cost = minutes + breakAfter(minutes);
  const iv = day.free.find((x) => x.end - x.start >= minutes);
  const start = iv.start;
  iv.start = Math.min(iv.end, start + cost);
  day.free = day.free.filter((x) => x.end > x.start);
  day.used += cost;
  return { start, end: start + minutes };
}

function nextChunk(rem, max) {
  if (rem <= 50) return Math.max(rem, MIN_BLOCK);
  return Math.min(max, rem - MIN_BLOCK, MAX_BLOCK);
}

// ---------- Hauptfunktion ----------

export function buildPlan(state, now) {
  const today = now.date;
  const s = state.settings;
  const horizonEnd = addDays(today, HORIZON_DAYS);

  const eventsByDate = new Map();
  for (const e of expandEvents(state, today, horizonEnd)) {
    if (!eventsByDate.has(e.instanceDate)) eventsByDate.set(e.instanceDate, []);
    eventsByDate.get(e.instanceDate).push(e);
  }
  const days = new Map();
  for (let i = 0; i <= HORIZON_DAYS; i++) {
    const d = addDays(today, i);
    days.set(d, makeDay(state, d, now, eventsByDate));
  }
  const dayList = [...days.values()];
  const range = (from, to) => dayList.filter((d) => d.date >= from && d.date <= to);

  const planned = [];
  const shortfalls = [];
  const notes = [];

  const add = (day, slot, data) => {
    const b = {
      id: uid('b'), date: day.date, start: slot.start, end: slot.end,
      minutes: slot.end - slot.start, status: 'planned', ...data,
    };
    planned.push(b);
    day.blocks.push(b);
    return b;
  };
  /** Versucht erst mit Puffer-Reserve, dann ohne. */
  const tryPlace = (day, minutes) => {
    let slot = place(day, minutes, false);
    let usedBuffer = false;
    if (!slot) { slot = place(day, minutes, true); usedBuffer = !!slot; }
    return slot ? { slot, usedBuffer } : null;
  };

  // doneMinutes(typ, ref-key, id)
  const doneMin = (type, key, id) => state.blocks
    .filter((b) => b.status === 'done' && b.type === type && b.ref?.[key] === id)
    .reduce((a, b) => a + (b.actualMin ?? b.minutes), 0);

  // ===== 1) Wiederholungen (1/3/7 Tage, ~5 Min) =====
  const examDateBySubject = (subject) => state.exams
    .filter((e) => e.subject === subject && e.date >= today).map((e) => e.date).sort()[0];
  const openReviews = state.reviews.filter((r) => r.status === 'open');
  const bySubjectDay = new Map();
  for (const r of openReviews) {
    const target = r.due < today ? today : r.due;
    const k = `${r.subject}|${target}`;
    if (!bySubjectDay.has(k)) bySubjectDay.set(k, { subject: r.subject, date: target, items: [] });
    bySubjectDay.get(k).items.push(r);
  }
  for (const grp of [...bySubjectDay.values()].sort((a, b) => a.date.localeCompare(b.date))) {
    const minutes = Math.min(10, s.reviewMin * grp.items.length);
    for (let off = 0; off <= 2; off++) {
      const d = days.get(addDays(grp.date, off));
      if (!d) break;
      const ex = examDateBySubject(grp.subject);
      if (ex && d.date >= ex) break;
      const slot = place(d, minutes, true);
      if (slot) {
        add(d, slot, {
          type: 'review', subject: grp.subject, minutes,
          title: `Kurz wiederholen · ${grp.subject}`,
          ref: { reviewIds: grp.items.map((r) => r.id) },
          topics: [...new Set(grp.items.map((r) => r.title))],
        });
        break;
      }
    }
  }

  // ===== 2) Verstehen-Blöcke vor der nächsten Stunde =====
  const pendingLogs = new Map();
  for (const l of state.lessonLogs) {
    if (l.understood) continue;
    if (!pendingLogs.has(l.subject)) pendingLogs.set(l.subject, []);
    pendingLogs.get(l.subject).push(l);
  }
  for (const [subject, logs] of pendingLogs) {
    const latest = logs.map((l) => l.date).sort().at(-1);
    const next = nextLessonDate(state, subject, latest) || addDays(latest, 2);
    const deadline = addDays(next, -1) < today ? today : addDays(next, -1);
    const first = latest < today ? today : latest;
    const topics = state.topics.filter((t) => logs.some((l) => l.id === t.logId)).map((t) => t.title);
    const minutes = topics.length > 2 ? 15 : 10;
    const cands = range(first, deadline).reverse(); // am liebsten direkt vor der Stunde
    let ok = false;
    for (const buffer of [false, true]) {
      for (const d of cands) {
        const slot = place(d, minutes, buffer);
        if (slot) {
          add(d, slot, {
            type: 'understand', subject, minutes, topics,
            title: `Verstehen · ${subject}`,
            ref: { logIds: logs.map((l) => l.id) },
            dueBefore: next,
          });
          ok = true; break;
        }
      }
      if (ok) break;
    }
    if (!ok) notes.push({ kind: 'understand-missing', subject, text: `Kein Platz für den Verstehen-Block in ${subject} vor der nächsten Stunde.` });
  }

  // ===== 3) Hausaufgaben =====
  const hws = state.homework.filter((h) => !h.done).sort((a, b) => a.due.localeCompare(b.due));
  for (const hw of hws) {
    let rem = (hw.minutes || 20) - doneMin('homework', 'hwId', hw.id);
    if (rem <= 0) continue;
    const last = hw.due < today ? today : hw.due;
    const beforeDue = diffDays(today, last) > 0 ? addDays(last, -1) : last;
    for (const pass of ['early', 'due']) {
      const cands = pass === 'early' ? range(today, beforeDue) : range(last, last);
      for (const d of cands) {
        while (rem > 0) {
          const chunk = Math.min(rem, MAX_BLOCK);
          const r = tryPlace(d, Math.max(chunk, 10));
          if (!r) break;
          add(d, r.slot, {
            type: 'homework', subject: hw.subject, title: `Hausaufgabe · ${hw.title}`,
            ref: { hwId: hw.id }, dueDate: hw.due,
          });
          rem -= chunk;
        }
        if (rem <= 0) break;
      }
      if (rem <= 0) break;
    }
    if (rem > 0) shortfalls.push({ kind: 'homework', hwId: hw.id, subject: hw.subject, missing: rem, title: hw.title, due: hw.due });
  }

  // ===== 4) Arbeiten & Tests: Rückwärtsplanung =====
  const exams = state.exams.filter((e) => e.date && e.date > today).sort((a, b) => a.date.localeCompare(b.date));
  for (const exam of exams) {
    const budget = examBudget(state, exam);
    const kind = EXAM_KINDS[budget.kind];
    // Fester Lernplan (vom Nutzer eingefügt): nichts neu verteilen. Nur Verpasstes aus festen Blöcken wird nachgeholt.
    const fixedPlan = !!exam.fixedPlan;
    const missedFixed = state.blocks.filter((b) => b.fixed && b.status === 'missed' && b.ref?.examId === exam.id).reduce((a, b) => a + b.minutes, 0);
    const doneCatchUp = state.blocks.filter((b) => !b.fixed && b.status === 'done' && b.ref?.examId === exam.id && (b.type === 'basics' || b.type === 'mock')).reduce((a, b) => a + (b.actualMin ?? b.minutes), 0);
    const basicsNeed = fixedPlan ? Math.max(0, missedFixed - doneCatchUp) : budget.basics - doneMin('basics', 'examId', exam.id);
    const mockNeed = fixedPlan ? 0 : budget.mock - doneMin('mock', 'examId', exam.id);
    const reserveNeed = fixedPlan ? 0 : doneMin('reserve', 'examId', exam.id) > 0 ? 0 : budget.reserve;
    const openMistakes = state.mistakes.filter((m) => m.subject === exam.subject && !m.mastered).length;
    const errNeed = fixedPlan ? 0 : openMistakes > 0
      ? Math.max(0, Math.min(30, Math.max(15, round5(openMistakes * 3))) - doneMin('errors', 'examId', exam.id))
      : 0;

    const lastDay = addDays(exam.date, -1);
    const startDay = addDays(exam.date, -kind.lead) < today ? today : addDays(exam.date, -kind.lead);
    const cands = range(startDay, lastDay);
    const blocksOfExam = [];
    const mk = (type, minutes, day, slot, extraData = {}) => {
      const b = add(day, slot, {
        type, subject: exam.subject, minutes, ref: { examId: exam.id },
        title: `${BLOCK_TYPES[type].long} · ${exam.subject}`, examDate: exam.date, ...extraData,
      });
      blocksOfExam.push(b);
      return b;
    };

    // a) Reserve möglichst direkt vor der Arbeit
    let reserveMissing = reserveNeed;
    if (reserveNeed > 0) {
      for (const d of [...cands].reverse()) {
        const r = tryPlace(d, reserveNeed);
        if (r) { mk('reserve', reserveNeed, d, r.slot, { title: `Reserve · ${exam.subject}` }); reserveMissing = 0; break; }
      }
    }

    // b) Probearbeiten: nicht direkt vor der Arbeit (frühestens 2 Tage davor), jeweils ein Block pro Tag
    let mockRem = Math.max(0, mockNeed);
    let earliestMock = null;
    if (mockRem > 0 && kind.mockBlock) {
      const mockCands = cands.filter((d) => d.date <= addDays(exam.date, -2)).reverse();
      // Nicht alle Probearbeiten an die letzten Tage hängen, wenn genug Tage da sind: jeden 2. Tag
      const spacing = mockCands.length >= 6 ? 2 : 1;
      let i = 0;
      while (mockRem > 0 && i < mockCands.length) {
        const d = mockCands[i];
        const minutes = Math.min(kind.mockBlock, Math.max(mockRem, MIN_BLOCK));
        const r = tryPlace(d, minutes);
        if (r) {
          mk('mock', minutes, d, r.slot, { title: `Probearbeit · ${exam.subject}` });
          mockRem -= minutes;
          earliestMock = d.date;
          i += spacing;
        } else i++;
      }
    }

    // c) Fehler-Kartei üben (ca. 3 Tage vor der Arbeit, sonst so spät wie möglich)
    let errRem = errNeed;
    if (errNeed > 0) {
      const errCands = cands.filter((d) => d.date <= addDays(exam.date, -2)).reverse();
      const order = [...errCands.filter((d) => d.date <= addDays(exam.date, -3)), ...errCands.filter((d) => d.date > addDays(exam.date, -3))];
      for (const d of order.length ? order : [...cands].reverse()) {
        const r = tryPlace(d, errNeed);
        if (r) { mk('errors', errNeed, d, r.slot, { title: `Fehler-Kartei · ${exam.subject}` }); errRem = 0; break; }
      }
    }

    // d) Grundlagen: gleichmäßig verteilt, VOR der ersten Probearbeit
    let basicsRem = Math.max(0, basicsNeed);
    if (basicsRem > 0) {
      let baseCands = cands.filter((d) => d.date <= addDays(exam.date, -2));
      if (earliestMock) baseCands = baseCands.filter((d) => d.date < earliestMock);
      if (!baseCands.length) baseCands = cands; // sehr knapp: alles, was noch geht
      const perDay = new Map();
      let guard = 0;
      while (basicsRem > 0 && guard++ < 120) {
        const want = nextChunk(basicsRem, s.blockMax);
        let done = false;
        for (const buffer of [false, true]) {
          for (const size of [...new Set([want, Math.min(want, 30), MIN_BLOCK])]) {
            let best = null;
            for (const d of baseCands) {
              if ((perDay.get(d.date) || 0) >= 2) continue;
              if (!fits(d, size, buffer)) continue;
              const slack = limitOf(d, buffer) - d.used;
              if (!best || slack > best.slack || (slack === best.slack && d.date < best.d.date)) best = { d, slack };
            }
            if (best) {
              const slot = place(best.d, size, buffer);
              mk('basics', size, best.d, slot, { title: `Grundlagen · ${exam.subject}` });
              perDay.set(best.d.date, (perDay.get(best.d.date) || 0) + 1);
              basicsRem -= size;
              done = true; break;
            }
          }
          if (done) break;
        }
        if (!done) break;
      }
    }

    // e) Themen auf Grundlagen-Blöcke verteilen
    const topics = exam.topics || [];
    const basicsBlocks = blocksOfExam.filter((b) => b.type === 'basics').sort((a, b) => a.date.localeCompare(b.date) || a.start - b.start);
    if (basicsBlocks.length) {
      const n = basicsBlocks.length;
      basicsBlocks.forEach((b, i) => {
        let sl;
        if (!topics.length) sl = [];
        else if (topics.length >= n) { const per = Math.ceil(topics.length / n); sl = topics.slice(i * per, i * per + per); if (!sl.length) sl = [topics[i % topics.length]]; }
        else sl = [topics[i % topics.length]]; // weniger Themen als Blöcke: Themen wiederholen sich (Vertiefen)
        b.topics = sl;
        b.title = sl.length ? `${exam.subject}: ${sl.join(', ')}` : `Grundlagen · ${exam.subject}`; // Kennzeichnung läuft über needsTopics
        if (!sl.length) b.needsTopics = true;
      });
    }
    for (const b of blocksOfExam.filter((x) => x.type === 'mock')) { b.topics = topics.slice(); if (!topics.length) b.needsTopics = true; }

    const missing = Math.max(0, basicsRem) + Math.max(0, mockRem) + Math.max(0, errRem) + reserveMissing;
    if (missing > 0) {
      shortfalls.push({
        kind: 'exam', examId: exam.id, subject: exam.subject, examDate: exam.date, missing,
        parts: { basics: Math.max(0, basicsRem), mock: Math.max(0, mockRem), errors: Math.max(0, errRem), reserve: reserveMissing },
      });
      for (const b of blocksOfExam) b.shortened = true;
    }
  }

  // Reihenfolge je Tag
  planned.sort((a, b) => a.date.localeCompare(b.date) || a.start - b.start);
  return { blocks: planned, shortfalls, notes, days };
}

/** Plant neu: behält alles außer "geplant", ersetzt die Zukunft. Verändert state. */
export function replan(state, now) {
  const plan = buildPlan(state, now);
  state.blocks = state.blocks.filter((b) => b.status !== 'planned' || b.fixed).concat(plan.blocks);
  state.plan = { shortfalls: plan.shortfalls, notes: plan.notes, at: `${now.date}T${now.minutes}` };
  return plan;
}

export function blocksOn(state, date) {
  return state.blocks.filter((b) => b.date === date).sort((a, b) => a.start - b.start);
}
