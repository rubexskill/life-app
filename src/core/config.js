// Feste Regeln und Standardwerte der Planung. Alles hier ist bewusst
// einfach gehalten, damit man es später in Swift 1:1 übernehmen kann.

export const EXAM_KINDS = {
  // base = Standard-Lernzeit in Minuten (ohne Themenliste); lead = ab wie vielen Tagen vorher geplant wird
  Klausur: { base: 300, mockShare: 0.25, lead: 14, mockBlock: 50 },
  Test:    { base: 150, mockShare: 0.15, lead: 8,  mockBlock: 30 },
};
/** Ab dem 5. Thema kommen pro Thema so viele Minuten dazu. */
export const EXTRA_PER_TOPIC = 20;
export const FREE_TOPICS = 4;
/** Reserve = 10 % der Lernzeit, mindestens 15 Minuten. */
export const RESERVE_SHARE = 0.1;
export const RESERVE_MIN = 15;
export const EXAM_KIND_NAMES = Object.keys(EXAM_KINDS);

export const BLOCK_TYPES = {
  basics:     { label: 'Grundlagen',   long: 'Grundlagen lernen' },
  mock:       { label: 'Probearbeit',  long: 'Probearbeit schreiben' },
  reserve:    { label: 'Reserve',      long: 'Reserveblock' },
  errors:     { label: 'Fehler-Kartei', long: 'Fehler-Kartei üben' },
  understand: { label: 'Verstehen',    long: 'Stoff verstehen' },
  homework:   { label: 'Hausaufgabe',  long: 'Hausaufgabe' },
  review:     { label: 'Wiederholen',  long: 'Kurz wiederholen' },
};
/** Block-Typen, nach denen Wiederholungen (1/3/7 Tage) entstehen. */
export const REVIEW_SOURCE_TYPES = ['basics', 'mock', 'understand'];
export const REVIEW_STEPS = [1, 3, 7];

export const MIN_BLOCK = 20;
export const MAX_BLOCK = 60;
export const HORIZON_DAYS = 45;

export const DEFAULT_SETTINGS = {
  leisureWeekMin: 14 * 60,            // Freizeit pro Woche (Minuten)
  leisureOverrides: {},               // { 'YYYY-MM-DD': Minuten } – tagesgenau änderbar
  windows: {                          // Lernfenster je Wochentag [von, bis] in Minuten
    1: [15 * 60, 20 * 60 + 30], 2: [15 * 60, 20 * 60 + 30], 3: [15 * 60, 20 * 60 + 30],
    4: [15 * 60, 20 * 60 + 30], 5: [15 * 60, 19 * 60 + 30],
    6: [10 * 60, 19 * 60 + 30], 7: [10 * 60, 19 * 60 + 30],
  },
  maxStudyWeekday: 120,               // max. Lernminuten an Schultagen
  maxStudyWeekend: 150,
  blockMax: 45,                       // bevorzugte Blocklänge
  bufferShare: 0.15,                  // Puffer: so viel jedes Tages bleibt zuerst frei
  graceMin: 10,                       // so lange nach Blockbeginn darf man noch starten
  notifyLeadMin: 5,
  reviewMin: 5,
  examBase: { Klausur: 300, Test: 150 }, // Standard-Lernzeit je Art (änderbar)
  theme: 'auto',                      // auto | light | dark
};

export const SUBJECT_COLOR_COUNT = 8;
