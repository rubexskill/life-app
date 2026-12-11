// "Was sollte ich jetzt tun?": Rückfragen und Erinnerungen für den Heute-Bildschirm.
import { diffDays, weekday } from './dates.js';

export function getPrompts(state, now) {
  const out = [];
  const today = now.date;

  // Eine Woche vorher: Themenliste + Material abfragen (Text oder Datei zählt)
  for (const e of state.exams) {
    if (!e.date || e.fixedPlan) continue; // mit eingefügtem Lernplan ist die Frage erledigt
    const d = diffDays(today, e.date);
    const noTopics = !e.topics?.length && !e.topicFiles?.length;
    const noMaterial = !e.materials?.length && !(e.material || '').trim();
    if (d >= 0 && d <= 7 && (noTopics || noMaterial)) {
      const missing = noTopics && noMaterial ? 'Themenliste und Material' : noTopics ? 'die Themenliste' : 'das Material';
      out.push({
        kind: 'topics', examId: e.id, subject: e.subject,
        title: `${e.subject} ${e.kind}: Was kommt dran?`,
        text: d === 0 ? 'Heute! Trag ein, was drankommt.' : `In ${d} ${d === 1 ? 'Tag' : 'Tagen'}. Lade ${missing} hoch (Foto, PDF oder Text), dann plane ich genauer.`,
      });
    }
  }

  // Stoff nach der Stunde erfassen (nur Fächer, deren Stunde schon vorbei ist)
  const wd = weekday(today);
  const seen = new Set();
  for (const l of state.timetable.filter((x) => x.day === wd).sort((a, b) => a.end - b.end)) {
    if (l.end > now.minutes) continue;
    if (seen.has(l.subject)) continue;
    seen.add(l.subject);
    const logged = state.lessonLogs.some((g) => g.subject === l.subject && g.date === today);
    if (!logged) out.push({ kind: 'log', subject: l.subject, title: `${l.subject}: Was habt ihr gemacht?`, text: 'Kurz festhalten, Text oder Foto.' });
  }

  // Note nach der Arbeit
  for (const e of state.exams) {
    if (e.date && e.date < today && !e.result) {
      out.push({ kind: 'grade', examId: e.id, subject: e.subject, title: `${e.subject}: Note eintragen`, text: `${e.kind} vom ${e.date.split('-').reverse().slice(0, 2).join('.')}. Wie lief es?` });
    }
  }
  return out;
}
