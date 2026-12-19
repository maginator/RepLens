# RepLens selbst hosten

[Zurück zur README](../README.de.md) · [English](SELF_HOSTING.md)

[HTTPS](#https) · [Umgebungsvariablen](#umgebungsvariablen) · [Backup](#backup) · [Kameras](#kameras) · [openGym](#opengym) · [Umstieg](#umstieg-von-der-lokalen-version) · [Entwicklung](#entwicklung)

Starte mit der [Docker-Anleitung](../README.de.md#schnellstart-mit-docker-compose). Alle Befehle laufen im Projektverzeichnis. Wer von der lokalen Version wechselt, liest vor dem ersten Start den Abschnitt zum Umstieg.

## Erster Start

Beim ersten Start schreibt RepLens genau einmal einen Einrichtungscode ins Log. Die Log-Meldungen sind englisch:

```bash
docker compose logs replens | grep "Setup code"
```

Die Adresse im Browser öffnen, den Code und ein Passwort mit mindestens 10 Zeichen eingeben. Damit kann eine frisch gestartete Instanz nicht von Fremden in Besitz genommen werden. Wer den Code nicht aus dem Log lesen möchte, setzt ihn selbst mit `REPLENS_SETUP_CODE`: ein eigener Code mit mindestens 8 Zeichen. Kürzere Codes und die Platzhalter `ÄNDERE-MICH` und `CHANGE-ME` lehnt RepLens beim Start ab.

Fünf fehlgeschlagene Anmeldungen pro Minute und IP-Adresse sind erlaubt, danach wartet der Server. Die Sitzung gilt 30 Tage und verlängert sich bei Nutzung.

### Passwort vergessen

```bash
docker compose exec replens node server/cli.js reset-password
```

Der Befehl entfernt das Passwort, beendet alle Sitzungen und gibt einen neuen Einrichtungscode aus. Gespeicherte openGym-Zugänge, Kameras und Einstellungen bleiben erhalten. Ein Neustart des Containers ersetzt einen so ausgegebenen Code durch einen neuen, der dann im Log steht (oder durch `REPLENS_SETUP_CODE`).

## HTTPS

### Hinter einem Reverse Proxy (Normalfall)

RepLens spricht dann reines HTTP, der Proxy übernimmt das Zertifikat. Setze `REPLENS_TRUST_PROXY=true`, damit RepLens `X-Forwarded-Proto` und `X-Forwarded-For` auswertet. Das Cookie bekommt dann die Option `Secure`, und die Grenze für Anmeldeversuche gilt je Client-Adresse statt je Proxy.

RepLens wertet diese Header nur aus, wenn die Verbindung von einer Loopback-Adresse oder aus einem privaten Netz kommt (10/8, 172.16/12, 192.168/16, `fc00::/7`, `fe80::/10`), also etwa vom Proxy im Docker-Netz. Der Port von RepLens sollte trotzdem nur für den Proxy erreichbar sein: Entferne in der `docker-compose.yml` den Abschnitt `ports:` oder binde ihn nur lokal (`"127.0.0.1:4318:4318"`), und lege den Proxy ins selbe Docker-Netz. Sonst erreicht ein Client im LAN RepLens am Proxy vorbei und kann `X-Forwarded-For` selbst setzen.

Caddy (`Caddyfile`):

```
replens.example.org {
    reverse_proxy replens:4318
}
```

Caddy und RepLens müssen dafür im selben Docker-Netz laufen. Zugleich `REPLENS_TRUST_PROXY=true` und `REPLENS_PUBLIC_URL=https://replens.example.org` setzen.

- **Traefik:** Einen Router mit TLS-Zertifikatsauflösung auf den Dienst mit dem Port `4318` legen. Traefik sendet `X-Forwarded-*` selbst.
- **Nginx Proxy Manager:** Einen Proxy-Host mit Ziel `replens`, Port `4318`, Schema `http` anlegen, SSL-Zertifikat anfordern und „Force SSL“ einschalten.

Hinweise:

- `REPLENS_TRUST_PROXY=true` vertraut genau einem Proxy. Liegen zwei Proxys hintereinander, sieht der Anmeldeschutz die Adresse des inneren Proxys. Dann teilen sich alle Clients eine Grenze.
- RepLens prüft bei jedem Schreibzugriff, ob der `Origin` des Browsers zur Adresse passt. Ohne `REPLENS_PUBLIC_URL` nimmt es dafür den `Host`-Header der Anfrage. Setze `REPLENS_PUBLIC_URL`, sobald RepLens über das eigene LAN hinaus erreichbar ist. Ohne `REPLENS_TRUST_PROXY` lehnt RepLens Anfragen hinter einem Proxy mit 403 ab und nennt die Variable einmalig im Log.
- Mit `REPLENS_PUBLIC_URL` funktionieren Anmeldung und alle Schreibzugriffe nur noch über genau diese Adresse, nicht mehr über die IP-Adresse im LAN.

### Selbst signiertes Zertifikat

`REPLENS_TLS=self-signed` erzeugt beim ersten Start ein Zertifikat in `/data/tls/` und spricht selbst HTTPS. `REPLENS_TLS_HOSTS` nimmt die Namen und Adressen auf, unter denen du RepLens aufrufst (zum Beispiel `replens.lan,192.168.1.20`, ohne Angabe nur `localhost`). Der Browser warnt einmal, weil er das Zertifikat nicht kennt. Nach der Bestätigung gibt er die Webcam frei.

Das Zertifikat gilt 825 Tage. RepLens verwendet ein vorhandenes Zertifikat weiter, auch wenn sich `REPLENS_TLS_HOSTS` ändert. Für ein neues Zertifikat (neue Namen oder abgelaufen) den Ordner `/data/tls` umbenennen und den Container neu starten:

```bash
docker compose exec replens sh -ec 'test ! -e /data/tls.previous && mv /data/tls /data/tls.previous'
```

```bash
docker compose restart replens
```

### Eigenes Zertifikat

`REPLENS_TLS=file` mit `REPLENS_TLS_CERT` und `REPLENS_TLS_KEY` als Pfaden zu PEM-Dateien im Container, etwa aus einem gemounteten Ordner.

## Umgebungsvariablen

| Variable | Standard | Bedeutung |
| --- | --- | --- |
| `REPLENS_PORT` | `4318` | Port, auf dem RepLens lauscht. |
| `REPLENS_HOST` | `0.0.0.0` | Adresse, auf der RepLens lauscht. `Start.command` setzt `127.0.0.1`. |
| `REPLENS_DATA` | `/data` (Container), `./data` (lokal) | Ordner für Datenbank, Schlüssel und Zertifikate. Muss für den Benutzer `node` (UID 1000) beschreibbar sein. |
| `REPLENS_TLS` | `off` | `off`, `self-signed` oder `file`. |
| `REPLENS_TLS_HOSTS` | leer | Kommagetrennte Namen und IP-Adressen für das selbst signierte Zertifikat. |
| `REPLENS_TLS_CERT` | – | Pfad zum Zertifikat bei `REPLENS_TLS=file`. |
| `REPLENS_TLS_KEY` | – | Pfad zum Schlüssel bei `REPLENS_TLS=file`. |
| `REPLENS_TRUST_PROXY` | `false` | `true` vertraut genau einem Reverse Proxy (`X-Forwarded-Proto`, `X-Forwarded-For`), wenn er aus Loopback oder einem privaten Netz verbindet. |
| `REPLENS_PUBLIC_URL` | – | Öffentliche Adresse, etwa `https://replens.example.org`. Bestimmt den erwarteten `Origin` und das Cookie-Attribut `Secure`. Anmelden geht dann nur über diese Adresse. |
| `REPLENS_SETUP_CODE` | zufällig, im Log | Eigener Einrichtungscode für die erste Einrichtung, mindestens 8 Zeichen. |
| `REPLENS_SECRET_KEY` | Datei im Volume | Schlüssel (32 Byte, Base64) für gespeicherte Zugänge. Ohne Angabe legt RepLens `/data/secret.key` an. |
| `REPLENS_OPENGYM_ALLOW_HTTP` | `false` | `true` erlaubt openGym über `http://` im Heimnetz (siehe unten). |
| `NODE_EXTRA_CA_CERTS` | – | Pfad zu einer CA-Datei (PEM) im Container, wenn openGym ein Zertifikat einer eigenen CA nutzt (siehe unten). |
| `TZ` | – | Zeitzone des Servers, zum Beispiel `Europe/Berlin`. Das Datum eines Trainings richtet sich nach der Zeitzone des Browsers. `TZ` gilt nur, wenn der Browser keine oder eine unbekannte Zeitzone schickt. |

## Backup

Compose bindet standardmäßig das Volume `replens-data` unter `/data` ein. Dort liegen die SQLite-Datenbank, die Schlüsseldatei und gegebenenfalls Zertifikate. Wer die Datenbank und den Schlüssel besitzt, kann Kamera-Links, openGym-Tokens und Trainingsentwürfe lesen. Bewahre das Archiv geschützt auf. Wenn du `REPLENS_SECRET_KEY` selbst setzt, sichere den genauen Wert getrennt. Geht er verloren, bleiben die verschlüsselten Daten unlesbar.

### Laufende Instanz sichern

Beende zuerst deinen Satz. Führe diesen Block im Compose-Verzeichnis aus. Er stoppt RepLens, liest die Volumes des aktuellen Containers schreibgeschützt aus, prüft das Archiv und startet den Dienst beim Verlassen des Blocks wieder.

```bash
(
  set -euC
  umask 077
  archive="$HOME/replens-$(date +%Y%m%d-%H%M%S).tar.gz"
  id=$(docker compose ps -q replens)
  image=$(docker inspect -f '{{.Image}}' "$id")
  docker compose stop replens
  trap 'docker compose start replens' EXIT
  docker run --rm --volumes-from "${id}:ro" "$image" tar czf - -C /data . > "$archive"
  tar tzf "$archive" >/dev/null
  echo "$archive"
)
```

### In einem neuen Volume wiederherstellen

1. Baue das Image im vollständigen Repository mit `docker compose build replens`, damit es die Prüfroutine enthält. Prüfe bei einem externen Schlüssel den Wert in deiner Compose-Konfiguration. Notiere den bisherigen Wert von `REPLENS_VOLUME`. Standard ist `replens-data`.
2. Ersetze den Beispielpfad durch den Pfad zu deiner vertrauenswürdigen Sicherung und führe den ganzen Block aus. Er prüft das Archiv vor dem Entpacken und bricht bei einem bereits befüllten Volume ab. Anschließend prüft RepLens SQLite und entschlüsselt testweise alle gespeicherten Tokens, Kamera-Links und Entwürfe. Ohne verschlüsselte Einträge lässt sich nur das Schlüsselformat prüfen.

```bash
(
  set -eu
  archive="$HOME/replens-20261217-183000.tar.gz"
  tar tzf "$archive" >/dev/null
  export REPLENS_VOLUME="replens-restore-$(date +%Y%m%d-%H%M%S)"
  docker compose run --rm --no-deps -T --pull never --user root replens sh -ec '
    test -z "$(ls -A /data)"
    tar xzf - -C /data
    chown -R 1000:1000 /data
  ' < "$archive"
  docker compose run --rm --no-deps -T --pull never replens node server/verify-backup.js
  echo "REPLENS_VOLUME=$REPLENS_VOLUME"
)
```

3. **Brich bei einem Fehler ab.** Übernimm erst nach erfolgreicher Prüfung die ausgegebene Zeile `REPLENS_VOLUME=…` in die `.env` des Projekts. Ersetze dort gegebenenfalls den bisherigen Eintrag. Entferne einen früheren Export aus der Shell, da er Vorrang hat. Prüfe den Volume-Namen lokal mit `docker compose config --format json`. Die Ausgabe kann Zugangsdaten enthalten.
4. Wechsle mit `docker compose up -d --no-build --pull never replens` zum neuen Volume. Melde dich an und prüfe Einstellungen und Entwürfe. Für den Rückweg stelle den bisherigen Volume-Wert wieder her und führe denselben Befehl aus. Behalte das alte Volume, bis du das neue geprüft hast. Änderungen nach dem Wechsel bleiben im neuen Volume.

## Kameras

IP-Kameras legst du unter „Einstellungen → Kameras“ an. RepLens speichert den Link verschlüsselt und zeigt ihn nur auf Anforderung („Anzeigen“).

- Erlaubt sind `rtsp://` und `rtsps://` zu privaten IPv4-Adressen (10/8, 172.16/12, 192.168/16), per TCP. Höchstens zwei Streams gleichzeitig.
- Verwende **keine `.local`-Namen**. Im Container lösen mDNS-Namen in der Regel nicht auf. Eine IP-Adresse oder ein per DNS auflösbarer Name funktioniert.
- Der Container erreicht das LAN über das Docker-Netz per NAT. Läuft die Kamera in einem anderen VLAN, muss die Firewall das erlauben.
- Bei RTSPS mit selbst signiertem Zertifikat zeigt RepLens den SHA-256-Fingerabdruck. Vergleiche ihn mit einer vertrauenswürdigen Kopie des Gerätezertifikats und bestätige ihn nur bei Übereinstimmung. Ändert sich das Zertifikat später, fragt RepLens erneut.
- Für RTSPS auf Port 7441 entfernt RepLens die Option `enableSrtp` und überträgt das Video innerhalb der TLS-Verbindung. Es gibt keinen automatischen Wechsel auf unverschlüsseltes RTSP. Verwende unverschlüsseltes RTSP nur in einem vertrauenswürdigen Netz.
- FFmpeg liefert die Vorschau mit bis zu 1280 Pixeln an der langen Seite und 15 Bildern pro Sekunde. Das Image enthält FFmpeg mit TLS-Unterstützung.

## openGym

1. Auf dem eigenen openGym-Server unter Einstellungen → Integrationen → API-Tokens einen Schlüssel mit Leserechten für „Pläne und Routinen“ erstellen. Zum Speichern zusätzlich „Workouts · Direkt ändern“ aktivieren. Dafür muss der Server [API-Tokens](https://github.com/DuarteSantos8/openGym/blob/main/docs/API_TOKENS.md) unterstützen.
2. In RepLens unter „Einstellungen → openGym“ die HTTPS-Basisadresse (ohne API-Pfad) und den Schlüssel eintragen. RepLens speichert die Basisadresse und verschlüsselt den Schlüssel auf dem Server. Der Browser bekommt den Schlüssel nie zurück.
3. Unter „Trainingsplan → Plan aus openGym“ die Routinen abrufen, den gewünschten Plan übernehmen und eine Übung auswählen. Über „Abschluss“ lassen sich die Sätze prüfen und senden.

Standardmäßig ist nur `https://` erlaubt, `http://` nur für `localhost`, `127.0.0.1` und `[::1]`.

Erreicht RepLens openGym nicht, antwortet es mit 502 und schreibt den Grund als Code ins Log (etwa `ECONNREFUSED`, `ENOTFOUND` oder `UNABLE_TO_VERIFY_LEAF_SIGNATURE`), ohne Adresse und Token:

```bash
docker compose logs replens | grep openGym
```

### openGym mit einem Zertifikat einer eigenen CA

Nutzt openGym ein Zertifikat einer eigenen (privaten) CA, kennt Node.js diese CA nicht, und die Verbindung scheitert. Lege die CA als PEM-Datei neben die `docker-compose.yml`, binde sie ein und nenne sie in `NODE_EXTRA_CA_CERTS`:

```yaml
    volumes:
      - replens-data:/data
      - ./ca.pem:/certs/ca.pem:ro
    environment:
      NODE_EXTRA_CA_CERTS: /certs/ca.pem
```

### openGym im Heimnetz über HTTP

Mit `REPLENS_OPENGYM_ALLOW_HTTP=true` ist `http://` zusätzlich für Ziele im Heimnetz erlaubt: IPv4-Adressen in 10/8, 172.16/12 und 192.168/16 sowie Hostnamen ohne Punkt, etwa Docker-Dienstnamen wie `opengym`. RepLens löst den Namen vor der Anfrage auf und lehnt öffentliche Adressen ab. Ein Rest bleibt: Die Anfrage löst den Namen selbst noch einmal auf, ein Angreifer, der den DNS-Eintrag zwischen Prüfung und Anfrage ändert (DNS-Rebinding), könnte das Ziel austauschen. Das setzt voraus, dass er deinen DNS-Server kontrolliert. Der Token geht bei HTTP zudem unverschlüsselt durchs Netz. Schalte die Option nur in einem Netz ein, dem du traust.

## Lokal ohne Docker

Voraussetzungen sind Node.js 24 oder neuer und für IP-Kameras FFmpeg mit TLS im Suchpfad.

- `npm install`, `npm run build` und `npm start` starten RepLens auf `http://localhost:4318` mit den Daten in `./data`. `npm start` lauscht dabei auf allen Adressen (`0.0.0.0`), RepLens ist also auch aus dem LAN erreichbar. Nur lokal geht es mit `REPLENS_HOST=127.0.0.1 npm start`.
- Der Starter `Start.command` (macOS, zsh) macht das in einem Schritt: Er installiert bei Bedarf, baut die Oberfläche, lauscht nur auf `127.0.0.1` und öffnet den Browser.

Auch lokal gilt die Anmeldung mit dem Einrichtungscode aus dem Terminal.

## Umstieg von der lokalen Version

Die frühere lokale Version speicherte Zuordnungen und persönliche Profile im Browser. RepLens übernimmt sie beim ersten Anmelden auf den Server, aber nur aus dem Browser unter derselben Adresse (`http://127.0.0.1:4318`). Unter der Adresse des Containers sieht der Browser diese Daten nicht.

So bleiben sie erhalten:

1. Die neue Version einmal lokal mit `Start.command` starten. Sie läuft auf `http://127.0.0.1:4318`.
2. Mit dem Einrichtungscode aus dem Terminal einrichten oder anmelden. RepLens übernimmt die Einstellungen aus dem Browser nach `./data`.
3. Beende die lokale Instanz und archiviere das Datenverzeichnis inklusive `secret.key` unter einem neuen Dateinamen.

   ```bash
   (set -C; umask 077; tar czf - -C ./data . > "$HOME/replens-local.tar.gz")
   ```

4. Folge der [Wiederherstellung](#in-einem-neuen-volume-wiederherstellen) mit diesem Archiv. Dein Passwort und die Einstellungen bleiben erhalten.

Wer das nicht möchte, ordnet die Übungen im Container neu zu. In beiden Fällen dieselbe openGym-Adresse wie bisher eintragen: Die Zuordnungen hängen an dieser Adresse.

## Entwicklung

- `npm run dev` startet die Oberfläche mit Vite (der Server läuft getrennt mit `npm start`).
- `npm test` startet die Server- und Logiktests von Node.
- `npm run e2e` baut die Oberfläche in einer Testvariante und führt die Playwright-Tests aus.
- `npm run build` schreibt die Produktionsoberfläche nach `dist/web`.
- `npm run i18n:check` prüft die Sprachdateien.
- `npm run screenshots` erneuert die Bilder in `docs/screenshots/` für jede vollständige Sprache.
- Verzeichnisse: `server/` (Fastify, SQLite, Kamera und openGym), `shared/` (Logik für Server und Browser, Sprachdateien in `shared/locales/`), `web/` (Svelte-Oberfläche), `e2e/` (Browser-Tests und Screenshots).
- [Testablauf für Release 0.5.0](TEST_0.5.0.md).

Bei Pull Requests nach `main` laufen Produktionsbuild, Node-Tests und Playwright-Tests. Der Job zum Veröffentlichen des Images bleibt dabei deaktiviert.

Veröffentlicht wird über den Workflow `.github/workflows/image.yml`: Ein Tag `v*` führt die Tests aus und baut das Image für `linux/amd64` und `linux/arm64` nach `ghcr.io/maginator/replens`. `latest` bekommt nur ein Tag ohne Zusatz wie `-rc.1`. Ein manueller Lauf veröffentlicht nur ein Image mit dem Commit als Tag (`sha-…`). Nach der ersten Veröffentlichung muss das Paket auf GitHub unter Packages → Package settings auf „Public“ gestellt werden, sonst kann `docker compose pull` es ohne Anmeldung nicht laden.

## RepLens übersetzen

RepLens gibt es auf Deutsch und Englisch. Eine neue Sprache ist eine JSON-Datei in `shared/locales/` und zwei Zeilen in `shared/i18n.js`. Fehlende Texte erscheinen auf Englisch. Wie das geht, steht in [docs/TRANSLATING.md](TRANSLATING.md) (auf Englisch).

## Lizenz

RepLens steht unter der [GNU Affero General Public License, Version 3](../LICENSE) (AGPL-3.0-only). Da RepLens als Netzwerkdienst läuft, verlangt die Lizenz, dass Nutzer an den Quellcode kommen: Einstellungen → Über RepLens verlinkt das Repository.

Mitgelieferte Fremdteile:

- [MediaPipe Tasks Vision 0.10.22-rc.20250304](https://www.npmjs.com/package/@mediapipe/tasks-vision/v/0.10.22-rc.20250304) und [Pose Landmarker Lite, float16, Version 1](https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task) unter Apache 2.0, siehe `web/public/vendor/LICENSE.txt`.
- FFmpeg aus dem Debian-Paket im Image, unter den Lizenzen von Debian (überwiegend LGPL 2.1 oder später, je nach Bauart GPL).
- Node.js, Fastify, better-sqlite3 und Svelte mit ihren jeweiligen Lizenzen (MIT).
