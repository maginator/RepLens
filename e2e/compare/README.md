# Vergleich alte und neue Oberfläche

Einmalige Prüfung während der Umstellung, nicht Teil von CI. `compare.mjs` lässt die alte
Oberfläche (Stand `a50b5ed`, `node server.js` auf Port 4319) und den neuen e2e-Build (Port 4318,
angemeldet, gespeicherter openGym-Zugang) nebeneinander laufen, beide gegen den Mock-openGym
auf Port 4397. Der e2e-Build liegt in `dist/e2e` und wird mit `e2e/serve.mjs` gestartet. Die alte App bekommt statt `/pose.js` die geskriptete Pose aus
`web/src/lib/scripted-pose.js`, damit beide Seiten dieselben Wiederholungen zählen. Für jedes
Element mit `id` werden Text, `value`, Sichtbarkeit und `disabled` verglichen.

## Aufruf

```sh
git worktree add /private/tmp/claude-501/s/739218142903/scratchpad/replens-ref a50b5ed
node e2e/compare/compare.mjs /private/tmp/claude-501/s/739218142903/scratchpad/replens-ref
git worktree remove /private/tmp/claude-501/s/739218142903/scratchpad/replens-ref
```

## Durchlauf

- Alle 20 Übungen, jeweils mit den Seitenwahlen `auto`, `0` und `1`.
- Der Dialog zur persönlichen Kalibrierung für jede Übung.
- Die Planansicht mit einer gewählten Übung.
- Der openGym-Dialog mit der Mock-Routine.
- Vorschau und Fokusmodus.
- Drei ganze Sätze: Goblet-Kniebeuge, Rudern links und Rudern rechts.
- Der Abschluss:
  - Korrektur, abgewählter Satz und fehlende Seite.
  - CSV, verglichen Zeile für Zeile. Zeitabhängige Zellen werden nur als `#` verglichen.
  - Senden an den Mock. Die Workout-Einträge beider Apps werden verglichen.
- Die Routine mit Zuordnung der unbekannten Übung.
- „Neues Training“.

Zeitabhängige Werte werden nur ohne ihre Ziffern verglichen: Uhren, gemessene Dauern und Winkel, siehe `TIMING` im Skript.

## Ergebnis vom 2026-12-18

- 134 Zustände verglichen, 0 Abweichungen außerhalb der erlaubten Liste.
- 4 zeitabhängige Werte unterschieden sich nur in den Ziffern.

Behobene Abweichungen in der neuen Oberfläche:
- Abschluss-Dialog: Zeilen, Texte (`#reviewTotal`, `#destinationText`, `#credentialsText`) und Zustände entstehen wie früher beim Öffnen.
- `#gymSummary` erscheint erst nach dem ersten Öffnen des openGym-Dialogs.
- Der Satzbericht behält nach „Neues Training“ verborgen seinen letzten Inhalt.
- Der Satz „Erst „An openGym senden“ speichert dein Training auf dem Server.“ im openGym-Dialog ist wieder da.

Bereinigungen im Vergleichsskript:
- Der Svelte-Mount-Knoten `#app` wird nicht als eigenes Element gezählt.
- Kamera-Geräte-IDs unterscheiden sich je Origin. Sie werden über die Beschriftung verglichen.

Verbleibende erlaubte Abweichungen, mit Grund:
- `#bootNotice`: Der Ladehinweis nennt die feste Adresse `127.0.0.1` und entfällt.
- Kamera-Dialog:
  - Die Felder `#rtspUrl` und `#showLink` und ihre Texte entfallen.
  - An ihrer Stelle stehen die Auswahl gespeicherter Kameras (`#pairCamera`, `#pairEmpty`, `#pairManage`) und der Einleitungssatz dazu.
- openGym-Dialog: `#gymServer` und `#gymToken` mit ihren Beschriftungen entfallen. `#gymSettings` verweist an ihrer Stelle auf die Einstellungen.
- Abschluss-Dialog (R10): `#saveBase` und `#saveToken` mit ihren Beschriftungen entfallen. `#credentials` verweist an ihrer Stelle auf die Einstellungen.
- Die Hinweise, dass Link oder Schlüssel nur bis zum Neuladen im Tab gelten, entfallen. Der übrige Satz desselben Absatzes steht jetzt allein (R10).
- R8: `#mapHint`, der Hilfepunkt zur Kalibrierung und `#personalHow` sagen „auf dem RepLens-Server“ statt „in diesem Browser“.
- R9: Die Stream-Meldung lautet „RepLens-Server nicht erreichbar.“ ohne „Starte die Node-App erneut.“. Sie kam im Durchlauf nicht vor.
- Die 403-Meldung „Öffne RepLens direkt über die lokale Adresse …“ entfällt. Sie kam im Durchlauf nicht vor.
- R10: Die Kopfzeile hat die Links „Einstellungen“ und „Abmelden“ zu den neuen Bildschirmen.
- R11a: Änderungen im Abschluss-Dialog gehen sofort in die Sätze, wie früher. Bericht und Plan hinter dem offenen Dialog (`#actual`, `#meta`, `#target`, `#routine`) zeigen sie deshalb schon vor dem Schließen. Die alte App zeichnete sie erst beim Schließen neu. Das betrifft 4 Zustände.
- R10: Der gespeicherte openGym-Zugang bleibt nach dem Senden erhalten. `#destinationText` zeigt deshalb „Ziel · …“ und `#credentialsText` „Zugang wechseln“. Die alte App hatte das Token des Tabs vergessen.

## Neuer Lauf vom 2026-12-18 nach R11a und R11b

Der zweite Lauf mit demselben Aufruf ergab: 134 Zustände verglichen, 0 Abweichungen außerhalb der erlaubten Liste. 32 zeitabhängige Werte unterschieden sich nur in den Ziffern.

Neu erlaubt sind 16 Zeilen nach R11a, alle aus den 4 Zuständen mit offenem Abschluss-Dialog.
