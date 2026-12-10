// Datums- und Zeit-Helfer. Reine Funktionen, kein Browser nötig.
// Daten sind Strings 'YYYY-MM-DD' (lokale Zeit), Uhrzeiten sind Minuten seit Mitternacht.

export const pad = (n) => String(n).padStart(2, '0');
export const WD_SHORT = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
export const WD_LONG = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'];
export const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];

export function toISO(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
export function parseISO(s) {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}
export function addDays(iso, n) {
  const d = parseISO(iso);
  d.setDate(d.getDate() + n);
  return toISO(d);
}
/** Tage von a nach b (b - a). */
export function diffDays(a, b) {
  const A = parseISO(a), B = parseISO(b);
  return Math.round((Date.UTC(B.getFullYear(), B.getMonth(), B.getDate()) - Date.UTC(A.getFullYear(), A.getMonth(), A.getDate())) / 864e5);
}
/** 1 = Montag … 7 = Sonntag */
export function weekday(iso) {
  const w = parseISO(iso).getDay();
  return w === 0 ? 7 : w;
}
export function weekStart(iso) {
  return addDays(iso, 1 - weekday(iso));
}
export function nowParts(date = new Date()) {
  return { date: toISO(date), minutes: date.getHours() * 60 + date.getMinutes() };
}
export function fmtTime(min) {
  return `${pad(Math.floor(min / 60))}:${pad(min % 60)}`;
}
export function parseTime(s) {
  const [h, m] = s.split(':').map(Number);
  return h * 60 + (m || 0);
}
export function fmtDur(min) {
  if (min < 60) return `${min} Min`;
  const h = Math.floor(min / 60), m = min % 60;
  return m ? `${h} Std ${m} Min` : `${h} Std`;
}
export function fmtDurShort(min) {
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60), m = min % 60;
  return m ? `${h} h ${m}` : `${h} h`;
}
export function fmtDayShort(iso) {
  const d = parseISO(iso);
  return `${WD_SHORT[weekday(iso) - 1]}, ${d.getDate()}.${d.getMonth() + 1}.`;
}
export function fmtDayLong(iso) {
  const d = parseISO(iso);
  return `${WD_LONG[weekday(iso) - 1]}, ${d.getDate()}. ${MONTHS[d.getMonth()]}`;
}
/** 'Heute', 'Morgen', 'in 5 Tagen', 'vor 2 Tagen' */
export function relDay(iso, today) {
  const n = diffDays(today, iso);
  if (n === 0) return 'Heute';
  if (n === 1) return 'Morgen';
  if (n === 2) return 'Übermorgen';
  if (n === -1) return 'Gestern';
  return n > 0 ? `in ${n} Tagen` : `vor ${-n} Tagen`;
}
export const round5 = (n) => Math.round(n / 5) * 5;
export const ceil5 = (n) => Math.ceil(n / 5) * 5;
