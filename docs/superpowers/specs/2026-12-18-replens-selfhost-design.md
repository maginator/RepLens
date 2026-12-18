# RepLens selbst hosten · Projekt 1: Betrieb

Stand 18.12.2026. Erstes von zwei Projekten. Projekt 2 (Satz-Videos, Verlauf, Vergleich) baut darauf auf und bekommt ein eigenes Design.

## Absicht

RepLens wird von einem lokalen Werkzeug (`npm start`, nur `127.0.0.1`, nichts gespeichert) zu einer App, die man dauerhaft als Container auf dem eigenen Server betreibt. Der Auftraggeber betreibt sie auf seiner Docker-VM. Andere sollen sie genauso **selbst** als Container betreiben können. Die Zielgruppe sind Leute mit Homelab.

Projekt 1 schafft den Betrieb: Container, Anmeldung, HTTPS, gespeicherte Zugänge für openGym und RTSPS. Außerdem stellt es die Oberfläche komplett auf Svelte um, damit Projekt 2 auf einer einheitlichen Struktur aufsetzt.

## Ziele

1. Ein Docker-Image mit allem Nötigen (Node, FFmpeg mit TLS, gebaute Oberfläche, MediaPipe-Dateien) und eine kurze `docker-compose.yml`. Daten liegen in einem Volume `/data`.
2. Eine Instanz gehört **einer Person**. Ein Zugang mit Passwort, Anmeldung per Sitzungscookie.
3. HTTPS: Normalfall hinter einem Reverse Proxy (Caddy, Traefik, Nginx Proxy Manager). Ersatzweise ein selbst signiertes Zertifikat, damit der Browser die Webcam freigibt.
4. openGym-Adresse und Token werden serverseitig gespeichert, verschlüsselt. Pläne laden und Training senden laufen ohne erneute Eingabe.
5. IP-Kameras werden gespeichert: Name, Link (verschlüsselt), bei RTSPS das bestätigte Zertifikat. Ein Klick verbindet. Ändert sich das Zertifikat, fragt RepLens erneut.
6. Übungszuordnungen und Kalibrierungen liegen auf dem Server statt im `localStorage` und gelten damit auf jedem Gerät. Vorhandene Browser-Werte werden einmalig übernommen.
7. Die Oberfläche ist komplett in Svelte gebaut. Der Trainingsablauf verhält sich wie heute.
8. Das Image wird für andere veröffentlicht.

## Nicht-Ziele (kommen in Projekt 2 oder später)

- Aufnahme von Satz-Videos, Gelenkdaten, Verlaufsansicht, Vergleich, Export.
- Ein eigener Trainingsverlauf in RepLens. Gesendete Trainings liegen weiter nur in openGym. Ein laufendes Training bleibt bis zum Neuladen im Tab, wie heute.
- Mehrere Benutzer pro Instanz, Rollen, Freigaben.
- Vorschau mit geringer Verzögerung über WebRTC oder ein separater Streaming-Dienst (MediaMTX, go2rtc).
- Neue Übungen, neue Zähllogik, Änderungen an der Bewegungsanalyse.

## Anti-Ziele (wäre ein Misserfolg, auch wenn es technisch läuft)

- Video, Bilder oder Gelenkdaten verlassen den eigenen Server. Keine Telemetrie, keine externen CDNs, keine Aufrufe nach außen außer zum konfigurierten openGym-Server.
- Token oder Kamera-Links liegen im Klartext in der Datenbank, in Logs oder in Prozessargumenten.
- Eine frisch gestartete, öffentlich erreichbare Instanz lässt sich von Fremden in Besitz nehmen.
- Die Zählung verhält sich nach der Umstellung anders als vorher, also andere Wiederholungen, Zeiten oder Texte bei gleichem Eingangssignal.
- Die Installation braucht mehr als einen Container.

## Rahmenbedingungen

- Repository `github.com/maginator/RepLens`, Branch `main`. Aktueller Stand: Node-Server ohne Abhängigkeiten, Oberfläche in Vanilla-JS ohne Build-Schritt, 67 Tests mit `node --test`.
- Oberflächentexte sind deutsch und bleiben unverändert, außer für neue Bildschirme.
- MediaPipe Tasks Vision und das Modell liegen unter `public/vendor/` und werden lokal ausgeliefert (Lizenz in `public/vendor/LICENSE.txt`).
- Die Bewegungsanalyse läuft weiter im Browser.
- Die Kamera-Prüfungen aus `rtsp.js` bleiben bestehen: nur `rtsp://` oder `rtsps://`, nur private IPv4-Bereiche 10/8, 172.16/12, 192.168/16, Link per Standardeingabe an FFmpeg, höchstens zwei gleichzeitige Streams, Zertifikatsprüfung wie in `certificate.js`.
- Im Container lösen `.local`-Namen (mDNS) in der Regel nicht auf. Kamera-Links mit IP-Adresse oder per DNS auflösbarem Namen funktionieren. Das gehört in die Doku.

## Ansätze

Betrachtet wurden drei Wege.

- **A · Bestehenden Aufbau erweitern:** Node ohne Pakete, eingebautes `node:sqlite`, Oberfläche weiter ohne Build. Das kleinste Image und am wenigsten Fremdcode, dafür viel Handarbeit bei Anmeldung, Routen und der späteren Wiedergabeansicht. `node:sqlite` ist in Node 25 noch als experimentell markiert.
- **B · Framework:** Fastify, `better-sqlite3`, Svelte mit Vite. Mehr fertige Bausteine und Komponenten für die anspruchsvolle Oberfläche aus Projekt 2. Dafür kommen ein Build-Schritt, ein natives Modul im Image und eine Neufassung der Oberfläche dazu.
- **C · Eigener Video-Dienst:** MediaMTX oder go2rtc als zweiter Container übernimmt Empfang und Aufnahme. Das Streaming ist robust, aber es braucht einen zweiten Dienst, und die Zeitstempel von Video und Gelenkdaten über zwei Dienste hinweg abzugleichen ist knifflig.

**Gewählt hat der Auftraggeber B.** Für den bestehenden Trainingsbildschirm hat er die **komplette Umstellung auf Svelte** gewählt statt einer schrittweisen.

## Vom Auftraggeber entschieden

- Betrieb als Container auf der eigenen Docker-VM. Andere betreiben eigene Instanzen.
- Gespeichert werden openGym-Zugang und RTSPS-Kameras. In Projekt 2 kommen Satz-Videos mit markierten Wiederholungen dazu.
- Technik prüfen später am Rechner, mit Verlauf und Wiedergabe als Hauptansicht und Vergleich nebeneinander als Zusatz. Beides ist Projekt 2.
- Fastify, `better-sqlite3`, Svelte mit Vite. Die Oberfläche wird komplett umgestellt.
- openGym darf im Heimnetz ohne HTTPS angesprochen werden, aber nur mit einem Schalter (siehe „HTTPS und Netzwerk“).
- Lizenz: AGPL-3.0, vorerst.

## Design

Punkte, die mit *(Vorschlag)* markiert sind, sind Entscheidungen des Designers. Der Auftraggeber kann sie beim Lesen korrigieren.

### Aufbau

```
server/        Fastify-App: Routen, Anmeldung, Datenbank, Kamera-Stream, openGym
shared/        Reine Logik für Server und Browser, unverändert übernommen:
               exercises.js, motion.js, calibration.js, plans.js, setflow.js,
               planstate.js, texts.js, camera.js und workout.js (Server)
web/           Svelte-5-App (Vite), baut nach dist/web
web/public/vendor/  MediaPipe-Dateien wie heute
test/          node:test für shared/ und server/ (bestehende Tests wandern mit)
e2e/           Browser-Tests (Playwright)
Dockerfile, docker-compose.yml, .github/workflows/image.yml
```

- *(Vorschlag)* Es bleibt bei JavaScript mit ES-Modulen, ohne TypeScript. So lassen sich die Logikmodule und ihre Tests unverändert übernehmen.
- *(Vorschlag)* Eine Single-Page-App mit Svelte 5 und Vite, kein SvelteKit. Fastify liefert die gebauten Dateien und die API aus einem einzigen Prozess aus. Das passt zu einem Container und zu den Kamera-Streams, die der Server lange offen hält.
- Die Logikmodule bleiben inhaltlich unverändert. Nur die Importpfade ändern sich. Die Tests dafür müssen ohne inhaltliche Änderung weiter bestehen.
- **Einzige Ausnahme: Zeitzone in `workout.js`.** *(Vorschlag)* Heute nimmt `buildWorkout` Datum und `tz` aus der Zeitzone des Servers. Im Container wäre das UTC, und ein Abendtraining könnte in openGym auf dem falschen Tag landen.
  - Künftig schickt der Browser seine IANA-Zeitzone (`Intl.DateTimeFormat().resolvedOptions().timeZone`) mit der Sitzung.
  - Der Server prüft sie gegen `Intl.supportedValuesOf('timeZone')` und berechnet damit das Datum `d` und den Wert `tz`.
  - Fehlt die Angabe oder ist sie ungültig, nimmt er die Zeitzone des Servers. Dafür steht `TZ` auch in der `docker-compose.yml`.
  - `save.test.js` bekommt Fälle für eine abweichende Zeitzone und den Tageswechsel.

### Oberfläche

- Neu in Svelte gebaut werden der heutige Trainingsbildschirm mit allen Teilen aus `index.html`, `app.js`, `review.js`, `reports.js`, `drawing.js`, `preferences.js` und den Dialogen. Dazu gehören:
  - Plan und Übungswahl, Kamera und Bildformat, Kalibrierung,
  - Satzablauf mit Countdown, Fokusmodus, Pausenuhr und Leertaste,
  - Satzbericht, Abschluss mit Korrektur, CSV und Senden an openGym.
- Das Aussehen bleibt wie heute. `style.css` wird übernommen und bei Bedarf auf Komponenten verteilt.
- Neue Bildschirme:
  - **Einrichten:** nur beim ersten Start.
  - **Anmelden.**
  - **Einstellungen** mit drei Bereichen:
    - openGym: Adresse, Token, Verbindung testen, entfernen.
    - Kameras: Liste, hinzufügen, umbenennen, löschen, Zertifikat zurücksetzen.
    - Konto: Passwort ändern, abmelden.
- **Dialog „openGym“ in der Kopfzeile** *(Vorschlag)*: Der Dialog bleibt, nur die Felder für Adresse und Token entfallen.
  - „Routinen abrufen“ nutzt den gespeicherten Zugang. Routinenwahl und „Plan übernehmen“ funktionieren wie heute.
  - Pläne werden nicht automatisch beim Öffnen der Seite geladen. Der Start des Trainingsbildschirms bleibt damit wie heute.
  - Ist kein Zugang gespeichert, verweist der Dialog auf die Einstellungen.
- **Dialog „IP-Kamera“**: Statt des Eingabefelds für den Link gibt es eine Auswahl der gespeicherten Kameras und „Stream verbinden“. Ein Link „Verwalten“ führt zu den Einstellungen. Bildformat, Drehung und „Kamera aus“ bleiben wie heute.
- *(Vorschlag)* Navigation über Hash-Routen (`#/`, `#/einstellungen`, `#/anmelden`). In Projekt 2 kommt `#/verlauf` dazu.
- Der Betrieb per `file://` entfällt, ebenso die separate HTML-Datei nur für Webcams, die das README erwähnt.

### Anmeldung

- **Erster Start:** Ohne gespeichertes Passwort zeigt RepLens nur den Bildschirm „Einrichten“. Dort ist ein **Einrichtungscode** nötig.
  - Den Code schreibt der Server beim Start ins Container-Log, oder er wird per Umgebungsvariable `REPLENS_SETUP_CODE` vorgegeben.
  - Mit dem Code legt man das Passwort fest, mindestens 10 Zeichen.
  - So kann niemand eine frische, erreichbare Instanz übernehmen.
- **Passwort:** Gespeichert wird ein `scrypt`-Hash aus `node:crypto` mit Salt.
- **Sitzung:**
  - Zufälliges Token. In der Datenbank liegt nur dessen Hash.
  - Cookie `replens_session` mit `HttpOnly`, `SameSite=Strict`, `Path=/`, und `Secure`, sobald die Anfrage über HTTPS kommt.
  - Gültigkeit 30 Tage, die sich bei Nutzung verlängern.
  - Abmelden löscht die Sitzung. Eine Passwortänderung beendet alle anderen Sitzungen.
- **Schutz:**
  - Höchstens 5 fehlgeschlagene Anmeldungen pro Minute und IP-Adresse.
  - Jede Anfrage, die etwas ändert, braucht eine gültige Sitzung, `Content-Type: application/json` und einen `Origin`, der zum Host passt oder zu `REPLENS_PUBLIC_URL`, falls gesetzt. Das ersetzt die heutige Prüfung auf `localhost` und den Header `X-RepLens`.
- **Passwort vergessen:** `docker exec replens node server/cli.js reset-password` setzt das Passwort zurück und erzeugt einen neuen Einrichtungscode.
- Alle Routen außer Einrichten, Anmelden, Health-Check und den statischen Dateien verlangen eine Sitzung. Auch die MediaPipe-Dateien bleiben ohne Anmeldung abrufbar.

### Verschlüsselung gespeicherter Geheimnisse

- openGym-Token und Kamera-Links werden mit AES-256-GCM verschlüsselt, mit einer zufälligen Nonce pro Wert.
- **Schlüssel:** aus `REPLENS_SECRET_KEY` (32 Byte, Base64). Fehlt die Variable, erzeugt RepLens beim ersten Start `/data/secret.key` mit Rechten `0600`.
- Die Doku erklärt den Unterschied: Liegt der Schlüssel im Volume, schützt er nicht vor jemandem, der das ganze Volume kopiert. Für Backups wird die Umgebungsvariable empfohlen.
- Geheimnisse erscheinen nie in Logs, Fehlermeldungen oder API-Antworten. Die Oberfläche zeigt Kamera-Links nur auf ausdrücklichen Klick auf „Anzeigen“, wie heute. Der Server liefert den Link dafür über eine eigene Route.

### Datenbank

`better-sqlite3`, Datei `/data/replens.db`. Migrationen sind nummeriert und laufen beim Start.

| Tabelle | Inhalt |
|---|---|
| `account` | eine Zeile: Passwort-Hash, Zeitpunkt der Änderung |
| `sessions` | Hash des Tokens, erstellt, zuletzt genutzt, läuft ab |
| `opengym` | eine Zeile: Basisadresse, verschlüsseltes Token, Bereich (Hash der Adresse wie heute `serverScope`) |
| `cameras` | ID, Name, verschlüsselter Link, Fingerabdruck und PEM des bestätigten Zertifikats (optional), Bildformat-Einstellung, Reihenfolge |
| `preferences` | Schlüssel und JSON-Wert. Ersetzt die Einträge `replens.1.*` aus dem `localStorage` mit gleicher Schlüsselstruktur (Zuordnung und Kalibrierung pro Server, Übung, Profil und Seite) |

- **Übernahme aus dem Browser:** Nach der ersten Anmeldung liest die Oberfläche vorhandene `replens.1.*`- und `satzwerk.1.*`-Einträge aus dem `localStorage` und schickt sie einmalig an `POST /api/preferences/import`. Danach löscht sie die Einträge lokal. Vorhandene Server-Werte haben Vorrang.

### API

Alle Routen liegen unter `/api` und sprechen JSON, außer dem Kamera-Stream.

- `GET /api/health`: ohne Anmeldung, für den Health-Check von Docker.
- `GET /api/session`, `POST /api/setup`, `POST /api/login`, `POST /api/logout`, `POST /api/password`.
- openGym:
  - `GET /api/opengym` liefert Adresse und Status, nie das Token.
  - `PUT /api/opengym` und `DELETE /api/opengym` speichern bzw. entfernen den Zugang.
  - `POST /api/opengym/test` prüft die Verbindung.
  - `GET /api/opengym/plans` liefert, was heute `getPlans` liefert.
  - `POST /api/opengym/workout` übernimmt die Logik von `saveWorkout`.
  - Das Token kommt immer aus der Datenbank, nie mehr aus dem Browser.
- Kameras:
  - `GET /api/cameras` liefert die Liste ohne Links.
  - `POST /api/cameras`, `PATCH /api/cameras/:id` und `DELETE /api/cameras/:id` verwalten die Liste.
  - `GET /api/cameras/:id/link` gibt den Link zum Anzeigen heraus.
  - `POST /api/cameras/:id/trust` bestätigt einen Fingerabdruck, `DELETE /api/cameras/:id/trust` setzt ihn zurück.
- Kamera-Stream: `POST /api/cameras/:id/stream` liefert denselben MJPEG-Strom wie heute `/api/rtsp`, mit denselben Grenzen und Fehlercodes.
  - Bei unbekanntem oder geändertem Zertifikat kommt 409 mit dem Fingerabdruck im Header `X-Certificate-SHA256`.
  - Die Oberfläche zeigt dann wie heute die Bestätigung und speichert sie über `trust`.
  - *(Vorschlag)* Ein einmaliger Test ohne Speichern ist nicht vorgesehen. Wer eine Kamera ausprobieren will, legt sie an und löscht sie wieder.
- Präferenzen: `GET /api/preferences`, `PUT /api/preferences/:key`, `DELETE /api/preferences/:key`, `POST /api/preferences/import`.

### HTTPS und Netzwerk

- Der Server lauscht im Container auf `0.0.0.0:4318` (`REPLENS_PORT`).
- `REPLENS_TLS`:
  - `off` (Standard): für den Betrieb hinter einem Reverse Proxy.
  - `self-signed`: RepLens erzeugt beim ersten Start ein Zertifikat in `/data/tls/` für die Namen aus `REPLENS_TLS_HOSTS` und spricht selbst HTTPS.
  - `file`: Zertifikat und Schlüssel liegen unter `REPLENS_TLS_CERT` und `REPLENS_TLS_KEY`.
- `REPLENS_TRUST_PROXY=true` wertet `X-Forwarded-Proto` und `X-Forwarded-For` aus. Das ist nötig für die Cookie-Option `Secure` und die Anmeldegrenze pro IP-Adresse.
- Kommt eine Anfrage über reines HTTP, aber nicht von `localhost`, zeigt die Oberfläche einen deutlichen Hinweis: Die Webcam funktioniert so nicht, und das Cookie ist ungeschützt.
- Die Sicherheits-Header bleiben wie in `server.js`, also CSP, `nosniff`, `Referrer-Policy` und `Permissions-Policy`. Die gebaute Svelte-App muss ohne `unsafe-eval` laufen.
- Kamera-Links: Die Prüfung auf private IPv4-Bereiche bleibt. Im Docker-Bridge-Netz erreicht der Container das LAN über NAT.
- **openGym über HTTP:** Standardmäßig gilt wie heute: nur `https:`, `http:` nur zu `localhost`, `127.0.0.1` und `[::1]`.
  - Mit `REPLENS_OPENGYM_ALLOW_HTTP=true` ist `http:` zusätzlich erlaubt, aber nur für Ziele im Heimnetz.
  - Erlaubt sind IPv4-Adressen in 10/8, 172.16/12 und 192.168/16 sowie Hostnamen ohne Punkt, etwa Docker-Dienstnamen wie `opengym`.
  - Hostnamen werden vor jeder Anfrage aufgelöst. Die aufgelöste Adresse muss privat sein, sonst wird die Anfrage abgelehnt. Das schützt dagegen, dass ein harmlos aussehender Name auf eine öffentliche Adresse zeigt.
  - Bei Zielen über HTTP zeigt die Einstellungsseite einen Hinweis, dass das Token unverschlüsselt durchs Netz geht.
  - Tests decken ab: Schalter aus, Schalter an mit privater Adresse, öffentlicher Adresse, Dienstname und einem Namen, der auf eine öffentliche Adresse auflöst.

### Docker und Veröffentlichung

- **Mehrstufiger Build:**
  - Build-Stufe: Abhängigkeiten installieren, `better-sqlite3` kompilieren, Oberfläche mit Vite bauen.
  - Laufzeit-Stufe: Node 24 LTS (Slim), FFmpeg, für `self-signed` gegebenenfalls `openssl`, nur Produktionsabhängigkeiten.
- Der Container läuft als Benutzer ohne Root-Rechte (UID 1000). Das Volume `/data` hält Datenbank, Schlüssel und TLS-Dateien. Dazu kommen ein `HEALTHCHECK` auf `/api/health` und `EXPOSE 4318`.
- `docker-compose.yml` als Beispiel: ein Dienst, benanntes Volume, Port, `restart: unless-stopped` und auskommentierte Umgebungsvariablen.
- Ein GitHub-Actions-Workflow baut das Image bei einem Tag `v*` für `linux/amd64` und `linux/arm64` und veröffentlicht es als `ghcr.io/maginator/replens` mit Versionstag und `latest`. Die Tests laufen vorher.
- **Lizenz AGPL-3.0:**
  - Neue Datei `LICENSE` mit dem vollständigen Text.
  - `"license": "AGPL-3.0-only"` in `package.json`.
  - Label `org.opencontainers.image.licenses="AGPL-3.0-only"` im Image.
  - Ein Abschnitt im README.
  - Die Lizenzen der mitgelieferten Fremdteile (MediaPipe Apache 2.0, FFmpeg aus dem Distributionspaket) werden im README genannt.
  - Weil RepLens als Netzwerkdienst läuft, verlangt die AGPL, dass Nutzer an den Quellcode kommen. Die Oberfläche bekommt deshalb in Einstellungen → Konto einen Link „Quellcode“ auf das Repository und die laufende Version.
- `npm start` und `Start.command` funktionieren lokal weiter, nach einem `npm run build`. Auch lokal gilt die Anmeldung.

### Doku

Das README wird neu gegliedert:
- Installation mit Compose,
- Reverse Proxy mit Caddy-Beispiel und Hinweisen zu Traefik und Nginx Proxy Manager,
- Tabelle der Umgebungsvariablen,
- erster Start mit Einrichtungscode, Passwort zurücksetzen,
- Backup: Volume plus Schlüssel,
- Kameras: keine `.local`-Namen, Zertifikat bestätigen,
- openGym-Token mit den Rechten wie heute,
- Datenschutz,
- Entwicklung.

### Prüfung

- Alle bestehenden Logiktests bestehen unverändert.
- Neue Server-Tests mit `fastify.inject`:
  - Einrichtung nur mit Code, Anmeldung, Grenze für Fehlversuche, Sitzungsablauf, Passwortänderung beendet andere Sitzungen,
  - Ablehnung bei fremdem `Origin`,
  - Verschlüsselung ohne Klartext in der Datenbank,
  - Kamera-Verwaltung, Zertifikatsablauf mit 409 und Bestätigung,
  - openGym mit gespeichertem Token gegen einen Mock-Server,
  - Import der Präferenzen.
  - Die bestehenden Tests aus `rtsp.test.js`, `opengym.test.js`, `save.test.js` und `server.test.js` werden auf die neuen Routen übertragen, ohne die geprüften Regeln aufzuweichen.
- **Gleiches Verhalten des Trainingsbildschirms:** Alte und neue Oberfläche werden nebeneinander verglichen, also Texte, Werte und sichtbare Zustände bei allen 20 Übungen, Seitenwahlen, Dialogen und Planansicht. Dazu kommen ganze Sätze mit einer simulierten Kamera (Canvas-Stream), inklusive Abschluss, CSV und einseitiger Übung.
  - *(Vorschlag)* Der Vergleich ist eine **einmalige Prüfung während der Umstellung**, kein dauerhafter Test. Als Referenz dient der Stand `a50b5ed`, gestartet in einem separaten Checkout. Das Vergleichsskript darf unter `e2e/compare/` liegen bleiben, muss aber nicht in CI laufen. Dauerhaft absichern die Playwright-Tests unten.
  - **Erlaubte Abweichungen** sind nur Texte, die sich durch Server-Betrieb und gespeicherte Zugänge zwangsläufig ändern:
    - die Fehlermeldung 403 („Öffne RepLens direkt über die lokale Adresse …“),
    - Hinweise, dass Link oder Zertifikat nur „für diesen Tab“ oder „bis zum Neuladen“ gelten,
    - die entfallenen Felder für Adresse, Token und Kamera-Link in den beiden Kopfzeilen-Dialogen und deren Texte,
    - der Ladehinweis `bootNotice` mit der festen Adresse `127.0.0.1`.
  - Jede andere Abweichung gilt als Fehler.
- **Playwright-Tests:** Einrichten, Anmelden, Kamera speichern, Satz mit simulierter Kamera, Abschluss, Senden gegen einen Mock-openGym.
- **Container-Test:** Image bauen, mit leerem Volume starten, Einrichtungscode aus dem Log, Anmeldung, Health-Check, Neustart mit erhaltenen Daten, RTSPS-Verbindung zu einer Testkamera oder einem lokalen RTSP-Testserver.

## Dem Builder überlassen

- Wahl des Svelte-Routers oder eine eigene kleine Hash-Navigation, Aufteilung in Komponenten, Zustandsverwaltung mit Svelte-Stores oder Runes.
- Ob die Logikmodule aus `shared/` direkt importiert oder über einen Vite-Alias eingebunden werden.
- Debian-Basis und FFmpeg-Paket. **Voraussetzung:** Das FFmpeg im Image muss die heute genutzten Optionen beherrschen, also das `ffconcat`-Format mit `option`-Zeilen, `rtsps`, `tls_verify`, `verifyhost` und `ca_file`. Das ist zu prüfen, notfalls mit einer neueren FFmpeg-Quelle.
- Wie `better-sqlite3` für `arm64` gebaut wird (QEMU oder native Runner).
- Eingabeprüfung in Fastify (JSON-Schema), Logging-Format (ohne Geheimnisse).
- Reihenfolge der Umsetzung. Empfohlen ist: Server und Datenbank, dann Anmeldung, dann Svelte-Umstellung mit Vergleichstests, dann Einstellungen und gespeicherte Zugänge, zuletzt Docker und Workflow.

## Vorbereitung für Projekt 2

Ohne es schon zu bauen, sollte Projekt 1 Folgendes nicht verbauen:
- Satz-Videos und Gelenkdaten kommen nach `/data/media/` und in neue Tabellen.
- Der Kamera-Stream des Servers wird dann zusätzlich unverändert mitgeschnitten.
- Die Wiederholungen bekommen genaue Zeitstempel, die zum Video passen. Der Stream-Endpunkt sollte deshalb so gebaut sein, dass ein zweiter Abnehmer für die Aufnahme dazukommen kann und die Zeitbasis von Server und Browser abgeglichen werden kann.
