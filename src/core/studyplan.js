// Lernplan aus Text einfügen: "Fr 11.12. 18:00–19:05  Block 1 · Thema (65 Min)" → Themen + feste Blöcke.
// Feste Blöcke werden vom Planer nie verschoben oder neu verteilt. Pausen entstehen einfach durch die Lücken dazwischen.
import { addDays, diffDays, parseISO, toISO, pad, WD_SHORT } from './dates.js';
import { uid } from './model.js';

const LINE = /^\s*(?:([A-Za-zÄÖÜäöü]{2})\.?,?\s+)?(\d{1,2})\.(\d{1,2})\.(\d{2,4})?\s+(\d{1,2})[:.](\d{2})\s*(?:[–—-]|bis)\s*(\d{1,2})[:.](\d{2})\s+(.+?)\s*$/;

/**
 * Liest den Text Zeile für Zeile. refDate = Datum der Prüfung (liefert das Jahr, wenn keins dasteht).
 * Gibt { items, problems } zurück; problems = [{ line, text, fatal }].
 */
export function parseStudyPlan(text, { refDate }) {
  const items = [], problems = [];
  const refYear = +refDate.slice(0, 4);
  for (const raw of String(text || '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const m = line.match(LINE);
    if (!m) { problems.push({ line, text: 'Zeile nicht erkannt (erwartet: Datum, Uhrzeit von–bis, Block, Minuten).', fatal: true }); continue; }
    const [, wd, dd, mm, yy, h1, m1, h2, m2, restRaw] = m;
    let year = yy ? (+yy < 100 ? 2000 + +yy : +yy) : refYear;
    let date = toISO(new Date(year, +mm - 1, +dd));
    if (!yy && date > refDate) date = toISO(new Date(year - 1, +mm - 1, +dd)); // Plan liegt vor der Prüfung
    if (parseISO(date).getMonth() !== +mm - 1) { problems.push({ line, text: 'Das Datum gibt es nicht.', fatal: true }); continue; }
    const start = +h1 * 60 + +m1, end = +h2 * 60 + +m2;
    if (end <= start) { problems.push({ line, text: 'Das Ende liegt nicht nach dem Beginn.', fatal: true }); continue; }
    let rest = restRaw;
    let stated = null;
    rest = rest.replace(/\(?\s*(\d{1,3})\s*Min\.?\s*\)?\s*$/i, (_, n) => { stated = +n; return ''; }).trim();
    const t = rest.match(/^(Block\s*\d+)\s*[·:|–—-]\s*(.+)$/i);
    const label = t ? t[1].replace(/\s+/, ' ') : '';
    const topic = (t ? t[2] : rest).trim();
    const minutes = end - start;
    const notes = [];
    if (stated != null && stated !== minutes) notes.push(`Angegeben ${stated} Min, Uhrzeiten ergeben ${minutes} Min (ich nehme die Uhrzeiten).`);
    if (wd) {
      const idx = WD_SHORT.findIndex((x) => x.toLowerCase() === wd.toLowerCase());
      if (idx >= 0 && idx !== (parseISO(date).getDay() + 6) % 7) notes.push(`${wd} passt nicht zum ${dd}.${mm}. (das ist ein ${WD_SHORT[(parseISO(date).getDay() + 6) % 7]}).`);
    }
    for (const n of notes) problems.push({ line, text: n, fatal: false });
    const type = /probe(klausur|arbeit)?/i.test(topic) ? 'mock' : 'basics';
    items.push({ date, start, end, minutes, label, topic, type, title: label ? `${label} · ${topic}` : topic });
  }
  // Überschneidungen untereinander
  const sorted = [...items].sort((a, b) => a.date.localeCompare(b.date) || a.start - b.start);
  for (let i = 1; i < sorted.length; i++) {
    const a = sorted[i - 1], b = sorted[i];
    if (a.date === b.date && b.start < a.end) problems.push({ line: b.title, text: `Überschneidet sich mit „${a.title}“.`, fatal: false });
  }
  return { items, problems };
}

/**
 * Trägt die Blöcke ein. Ersetzt vorher automatisch geplante und früher eingefügte (noch offene) Blöcke dieser Prüfung,
 * legt nichts doppelt an und trägt neue Themen in die Themenliste ein. Verändert state.
 */
export function applyStudyPlan(state, exam, items, now) {
  exam.fixedPlan = true;
  const removedAuto = state.blocks.filter((b) => b.ref?.examId === exam.id && b.status === 'planned' && !b.fixed).length;
  state.blocks = state.blocks.filter((b) => !(b.ref?.examId === exam.id && b.status === 'planned'));
  const res = { created: 0, skippedPast: [], skippedExisting: [], topicsAdded: 0, removedAuto };
  const known = new Set(exam.topics.map((t) => t.toLowerCase()));
  for (const it of [...items].sort((a, b) => a.date.localeCompare(b.date) || a.start - b.start)) {
    const same = state.blocks.some((b) => b.ref?.examId === exam.id && b.date === it.date && b.start === it.start && b.end === it.end);
    if (same) { res.skippedExisting.push(it.title); continue; }
    if (it.date < now.date || (it.date === now.date && it.end <= now.minutes)) { res.skippedPast.push(it.title); continue; }
    state.blocks.push({
      id: uid('b'), date: it.date, start: it.start, end: it.end, minutes: it.minutes, status: 'planned',
      type: it.type, subject: exam.subject, title: it.title, topics: [it.topic], ref: { examId: exam.id }, examDate: exam.date,
      fixed: true, source: 'import',
    });
    res.created++;
    if (!known.has(it.topic.toLowerCase())) { known.add(it.topic.toLowerCase()); exam.topics.push(it.topic); res.topicsAdded++; }
  }
  return res;
}
