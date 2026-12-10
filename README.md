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

* Freizeit pro Woche/Tag wird zuerst abgezogen; Lernen bekommt nur den Rest (plus Tageslimit).
* 15 % jedes Tages bleiben als Puffer frei, bis sie gebraucht werden.
* Rückwärts vom Termin: Reserve → Probearbeiten → Fehler üben → Grundlagen (immer vor der ersten Probearbeit).
* Blöcke 20–60 Min mit 5–10 Min Pause; Verstehen-Block 10–15 Min vor der nächsten Stunde; Wiederholung ca. 5 Min nach 1, 3, 7 Tagen.
* Verpasstes zählt als „nicht gelernt“ und wird neu verteilt. Passt etwas nicht, wird gekürzt und gewarnt – nie Freizeit angetastet.

## Datenschutz

Alles bleibt auf dem Gerät. Keine Konten, kein Server, keine Zugangsdaten im Repo. KI-Funktionen sind Platzhalter (`src/core/ai.js`).
