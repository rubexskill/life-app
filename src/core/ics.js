// Stundenplan aus einer Kalenderdatei (.ics) lesen, z. B. aus WebUntis exportiert.
// Es wird nur eine Datei gelesen, die du selbst auswählst: keine Zugangsdaten nötig.
import { weekday, toISO } from './dates.js';

function unfold(text) {
  return text.replace(/\r\n/g, '\n').replace(/\n[ \t]/g, '').split('\n');
}
function unescapeText(s) {
  return s.replace(/\\n/gi, ' ').replace(/\\,/g, ',').replace(/\;/g, ';').replace(/\\\\/g, '\\').trim();
}
function parseStamp(value) {
  const m = value.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/);
  if (!m) return null;
  const [, y, mo, d, h, mi, , z] = m;
  if (h === undefined) return { allDay: true, date: new Date(+y, +mo - 1, +d) };
  const date = z ? new Date(Date.UTC(+y, +mo - 1, +d, +h, +mi)) : new Date(+y, +mo - 1, +d, +h, +mi);
  return { allDay: false, date };
}

/** Gibt eine Wochen-Vorlage zurück: [{day, start, end, subject, room}] */
export function parseTimetableICS(text) {
  const lines = unfold(text);
  const events = [];
  let cur = null;
  for (const line of lines) {
    if (line === 'BEGIN:VEVENT') cur = {};
    else if (line === 'END:VEVENT') { if (cur) events.push(cur); cur = null; }
    else if (cur) {
      const idx = line.indexOf(':');
      if (idx < 0) continue;
      const key = line.slice(0, idx).split(';')[0].toUpperCase();
      cur[key] = line.slice(idx + 1);
    }
  }
  const seen = new Map();
  for (const ev of events) {
    if (!ev.DTSTART || !ev.DTEND || !ev.SUMMARY) continue;
    if ((ev.STATUS || '').toUpperCase() === 'CANCELLED') continue;
    const a = parseStamp(ev.DTSTART), b = parseStamp(ev.DTEND);
    if (!a || !b || a.allDay) continue;
    const day = weekday(toISO(a.date));
    const start = a.date.getHours() * 60 + a.date.getMinutes();
    const end = b.date.getHours() * 60 + b.date.getMinutes();
    if (end <= start) continue;
    const subject = unescapeText(ev.SUMMARY).split(/\s[-–]\s/)[0].slice(0, 40);
    const key = `${day}|${start}|${end}|${subject}`;
    if (!seen.has(key)) seen.set(key, { day, start, end, subject, room: unescapeText(ev.LOCATION || '') });
  }
  return [...seen.values()].sort((x, y) => x.day - y.day || x.start - y.start);
}
