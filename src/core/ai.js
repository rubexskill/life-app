// KI-PLATZHALTER. Hier ist noch KEINE KI angeschlossen: kein API-Schlüssel, keine Kosten,
// keine Daten verlassen das Gerät. Die Funktionen liefern einfache feste Ergebnisse und
// markieren sie mit placeholder:true, damit die Oberfläche sie als "KI · Platzhalter" zeigt.
//
// Später kann hier ein echter Dienst eingehängt werden, ohne dass sich Planer oder
// Oberfläche ändern müssen (gleiche Funktionssignaturen).

export const AI_ENABLED = false;
export const AI_LABEL = 'KI · Platzhalter';

/** Themenliste aus Stundennotiz auswerten. Platzhalter: trennt nur nach Zeilen, Kommas, Semikolons. */
export async function analyzeLessonNotes({ text = '', hasImage = false }) {
  const parts = text.split(/[\n;]+|,(?![^(]*\))/).map((t) => t.replace(/^[-•*\d.)\s]+/, '').trim()).filter(Boolean);
  const topics = parts.length ? parts : hasImage ? ['Foto-Notiz (Auswertung folgt)'] : [];
  return { placeholder: true, topics };
}

/** Kurze Erklärung zu einem Thema. */
export async function explainTopic(topic) {
  return {
    placeholder: true,
    text: `Hier erscheint später eine kurze, verständliche Erklärung zu „${topic}“. Aktuell ist die KI noch nicht angeschlossen.`,
  };
}

/** Inhalte für einen Lernblock (Übungsaufgaben, Kernpunkte). */
export async function buildStudyContent(block) {
  return {
    placeholder: true,
    items: [
      'Lies deine Notizen zu den Themen durch.',
      'Schreibe die 3 wichtigsten Punkte aus dem Gedächtnis auf.',
      'Löse 2–3 Aufgaben dazu aus Heft oder Buch.',
    ],
    note: `Konkrete Aufgaben für „${block.subject}“ erzeugt später die KI.`,
  };
}

/** Hausaufgabe aus Foto/Screenshot lesen. */
export async function extractHomework() {
  return { placeholder: true, title: '', due: null };
}
