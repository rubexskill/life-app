# Life-App

Persönliche App (PWA für iPhone/iPad, später native iOS-App). Erstes Modul: **Lernplaner**.

## Aufbau (wichtig für die spätere Swift-Übernahme)

| Ordner | Inhalt | Browser nötig? |
|---|---|---|
| `src/core/` | Planungslogik: Planer, Wiederholungen (1/3/7 Tage), Fehler-Kartei, Konflikte, ICS-Import, KI-Platzhalter | **nein** (reine Funktionen, getestet) |
| `src/platform/` | Speicher (localStorage + IndexedDB), Backup, Mitteilungen | ja |
| `src/ui/` | Oberfläche: Heute, Lernplaner, Einstellungen, Formulare | ja |
| `tests/` | `npm test` (Node, keine Abhängigkeiten) | – |

Die Oberfläche ruft nur `src/core/index.js` auf. Für die native App wird `core` nach Swift übersetzt; die Tests beschreiben das erwartete Verhalten.

## Entwickeln

```bash
npm test                    # Tests
node tools/serve.mjs 8080   # lokal ansehen: http://localhost:8080
```

Wenn sich eine Datei unter `src/` ändert: in `sw.js` die Liste `FILES` pflegen (ein Test prüft das) und `VERSION` erhöhen, damit die Geräte die neue Fassung laden.

## Regeln der Planung (fest, keine KI)

* Prüfungsarten: **Klausur** und **Test**. Lernzeit = Standard der Art (änderbar in den Einstellungen) + 20 Min je Thema ab dem 5.; pro Prüfung selbst festlegbar. Die App zeigt an, woher die Zahl kommt (`src/core/budget.js`).
* Freizeit pro Woche/Tag wird zuerst abgezogen; Lernen bekommt nur den Rest (plus Tageslimit).
* 15 % jedes Tages bleiben als Puffer frei, bis sie gebraucht werden.
* **Lernblöcke gibt es nur mit Plan:** entweder ein eingefügter Lernplan (feste Blöcke) oder eingetragene Themen (dann wird die Lernzeit verteilt). Prüfungen ohne beides zeigen nur den Hinweis „noch kein Lernplan“.
* Rückwärts vom Termin (bei Themen ohne festen Plan): Reserve → Probearbeiten → Fehler üben → Grundlagen (immer vor der ersten Probearbeit).
* Blöcke 20–60 Min mit 5–10 Min Pause; Verstehen-Block 10–15 Min vor der nächsten Stunde; Wiederholung ca. 5 Min nach 1, 3, 7 Tagen.
* Verpasstes zählt als „nicht gelernt“ und wird neu verteilt. Passt etwas nicht, wird gekürzt und gewarnt – nie Freizeit angetastet.

## Lernplan einfügen (feste Blöcke)

In einer Prüfung: „Lernplan einfügen“ → Liste mit `Datum  Uhrzeit von–bis  Block · Thema (Minuten)` einfügen (`src/core/studyplan.js`). Jede Zeile wird ein **fester Block** (der Planer verschiebt ihn nie), das Thema landet in der Themenliste, automatisch geplante Blöcke dieser Prüfung werden ersetzt, doppelt eingefügt wird nichts. Verpasste feste Blöcke werden zusätzlich nachgeholt.

## Material und Dateien

Themenlisten und Material (PDFs, Blätter, Fotos, auch große Dateien, mehrere auf einmal) werden unverändert in IndexedDB auf dem Gerät gespeichert, nichts wird hochgeladen. Blöcke ohne Themenliste sind als „Themen fehlen noch“ gekennzeichnet.

## Geplant (noch NICHT gebaut)

**Zielbild:** Ich lade die Themenliste und alle Blätter einer Arbeit hoch. Die KI macht daraus Themenblöcke mit geschätzter Lernzeit. Der Planer legt sie in meine freien Zeiten. Wenn ich einen Block starte, bringt mir ein Fach-Lehrer genau dieses Thema bei, bis ich es für 15 Punkte kann. Das ersetzt das jetzige Hin und Her zwischen Fach-Chats und Planungs-Chat.

Was dafür schon vorbereitet ist:
* Dateien pro Prüfung (`exam.topicFiles`, `exam.materials`) liegen lokal vor.
* `src/core/ai.js` hat die Platzhalter-Schnittstelle (Themen auswerten, Erklärung, Lerninhalt) mit klarer Kennzeichnung.
* Der Planer kennt Themen pro Block und Lernzeit pro Prüfung; die KI-Schätzung würde `studyMin` bzw. die Themenliste füllen.

Offene Bausteine: Dateien auslesen und in Themenblöcke zerlegen, Zeitschätzung pro Thema, Fach-Lehrer-Dialog im Block (inkl. „Kann ich es für 15 Punkte?“-Prüfung), Anbindung an einen KI-Dienst (Schlüssel nur lokal auf dem Gerät).

## Datenschutz

Alles bleibt auf dem Gerät. Keine Konten, kein Server, keine Zugangsdaten im Repo. KI-Funktionen sind Platzhalter (`src/core/ai.js`).
