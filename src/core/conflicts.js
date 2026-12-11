// Konfliktwarnungen mit konkreten Vorschlägen. Feste Regeln, "Was-wäre-wenn" über den Planer.
import { addDays, diffDays, fmtDayShort, fmtTime, weekday } from './dates.js';
import { buildPlan, expandEvents } from './planner.js';
import { EXAM_KINDS } from './config.js';
import { normalizeKind, hasPlan } from './budget.js';

function shortfallFor(plan, examId) {
  return plan.shortfalls.find((s) => s.examId === examId)?.missing || 0;
}

export function analyze(state, now, plan = buildPlan(state, now)) {
  const today = now.date;
  const warnings = [];
  const exams = state.exams.filter((e) => e.date && e.date > today).sort((a, b) => a.date.localeCompare(b.date));
  const planned = exams.filter(hasPlan); // Lernphasen gibt es nur für Prüfungen mit Plan
  const horizon = addDays(today, 45);
  const instances = expandEvents(state, today, horizon);

  // 1) Zu wenig Zeit
  for (const sf of plan.shortfalls) {
    if (sf.kind === 'homework') {
      warnings.push({
        id: `hw:${sf.hwId}`, severity: 'warn',
        title: `Hausaufgabe „${sf.title}“ passt nicht mehr rein`,
        text: `Bis ${fmtDayShort(sf.due)} fehlen ${sf.missing} Min Platz. Deine Freizeit bleibt unangetastet.`,
        suggestions: ['Abgabe mit der Lehrkraft verschieben', 'Tageslimit in den Einstellungen erhöhen'],
      });
      continue;
    }
    const exam = state.exams.find((e) => e.id === sf.examId);
    if (!exam || !hasPlan(exam) || exam.fixedPlan) continue; // "Zeit wird knapp" nur, wenn es einen Plan gibt, der nicht reinpasst
    const suggestions = [];
    const candidates = new Map();
    for (const inst of instances) {
      if (inst.instanceDate < exam.date && inst.instanceDate >= addDays(exam.date, -EXAM_KINDS[normalizeKind(exam.kind)].lead)) candidates.set(inst.id, inst);
    }
    let best = null;
    for (const inst of candidates.values()) {
      const clone = structuredClone(state);
      clone.events = clone.events.filter((e) => e.id !== inst.id);
      const gain = sf.missing - shortfallFor(buildPlan(clone, now), exam.id);
      if (gain > 0 && (!best || gain > best.gain)) best = { inst, gain };
    }
    if (best) suggestions.push(`„${best.inst.title}“ (${fmtDayShort(best.inst.instanceDate)}) verschieben oder streichen bringt ca. ${best.gain} Min Lernzeit zurück.`);
    let room = 0;
    for (const d of plan.days.values()) {
      if (d.date >= today && d.date < exam.date) room += Math.max(0, d.freeTotal - d.leisure - d.cap);
    }
    if (room >= 20) suggestions.push(`Bis zur Arbeit hast du noch ca. ${Math.round(room / 5) * 5} Min frei, ohne an deine Freizeit zu gehen. Erhöhe das Tageslimit, wenn du das nutzen willst.`);
    suggestions.push('Ich habe die Einheiten gekürzt: Probearbeit und Grundlagen laufen jetzt knapper.');
    warnings.push({
      id: `exam-short:${exam.id}`, severity: 'warn', examId: exam.id,
      title: `${exam.subject} ${exam.kind}: Zeit wird knapp`,
      text: `Bis ${fmtDayShort(exam.date)} fehlen ${sf.missing} Min. Deine Freizeit schütze ich trotzdem.`,
      suggestions,
    });
  }

  // 2) Termine in einer Lernphase
  const seenEv = new Set();
  for (const inst of instances) {
    if (diffDays(today, inst.instanceDate) > 30) continue;
    const [ws, we] = state.settings.windows[weekday(inst.instanceDate)];
    const s0 = inst.start ?? 0, e0 = inst.end ?? 24 * 60;
    const overlap = Math.max(0, Math.min(we, e0) - Math.max(ws, s0));
    if (overlap < 20) continue;
    for (const ex of planned) {
      const lead = EXAM_KINDS[normalizeKind(ex.kind)]?.lead ?? 14;
      if (inst.instanceDate >= ex.date || inst.instanceDate < addDays(ex.date, -lead)) continue;
      const key = `${inst.id}:${inst.instanceDate}:${ex.id}`;
      if (seenEv.has(key)) continue;
      seenEv.add(key);
      const missing = shortfallFor(plan, ex.id);
      warnings.push({
        id: `ev:${key}`, severity: missing ? 'warn' : 'info', examId: ex.id, date: inst.instanceDate,
        title: `${inst.title} liegt in der Lernphase für ${ex.subject}`,
        text: `${fmtDayShort(inst.instanceDate)}${inst.start != null ? `, ${fmtTime(inst.start)}–${fmtTime(inst.end)}` : ''} · ${ex.kind} am ${fmtDayShort(ex.date)}`,
        suggestions: missing
          ? ['Verschiebe oder streiche den Termin, wenn möglich (siehe Hinweis zur Arbeit).']
          : [`Kein Problem: Die Lernzeit habe ich auf andere Tage gelegt.`],
      });
    }
  }

  // 3) Arbeiten dicht beieinander
  for (let i = 0; i < exams.length; i++) {
    for (let j = i + 1; j < exams.length; j++) {
      const gap = diffDays(exams[i].date, exams[j].date);
      if (gap > 1) break;
      warnings.push({
        id: `cluster:${exams[i].id}:${exams[j].id}`, severity: 'warn',
        title: gap === 0 ? 'Zwei Arbeiten am selben Tag' : 'Zwei Arbeiten direkt hintereinander',
        text: `${exams[i].subject} (${fmtDayShort(exams[i].date)}) und ${exams[j].subject} (${fmtDayShort(exams[j].date)}).`,
        suggestions: [
          'Leg die Lernblöcke für beide früh, damit am Ende nicht alles auf einmal kommt.',
          'Schreibe die Probearbeit für das Fach, das zuerst kommt, lieber früh.',
        ],
      });
    }
  }

  // 4) Termine überschneiden sich
  const byDate = new Map();
  for (const i of instances) {
    if (i.start == null) continue;
    if (!byDate.has(i.instanceDate)) byDate.set(i.instanceDate, []);
    byDate.get(i.instanceDate).push(i);
  }
  for (const [date, list] of byDate) {
    if (diffDays(today, date) > 21) continue;
    list.sort((a, b) => a.start - b.start);
    for (let k = 1; k < list.length; k++) {
      if (list[k].start < list[k - 1].end) {
        warnings.push({
          id: `overlap:${list[k - 1].id}:${list[k].id}:${date}`, severity: 'warn', date,
          title: `${list[k - 1].title} und ${list[k].title} überschneiden sich`,
          text: `${fmtDayShort(date)}, ab ${fmtTime(list[k].start)} Uhr`,
          suggestions: ['Einen der beiden Termine verschieben.'],
        });
      }
    }
  }
  return { plan, warnings };
}
