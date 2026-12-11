// Einstellungen: Freizeit, Lernfenster, Darstellung, Erinnerungen, Backup.
import { h, icon } from './dom.js';
import { EXTRA_PER_TOPIC, nowParts, addDays, fmtDayLong, fmtDur, fmtTime, parseTime, leisureFor, relDay, createState, WD_SHORT } from '../core/index.js';
import { getState, update, setState } from '../store.js';
import { openSheet, field, time, num, segmented, toast, aiPill } from './forms.js';
import { exportBackup, parseBackup, applyBackup } from '../platform/backup.js';
import { wipeState, clearImages, clearFiles } from '../platform/storage.js';
import * as notify from '../platform/notify.js';
import { applyTheme } from './theme.js';

function stepperSheet(title, value, step, min, max, fmt, onSave, extra) {
  openSheet(title, (close) => {
    let v = value;
    const out = h('b', {}, fmt(v));
    const set = (n) => { v = Math.max(min, Math.min(max, n)); out.textContent = fmt(v); };
    return [
      h('div', { class: 'stepper', style: { justifyContent: 'center', margin: '10px 0 20px' } }, h('button', { onclick: () => set(v - step) }, '−'), out, h('button', { onclick: () => set(v + step) }, '+')),
      extra || '',
      h('button', { class: 'btn primary big', onclick: () => { onSave(v); close(); } }, 'Speichern'),
    ];
  });
}

export function settingsView() {
  const st = getState(), s = st.settings, today = nowParts().date;
  const row = (title, sub, right, onclick) => h(onclick ? 'button' : 'div', { class: 'row', onclick }, h('div', { class: 'grow' }, h('div', { class: 't' }, title), sub ? h('div', { class: 's' }, sub) : ''), right ?? (onclick ? icon('chev', 18) : ''));
  const group = (t, ...rows) => h('div', { class: 'setgroup' }, h('h2', {}, t), h('div', { class: 'list' }, rows));
  const days = Array.from({ length: 7 }, (_, i) => addDays(today, i));

  const file = h('input', { type: 'file', accept: 'application/json,.json', hidden: true, onchange: async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try {
      const data = await parseBackup(f);
      if (!confirm('Backup einspielen? Das ersetzt alle aktuellen Daten auf diesem Gerät.')) return;
      setState(await applyBackup(data)); toast('Backup eingespielt.');
    } catch (err) { toast(err.message); }
  } });

  return h('div', { class: 'view' },
    h('div', { class: 'head' }, h('div', {}, h('div', { class: 'eyebrow' }, 'Life-App'), h('h1', {}, 'Einstellungen'))),

    group('Freizeit',
      row('Pro Woche', 'Diese Zeit gehört dir. Der Plan fasst sie nicht an.', h('b', { class: 'rounded' }, fmtDur(s.leisureWeekMin)), () =>
        stepperSheet('Freizeit pro Woche', s.leisureWeekMin, 30, 0, 7 * 16 * 60, fmtDur, (v) => update((x) => { x.settings.leisureWeekMin = v; x.onboarding.freeSet = true; }))),
      ...days.map((d) => row(fmtDayLong(d), relDay(d, today) + (s.leisureOverrides[d] != null ? ' · angepasst' : ''), h('b', { class: 'rounded' }, fmtDur(leisureFor(st, d))), () =>
        stepperSheet(`Freizeit ${relDay(d, today) === 'Heute' ? 'heute' : fmtDayLong(d)}`, leisureFor(st, d), 30, 0, 16 * 60, fmtDur, (v) => update((x) => { x.settings.leisureOverrides[d] = v; }),
          s.leisureOverrides[d] != null ? h('button', { class: 'btn soft', style: { width: '100%', marginBottom: '10px' }, type: 'button', onclick: (e) => { update((x) => { delete x.settings.leisureOverrides[d]; }); e.target.closest('.backdrop').remove(); } }, 'Auf Standard zurücksetzen') : null)))),
    h('p', { class: 'hint' }, 'Standard pro Tag = Wochenwert ÷ 7. Einzelne Tage kannst du oben anpassen, zum Beispiel für einen freien Tag.'),

    group('Lernzeiten',
      row('Lernfenster Mo–Fr', `${fmtTime(s.windows[1][0])}–${fmtTime(s.windows[1][1])}`, null, () => windowSheet('Mo–Fr', [1, 2, 3, 4, 5])),
      row('Lernfenster Sa/So', `${fmtTime(s.windows[6][0])}–${fmtTime(s.windows[6][1])}`, null, () => windowSheet('Sa/So', [6, 7])),
      row('Max. pro Schultag', fmtDur(s.maxStudyWeekday), null, () => stepperSheet('Max. Lernzeit pro Schultag', s.maxStudyWeekday, 15, 30, 300, fmtDur, (v) => update((x) => { x.settings.maxStudyWeekday = v; }))),
      row('Max. pro Wochenendtag', fmtDur(s.maxStudyWeekend), null, () => stepperSheet('Max. Lernzeit am Wochenende', s.maxStudyWeekend, 15, 30, 360, fmtDur, (v) => update((x) => { x.settings.maxStudyWeekend = v; })))),

    group('Standard-Lernzeit je Prüfung',
      ...['Klausur', 'Test'].map((k) => row(k, `Ohne Themenliste. Ab dem 5. Thema +${EXTRA_PER_TOPIC} Min je Thema. Pro Prüfung änderbar.`, h('b', { class: 'rounded' }, fmtDur(s.examBase[k])), () =>
        stepperSheet(`Standard-Lernzeit ${k}`, s.examBase[k], 15, 30, 1200, fmtDur, (v) => update((x) => { x.settings.examBase[k] = v; }))))),

    group('Darstellung', h('div', { class: 'row' }, h('div', { class: 'grow' }, h('div', { class: 't', style: { marginBottom: '10px' } }, 'Modus'),
      segmented([['auto', 'Automatisch'], ['light', 'Hell'], ['dark', 'Dunkel']], s.theme, (v) => { update((x) => { x.settings.theme = v; }, { plan: false }); applyTheme(v); })))),

    group('Erinnerungen',
      row('Mitteilungen', notify.permission() === 'granted' ? 'Aktiv' : notify.permission() === 'denied' ? 'In den iPhone-Einstellungen blockiert' : notify.supported() ? 'Noch nicht erlaubt' : 'Auf diesem Gerät nicht verfügbar',
        notify.permission() === 'granted' ? h('button', { class: 'btn sm soft', onclick: notify.testNotification }, 'Test') : notify.supported() && notify.permission() !== 'denied' ? h('button', { class: 'btn sm primary', onclick: async () => { await notify.ask(); location.reload(); } }, 'Erlauben') : null),
      row('Vorwarnung', `${s.notifyLeadMin} Minuten vor jedem Block`, null, () => stepperSheet('Vorwarnung', s.notifyLeadMin, 1, 1, 30, (v) => `${v} Min`, (v) => update((x) => { x.settings.notifyLeadMin = v; }, { plan: false })))),
    h('p', { class: 'hint' }, 'Ehrlich gesagt: Eine Web-App kann nur erinnern, solange sie geöffnet oder kurz im Hintergrund ist. Verlässliche Erinnerungen bei geschlossener App gibt es erst mit der späteren nativen iOS-App. Innerhalb der App siehst du die Vorwarnung immer.'),

    group('Daten',
      row('Backup speichern', 'Alles in einer Datei: Plan, Fotos, Material-Dateien. Mit vielen großen Dateien wird sie groß.', icon('download', 20), async () => { toast('Backup wird erstellt …', 2500); const r = await exportBackup(getState()); if (r === 'downloaded') toast('Backup-Datei gespeichert.'); }),
      row('Backup ohne Material-Dateien', 'Klein und schnell: nur Plan, Noten, Fehler-Kartei', icon('download', 20), async () => { const r = await exportBackup(getState(), { files: false }); if (r === 'downloaded') toast('Backup-Datei gespeichert.'); }),
      row('Backup einspielen', 'Ersetzt die Daten auf diesem Gerät', icon('upload', 20), () => file.click()),
      row('Alles löschen', 'Entfernt alle Daten von diesem Gerät', icon('trash', 20), async () => {
        if (!confirm('Wirklich ALLES löschen? Das geht nicht rückgängig. Speichere vorher ein Backup.')) return;
        wipeState(); await clearImages(); await clearFiles(); setState(createState()); toast('Alles gelöscht.');
      })), file,

    group('Über', row('Datenschutz', 'Alle Daten bleiben auf diesem Gerät. Keine Konten, kein Server, keine Zugangsdaten.', icon('shield', 20)),
      row('KI-Funktionen', 'Themen auswerten, Erklärungen, Lerninhalte: noch Platzhalter, ohne Schlüssel und ohne Kosten.', aiPill())),
    h('p', { class: 'hint', style: { textAlign: 'center', margin: '24px 0' } }, 'Life-App · Version 0.1'));

  function windowSheet(label, dayNums) {
    openSheet(`Lernfenster ${label}`, (close) => {
      const [a, b] = getState().settings.windows[dayNums[0]];
      const from = time(a), to = time(b);
      return [h('p', { class: 'muted', style: { marginTop: '-8px' } }, 'In diesem Zeitraum darf ich Lernblöcke planen (außerhalb von Schule und Terminen).'),
        h('div', { class: 'two' }, field('Von', from), field('Bis', to)),
        h('button', { class: 'btn primary big', onclick: () => { const [x, y] = [parseTime(from.value), parseTime(to.value)]; if (y - x < 60) return toast('Mindestens eine Stunde.'); update((st) => { for (const d of dayNums) st.settings.windows[d] = [x, y]; }); close(); } }, 'Speichern')];
    });
  }
}
