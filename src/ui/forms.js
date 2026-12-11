// Formulare als Bottom-Sheets.
import {
  h, icon,
} from './dom.js';
import {
  EXAM_KIND_NAMES, BLOCK_TYPES, newExam, ensureSubject, subjectNames, uid, nowParts, addDays, fmtTime, parseTime, fmtDayShort,
  fmtDayLong, fmtDur, analyzeLessonNotes, explainTopic, buildStudyContent, AI_LABEL, addMistake, answerMistake,
  practiceSet, subjectColor, examBudget, parseStudyPlan, applyStudyPlan, startBlockAt, logBlockDone,
} from '../core/index.js';
import { getState, update } from '../store.js';
import { saveImageFile, getImage, saveFiles, deleteFile, openFile, fmtSize } from '../platform/storage.js';

// ---------- Grundbausteine ----------
export function openSheet(title, build, onClose) {
  const back = h('div', { class: 'backdrop' });
  const sheet = h('div', { class: 'sheet', role: 'dialog', 'aria-label': title });
  const close = () => { back.remove(); document.removeEventListener('keydown', esc); onClose?.(); };
  const esc = (e) => e.key === 'Escape' && close();
  document.addEventListener('keydown', esc);
  back.addEventListener('click', (e) => { if (e.target === back) close(); });
  sheet.append(h('div', { class: 'grab' }), title ? h('h3', {}, title) : '');
  const content = build(close);
  sheet.append(...[].concat(content).filter(Boolean));
  back.append(sheet);
  document.body.append(back);
  return close;
}
export const field = (label, input) => h('label', { class: 'field' }, h('span', {}, label), input);
export const text = (v = '', ph = '', extra = {}) => h('input', { class: 'inp', type: 'text', value: v, placeholder: ph, autocomplete: 'off', ...extra });
export const area = (v = '', ph = '', rows = 4) => { const a = h('textarea', { class: 'inp', placeholder: ph, rows }); a.value = v; return a; };
export const date = (v = '') => h('input', { class: 'inp', type: 'date', value: v });
export const time = (min = 900) => h('input', { class: 'inp', type: 'time', value: fmtTime(min) });
export const num = (v, min = 0, max = 999) => h('input', { class: 'inp', type: 'number', inputmode: 'numeric', value: v, min, max });
export function select(options, value) {
  const s = h('select', { class: 'inp' }, options.map((o) => { const [v, l] = Array.isArray(o) ? o : [o, o]; return h('option', { value: v, selected: v === value }, l); }));
  s.value = value ?? options[0]?.[0] ?? options[0];
  return s;
}
export function segmented(options, value, onChange) {
  const wrap = h('div', { class: 'seg' });
  const draw = () => { wrap.replaceChildren(...options.map(([v, l]) => h('button', { type: 'button', class: v === value ? 'on' : '', onclick: () => { value = v; onChange?.(v); draw(); } }, l))); };
  draw();
  wrap.get = () => value;
  return wrap;
}
/** Fach-Auswahl: vorhandene Fächer + "Neues Fach…" */
export function subjectPicker(value) {
  const names = subjectNames(getState());
  const wrap = h('div');
  const sel = select([...names.map((n) => [n, n]), ['__new', '+ Neues Fach …']], value && names.includes(value) ? value : names[0] ?? '__new');
  const inp = text('', 'Name des Fachs');
  const sync = () => { inp.hidden = sel.value !== '__new'; };
  sel.addEventListener('change', sync); sync();
  wrap.append(sel, h('div', { style: { marginTop: '8px' } }, inp));
  wrap.get = () => (sel.value === '__new' ? inp.value.trim() : sel.value);
  return wrap;
}
export function photoPicker(label = 'Foto oder Screenshot hinzufügen') {
  const input = h('input', { type: 'file', accept: 'image/*', hidden: true });
  const btn = h('button', { type: 'button', class: 'photo' }, icon('camera', 24), h('span', {}, label));
  let id = null;
  btn.addEventListener('click', () => input.click());
  input.addEventListener('change', async () => {
    const f = input.files?.[0]; if (!f) return;
    try {
      id = await saveImageFile(f);
      const url = await getImage(id);
      btn.replaceChildren(h('img', { src: url, alt: '' }), h('span', {}, 'Bild gespeichert · tippen zum Ändern'));
    } catch { btn.lastChild.textContent = 'Bild konnte nicht gelesen werden'; }
  });
  const el = h('div', {}, btn, input);
  el.get = () => id;
  return el;
}
/** Mehrere Dateien (PDF, Fotos, Blätter, auch große) hochladen. Alles bleibt auf dem Gerät. */
export function filesPicker(label, existing = []) {
  let items = [...existing];
  const added = [];
  const input = h('input', { type: 'file', multiple: true, hidden: true });
  const list = h('div', { class: 'list files' });
  const status = h('span', {}, label);
  const btn = h('button', { type: 'button', class: 'photo' }, icon('upload', 24), status);
  const draw = () => {
    list.replaceChildren(...items.map((m) => h('div', { class: 'row' }, icon(m.type?.startsWith('image/') ? 'camera' : 'file', 22),
      h('button', { type: 'button', class: 'grow', style: { textAlign: 'left' }, onclick: async () => { if (!(await openFile(m))) toast('Diese Datei ist nicht mehr auf dem Gerät (z. B. Backup ohne Dateien).'); } },
        h('div', { class: 't', style: { wordBreak: 'break-word' } }, m.name), h('div', { class: 's' }, fmtSize(m.size))),
      h('button', { type: 'button', class: 'icon-btn', 'aria-label': `${m.name} entfernen`, onclick: () => { items = items.filter((x) => x !== m); draw(); } }, icon('x', 16)))));
    list.hidden = !items.length;
  };
  btn.addEventListener('click', () => input.click());
  input.addEventListener('change', async () => {
    if (!input.files.length) return;
    status.textContent = `Speichere ${input.files.length} ${input.files.length === 1 ? 'Datei' : 'Dateien'} …`;
    btn.disabled = true;
    const { metas, failed } = await saveFiles(input.files);
    items.push(...metas); added.push(...metas.map((m) => m.id));
    input.value = ''; btn.disabled = false; status.textContent = label;
    draw();
    if (failed.length) toast(`Nicht gespeichert: ${failed.join(', ')}. Ist genug Speicher frei?`);
  });
  draw();
  const el = h('div', {}, btn, list, input);
  el.get = () => items;
  el.added = added;
  el.removed = () => existing.filter((m) => !items.includes(m));
  return el;
}
export function toast(msg, ms = 4200) {
  const t = h('div', { class: 'toast', role: 'status' }, msg);
  document.body.append(t);
  setTimeout(() => t.remove(), ms);
}
const aiPill = () => h('span', { class: 'pill ai' }, icon('sparkle', 12), AI_LABEL);
export { aiPill };

const actions = (close, onSave, saveLabel = 'Speichern', extra = []) =>
  h('div', { class: 'btnrow' }, ...extra, h('button', { class: 'btn primary', type: 'button', onclick: async () => { if ((await onSave()) !== false) close(); } }, saveLabel));

// ---------- Arbeit / Test ----------
export function examForm(exam) {
  let cleanup = () => {};
  openSheet(exam ? 'Prüfung bearbeiten' : 'Prüfung eintragen', (close) => {
    const subj = subjectPicker(exam?.subject);
    const kind = segmented(EXAM_KIND_NAMES.map((k) => [k, k]), exam?.kind || 'Klausur', () => refresh());
    const open = h('input', { type: 'checkbox', checked: exam ? !exam.date : false });
    const d = date(exam?.date || addDays(nowParts().date, 14));
    const t = h('input', { class: 'inp', type: 'time', value: exam?.time != null ? fmtTime(exam.time) : '' });
    const note = text(exam?.note || '', 'z. B. Vokabeltest, Nachschreiben');
    const topics = area((exam?.topics || []).join('\n'), 'Ein Thema pro Zeile, z. B.\nBruchrechnung\nDreisatz', 3);
    const topicFiles = filesPicker('Themenliste als Datei oder Foto', exam?.topicFiles || []);
    const materials = filesPicker('Material hochladen (PDF, Blätter, Fotos)', exam?.materials || []);
    let saved = false;
    const syncOpen = () => { d.disabled = open.checked; d.style.opacity = open.checked ? '.4' : ''; };
    open.addEventListener('change', syncOpen); syncOpen();

    // ---- Lernzeit: zeigt, wie sie berechnet wird, und lässt sie ändern ----
    const mode = segmented([['std', 'Standard'], ['own', 'Selbst festlegen']], exam?.studyMin ? 'own' : 'std', () => refresh());
    const mins = num(exam?.studyMin || '', 15, 1200);
    mins.step = 15; mins.placeholder = 'Minuten';
    mins.addEventListener('input', () => refresh());
    const box = h('div', { class: 'card budget' });
    const refresh = () => {
      const own = mode.get() === 'own';
      mins.parentNode && (mins.parentNode.hidden = !own);
      const lines = topics.value.split('\n').map((x) => x.trim()).filter(Boolean);
      const b = examBudget(getState(), { id: exam?.id, fixedPlan: exam?.fixedPlan, kind: kind.get(), topics: lines, topicFiles: topicFiles.get(), studyMin: own ? +mins.value || null : null });
      const planNow = !!exam?.fixedPlan || lines.length > 0;
      const row = (l, v) => h('div', { class: 'brow' }, h('span', {}, l), h('b', {}, fmtDur(v)));
      box.replaceChildren(
        h('div', { class: 'eyebrow' }, 'Geplante Lernzeit'),
        h('div', { class: 'count-sm' }, fmtDur(b.total)),
        h('p', { class: 'muted small', style: { margin: '2px 0 10px' } }, (planNow ? b.label + (b.manual && !b.fixedPlan ? ` (Standard wäre ${fmtDur(b.standard)})` : '') : `So viel würde ich einplanen: ${b.label}.`)),
        row('Grundlagen', b.basics), b.mock ? row('Probearbeit', b.mock) : '', b.reserve ? row('Reserve vor der Prüfung', b.reserve) : '',
        !planNow ? h('p', { class: 'hint', style: { margin: '8px 0 0' } }, 'Noch ohne Themen gibt es keine Lernblöcke. Trag Themen ein (dann verteile ich diese Lernzeit auf deine freien Zeiten) oder füge einen fertigen Lernplan ein.') : b.fixedPlan ? h('p', { class: 'hint', style: { margin: '8px 0 0' } }, 'Alle Blöcke liegen fest auf deinen Zeiten, der Planer verschiebt sie nicht. Verpasstes aus dem Plan hole ich zusätzlich nach.') : h('p', { class: 'hint', style: { margin: '8px 0 0' } }, 'Dazu kommt die Fehler-Kartei, wenn es Karten gibt. Je mehr Themen, desto mehr Zeit (ab dem 5. Thema +20 Min je Thema). Den Standard je Art änderst du in den Einstellungen.'));
    };
    topics.addEventListener('input', refresh);

    const del = exam && h('button', { class: 'btn danger', type: 'button', onclick: () => {
      if (!confirm('Diese Prüfung löschen?')) return;
      saved = true;
      for (const m of [...(exam.topicFiles || []), ...(exam.materials || [])]) deleteFile(m.id);
      update((s) => { s.exams = s.exams.filter((e) => e.id !== exam.id); });
      close();
    } }, icon('trash', 18), 'Löschen');
    const minsField = field('Lernzeit gesamt (Minuten)', mins);
    const out = [
      field('Fach', subj), field('Art', kind),
      h('label', { class: 'check-line' }, open, h('span', {}, 'Termin steht noch nicht fest')),
      h('div', { class: 'two' }, field('Datum', d), field('Uhrzeit (optional)', t)), field('Zusatz (optional)', note),
      field('Themenliste', topics), topicFiles,
      h('div', { style: { height: '14px' } }),
      field('Material', materials),
      exam?.material ? h('p', { class: 'hint' }, `Frühere Notiz: ${exam.material}`) : '',
      h('p', { class: 'hint' }, 'Dateien bleiben auf deinem Gerät (nichts wird hochgeladen). ', aiPill(), ' später: Themen und Zeit automatisch aus den Dateien ableiten.'),
      h('h2', {}, 'Lernzeit'), box,
      ...(exam?.fixedPlan ? [
        h('div', { class: 'btnrow' }, h('button', { class: 'btn soft', type: 'button', onclick: () => { close(); studyPlanSheet(getState().exams.find((e) => e.id === exam.id)); } }, 'Lernplan ersetzen'),
          h('button', { class: 'btn soft', type: 'button', onclick: () => {
            if (!confirm('Festen Lernplan aufheben? Die festen Blöcke werden gelöscht und der Planer verteilt die Lernzeit automatisch neu.')) return;
            saved = true;
            update((s) => { const e = s.exams.find((x) => x.id === exam.id); e.fixedPlan = false; s.blocks = s.blocks.filter((b) => !(b.fixed && b.status === 'planned' && b.ref?.examId === exam.id)); });
            close();
          } }, 'Festen Plan aufheben')),
      ] : [
        h('div', { style: { height: '10px' } }), field('Wie?', mode), minsField,
        exam ? h('button', { class: 'btn soft', type: 'button', style: { width: '100%', marginBottom: '14px' }, onclick: () => { close(); studyPlanSheet(getState().exams.find((e) => e.id === exam.id)); } }, icon('file', 18), 'Lernplan einfügen (Liste mit Zeiten)')
          : h('p', { class: 'hint' }, 'Einen fertigen Lernplan als Text einfügen geht, sobald die Prüfung gespeichert ist.'),
      ]),
      actions(close, () => {
        const name = subj.get();
        if (!name) { toast('Bitte ein Fach eintragen.'); return false; }
        if (!open.checked && !d.value) { toast('Bitte ein Datum eintragen oder „Termin steht noch nicht fest“ wählen.'); return false; }
        saved = true;
        const data = {
          subject: name, kind: kind.get(), date: open.checked ? null : d.value, time: t.value ? parseTime(t.value) : null, note: note.value.trim(),
          topics: topics.value.split('\n').map((x) => x.trim()).filter(Boolean), topicFiles: topicFiles.get(), materials: materials.get(),
          studyMin: mode.get() === 'own' && +mins.value > 0 ? Math.round(+mins.value) : null,
        };
        for (const m of [...topicFiles.removed(), ...materials.removed()]) deleteFile(m.id);
        update((s) => {
          ensureSubject(s, name);
          if (exam) Object.assign(s.exams.find((e) => e.id === exam.id), data);
          else s.exams.push(newExam(data));
        });
      }, 'Speichern', [del]),
    ];
    // Nach dem Einhängen: Eingabe für eigene Zeit ein-/ausblenden
    queueMicrotask(refresh);
    // Neu hochgeladene Dateien, die nicht gespeichert wurden, werden beim Schließen wieder gelöscht
    cleanup = () => { if (!saved) for (const id of [...topicFiles.added, ...materials.added]) deleteFile(id); };
    return out;
  }, () => cleanup());
}

// ---------- Lernplan einfügen ----------
export function studyPlanSheet(exam) {
  openSheet('Lernplan einfügen', (close) => {
    const ta = area('', 'Fr 11.12. 18:00–19:05  Block 1 · Thema (65 Min)\nSa 12.12. 08:40–10:00  Block 2 · Thema (80 Min)', 9);
    const preview = h('div');
    const go = h('button', { class: 'btn primary big', type: 'button', disabled: true }, 'Eintragen');
    let parsed = { items: [], problems: [] };
    const refresh = () => {
      parsed = parseStudyPlan(ta.value, { refDate: exam.date || nowParts().date });
      const fatal = parsed.problems.some((p) => p.fatal);
      go.disabled = !parsed.items.length || fatal;
      const total = parsed.items.reduce((a, b) => a + b.minutes, 0);
      preview.replaceChildren(
        parsed.items.length ? h('div', { class: 'eyebrow', style: { margin: '4px 0 8px' } }, `${parsed.items.length} Blöcke · ${fmtDur(total)}`) : '',
        parsed.items.length ? h('div', { class: 'list' }, parsed.items.map((it) => h('div', { class: 'row' },
          h('div', { class: 'grow' }, h('div', { class: 't' }, it.title), h('div', { class: 's' }, `${fmtDayShort(it.date)} · ${fmtTime(it.start)}–${fmtTime(it.end)} · ${it.minutes} Min${it.type === 'mock' ? ' · Probearbeit' : ''}`))))) : '',
        ...parsed.problems.map((p) => h('div', { class: 'notice', style: { marginTop: '10px', opacity: p.fatal ? 1 : .8 } }, icon('alert', 20), h('div', {}, h('b', {}, p.line), h('p', {}, p.text)))));
    };
    ta.addEventListener('input', refresh);
    go.addEventListener('click', () => {
      let res;
      update((s) => { res = applyStudyPlan(s, s.exams.find((e) => e.id === exam.id), parsed.items, nowParts()); });
      const parts = [`${res.created} feste Blöcke`, res.topicsAdded ? `${res.topicsAdded} neue Themen` : '', res.removedAuto ? `${res.removedAuto} Platzhalter-Blöcke ersetzt` : '',
        res.skippedPast.length ? `${res.skippedPast.length} schon vorbei, übersprungen` : '', res.skippedExisting.length ? `${res.skippedExisting.length} gab es schon` : ''].filter(Boolean);
      toast(`${exam.subject}: ${parts.join(' · ')}`, 7000);
      close();
    });
    return [
      h('p', { class: 'muted', style: { marginTop: '-8px' } }, `Kopiere deine Liste hier rein: Datum, Uhrzeit von–bis, Block, Minuten. Jede Zeile wird ein fester Block für ${exam.subject}, das Thema kommt in die Themenliste.`),
      field('Lernplan', ta),
      h('p', { class: 'hint' }, 'Feste Blöcke verschiebt der Planer nie. Pausen sind die Lücken zwischen den Blöcken. Bisher automatisch geplante (Platzhalter-)Blöcke dieser Prüfung werden ersetzt. Zweimal einfügen legt nichts doppelt an. ', aiPill(), ' später: Plan aus Dateien automatisch erstellen.'),
      preview, go,
    ];
  });
}

// ---------- Note nach der Arbeit ----------
export function gradeForm(exam) {
  openSheet(`${exam.subject}: Wie lief's?`, (close) => {
    const r = exam.result || {};
    const grade = text(r.grade ?? '', 'z. B. 2,3', { inputmode: 'decimal' });
    const good = area(r.good || '', 'Was lief gut?', 3);
    const bad = area(r.bad || '', 'Was lief schlecht?', 3);
    const photo = photoPicker('Korrigierte Arbeit hochladen');
    const errs = area('', 'Ein Fehler pro Zeile, z. B.\n3/4 + 1/8 = ?  →  7/8', 3);
    return [
      field('Note', grade), field('Lief gut', good), field('Lief schlecht', bad), field('Korrigierte Arbeit', photo),
      field('Fehler für die Fehler-Kartei', errs),
      h('p', { class: 'hint' }, 'Aus jedem Fehler wird eine Karte. Die üben wir vor der nächsten Arbeit im Fach.'),
      actions(close, () => {
        const g = parseFloat(String(grade.value).replace(',', '.'));
        if (!(g >= 1 && g <= 6)) { toast('Bitte eine Note zwischen 1 und 6 eintragen.'); return false; }
        update((s) => {
          const e = s.exams.find((x) => x.id === exam.id);
          e.result = { grade: g, good: good.value.trim(), bad: bad.value.trim(), imageId: photo.get() || r.imageId || null, at: nowParts().date };
          for (const line of errs.value.split('\n').map((l) => l.trim()).filter(Boolean)) {
            const [q, a = ''] = line.split(/\s*(?:→|->|=>)\s*/);
            addMistake(s, { subject: e.subject, examId: e.id, question: q, answer: a }, nowParts().date);
          }
        });
      }, 'Eintragen'),
    ];
  });
}

// ---------- Termin ----------
export function eventForm(ev) {
  openSheet(ev ? 'Termin bearbeiten' : 'Termin eintragen', (close) => {
    const title = text(ev?.title || '', 'z. B. Hockeyspiel');
    const d = date(ev?.date || nowParts().date);
    const from = time(ev?.start ?? 16 * 60), to = time(ev?.end ?? 18 * 60);
    const rep = segmented([['', 'Einmalig'], ['weekly', 'Jede Woche']], ev?.repeat || '');
    const del = ev && h('button', { class: 'btn danger', type: 'button', onclick: () => { update((s) => { s.events = s.events.filter((e) => e.id !== ev.id); }); close(); } }, icon('trash', 18), 'Löschen');
    return [
      field('Was?', title), field('Tag', d), h('div', { class: 'two' }, field('Von', from), field('Bis', to)), field('Wiederholung', rep),
      h('p', { class: 'hint' }, 'In dieser Zeit plane ich nichts zum Lernen. Fällt der Termin in eine Lernphase, warne ich dich.'),
      actions(close, () => {
        if (!title.value.trim() || !d.value) { toast('Bitte Titel und Tag eintragen.'); return false; }
        const data = { title: title.value.trim(), date: d.value, start: parseTime(from.value), end: parseTime(to.value), repeat: rep.get() || null };
        if (data.end <= data.start) { toast('Das Ende muss nach dem Beginn liegen.'); return false; }
        update((s) => { if (ev) Object.assign(s.events.find((e) => e.id === ev.id), data); else s.events.push({ id: uid('ev'), kind: 'termin', ...data }); });
      }, 'Speichern', [del]),
    ];
  });
}

// ---------- Schulstunde (Stundenplan) ----------
export function lessonForm(lesson, day = 1) {
  openSheet(lesson ? 'Stunde bearbeiten' : 'Stunde eintragen', (close) => {
    const subj = subjectPicker(lesson?.subject);
    const dsel = select(['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'].map((n, i) => [String(i + 1), n]), String(lesson?.day || day));
    const from = time(lesson?.start ?? 8 * 60), to = time(lesson?.end ?? 8 * 60 + 45);
    const room = text(lesson?.room || '', 'optional');
    const del = lesson && h('button', { class: 'btn danger', type: 'button', onclick: () => { update((s) => { s.timetable = s.timetable.filter((l) => l.id !== lesson.id); }); close(); } }, icon('trash', 18), 'Löschen');
    return [
      field('Fach', subj), field('Wochentag', dsel), h('div', { class: 'two' }, field('Von', from), field('Bis', to)), field('Raum', room),
      actions(close, () => {
        const name = subj.get();
        if (!name) { toast('Bitte ein Fach eintragen.'); return false; }
        const data = { day: +dsel.value, start: parseTime(from.value), end: parseTime(to.value), subject: name, room: room.value.trim() };
        if (data.end <= data.start) { toast('Das Ende muss nach dem Beginn liegen.'); return false; }
        update((s) => { ensureSubject(s, name); if (lesson) Object.assign(s.timetable.find((l) => l.id === lesson.id), data); else s.timetable.push({ id: uid('t'), ...data }); });
      }, 'Speichern', [del]),
    ];
  });
}

// ---------- Stoff nach der Stunde ----------
export function lessonLogForm(subject) {
  openSheet('Was habt ihr gemacht?', (close) => {
    const subj = subjectPicker(subject);
    const txt = area('', 'Kurz, z. B.\nBrüche erweitern und kürzen\nAufgaben S. 42 Nr. 1–5', 4);
    const photo = photoPicker('Foto vom Tafelbild oder Heft');
    return [
      field('Fach', subj), field('Stoff (Text)', txt), field('oder Foto', photo),
      h('p', { class: 'hint' }, aiPill(), ' Fotos werden noch nicht gelesen. Sie werden gespeichert, die Themen kommen aus deinem Text. Vor der nächsten Stunde plane ich dir einen kurzen Verstehen-Block (10–15 Min).'),
      actions(close, async () => {
        const name = subj.get();
        const imageId = photo.get();
        if (!name || (!txt.value.trim() && !imageId)) { toast('Bitte Fach und Stoff (Text oder Foto) eintragen.'); return false; }
        const ai = await analyzeLessonNotes({ text: txt.value, hasImage: !!imageId });
        update((s) => {
          ensureSubject(s, name);
          const logId = uid('l'), today = nowParts().date;
          s.lessonLogs.push({ id: logId, subject: name, date: today, text: txt.value.trim(), imageId, understood: false });
          for (const t of ai.topics) s.topics.push({ id: uid('t'), subject: name, title: t, date: today, source: 'lesson', logId });
        });
        toast('Gespeichert. Der Verstehen-Block ist eingeplant.');
      }),
    ];
  });
}

// ---------- Hausaufgabe ----------
export function homeworkForm(hw) {
  openSheet(hw ? 'Hausaufgabe bearbeiten' : 'Hausaufgabe eintragen', (close) => {
    const subj = subjectPicker(hw?.subject);
    const title = text(hw?.title || '', 'z. B. Arbeitsblatt Prozent');
    const due = date(hw?.due || addDays(nowParts().date, 2));
    const mins = num(hw?.minutes || 20, 5, 180);
    const photo = photoPicker('Screenshot oder Foto der Aufgabe');
    const del = hw && h('button', { class: 'btn danger', type: 'button', onclick: () => { update((s) => { s.homework = s.homework.filter((x) => x.id !== hw.id); }); close(); } }, icon('trash', 18), 'Löschen');
    return [
      field('Fach', subj), field('Aufgabe', title), h('div', { class: 'two' }, field('Abgabe', due), field('Dauer (Min)', mins)), field('Bild', photo),
      h('p', { class: 'hint' }, aiPill(), ' später: Aufgabe und Abgabedatum automatisch aus dem Bild lesen.'),
      actions(close, () => {
        const name = subj.get();
        if (!name || !title.value.trim() || !due.value) { toast('Bitte Fach, Aufgabe und Abgabedatum eintragen.'); return false; }
        const data = { subject: name, title: title.value.trim(), due: due.value, minutes: Math.max(5, +mins.value || 20) };
        update((s) => {
          ensureSubject(s, name);
          if (hw) { Object.assign(s.homework.find((x) => x.id === hw.id), data); if (photo.get()) s.homework.find((x) => x.id === hw.id).imageId = photo.get(); }
          else s.homework.push({ id: uid('h'), imageId: photo.get(), done: false, ...data });
        });
      }, 'Speichern', [del]),
    ];
  });
}

// ---------- Fehler-Karte ----------
export function mistakeForm(subject) {
  openSheet('Fehler-Karte', (close) => {
    const subj = subjectPicker(subject);
    const q = area('', 'Aufgabe / Frage', 3), a = area('', 'Richtige Lösung', 2);
    const note = text('', 'Warum falsch? (optional)');
    const photo = photoPicker('Foto der Aufgabe');
    return [field('Fach', subj), field('Aufgabe', q), field('Richtig wäre', a), field('Notiz', note), field('Foto', photo),
      actions(close, () => {
        const name = subj.get();
        if (!name || !q.value.trim()) { toast('Bitte Fach und Aufgabe eintragen.'); return false; }
        update((s) => { ensureSubject(s, name); addMistake(s, { subject: name, question: q.value.trim(), answer: a.value.trim(), note: note.value.trim(), imageId: photo.get() }, nowParts().date); });
      })];
  });
}

// ---------- Fehler üben ----------
export function practiceSheet(subject, onDone) {
  const today = nowParts().date;
  let cards = practiceSet(getState(), subject, today, 12);
  if (!cards.length) { toast('Keine Karten fällig. Super!'); return; }
  let i = 0, right = 0;
  openSheet(`Fehler üben · ${subject}`, (close) => {
    const box = h('div');
    const draw = async (revealed = false) => {
      if (i >= cards.length) {
        box.replaceChildren(h('div', { class: 'empty' }, h('b', {}, `${right} von ${cards.length} gewusst`), 'Die anderen kommen morgen wieder.'),
          h('button', { class: 'btn primary big', onclick: () => { close(); onDone?.(); } }, 'Fertig'));
        return;
      }
      const m = cards[i];
      const img = m.imageId ? await getImage(m.imageId) : null;
      box.replaceChildren(
        h('div', { class: 'eyebrow' }, `Karte ${i + 1} von ${cards.length} · Stufe ${m.box}`),
        h('div', { class: 'card-q' }, m.question), img && h('img', { class: 'thumb', src: img, alt: '' }),
        revealed ? h('div', { class: 'card', style: { marginBottom: '8px' } }, h('div', { class: 'eyebrow' }, 'Lösung'), h('div', { style: { fontWeight: 700, marginTop: '4px' } }, m.answer || 'Keine Lösung hinterlegt.'), m.note && h('p', { class: 'muted small' }, m.note)) : '',
        revealed
          ? h('div', { class: 'btnrow' },
            h('button', { class: 'btn danger', onclick: () => { update((s) => answerMistake(s.mistakes.find((x) => x.id === m.id), false, today), { plan: false }); i++; draw(); } }, 'Nicht gewusst'),
            h('button', { class: 'btn primary', onclick: () => { right++; update((s) => answerMistake(s.mistakes.find((x) => x.id === m.id), true, today), { plan: false }); i++; draw(); } }, 'Gewusst'))
          : h('button', { class: 'btn dark big', onclick: () => draw(true) }, 'Lösung zeigen'));
    };
    draw();
    return [box];
  });
}

// ---------- Nachträglich: "Hab schon angefangen um …" / "Hab trotzdem gelernt" ----------
/** Darf für diesen Block eine echte Zeit nachgetragen werden? (nicht erledigt, nicht in der Zukunft) */
export function canBackfill(block, now = nowParts()) {
  return block.status !== 'done' && (block.date < now.date || (block.date === now.date && (block.start <= now.minutes || block.status === 'running' || block.status === 'missed')));
}
/** mode 'start': nur Startzeit (Standard: geplante Zeit). mode 'done': Start und Ende. */
export function retroSheet(block, mode, after) {
  const now = nowParts();
  const isToday = block.date === now.date;
  const startDefault = Math.min(block.startedAt?.minutes ?? block.start, isToday ? now.minutes : 24 * 60 - 1);
  const endDefault = isToday ? Math.min(block.end, now.minutes) : block.end;
  openSheet(mode === 'start' ? 'Hab schon angefangen' : 'Hab trotzdem gelernt', (close) => {
    const st = time(startDefault);
    const en = time(Math.max(endDefault, startDefault + 1));
    const hint = h('p', { class: 'hint', style: { margin: '10px 0 0' } });
    const go = h('button', { class: 'btn primary big', type: 'button' }, mode === 'start' ? 'So eintragen' : 'Als gelernt eintragen');
    const check = () => {
      const a = parseTime(st.value || '0:0'), z = parseTime(en.value || '0:0');
      let ok = true, msg = '';
      const future = (m) => isToday && m > now.minutes || block.date > now.date;
      if (mode === 'start') {
        if (future(a)) { ok = false; msg = 'Die Startzeit liegt in der Zukunft.'; }
        else if (!future(a + block.minutes)) msg = `Der Block wäre schon zu Ende (${fmtTime(a + block.minutes)}). Er zählt dann als gelernt (${fmtDur(block.minutes)}).`;
        else msg = `Der Timer läuft ab ${fmtTime(a)}, Ende ${fmtTime(a + block.minutes)}.`;
      } else if (z <= a) { ok = false; msg = 'Das Ende muss nach dem Start liegen.'; }
      else if (future(z)) { ok = false; msg = 'Das Ende liegt in der Zukunft.'; }
      else msg = `Zählt als gelernt: ${fmtDur(z - a)}.`;
      hint.textContent = msg; hint.style.color = ok ? '' : 'var(--danger)';
      go.disabled = !ok;
    };
    for (const i of [st, en]) for (const ev of ['input', 'change']) i.addEventListener(ev, check);
    go.onclick = () => {
      const a = parseTime(st.value), z = parseTime(en.value);
      const r = update((x) => (mode === 'start' ? startBlockAt(x, block.id, a, nowParts()) : logBlockDone(x, block.id, a, z, nowParts())));
      close();
      const nb = getState().blocks.find((b) => b.id === block.id);
      toast(nb?.status === 'running' ? `Okay, der Block läuft ab ${fmtTime(nb.start)}.` : 'Eingetragen, zählt als gelernt.');
      after?.(r);
    };
    check();
    return [
      h('div', { class: 'eyebrow' }, `${block.subject} · geplant ${fmtTime(block.start)}–${fmtTime(block.end)} · ${fmtDur(block.minutes)}`),
      h('p', { style: { fontWeight: 700, fontSize: '18px', margin: '6px 0 14px' } }, block.title),
      mode === 'start' ? field('Echter Start (Uhrzeit)', st) : h('div', { class: 'btnrow', style: { marginTop: 0 } }, field('Start', st), field('Ende', en)),
      hint, go,
    ];
  });
}

// ---------- Block-Details ("Was tun?") ----------
export async function blockSheet(block) {
  const st = getState();
  const content = await buildStudyContent(block);
  const expl = block.topics?.[0] ? await explainTopic(block.topics[0]) : null;
  openSheet(BLOCK_TYPES[block.type].long, (close) => [
    h('div', { class: 'eyebrow' }, `${block.subject} · ${fmtTime(block.start)}–${fmtTime(block.end)} · ${fmtDur(block.minutes)}`),
    h('p', { style: { fontWeight: 700, fontSize: '18px', margin: '6px 0 12px' } }, block.title),
    block.topics?.length ? h('div', { class: 'list' }, block.topics.map((t) => h('div', { class: 'row' }, h('span', { class: 'dot', style: { '--sc': `var(--c${subjectColor(st, block.subject)})` } }), h('div', { class: 'grow t' }, t)))) : '',

    canBackfill(block) ? h('div', { class: 'btnrow' },
      h('button', { class: 'btn soft', type: 'button', onclick: () => { close(); retroSheet(block, 'start'); } }, block.status === 'running' ? 'Echten Start ändern' : 'Hab schon angefangen um …'),
      block.status === 'running' ? '' : h('button', { class: 'btn soft', type: 'button', onclick: () => { close(); retroSheet(block, 'done'); } }, 'Hab trotzdem gelernt')) : '',
    block.type === 'reserve' ? h('p', { class: 'hint' }, 'Reserve: Hier holst du Verpasstes nach oder schließt Lücken. Ist alles geschafft, wiederhole locker.') : '',
    h('h2', {}, 'Vorschlag ', aiPill()),
    h('div', { class: 'card' }, h('ol', { style: { margin: 0, paddingLeft: '20px' } }, content.items.map((t) => h('li', { style: { margin: '6px 0' } }, t))), h('p', { class: 'muted small' }, content.note)),
    expl ? h('div', { class: 'card' }, h('div', { class: 'eyebrow' }, 'Erklärung'), h('p', { class: 'muted', style: { margin: '6px 0 0' } }, expl.text)) : '',
    h('button', { class: 'btn soft big', onclick: close }, 'Schließen'),
  ]);
}

export { fmtDayLong };
