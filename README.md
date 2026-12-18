# RepLens

## Start

Im Projektordner `npm start` ausführen oder den mitgelieferten Starter `Start.command` mit zsh öffnen. Die [lokale App](http://127.0.0.1:4318) öffnet die Trainingsansicht mit ausgeschalteter Kamera. Das Terminal offen lassen. Zum Beenden Ctrl+C drücken. Voraussetzungen sind Node.js ab Version 20 und für IP-Kameras eine aktuelle FFmpeg-Version mit TLS-Unterstützung im Suchpfad. Die separate HTML-Datei unterstützt nur Webcams und den Standardplan.

## IP-Kamera

1. Oben „IP-Kamera“ anklicken, den vollständigen Link aus der Kamera oder dem Videorecorder einfügen und „Stream verbinden“ wählen. „Anzeigen“ blendet den Link zum Prüfen ein. Der Link kann einen Zugangsschlüssel enthalten.
2. Bei einem selbst signierten Zertifikat den angezeigten SHA-256-Fingerabdruck mit einer vertrauenswürdigen Kopie des Gerätezertifikats vergleichen. Nur bei Übereinstimmung für diesen Tab bestätigen. Die Systemzertifikate bleiben unverändert.
3. „Original“ zeigt das ganze Bild. Für Hochformat die Kamera seitlich befestigen und unter „Bildformat“ um 90° zurückdrehen. „9:16 · Zuschnitt“ entfernt die Außenbereiche. Erst nach der Bildausrichtung kalibrieren.
4. „Kamera aus“ beendet den lokalen Empfang. Der Link bleibt bis zum Neuladen im Tab. Eine separate Aufnahme durch die Kamera läuft unabhängig davon weiter.

RepLens empfängt `rtsp://` oder `rtsps://` über TCP von privaten IPv4-Adressen oder lokal auflösbaren Namen im Bereich 10/8, 172.16/12 oder 192.168/16. Für RTSPS auf Port 7441 entfernt RepLens die einzelne Option `enableSrtp` und überträgt das Video innerhalb der TLS-Verbindung. Es gibt keinen automatischen Wechsel auf unverschlüsseltes RTSP. Verwende unverschlüsseltes RTSP nur in einem vertrauenswürdigen Netz.

FFmpeg liefert die Vorschau mit bis zu 1280 Pixeln an der langen Seite und 15 Bildern pro Sekunde. Die Anzeige nennt die Vorschaugröße. Verzögerung und Bildqualität hängen auch von Kamera, Stream und Netzwerk ab. Bei hoher Last den Stream mittlerer Qualität probieren.

Der lokale Server lauscht auf 127.0.0.1. Den Link übergibt er über die Standardeingabe an FFmpeg. RepLens speichert weder Link noch Video dauerhaft. Die Bewegungsanalyse läuft im Browser.

## openGym

1. Auf dem eigenen Server unter Einstellungen → Integrationen → API-Tokens einen Schlüssel mit Leserechten für „Pläne und Routinen“ erstellen. Zum Speichern zusätzlich „Workouts · Direkt ändern“ aktivieren. Dafür muss der Server [API-Tokens](https://github.com/DuarteSantos8/openGym/blob/main/docs/API_TOKENS.md) unterstützen.
2. Oben „openGym“ anklicken. Die HTTPS-Basisadresse ohne API-Pfad und den Schlüssel eingeben. HTTP wird nur für einen Server auf localhost unterstützt. „Routinen abrufen“ ruft einmalig über den lokalen Server `GET /api/token/data` ab. Der Schlüssel bleibt bis zum erfolgreichen Abschluss, einem neuen Training oder dem Neuladen im Arbeitsspeicher der Seite.
3. Eine Routine wählen und „Plan übernehmen“ anklicken. Bei einem festen Wochenplan wird der heutige Eintrag vorausgewählt. Ein abweichender Eintrag für das Datum hat Vorrang. Bei Ruhetagen und rotierenden Plänen die gewünschte Routine selbst auswählen.
4. RepLens zeigt die gespeicherten Grundziele an. Bei einseitigen Übungen werden die Gesamtwiederholungen je Seite aufgeteilt. Die Haltezeit gilt je Seite. Ein Strich beim Gewicht bedeutet, dass keine feste Last vorliegt. Fehlt der Übungsname, zeigt RepLens die Katalog-ID. Variable Satzfolgen und automatische Progression werden nicht berechnet.

Der Abruf liest gespeicherte Routinen. Das laufende Training ist laut [Schnittstellenbeschreibung](https://github.com/DuarteSantos8/openGym/blob/main/api/openapi.yaml) ausgenommen.
 
### Bewegungsprofile

RepLens ordnet bekannte openGym-IDs und eindeutige deutsche oder englische Namen automatisch zu. Die Kamera wertet das ausgewählte Profil aus. Eine freie Übungserkennung aus dem Bild gibt es nicht. Der Plan bleibt in openGym unverändert.

- Im Trainingsplan unter dem Kamerabild zeigt „Auto“ die Zuordnung an. Über das Auswahlfeld kannst du sie ändern und zur Automatik zurückkehren. Bei „Prüfen“ wählst du den Vorschlag oder ein anderes passendes Profil. Bei unbekannten Übungen kannst du das Profil selbst festlegen. Zeitziele bieten nur Halteprofile an. Variable Satzfolgen bleiben ohne Analyse.
- „Bewegungsprofil · Kalibrieren“ öffnet die Messung für die aktuelle Übung. Nach fünf Sekunden die Startposition kurz ruhig halten und dann drei gleichmäßige Wiederholungen ausführen. Die Messung verwendet den Winkel des gewählten Profils. Sie zeigt Bewegungsumfang, typische Bewegungsdauer und bei guter Sicht das Gelenk mit der größten gemessenen Winkeländerung. Erst „Übernehmen“ ersetzt die Zählschwellen. „Standardwerte“ entfernt die aktuelle Kalibrierung.
- Für statische Übungen die Position drei Sekunden ruhig halten. Bei Planks und Seitstütz misst die App die Linie von Schulter über Hüfte zum Knöchel. Beim statischen Seitheben misst sie den Winkel zwischen Rumpf und Oberarm auf der gewählten Seite. Die Uhr summiert nur die Zeit im Zielbereich bei sichtbaren Gelenken. Bei Seitheben mit Wiederholungsziel zählt die App die Hebebewegungen.
- Bei Liegestützen seitlich mit waagerechter Kamera filmen. Die gestrichelte Hilfslinie zeigt die Bildsenkrechte. Die Auswertung nennt die Abweichung des Unterarms am unteren Umkehrpunkt jeder Wiederholung. Der Wert beeinflusst die Zählung nicht.
- Die Zuordnung wird je Server, Übungs-ID und Zielart lokal im Browser gespeichert. Die Kalibrierung gilt je Übung, Profil und Seitenwahl, einschließlich „Automatisch“. Auf gemeinsam genutzten Geräten getrennte Browserprofile verwenden. Beim Wechsel der Kamera oder Perspektive erneut messen. Die separate Größenmessung „Maßstab in cm“ dient nur zur Schätzung von Wegen.
- Beim Speichern wird die ursprüngliche openGym-ID verwendet. Für zusätzliche und eigene Übungen muss die Übung beim Senden noch in der Routine vorhanden sein. Dazu sind auch beim Versand Leserechte für die Routine nötig. Bei freiem statischem Seitheben verwendet RepLens den Katalogeintrag für Seitheben mit einem Zeitziel.

### Training speichern

Unter „Abschluss“ alle gewünschten Sätze auswählen. Wiederholungen, Sekunden, Seiten und Gewicht prüfen. Das Gewicht wird aus dem Plan vorgeschlagen und kann vor dem Satz oder bei der Prüfung geändert werden. Für Übungen mit Körpergewicht ohne Zusatzlast 0 eintragen. Bei Übungen ohne feste Vorgabe ist die Last vor dem Senden zu ergänzen. Einseitige Sätze werden in der Reihenfolge je Seite gepaart. Haltezeiten werden auf ganze Sekunden gerundet.

„An openGym senden“ schreibt die ausgewählten Sätze als einen neuen Verlaufseintrag. Vor dem Schreiben prüft RepLens die Berechtigung, liest die aktuelle Revision und ergänzt die Liste der Workouts. Es sendet keine Bilder oder Gelenkdaten. Kommt parallel ein anderes Workout dazu, versucht RepLens einmal, die Änderung mit der neuen Revision zu wiederholen. Die Trainings-ID bleibt bei einem erneuten Versuch im selben Tab gleich. Bei unklarer Rückmeldung den Verlauf prüfen und im selben Tab erneut versuchen.

Das Training bleibt bis zum Neuladen oder „Neues Training“ in diesem Tab. Die CSV enthält alle Sätze, auch abgewählte. RepLens berechnet keine persönlichen Rekorde und ändert keine Trainingspläne. Eine parallel in openGym gestartete Einheit wird nicht abgeschlossen oder mit dem Eintrag zusammengeführt.

## Training

Übung wählen, Kamera gemäß Hinweis ausrichten und Satz starten. „Fokus“ vergrößert die Trainingsansicht. Esc beendet den Fokusmodus. Die Pausenuhr läuft ab Satzende. Die Leertaste beendet den Satz, wenn kein Eingabefeld oder Button fokussiert ist. Nach dem Satz lassen sich die automatisch erkannten Werte prüfen und die Gesamtzahl korrigieren. Vor dem Neuladen oder Schließen die CSV exportieren.

Die Erkennung nutzt vereinfachte 2D-Winkel und Schätzungen. Bei verdeckten Gelenken können Wiederholungen fehlen. Der Seitstütz verwendet die sichtbare Schulter-Hüft-Knöchel-Linie. Die App prüft weder die tatsächliche Last noch die korrekte Abstützung.

## Entwicklung

- `npm test` startet die eingebauten Node-Tests.
- `server.js` liefert die öffentlichen Dateien mit GET und HEAD aus.
- `rtsp.js` verarbeitet lokale POST-Anfragen an `/api/rtsp`. `public/rtsp.js` dekodiert die Bilder im Browser.
- `public/review.js` verwaltet die Abschlussprüfung. `server/opengym.js` und `server/workout.js` prüfen und übertragen den Verlauf.
- `public/app.js` koordiniert Oberfläche, Video und Satzablauf.
- `public/plans.js`, `public/preferences.js` und `public/calibration.js` verwalten Zuordnung, lokale Einstellungen und Kalibrierung.
- `public/camera.js` verwaltet die Bildgeometrie.
- `public/exercises.js`, `public/motion.js` und `public/reports.js` enthalten Übungsprofile, Zählung und Satzbericht.
- `public/pose.js` lädt MediaPipe bei der ersten Verbindung. Das Modell und die Bibliothek liegen unter `public/vendor`.

Enthalten sind [MediaPipe Tasks Vision 0.10.22-rc.20250304](https://www.npmjs.com/package/@mediapipe/tasks-vision/v/0.10.22-rc.20250304) sowie [Pose Landmarker Lite, float16, Version 1](https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task). [Lizenz](public/vendor/LICENSE.txt).
