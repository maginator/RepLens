<p align="center"><a href="README.md">English</a> · <strong>Deutsch</strong></p>

<h1 align="center"><img src="docs/replens.svg" width="275" alt="RepLens"></h1>

<p align="center"><strong>RepLens zählt Wiederholungen und misst Haltezeiten im Browser.</strong><br>
Trainiere mit Webcam oder IP-Kamera, prüfe deine Sätze und speichere sie als CSV oder sende sie an openGym.</p>

<p align="center">
  <a href="LICENSE"><img alt="AGPL-3.0-only" src="https://img.shields.io/badge/license-AGPL--3.0-ff8259"></a>
  <a href="#schnellstart-mit-docker-compose"><img alt="Docker Compose" src="https://img.shields.io/badge/Docker-Compose-2675ba?logo=docker&amp;logoColor=white"></a>
  <a href="docs/TRANSLATING.md"><img alt="English &amp; Deutsch" src="https://img.shields.io/badge/UI-EN%20%7C%20DE-78e6c6"></a>
</p>

![Training mit einer illustrierten Goblet-Kniebeuge, drei Wiederholungen, 8 kg und einem Kniewinkel von 104°](docs/screenshots/de/training.png)
<p align="center"><em>Kamerabild und Bewegung sind simuliert. RepLens zeichnet die Gelenke ein und berechnet die Live-Werte.</em></p>

## Schnellstart mit Docker Compose

Du brauchst Git und Docker mit Compose. Führe diese Befehle auf dem Rechner aus, auf dem RepLens laufen soll. [Du wechselst von der lokalen Version?](docs/SELF_HOSTING.de.md#umstieg-von-der-lokalen-version)

```bash
git clone https://github.com/maginator/RepLens.git
cd RepLens
docker compose up -d --build
docker compose logs replens | grep "Setup code"
```

Öffne [localhost:4318](http://localhost:4318) auf demselben Rechner. Gib den Einrichtungscode aus dem Log ein und wähle ein Passwort mit mindestens 10 Zeichen. Falls der Code noch fehlt, wiederhole den letzten Befehl.

1. Öffne den **Trainingsplan** und wähle deine erste Übung aus dem mitgelieferten Plan.
2. Wähle **Webcam** und erlaube den Kamerazugriff. Das **?** zeigt dir, wo du die Kamera für diese Übung aufstellst.
3. Klicke auf **Satz starten**. Halte nach dem Countdown kurz die Ausgangsposition. Mit der **Leertaste** beendest du den Satz.

Der Port ist standardmäßig auch im Netzwerk erreichbar. Für eine Webcam an einem anderen Gerät [richte HTTPS ein](docs/SELF_HOSTING.de.md#https). Für RTSP oder RTSPS kannst du in den Einstellungen [eine IP-Kamera hinzufügen](docs/SELF_HOSTING.de.md#kameras).

## Vom Plan zum Abschluss

### Die nächste Übung wählen

Nutze den mitgelieferten Plan oder [verbinde deinen openGym-Server](docs/SELF_HOSTING.de.md#opengym) und wähle **Trainingsplan → Plan aus openGym**. Prüfe die Bewegungsprofile. Mit **Ändern** passt du eine automatische Zuordnung an. Bei unbekannten Übungen kannst du direkt ein Profil wählen. Zwischen den Sätzen bleibt die Kamera beim Blick in den Plan verbunden.

![Beide Sätze Kniebeugen sind geschafft. Als Nächstes folgt Bankdrücken mit Kurzhanteln.](docs/screenshots/de/plan.png)

### Aufgezeichnete Sätze prüfen

Unter **Abschluss** kannst du Wiederholungen, Zeit und Gewicht korrigieren. **Alle Sätze als CSV** funktioniert auch ohne openGym. **openGym verbinden** öffnet die Einstellungen und behält deine Sätze. Erst **An openGym senden** überträgt die ausgewählten Sätze. Bei geändertem Zugang bestätigst du das Ziel erneut.

<p align="center"><img src="docs/screenshots/de/review.png" width="680" alt="Zwei erkannte Sätze prüfen und für den Versand auswählen"></p>

**Sichere vorher eine CSV, wenn du eine Kopie brauchst.** Nach erfolgreichem Versand löscht RepLens den gesamten Entwurf einschließlich abgewählter Sätze. Mit **Verwerfen** löschst du einen Entwurf ohne Versand.

## Was die Kamera misst

Du wählst die Übung aus oder importierst sie. RepLens ordnet Planeinträge anhand von ID oder Name einem Profil zu. MediaPipe verfolgt die Gelenke im Browser. Aus Winkeln und Bewegungsphasen zählt RepLens die Wiederholungen für das gewählte Profil. Übung und Gewicht erkennt die Kamera selbst nicht.

Unter **Bewegungsprofil → Kalibrieren** kannst du die Erkennung an deine Bewegung anpassen. Mache drei Wiederholungen vor oder halte die Zielposition drei Sekunden lang. **Übernehmen** speichert die Kalibrierung für diese Übung und Seite.

Für eine Schätzung in Zentimetern hinterlegst du deine Körpergröße unter [Einstellungen → Konto](docs/screenshots/de/settings.png) und kalibrierst den Maßstab unter **Training → Live-Optionen**. RepLens schätzt den vertikalen Weg eines Körperpunkts wie Handgelenk oder Hüfte. Die Hantel selbst wird nicht verfolgt. Kalibriere nach einem Wechsel von Kameraposition oder Zoom erneut.

### 20 Bewegungsprofile

| Gruppe | Übungen |
| --- | --- |
| Beine und Hüfte | Kniebeugen, Goblet-Kniebeuge mit Kurzhantel, Kreuzheben, rumänisches Kreuzheben mit Kurzhanteln |
| Drücken | Liegestütze, Dips, Bankdrücken, Bankdrücken mit Kurzhanteln, Schulterdrücken, sitzendes Schulterdrücken mit Kurzhanteln |
| Ziehen und Arme | Klimmzüge, Rudern, einarmiges vorgebeugtes Rudern mit Kurzhantel, Bizepscurls, Hammer-Curl mit Kurzhantel |
| Schultern und Bauch | Seitheben, Crunch am Boden |
| Haltezeit | Plank, schräger Seitstütz, Seitheben halten |

## Training fortsetzen

Nach jedem beendeten Satz und jeder gültigen Korrektur speichert RepLens einen verschlüsselten Entwurf. Warte vor dem Neuladen auf **Entwurf gespeichert**. Falls das Speichern fehlschlägt, lass den Tab offen und wähle **Erneut speichern**.

- **Fortsetzen** lädt Plan, Übung, Seite, Gewicht, abgeschlossene Sätze und Auswertung. Verbinde die Kamera erneut. Bei einem Absturz kann die laufende Wiederholung verloren gehen.
- Wenn ein anderer Tab einen neueren Stand gespeichert hat, sichere deine lokalen Sätze vor dem Neuladen als CSV.
- Wechsle die Sprache zwischen zwei Sätzen unter **Einstellungen → Konto**. Beim Öffnen der Einstellungen endet ein laufender Satz und die Kamera wird getrennt. Plan und abgeschlossene Sätze bleiben erhalten.
- Vor der Anmeldung gilt die zuletzt in diesem Browser gespeicherte Sprache, dann die Browsersprache, sonst Englisch. Nach der Anmeldung gilt die Sprache aus dem Konto. Importierte Namen und gespeicherte Satzbezeichnungen bleiben erhalten.

## Datenschutz und Betrieb

RepLens läuft auf deinem eigenen Server mit einem Konto. Das Modell für die Bewegungserkennung wird lokal ausgeliefert, ohne externes CDN oder Telemetrie. Die Webcam wertet RepLens im Browser aus. Bei einer IP-Kamera verbindet sich dein Server mit dem eingerichteten Stream und leitet das Vorschaubild an den Browser weiter.

RepLens kontaktiert deinen [openGym](https://github.com/DuarteSantos8/openGym)-Server, um den Zugang zu prüfen, Pläne abzurufen und auf Wunsch Trainings zu senden. Beim Versand gehen nur Trainingsergebnisse wie Übungen, Sätze, Wiederholungen, Zeiten und Gewichte an openGym. Video und Gelenkdaten bleiben lokal.

Die Datenbank speichert Passwort und Sitzungstokens als Hashwerte. Kamera-Links, openGym-Tokens und Entwürfe sind verschlüsselt. Schütze den Einrichtungscode im Server-Log und [bewahre Backups sicher auf](docs/SELF_HOSTING.de.md#backup).

[Server einrichten](docs/SELF_HOSTING.de.md) · [Backup und Wiederherstellung](docs/SELF_HOSTING.de.md#backup) · [Passwort zurücksetzen](docs/SELF_HOSTING.de.md#passwort-vergessen) · [Ohne Docker starten](docs/SELF_HOSTING.de.md#lokal-ohne-docker)

[Entwicklung](docs/SELF_HOSTING.de.md#entwicklung) · [Übersetzungen](docs/TRANSLATING.md) · [Tracking-Ideen](docs/FUTURE_FEATURES.md) · [AGPL-3.0-only](LICENSE) · [Lizenzen Dritter](docs/SELF_HOSTING.de.md#lizenz)
