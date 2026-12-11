// Lernplaner: Plan, Arbeiten, Stoff, Aufgaben, Fehler, Stundenplan.
import { h, icon } from './dom.js';
import {
  nowParts, examBudget, fmtDurShort, addDays, weekStart, weekday, fmtTime, fmtDur, fmtDayLong, fmtDayShort, diffDays, relDay, WD_SHORT, WD_LONG,
  subjectColor, subjectNames, BLOCK_TYPES, examProgress, weekStats, mistakeCounts, leisureFor, parseTimetableICS, ensureSubject, uid,
  parseISO,
} from '../core/index.js';
import { getState, update, warnings } from '../store.js';
import {
  examForm, gradeForm, eventForm, lessonForm, lessonLogForm, homeworkForm, mistakeForm, practiceSheet, blockSheet, openSheet, toast,
} from './forms.js';
import { getImage } from '../platform/storage.js';

const SECTIONS = [['plan', 'Plan'], ['arbeiten', 'Arbeiten'], ['stoff', 'Stoff'], ['aufgaben', 'Aufgaben'], ['fehler', 'Fehler'], ['stundenplan', 'Stundenplan']];
let selectedDate = null;
const sc = (name) => ({ '--sc': `var(--c${subjectColor(getState(), name)})` });

export function plannerView(sub, navigate) {
  const section = SECTIONS.some((s) => s[0] === sub) ? sub : 'plan';
  const view = { plan, arbeiten, stoff, aufgaben, fehler, stundenplan }[section]();
  return h('div', { class: 'view' },
    h('div', { class: 'head' }, h('div', {}, h('div', { class: 'eyebrow' }, 'Lernplaner'), h('h1', {}, SECTIONS.find((s) => s[0] === section)[1]))),
    h('div', { class: 'chips' }, SECTIONS.map(([k, l]) => h('button', { class: `chip ${k === section ? 'on' : ''}`, onclick: () => navigate('planner', k) }, l))),
    view.body, view.fab);

  // ---------- Plan ----------
  function plan() {
    const st = getState(), today = nowParts().date;
    selectedDate = selectedDate || today;
    const ws = weekStart(selectedDate);
    const days = Array.from({ length: 7 }, (_, i) => addDays(ws, i));
    const stats = weekStats(st, ws, addDays(ws, 6));
    const leisureWeek = days.reduce((a, d) => a + leisureFor(st, d), 0);
    const dayBlocks = st.blocks.filter((b) => b.date === selectedDate).sort((a, b) => a.start - b.start);
    const events = st.events.filter((e) => e.date === selectedDate || (e.repeat === 'weekly' && weekday(e.date) === weekday(selectedDate) && e.date <= selectedDate && (!e.until || e.until >= selectedDate)));
    const lessons = st.timetable.filter((l) => l.day === weekday(selectedDate)).sort((a, b) => a.start - b.start);
    const warns = warnings();
    return {
      body: h('div', {},
        h('div', { class: 'head', style: { margin: '-6px 0 12px' } },
          h('button', { class: 'icon-btn', 'aria-label': 'Vorherige Woche', onclick: () => { selectedDate = addDays(selectedDate, -7); navigate('planner', 'plan'); } }, icon('back', 20)),
          h('div', { class: 'eyebrow' }, `Woche ab ${fmtDayShort(ws)}`),
          h('button', { class: 'icon-btn', 'aria-label': 'Nächste Woche', onclick: () => { selectedDate = addDays(selectedDate, 7); navigate('planner', 'plan'); } }, icon('chev', 20))),
        h('div', { class: 'week' }, days.map((d) => {
          const colors = [...new Set(st.blocks.filter((b) => b.date === d && b.status !== 'missed').map((b) => subjectColor(st, b.subject)))].slice(0, 3);
          return h('button', { class: `wd ${d === selectedDate ? 'on' : ''} ${d === today ? 'today' : ''}`, onclick: () => { selectedDate = d; navigate('planner', 'plan'); } },
            h('small', {}, WD_SHORT[weekday(d) - 1]), h('span', { class: 'n' }, parseISO(d).getDate()),
            h('span', { class: 'dots' }, colors.map((c) => h('i', { style: { '--sc': `var(--c${c})` } }))));
        })),
        h('div', { class: 'stats' },
          h('div', { class: 'stat' }, h('b', {}, fmtDurShort(stats.done + stats.planned)), h('span', {}, `Lernen diese Woche${stats.done ? ` · ${fmtDurShort(stats.done)} schon geschafft` : ''}`)),
          h('div', { class: 'stat' }, h('b', {}, fmtDurShort(leisureWeek)), h('span', {}, 'Freizeit, geschützt'))),
        h('h2', {}, fmtDayLong(selectedDate), h('span', { class: 'sub' }, relDay(selectedDate, today))),
        lessons.length || events.length ? h('div', { class: 'list', style: { marginBottom: '12px' } },
          events.map((e) => h('button', { class: 'row', onclick: () => eventForm(e) }, h('span', { class: 'time' }, fmtTime(e.start)), icon(e.repeat ? 'repeat' : 'cal', 20), h('div', { class: 'grow' }, h('div', { class: 't' }, e.title), h('div', { class: 's' }, `${fmtTime(e.start)}–${fmtTime(e.end)}${e.repeat ? ' · jede Woche' : ''}`)))),
          lessons.length ? h('div', { class: 'row' }, h('span', { class: 'time' }, fmtTime(lessons[0].start)), icon('book', 20), h('div', { class: 'grow' }, h('div', { class: 't' }, 'Schule'), h('div', { class: 's' }, `${lessons.length} Stunden · bis ${fmtTime(lessons.at(-1).end)}`))) : '') : '',
        dayBlocks.length
          ? h('div', { class: 'list' }, dayBlocks.map((b) => h('button', { class: `row ${b.status} ${b.needsTopics ? 'pending' : ''}`, style: sc(b.subject), onclick: () => b.status === 'planned' && blockSheet(b) },
            h('span', { class: 'time' }, fmtTime(b.start)), h('span', { class: 'bar' }),
            h('div', { class: 'grow' }, h('div', { class: 't' }, b.title), h('div', { class: 's' }, `${BLOCK_TYPES[b.type].label} · ${fmtDur(b.minutes)}${b.fixed ? ' · fest' : ''}${b.shortened ? ' · gekürzt' : ''}`)),
            b.status === 'done' ? h('span', { class: 'check' }, icon('check', 16)) : b.status === 'missed' ? h('span', { class: 'pill' }, 'neu geplant') : b.needsTopics ? h('span', { class: 'pill warn' }, 'Themen fehlen') : '')))
          : h('div', { class: 'list' }, h('div', { class: 'empty' }, h('b', {}, 'Frei'), 'An diesem Tag ist nichts zum Lernen geplant.')),
        warns.length ? [h('h2', {}, 'Hinweise', h('span', { class: 'sub' }, String(warns.length))), warns.map((w) => h('div', { class: `notice ${w.severity === 'info' ? 'info' : ''}` }, icon(w.severity === 'info' ? 'cal' : 'alert', 22),
          h('div', {}, h('b', {}, w.title), h('p', {}, w.text), h('ul', {}, w.suggestions.map((s) => h('li', {}, s))))))] : '',
        h('div', { class: 'btnrow', style: { marginTop: '20px' } }, h('button', { class: 'btn soft', onclick: () => eventForm() }, icon('plus', 18), 'Termin (z. B. Hockey)'))),
    };
  }

  // ---------- Arbeiten ----------
  function arbeiten() {
    const st = getState(), today = nowParts().date;
    const up = st.exams.filter((e) => e.date && e.date >= today).sort((a, b) => a.date.localeCompare(b.date));
    const undated = st.exams.filter((e) => !e.date);
    const past = st.exams.filter((e) => e.date && e.date < today).sort((a, b) => b.date.localeCompare(a.date));
    const card = (e) => {
      const p = examProgress(st, e), d = e.date ? diffDays(today, e.date) : null;
      const hasTopics = e.topics.length || e.topicFiles?.length;
      const nFiles = (e.materials?.length || 0) + (e.topicFiles?.length || 0);
      const bud = examBudget(st, e);
      const short = st.plan?.shortfalls?.find((x) => x.examId === e.id);
      return h('button', { class: 'card', style: { ...sc(e.subject), width: '100%', textAlign: 'left', display: 'block' }, onclick: () => (!e.date || e.date >= today ? examForm(e) : gradeForm(e)) },
        h('div', { style: { display: 'flex', gap: '14px', alignItems: 'center' } },
          h('div', { class: 'countbadge' }, d === null ? '?' : d === 0 ? 'Heute' : d > 0 ? d : '–', d > 0 ? h('small', {}, d === 1 ? 'Tag' : 'Tage') : d === null ? h('small', {}, 'offen') : ''),
          h('div', { class: 'grow', style: { flex: 1 } }, h('div', { style: { fontWeight: 800, fontSize: '18px' } }, `${e.subject} · ${e.kind}`), h('div', { class: 'muted small' }, `${e.date ? fmtDayShort(e.date) + (e.time != null ? `, ${fmtTime(e.time)} Uhr` : '') : 'Termin noch offen'}${e.note ? ` · ${e.note}` : ''}`),
            h('div', { class: 'small', style: { marginTop: '4px', display: 'flex', gap: '6px', flexWrap: 'wrap' } },
              hasTopics ? h('span', { class: 'pill' }, e.topics.length ? `${e.topics.length} Themen` : 'Themenliste als Datei') : h('span', { class: 'pill warn' }, 'Themen fehlen noch'),
              nFiles ? h('span', { class: 'pill' }, `${nFiles} ${nFiles === 1 ? 'Datei' : 'Dateien'}`) : '', e.date ? h('span', { class: 'pill' }, `${fmtDur(bud.total)} Lernzeit${bud.manual ? ' · eigene' : ''}`) : '',
              short ? h('span', { class: 'pill warn' }, `Zeit knapp: ${fmtDur(short.missing)} fehlen`) : '')),
          e.result ? h('span', { class: 'pill ok' }, `Note ${String(e.result.grade).replace('.', ',')}`) : e.date && e.date < today ? h('span', { class: 'pill warn' }, 'Note?') : ''),
        e.date && e.date >= today ? [h('div', { class: 'progress' }, h('i', { style: { width: `${Math.round(p.ratio * 100)}%` } })), h('div', { class: 'muted small', style: { marginTop: '6px' } }, p.total ? `${fmtDur(p.done)} gelernt · ${fmtDur(p.open)} noch geplant` : 'Noch nichts geplant')] : '');
    };
    return {
      body: h('div', {}, up.length ? up.map(card) : undated.length ? '' : h('div', { class: 'list' }, h('div', { class: 'empty' }, h('b', {}, 'Keine Prüfung in Sicht'), 'Trag Klausuren und Tests ein, dann plane ich rückwärts vom Termin.')),
        undated.length ? [h('h2', {}, 'Termin noch offen'), undated.map(card)] : '',
        past.length ? [h('h2', {}, 'Vorbei'), past.map(card)] : '', gradesBlock(st)),
      fab: fab(() => examForm()),
    };
  }
  function gradesBlock(st) {
    const graded = st.exams.filter((e) => e.result);
    if (!graded.length) return '';
    const by = {};
    for (const e of graded) (by[e.subject] ||= []).push(e.result.grade);
    return [h('h2', {}, 'Noten'), h('div', { class: 'list' }, Object.entries(by).map(([s, g]) => h('div', { class: 'row', style: sc(s) }, h('span', { class: 'dot' }), h('div', { class: 'grow t' }, s), h('span', { class: 'rounded', style: { fontWeight: 800, fontSize: '20px' } }, (g.reduce((a, b) => a + b, 0) / g.length).toFixed(1).replace('.', ',')))))];
  }

  // ---------- Stoff ----------
  function stoff() {
    const st = getState();
    const names = subjectNames(st);
    return {
      body: names.length ? h('div', { class: 'list' }, names.map((n) => {
        const topics = st.topics.filter((t) => t.subject === n);
        return h('button', { class: 'row', style: sc(n), onclick: () => subjectSheet(n) }, h('span', { class: 'dot' }),
          h('div', { class: 'grow' }, h('div', { class: 't' }, n), h('div', { class: 's' }, topics.length ? `${topics.length} Themen erfasst` : 'Noch kein Stoff')), icon('chev', 18));
      })) : h('div', { class: 'list' }, h('div', { class: 'empty' }, h('b', {}, 'Noch keine Fächer'), 'Trag deinen Stundenplan ein oder erfasse den ersten Stoff.')),
      fab: fab(() => lessonLogForm()),
    };
  }
  function subjectSheet(name) {
    const st = getState();
    openSheet(name, (close) => {
      const topics = st.topics.filter((t) => t.subject === name).sort((a, b) => b.date.localeCompare(a.date));
      const logs = st.lessonLogs.filter((l) => l.subject === name).sort((a, b) => b.date.localeCompare(a.date));
      return [
        h('h2', { style: { marginTop: 0 } }, 'Themenliste'),
        topics.length ? h('div', { class: 'list' }, topics.map((t) => h('div', { class: 'row' }, h('div', { class: 'grow' }, h('div', { class: 't' }, t.title), h('div', { class: 's' }, fmtDayShort(t.date))),
          h('button', { class: 'icon-btn', 'aria-label': 'Thema löschen', onclick: () => { update((s) => { s.topics = s.topics.filter((x) => x.id !== t.id); }); close(); } }, icon('x', 16)))))
          : h('p', { class: 'muted' }, 'Nach jeder Stunde erfassen, was ihr gemacht habt. So wächst die Liste.'),
        logs.some((l) => l.imageId) ? h('p', { class: 'hint' }, `${logs.filter((l) => l.imageId).length} Foto-Notizen gespeichert.`) : '',
        h('button', { class: 'btn primary big', onclick: () => { close(); lessonLogForm(name); } }, icon('plus', 20), 'Stoff erfassen'),
      ];
    });
  }

  // ---------- Aufgaben ----------
  function aufgaben() {
    const st = getState(), today = nowParts().date;
    const open = st.homework.filter((x) => !x.done).sort((a, b) => a.due.localeCompare(b.due));
    const done = st.homework.filter((x) => x.done).slice(-5);
    const row = (x) => h('div', { class: `row ${x.done ? 'done' : ''}`, style: sc(x.subject) },
      h('button', { 'aria-label': x.done ? 'Wieder öffnen' : 'Erledigt', class: x.done ? 'check' : 'icon-btn', style: x.done ? {} : { width: '30px', height: '30px', boxShadow: 'inset 0 0 0 2px var(--line)', background: 'none' }, onclick: () => update((s) => { const h2 = s.homework.find((y) => y.id === x.id); h2.done = !h2.done; }) }, x.done ? icon('check', 16) : ''),
      h('button', { class: 'grow', style: { textAlign: 'left' }, onclick: () => homeworkForm(x) }, h('div', { class: 't' }, x.title), h('div', { class: 's' }, `${x.subject} · ${x.minutes} Min`)),
      h('span', { class: `pill ${x.due < today && !x.done ? 'warn' : ''}` }, relDay(x.due, today)));
    return {
      body: h('div', {}, open.length ? h('div', { class: 'list' }, open.map(row)) : h('div', { class: 'list' }, h('div', { class: 'empty' }, h('b', {}, 'Keine Hausaufgaben'), 'Mach ein Foto oder einen Screenshot, ich plane sie vor der Abgabe ein.')),
        done.length ? [h('h2', {}, 'Erledigt'), h('div', { class: 'list' }, done.map(row))] : ''),
      fab: fab(() => homeworkForm()),
    };
  }

  // ---------- Fehler-Kartei ----------
  function fehler() {
    const st = getState(), today = nowParts().date;
    const counts = mistakeCounts(st);
    const names = Object.keys(counts);
    return {
      body: names.length ? h('div', { class: 'list' }, names.map((n) => {
        const due = st.mistakes.filter((m) => m.subject === n && !m.mastered && m.due <= today).length;
        return h('div', { class: 'row', style: sc(n) }, h('span', { class: 'dot' }), h('div', { class: 'grow' }, h('div', { class: 't' }, n), h('div', { class: 's' }, `${counts[n]} offen · ${due} heute fällig`)),
          h('button', { class: 'btn primary sm', disabled: !due, onclick: () => practiceSheet(n, () => navigate('planner', 'fehler')) }, 'Üben'));
      })) : h('div', { class: 'list' }, h('div', { class: 'empty' }, h('b', {}, 'Die Kartei ist leer'), 'Nach einer Arbeit landen deine Fehler hier. Vor der nächsten Arbeit üben wir sie.')),
      fab: fab(() => mistakeForm()),
    };
  }

  // ---------- Stundenplan ----------
  function stundenplan() {
    const st = getState();
    const body = h('div', {});
    for (let d = 1; d <= 5; d++) {
      const ls = st.timetable.filter((l) => l.day === d).sort((a, b) => a.start - b.start);
      body.append(h('h2', { style: { marginTop: d === 1 ? '0' : '' } }, WD_LONG[d - 1], h('button', { class: 'btn sm soft', style: { float: 'right' }, onclick: () => lessonForm(null, d) }, icon('plus', 14), 'Stunde')));
      body.append(ls.length ? h('div', { class: 'list' }, ls.map((l) => h('button', { class: 'row', style: sc(l.subject), onclick: () => lessonForm(l) }, h('span', { class: 'time' }, fmtTime(l.start)), h('span', { class: 'bar' }),
        h('div', { class: 'grow' }, h('div', { class: 't' }, l.subject), h('div', { class: 's' }, `${fmtTime(l.start)}–${fmtTime(l.end)}${l.room ? ' · ' + l.room : ''}`))))) : h('div', { class: 'list' }, h('div', { class: 'row muted' }, 'Frei')));
    }
    const file = h('input', { type: 'file', accept: '.ics,text/calendar', hidden: true, onchange: async (e) => {
      const f = e.target.files[0]; if (!f) return;
      const t = parseTimetableICS(await f.text());
      if (!t.length) return toast('In der Datei habe ich keine Stunden gefunden.');
      if (st.timetable.length && !confirm(`${t.length} Stunden gefunden. Den bisherigen Stundenplan ersetzen?`)) return;
      update((s) => { s.timetable = t.map((x) => ({ id: uid('t'), ...x })); t.forEach((x) => ensureSubject(s, x.subject)); });
      toast(`${t.length} Stunden importiert.`);
    } });
    body.append(h('h2', {}, 'WebUntis'), h('div', { class: 'card' },
      h('p', { style: { margin: '0 0 10px' } }, 'Deinen Stundenplan direkt aus WebUntis zu holen geht aus einer Web-App nicht sicher (der Browser blockiert das, und dafür müsste dein Passwort irgendwo gespeichert werden). Sauber geht es so:'),
      h('ol', { class: 'small', style: { margin: '0 0 12px', paddingLeft: '20px' } }, h('li', {}, 'In WebUntis (im Browser) „Mein Stundenplan“ öffnen.'), h('li', {}, 'Kalender-Export (.ics) herunterladen, falls deine Schule das anbietet.'), h('li', {}, 'Hier die Datei auswählen. Sie wird nur auf dem Gerät gelesen.')),
      h('button', { class: 'btn dark', onclick: () => file.click() }, icon('upload', 18), 'Kalenderdatei (.ics) importieren'), file));
    return { body };
  }
}
const fab = (fn) => h('button', { class: 'fab', 'aria-label': 'Hinzufügen', onclick: fn }, icon('plus', 28));
