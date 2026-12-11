// Heute: was ansteht, Countdown, großer Start-Knopf, Timer.
import { h, icon } from './dom.js';
import {
  nowParts, fmtDayLong, fmtTime, fmtDur, getPrompts, streak, startBlock, declineBlock, extendBlock, finishBlock,
  subjectColor, BLOCK_TYPES, AI_LABEL, diffDays, hasPlan, relDay,
} from '../core/index.js';
import { getState, update, tick, warnings } from '../store.js';
import {
  openSheet, blockSheet, retroSheet, canBackfill, practiceSheet, lessonLogForm, examForm, gradeForm, studyPlanSheet, toast,
} from './forms.js';
import { checkReminders } from '../platform/notify.js';
import { go } from './router.js';

const secsNow = () => { const d = new Date(); return d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds(); };
function clock(sec) {
  const neg = sec < 0; sec = Math.abs(Math.floor(sec));
  const hh = Math.floor(sec / 3600), mm = Math.floor((sec % 3600) / 60), ss = sec % 60;
  const p = (n) => String(n).padStart(2, '0');
  return (neg ? '−' : '') + (hh ? `${hh}:${p(mm)}:${p(ss)}` : `${p(mm)}:${p(ss)}`);
}

export function todayView() {
  const root = h('div', { class: 'view' });
  const live = []; // Funktionen, die jede Sekunde laufen
  let timer = null;

  function build() {
    live.length = 0;
    const st = getState();
    const now = nowParts();
    const todays = st.blocks.filter((b) => b.date === now.date).sort((a, b) => a.start - b.start);
    const running = todays.find((b) => b.status === 'running');
    const next = todays.find((b) => b.status === 'planned');
    const n = streak(st, now.date);
    const els = [];

    els.push(h('div', { class: 'head' },
      h('div', {}, h('div', { class: 'eyebrow' }, fmtDayLong(now.date)), h('h1', {}, greeting(now.minutes))),
      n > 0 ? h('div', { class: 'streak', title: 'Tage in Folge gelernt' }, icon('flame', 18), n) : ''));

    // Einstieg
    const setupSteps = [
      ['Stundenplan eintragen', st.timetable.length > 0, () => go('planner', 'stundenplan')],
      ['Erste Arbeit oder Test eintragen', st.exams.length > 0, () => go('planner', 'arbeiten')],
      ['Freizeit festlegen', st.onboarding.freeSet, () => go('settings')],
    ];
    if (!running && !st.onboarding.dismissed && setupSteps.some((s) => !s[1])) {
      els.push(h('div', { class: 'welcome' },
        h('h2', {}, 'Willkommen!'), h('p', {}, 'In drei Schritten ist dein Lernplan startklar.'),
        ...setupSteps.map(([t, ok, fn], i) => h('button', { class: `step ${ok ? 'ok' : ''}`, onclick: fn }, h('span', { class: 'n' }, ok ? icon('check', 16) : i + 1), t)),
        h('button', { class: 'btn sm glass', style: { marginTop: '14px', background: 'rgba(128,128,128,.25)', color: 'inherit' }, onclick: () => update((s) => { s.onboarding.dismissed = true; }, { plan: false }) }, 'Später')));
    }

    // Hero
    if (running) els.push(runningCard(running));
    else if (next) els.push(nextCard(next, now));
    else if (!els.some((e) => e.className === 'welcome')) {
      els.push(h('div', { class: 'hero plain' }, h('div', { class: 'eyebrow' }, 'Heute'),
        h('h2', {}, todays.some((b) => b.status === 'done') ? 'Für heute bist du durch.' : 'Heute ist nichts geplant.'),
        h('div', { class: 'meta' }, 'Genieß deine freie Zeit, sie ist geschützt.')));
    }

    // Warnungen
    const important = warnings().filter((w) => w.severity !== 'info');
    const warns = important.slice(0, 2);
    if (warns.length) {
      els.push(h('h2', {}, 'Hinweise'));
      for (const w of warns) els.push(notice(w));
      if (warnings().length > warns.length) els.push(h('button', { class: 'btn sm soft', onclick: () => go('planner', 'plan') }, `Alle ${warnings().length} Hinweise ansehen`));
    }

    // Prüfungen ohne Plan: nur ein ruhiger Hinweis, keine Blöcke
    const noPlan = st.exams.filter((e) => e.date && e.date >= now.date && !hasPlan(e)).sort((a, b) => a.date.localeCompare(b.date));
    if (noPlan.length) {
      els.push(h('h2', {}, 'Noch ohne Lernplan'), h('div', { class: 'list' }, noPlan.map((e) => h('div', { class: 'row', style: { '--sc': `var(--c${subjectColor(st, e.subject)})` } },
        h('span', { class: 'dot' }), h('div', { class: 'grow' }, h('div', { class: 't' }, `${e.subject}: noch kein Lernplan`), h('div', { class: 's' }, `${e.kind} · ${relDay(e.date, now.date)}`)),
        h('button', { class: 'btn sm soft', onclick: () => studyPlanSheet(e) }, 'Lernplan einfügen')))));
    }

    // Rückfragen
    const prompts = getPrompts(st, now);
    if (prompts.length) {
      els.push(h('h2', {}, 'Für dich'), h('div', { class: 'shelf' }, prompts.map(promptTile)));
    }

    // Tagesliste
    els.push(h('h2', {}, 'Heute', h('span', { class: 'sub' }, todays.length ? `${todays.filter((b) => b.status === 'done').length}/${todays.length} geschafft` : '')));
    if (todays.length) els.push(h('div', { class: 'list' }, todays.map((b) => blockRow(b, now))));
    else els.push(h('div', { class: 'list' }, h('div', { class: 'empty' }, h('b', {}, 'Nichts geplant'), 'Füge bei einer Prüfung einen Lernplan ein oder trag Themen ein. Dann stehen hier deine Lernblöcke.')));

    // Schnellaktionen
    els.push(h('div', { class: 'btnrow' },
      h('button', { class: 'btn soft', onclick: () => lessonLogForm() }, icon('book', 18), 'Stoff erfassen'),
      h('button', { class: 'btn soft', onclick: () => go('planner', 'aufgaben') }, icon('plus', 18), 'Hausaufgabe')));

    root.replaceChildren(...els);
  }

  // ----- Karten -----
  function heroTop(b, label) {
    return [h('div', { class: 'eyebrow' }, label), h('h2', {}, b.title),
      h('div', { class: 'meta' }, `${b.subject} · ${fmtTime(b.start)}–${fmtTime(b.end)} · ${fmtDur(b.minutes)}`)];
  }
  const sc = (b) => ({ '--sc': `var(--c${subjectColor(getState(), b.subject)})` });

  function nextCard(b, now) {
    const late = now.minutes >= b.start;
    const cd = h('div', { class: 'count' });
    const card = h('div', { class: 'hero', style: sc(b) });
    live.push(() => {
      const left = b.start * 60 - secsNow();
      cd.textContent = left > 0 ? clock(left) : 'Jetzt!';
    });
    card.append(
      ...heroTop(b, late ? 'Hast du angefangen?' : `Nächster Block · ${BLOCK_TYPES[b.type].label}`),
      late ? h('div', { class: 'count' }, 'Jetzt!') : h('div', {}, cd, h('div', { class: 'meta' }, 'bis zum Start')),
      h('button', { class: 'btn big hero-start', onclick: () => doStart(b) }, icon('play', 22), 'Start'),
      h('div', { class: 'btnrow' },
        h('button', { class: 'btn glass sm', onclick: () => blockSheet(b) }, 'Was tun?'),
        late ? h('button', { class: 'btn glass sm', onclick: () => retroSheet(b, 'start') }, 'Hab schon angefangen um …') : '',
        late ? h('button', { class: 'btn glass sm', onclick: () => { update((s) => declineBlock(s, b.id, nowParts())); toast('Okay, ich plane den Block neu.'); } }, 'Nein, später') : ''));
    return card;
  }

  function runningCard(b) {
    const R = 86, C = 2 * Math.PI * R;
    const fg = h('circle', { class: 'ring-fg', cx: 100, cy: 100, r: R, fill: 'none', 'stroke-width': 12, 'stroke-linecap': 'round', 'stroke-dasharray': C, 'stroke-dashoffset': C });
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('width', 200); svg.setAttribute('height', 200); svg.setAttribute('viewBox', '0 0 200 200');
    const bg = h('circle', { class: 'ring-bg', cx: 100, cy: 100, r: R, fill: 'none', 'stroke-width': 12 });
    svg.append(bg, fg);
    const cd = h('div', { class: 'count' });
    const sub = h('div', { class: 'meta' }, 'verbleibend');
    live.push(() => {
      const total = b.minutes * 60;
      const left = b.end * 60 - secsNow();
      cd.textContent = clock(Math.max(left, 0));
      fg.setAttribute('stroke-dashoffset', String(C * Math.min(1, Math.max(0, 1 - (total - left) / total))));
      sub.textContent = left < 0 ? 'Zeit ist um · schließ ab, wenn du fertig bist' : 'verbleibend';
    });
    const more = b.extended ? h('button', { class: 'btn glass', disabled: true }, `Verlängert um ${b.extraMin} Min`)
      : h('button', { class: 'btn glass', onclick: () => extendSheet(b) }, icon('plus', 18), 'Noch X Minuten');
    return h('div', { class: 'hero', style: sc(b) },
      ...heroTop(b, 'Läuft · bleib dran'),
      h('div', { class: 'ringwrap' }, svg, h('div', { class: 'mid' }, cd, sub)),
      h('div', { class: 'btnrow' }, more, h('button', { class: 'btn hero-start', onclick: () => doFinish(b) }, icon('check', 20), 'Fertig')),
      h('div', { class: 'btnrow' }, h('button', { class: 'btn glass sm', onclick: () => blockSheet(b) }, 'Was tun?'),
        h('button', { class: 'btn glass sm', onclick: () => retroSheet(b, 'start') }, 'Hab schon angefangen um …'),
        b.type === 'errors' ? h('button', { class: 'btn glass sm', onclick: () => practiceSheet(b.subject) }, 'Karten üben') : ''));
  }

  function blockRow(b, now) {
    const st = getState();
    const state = b.status;
    const tag = state === 'done' ? h('span', { class: 'check' }, icon('check', 16))
      : state === 'running' ? h('span', { class: 'pill ok' }, 'läuft')
        : state === 'missed' ? h('span', { class: 'pill' }, b.fixed ? 'verpasst · eintragen' : 'neu geplant')
          : h('span', { class: 'muted small' }, fmtDur(b.minutes));
    return h('button', { class: `row ${state}`, style: sc(b), onclick: () => state !== 'done' && blockSheet(b) },
      h('span', { class: 'time' }, fmtTime(b.start)), h('span', { class: 'bar' }),
      h('div', { class: 'grow' }, h('div', { class: 't' }, b.title), h('div', { class: 's' }, `${b.subject} · ${BLOCK_TYPES[b.type].label}${b.fixed ? ' · fest' : ''}`)), tag);
  }

  function notice(w) {
    return h('div', { class: `notice ${w.severity === 'info' ? 'info' : ''}` }, icon(w.severity === 'info' ? 'cal' : 'alert', 22),
      h('div', {}, h('b', {}, w.title), h('p', {}, w.text), w.suggestions?.length ? h('ul', {}, w.suggestions.map((s) => h('li', {}, s))) : ''));
  }

  function promptTile(p) {
    const st = getState();
    const exam = p.examId && st.exams.find((e) => e.id === p.examId);
    const run = p.kind === 'topics' ? () => examForm(exam) : p.kind === 'log' ? () => lessonLogForm(p.subject) : () => gradeForm(exam);
    return h('button', { class: 'tile', style: { '--sc': `var(--c${subjectColor(st, p.subject)})` }, onclick: run },
      h('b', {}, p.title), h('span', {}, p.text), h('span', { class: 'go' }, p.kind === 'grade' ? 'Eintragen →' : p.kind === 'log' ? 'Erfassen →' : 'Ergänzen →'));
  }

  // ----- Aktionen -----
  function doStart(b) {
    update((s) => startBlock(s, b.id, nowParts()));
    if (b.type === 'errors') practiceSheet(b.subject);
  }
  function doFinish(b) {
    update((s) => finishBlock(s, b.id, nowParts()));
    const n = getState().reviews.filter((r) => r.fromBlock === b.id).length;
    toast(n ? `Stark! Wiederholungen nach 1, 3 und 7 Tagen sind eingeplant.` : 'Stark, geschafft!');
  }
  function extendSheet(b) {
    openSheet('Noch X Minuten', (close) => [
      h('p', { class: 'muted', style: { marginTop: '-8px' } }, 'Einmal pro Block. Der Rest des Tages rutscht nach hinten, deine Freizeit bleibt geschützt.'),
      h('div', { class: 'btnrow' }, [5, 10, 15].map((m) => h('button', { class: 'btn dark', onclick: () => { update((s) => extendBlock(s, b.id, m, nowParts())); close(); } }, `+${m} Min`))),
    ]);
  }

  // ----- Lebenszyklus -----
  let lastKey = '';
  function signature(now) {
    const todays = getState().blocks.filter((b) => b.date === now.date).sort((a, b) => a.start - b.start);
    const next = todays.find((b) => b.status === 'planned');
    return JSON.stringify([greeting(now.minutes), now.date, !!next && now.minutes >= next.start, todays.map((b) => [b.id, b.status, b.start, b.end])]);
  }
  const unsub = (() => { return () => {}; })();
  function secondTick() {
    live.forEach((f) => f());
    const now = nowParts();
    if (now.minutes % 1 === 0) {
      // Verpasste Blöcke erkennen & Vorwarnung
      if (tick()) return; // löst Neuzeichnen aus
      const due = checkReminders(getState(), now);
      for (const b of due) toast(`Gleich: ${b.subject} · ${fmtTime(b.start)} Uhr`, 8000);
      // Nur neu zeichnen, wenn sich wirklich etwas Sichtbares ändert (sonst wandert der Knopf unter dem Finger weg)
      const key = signature(now);
      if (key !== lastKey) { lastKey = key; build(); live.forEach((f) => f()); }
    }
  }
  lastKey = signature(nowParts());
  build(); live.forEach((f) => f());
  timer = setInterval(secondTick, 1000);
  return { el: root, rebuild: () => { build(); live.forEach((f) => f()); }, destroy: () => { clearInterval(timer); unsub(); } };
}

function greeting(min) {
  return min < 11 * 60 ? 'Guten Morgen' : min < 17 * 60 ? 'Hallo' : min < 22 * 60 ? 'Guten Abend' : 'Gute Nacht';
}
