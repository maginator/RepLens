# RepLens selbst hosten · Projekt 1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** RepLens läuft als einzelner, öffentlich veröffentlichter Docker-Container mit Anmeldung, HTTPS-Unterstützung, gespeicherten openGym- und Kamera-Zugängen und einer komplett in Svelte gebauten Oberfläche, deren Trainingsablauf sich wie heute verhält.

**Architecture:** Ein Fastify-Prozess liefert die mit Vite gebaute Svelte-5-App und eine JSON-API aus. Daten liegen in SQLite (`better-sqlite3`) unter `/data`, Geheimnisse sind mit AES-256-GCM verschlüsselt. Die reine Logik (Zählung, Profile, Pläne, Texte) liegt in `shared/` und wird von Browser und Server unverändert genutzt.

**Tech Stack:** Node 24 LTS, Fastify 5, `@fastify/static`, `@fastify/cookie`, `better-sqlite3`, Svelte 5 (Runes), Vite, `node:test`, Playwright, FFmpeg, Docker, GitHub Actions.

**Spec:** `docs/superpowers/specs/2026-12-18-replens-selfhost-design.md`

## Global Constraints

- JavaScript mit ES-Modulen, kein TypeScript. `package.json` behält `"type": "module"`, bekommt `"license": "AGPL-3.0-only"` und `"engines": { "node": ">=24" }`.
- Laufzeitabhängigkeiten nur: `fastify`, `@fastify/static`, `@fastify/cookie`, `better-sqlite3`. Entwicklungsabhängigkeiten nur: `svelte`, `vite`, `@sveltejs/vite-plugin-svelte`, `@playwright/test`. Jede weitere Abhängigkeit braucht eine Begründung im Commit.
- Oberflächentexte bleiben wortgleich, außer den in Task 10 aufgezählten erlaubten Abweichungen und Texten neuer Bildschirme. Neue Texte sind deutsch.
- Die Logikmodule in `shared/` ändern sich nur in Importpfaden. Ausnahmen: `shared/preferences.js` (Task 1) und der Zeitzonen-Teil von `server/workout.js` (Task 5).
- Keine Aufrufe nach außen außer zum konfigurierten openGym-Server. Keine CDNs, keine Telemetrie. MediaPipe-Dateien kommen aus `web/public/vendor/`.
- Geheimnisse (openGym-Token, Kamera-Links, Passwort, Sitzungstoken, Einrichtungscode) erscheinen nie im Klartext in der Datenbank, in Logs, in Fehlermeldungen, in Prozessargumenten oder in API-Antworten. Einzige Ausnahmen: `GET /api/cameras/:id/link` und die einmalige Log-Zeile mit dem Einrichtungscode.
- Kamera-Regeln aus `rtsp.js` bleiben: nur `rtsp://`/`rtsps://`, nur 10/8, 172.16/12, 192.168/16, Link per Standardeingabe an FFmpeg, höchstens 2 gleichzeitige Streams, Zeitlimits 15 s bis zum ersten Bild und 8 s zwischen Bildern.
- Cookie `replens_session`: `HttpOnly`, `SameSite=Strict`, `Path=/`, `Secure` bei HTTPS. Gültig 30 Tage, verlängert bei Nutzung.
- Passwort mindestens 10 Zeichen. Höchstens 5 fehlgeschlagene Anmeldungen pro Minute und IP-Adresse.
- Umgebungsvariablen: `REPLENS_PORT` (4318), `REPLENS_HOST` (`0.0.0.0`), `REPLENS_DATA` (`/data` im Container, `./data` lokal), `REPLENS_TLS` (`off` | `self-signed` | `file`), `REPLENS_TLS_HOSTS`, `REPLENS_TLS_CERT`, `REPLENS_TLS_KEY`, `REPLENS_TRUST_PROXY`, `REPLENS_PUBLIC_URL`, `REPLENS_SETUP_CODE`, `REPLENS_SECRET_KEY`, `REPLENS_OPENGYM_ALLOW_HTTP`, `TZ`.
- Sicherheits-Header wie heute in `server.js` (CSP ohne `unsafe-eval`, `script-src 'self' 'wasm-unsafe-eval'`, `nosniff`, `Referrer-Policy: no-referrer`, `Permissions-Policy: microphone=(), camera=(self), display-capture=()`, `frame-ancestors 'none'`).
- Die bestehenden Tests dürfen nur in Importpfaden und in den Teilen geändert werden, die ein Task ausdrücklich nennt.

## Review Focus

1. **Sitzung läuft mitten im Training ab oder der Server startet neu.** Erwartung: Erfasste Sätze bleiben im Tab, die Oberfläche fragt das Passwort ab, danach funktioniert „An openGym senden“. Test: Task 9.
2. **Reverse Proxy ohne `REPLENS_TRUST_PROXY`.** Der Browser schickt `Origin: https://…`, der Server sieht `http`. Erwartung: 403 mit einer einmaligen Log-Warnung, die `REPLENS_TRUST_PROXY` nennt. Mit passendem `REPLENS_PUBLIC_URL` geht es. Test: Task 3.
3. **Volume ohne passenden Schlüssel wiederhergestellt.** Erwartung: Die API antwortet 409 mit `{ error: 'secret-unreadable' }`, die Einstellungen verlangen eine neue Eingabe. Nichts stürzt ab. Test: Task 2 (Vault) und Task 4 (Route).
4. **Kamera-Stream bricht ab (FFmpeg endet).** Erwartung: Der Platz unter der Grenze von 2 Streams wird frei, ein neuer Stream wird nicht mit 429 abgelehnt. Test: Task 6.
5. **Datenverzeichnis nicht beschreibbar** (Volume gehört root). Erwartung: Der Start bricht mit einer Meldung ab, die den Pfad und `REPLENS_DATA` nennt. Test: Task 2.

---

## Zielstruktur

```
server/
  index.js        Einstieg: Konfiguration laden, App bauen, lauschen
  app.js          buildApp(): Fastify, Header, Static, Routen
  config.js       loadConfig(env)
  db.js           openDatabase(file), Migrationen
  vault.js        loadSecretKey(), createVault()
  auth.js         Passwort, Sitzungen, Einrichtungscode, Origin-Prüfung, Routen
  cli.js          reset-password
  tls.js          ensureSelfSigned()
  opengym.js      (verschoben aus ./opengym.js) + Basisadress-Prüfung, Routen
  workout.js      (verschoben aus ./workout.js) + Zeitzone
  rtsp.js         (verschoben aus ./rtsp.js)
  certificate.js  (verschoben aus ./certificate.js)
  cameras.js      Kamera-Routen und Stream
  preferences.js  Präferenz-Routen
shared/           exercises, motion, calibration, plans, setflow, planstate,
                  texts, camera, preferences, format
web/
  index.html, vite.config.js
  public/vendor/  (verschoben aus public/vendor)
  src/main.js, src/App.svelte
  src/lib/        api.js, router.js, stream.js, pose.js, scripted-pose.js,
                  drawing.js, preference-store.js, session.svelte.js
  src/screens/    Setup, Login, Settings (+ Bereiche)
  src/training/   Trainingsbildschirm-Komponenten
  src/styles/     style.css (übernommen)
test/             node:test für shared/ und server/
e2e/              Playwright, e2e/compare/ (einmaliger Vergleich)
Dockerfile, docker-compose.yml, .dockerignore, .github/workflows/image.yml, LICENSE
```

Nach Task 10 sind `public/`, `server.js`, `rtsp.js`, `opengym.js`, `workout.js` und `certificate.js` im Wurzelverzeichnis entfernt.

---

### Task 1: Logik nach `shared/` verschieben, Präferenzen mit austauschbarem Speicher

**Files:**
- Move (git mv): `public/{exercises,motion,calibration,plans,setflow,planstate,texts,camera,preferences}.js` → `shared/`
- Create: `shared/format.js`
- Modify: `shared/preferences.js`, `shared/texts.js` (Import), `public/app.js`, `public/review.js`, `public/reports.js`, `public/drawing.js`, `public/ui.js` (Importpfade), `server.js` (liefert `/shared/*` aus), `workout.js` (Importpfade)
- Test: alle `test/*.test.js` (Importpfade), `test/personal.test.js`

**Interfaces:**
- Produces: `shared/format.js` → `num(x: number): string`, `sec(x): string`, `deg(x): string`, identisch zu den heutigen Funktionen in `public/ui.js`. `public/ui.js` re-exportiert sie.
- Produces: `shared/preferences.js` → `setPreferenceStore(store: { get(key: string): any | null, set(key: string, value: any | null): boolean })`. Standard ist ein Speicher im Arbeitsspeicher (`Map`). `resolveRoutine`, `changeMapping`, `personalSettings`, `mappingPicker`, `serverScope` behalten ihre Signaturen. Schlüssel bleiben `'replens.1.' + JSON.stringify(parts)`. Exportiert zusätzlich `PREF_PREFIX = 'replens.1.'` und `LEGACY_PREFIX = 'satzwerk.1.'`.

- [ ] **Step 1: Dateien mit `git mv` verschieben, Importpfade in `public/`, `workout.js` und `test/` anpassen, `server.js` um eine Asset-Map für `shared/` unter `/shared/` ergänzen, `public/*.js` importieren `../shared/x.js`.** `shared/texts.js` importiert `num, sec, deg` aus `./format.js`.

- [ ] **Step 2: `npm test` ausführen.** Erwartet: 67 bestanden, 0 fehlgeschlagen.

- [ ] **Step 3: Failing test in `test/personal.test.js` schreiben, der den neuen Speicher nutzt.** Den bestehenden Test `'settings saved under the previous name move to the RepLens key'` ersetzen durch:

```js
test('preferences use the injected store', () => {
  const memory = new Map()
  setPreferenceStore({ get: (k) => memory.get(k) ?? null, set: (k, v) => (v == null ? memory.delete(k) : memory.set(k, v), true) })
  const item = { gymId: 'x1', timed: false }
  assert.equal(changeMapping('s', item, 'curl'), true)
  assert.equal(memory.get('replens.1.' + JSON.stringify(['mapping', 's', 'x1', false])), 'curl')
  changeMapping('s', item, null)
  assert.equal(memory.size, 0)
})
```

Den Test `'preferences isolate exercises, profiles, server and side'` auf `setPreferenceStore` mit einer `Map` umstellen statt `globalThis.localStorage`. Assertions bleiben gleich.

- [ ] **Step 4: Test ausführen, er schlägt fehl** (`setPreferenceStore` fehlt). Run: `node --test test/personal.test.js`

- [ ] **Step 5: `setPreferenceStore` implementieren.** `readSetting`/`saveSetting` nutzen nur noch den Speicher. Die Migration von `satzwerk.1.` und jeder Zugriff auf `localStorage` entfallen aus `shared/`. Die alte Oberfläche setzt in `public/app.js` vor dem ersten Zugriff einen Speicher über `localStorage`, damit sie bis Task 10 lauffähig bleibt.

- [ ] **Step 6: `npm test`.** Erwartet: alle bestanden.

- [ ] **Step 7: Alte App kurz prüfen:** `node server.js`, http://127.0.0.1:4318 öffnen, Übung wechseln, keine Konsolenfehler.

- [ ] **Step 8: Commit** `refactor: move shared logic to shared/ and inject preference store`

---

### Task 2: Konfiguration, Datenbank und Verschlüsselung

**Files:**
- Create: `server/config.js`, `server/db.js`, `server/vault.js`
- Modify: `package.json` (Abhängigkeiten `fastify`, `@fastify/static`, `@fastify/cookie`, `better-sqlite3`; `license`; `engines`), `.gitignore` (`data/`, `dist/`, `test-results/`, `playwright-report/`)
- Test: `test/config.test.js`, `test/db.test.js`, `test/vault.test.js`

**Interfaces:**
- Produces: `loadConfig(env = process.env): Config` mit
  `{ port: number, host: string, dataDir: string, tls: { mode: 'off'|'self-signed'|'file', hosts: string[], cert?: string, key?: string }, trustProxy: boolean, publicUrl: URL|null, setupCode: string|null, secretKey: string|null, opengymAllowHttp: boolean }`.
  Wirft `ConfigError` mit dem Namen der Variable bei ungültigen Werten (Port außerhalb 1–65535, unbekannter TLS-Modus, `file` ohne Pfade, `REPLENS_PUBLIC_URL` nicht `http(s)`). Booleans: `'true'`/`'1'` → true.
- Produces: `openDatabase(file: string): Database`. Legt das Verzeichnis an, setzt `journal_mode = WAL`, `foreign_keys = ON`, führt Migrationen aus (`PRAGMA user_version`). Wirft bei nicht beschreibbarem Verzeichnis einen Fehler mit Pfad und dem Text `REPLENS_DATA`.
- Produces: Schema der Migration 1:
  - `account(id INTEGER PRIMARY KEY CHECK (id = 1), password_hash TEXT NOT NULL, changed_at INTEGER NOT NULL)`
  - `setup_code(id INTEGER PRIMARY KEY CHECK (id = 1), code_hash TEXT NOT NULL, created_at INTEGER NOT NULL)`
  - `sessions(token_hash TEXT PRIMARY KEY, created_at INTEGER NOT NULL, last_used INTEGER NOT NULL, expires_at INTEGER NOT NULL)`
  - `opengym(id INTEGER PRIMARY KEY CHECK (id = 1), base TEXT NOT NULL, token_sealed TEXT NOT NULL, scope TEXT NOT NULL)`
  - `cameras(id TEXT PRIMARY KEY, name TEXT NOT NULL, link_sealed TEXT NOT NULL, fingerprint TEXT, pem TEXT, frame TEXT NOT NULL DEFAULT 'original', position INTEGER NOT NULL)`
  - `preferences(key TEXT PRIMARY KEY, value TEXT NOT NULL)`
- Produces: `loadSecretKey({ env: string|null, dataDir: string }): Buffer` (32 Byte; aus Base64 oder `<dataDir>/secret.key` mit `0o600`, neu erzeugt falls fehlend). `createVault(key: Buffer): { seal(plain: string): string, open(sealed: string): string }`. Format `v1.<nonce b64url>.<ciphertext+tag b64url>`. `open` wirft `VaultError` (exportiert) bei falschem Schlüssel oder Format.

- [ ] **Step 1: Failing tests schreiben.**
  - `test/config.test.js`: Standardwerte (`port 4318`, `host '0.0.0.0'`, `tls.mode 'off'`, `trustProxy false`, `opengymAllowHttp false`). `REPLENS_TLS_HOSTS='a.lan, 10.0.0.2'` → `['a.lan','10.0.0.2']`. `REPLENS_PORT='0'` wirft mit `/REPLENS_PORT/`. `REPLENS_TLS='file'` ohne Pfade wirft mit `/REPLENS_TLS_CERT/`.
  - `test/db.test.js`: frische DB in `mkdtemp` hat alle sechs Tabellen und `user_version 1`. Zweites Öffnen migriert nicht erneut. Ein Verzeichnis mit `chmod 0o500` → `assert.throws(..., /REPLENS_DATA/)` (unter root überspringen: `process.getuid?.() === 0`).
  - `test/vault.test.js`: `open(seal('ogt_abc'))` ergibt `'ogt_abc'`. Zweimal `seal` liefert verschiedene Werte. `seal` enthält den Klartext nicht. Fremder Schlüssel → `assert.throws(() => other.open(s), VaultError)`. `loadSecretKey` legt eine Datei mit Modus `0o600` an und liefert beim zweiten Aufruf denselben Schlüssel. Ein Umgebungsschlüssel mit falscher Länge wirft mit `/REPLENS_SECRET_KEY/`.

- [ ] **Step 2: Tests ausführen, sie schlagen fehl.** Run: `node --test test/config.test.js test/db.test.js test/vault.test.js`

- [ ] **Step 3: `npm install` der vier Laufzeitabhängigkeiten, dann die drei Module implementieren.** Vault: `crypto.createCipheriv('aes-256-gcm', key, nonce12)`.

- [ ] **Step 4: Tests ausführen.** Erwartet: PASS. Danach `npm test` komplett grün.

- [ ] **Step 5: Commit** `feat(server): config, sqlite database and secret vault`

---

### Task 3: Fastify-App, Anmeldung und Schutz

**Files:**
- Create: `server/app.js`, `server/auth.js`, `server/index.js`, `server/cli.js`
- Modify: `package.json` (`"start": "node server/index.js"`, `"test": "node --test"`)
- Test: `test/auth.test.js`, `test/app.test.js`

**Interfaces:**
- Consumes: `loadConfig`, `openDatabase`, `createVault` aus Task 2.
- Produces: `buildApp({ config, db, vault, clock = Date.now, log = true, webRoot = 'dist/web', deps = {} }): Promise<FastifyInstance>`. `deps` darf `request` (fetch), `resolve` (dns lookup), `openCamera`, `inspect` enthalten; spätere Tasks registrieren ihre Routen in `buildApp`.
- Produces in `server/auth.js`:
  - `hashPassword(password: string): Promise<string>` → `scrypt$16384$8$1$<salt b64>$<hash b64>` (64 Byte Schlüssel).
  - `verifyPassword(password: string, stored: string): Promise<boolean>`, mit `timingSafeEqual`.
  - `prepareSetupCode(db, config, log): string|null`: Ohne Account und ohne `REPLENS_SETUP_CODE` wird ein Code `XXXX-XXXX` erzeugt (Großbuchstaben und Ziffern ohne 0/O/1/I), sein SHA-256-Hash in `setup_code` geschrieben und genau eine Log-Zeile `Einrichtungscode: XXXX-XXXX` ausgegeben.
  - `resetPassword(db): string`: löscht `account` und `sessions` und liefert einen neuen Code.
  - Fastify-Plugin `authRoutes` und Hook `requireSession` (`request.session = { tokenHash }`).
- Produces Routen: `GET /api/health` → `{ ok: true }`; `GET /api/session` → `{ setup: boolean, authenticated: boolean }`; `POST /api/setup { code, password }`; `POST /api/login { password }`; `POST /api/logout`; `POST /api/password { current, next }`. Fehler-Antworten: `{ error: '<code>' }` mit den Codes `invalid-code`, `weak-password`, `wrong-password`, `too-many-attempts`, `origin`, `unauthenticated`.

- [ ] **Step 1: Failing tests schreiben** (alle mit `app.inject`, DB in `mkdtemp`, `clock` steuerbar):
  - `setup requires the setup code and creates a session`: `GET /api/session` → `{ setup: true, authenticated: false }`. `POST /api/setup` mit falschem Code → 403 `invalid-code`. Mit richtigem Code und Passwort `'kurz'` → 400 `weak-password`. Mit 10 Zeichen → 200, `set-cookie` enthält `replens_session=`, `HttpOnly`, `SameSite=Strict`. Ein zweites Setup → 409.
  - `env setup code works and nothing secret is stored in clear`: `REPLENS_SETUP_CODE='ABCD-2345'` funktioniert. Danach enthält kein Feld in `account`, `sessions` und `setup_code` das Passwort, den Code oder das Cookie-Token.
  - `login rate limit`: Fünf falsche Passwörter → 401 `wrong-password`, das sechste → 429 `too-many-attempts`. Nach `clock += 60_000` geht es wieder.
  - `sessions expire after 30 days unless used`: Ein Cookie gilt bei `clock + 29 Tage`. Nutzung verlängert. Ohne Nutzung bei `+31 Tage` → 401.
  - `password change ends other sessions`: Zwei Logins A und B. A ändert das Passwort → A gilt weiter, B → 401.
  - `state-changing requests need matching origin and json`: `POST /api/logout` mit `Origin: https://evil.example` → 403 `origin`. Ohne `Content-Type: application/json` → 415. `GET /api/opengym` ohne Cookie → 401 (Route kommt in Task 4; hier mit einer Test-Route hinter `requireSession` prüfen).
  - **Review Focus 2** `proxy without trust gives a clear warning`: `trustProxy: false`, Request mit `host: replens.lan`, `x-forwarded-proto: https`, `origin: https://replens.lan` → 403. Das Log enthält genau einmal `REPLENS_TRUST_PROXY`. Mit `trustProxy: true` → 200. Mit `publicUrl: https://replens.lan` und `trustProxy: false` → 200.
  - `static assets and headers`: `GET /` liefert `text/html` und alle Sicherheits-Header aus den Global Constraints. `GET /vendor/vision.wasm` liefert `application/wasm` ohne Anmeldung (Testverzeichnis mit Platzhalterdateien über die `buildApp`-Option `webRoot`). `GET /server/app.js` → 404. Unbekannte Pfade unter `/api` → 404 JSON. Andere unbekannte Pfade → `index.html` (SPA).
  - `cli reset-password`: `resetPassword(db)` liefert einen Code, `GET /api/session` → `setup: true`, alte Cookies → 401.

- [ ] **Step 2: Tests ausführen, sie schlagen fehl.** Run: `node --test test/auth.test.js test/app.test.js`

- [ ] **Step 3: Implementieren.**
  - Origin-Prüfung für `POST`/`PUT`/`PATCH`/`DELETE`: Erwartet ist `publicUrl.origin`, falls gesetzt, sonst `<proto>://<host>`. `proto` kommt nur bei `trustProxy` aus `x-forwarded-proto`.
  - Fastify mit `trustProxy: config.trustProxy`. Statische Dateien aus `webRoot`.
  - Sitzungs-Token: 32 zufällige Bytes, Base64url. Gespeichert wird SHA-256. `last_used`/`expires_at` höchstens einmal pro Minute schreiben.
  - Anmeldegrenze im Arbeitsspeicher pro `request.ip`.
  - `server/index.js` lädt die Konfiguration, öffnet `<dataDir>/replens.db`, lädt den Schlüssel, ruft `prepareSetupCode`, startet HTTP. HTTPS kommt in Task 11.
  - `server/cli.js reset-password` öffnet dieselbe DB und gibt `Neuer Einrichtungscode: XXXX-XXXX` aus.

- [ ] **Step 4: Tests ausführen.** Erwartet: PASS. `npm test` komplett grün. Die alten `test/server.test.js` und `test/rtsp.test.js` laufen weiter gegen das alte `server.js`, bis Task 10 sie entfernt bzw. Task 6 sie überträgt.

- [ ] **Step 5: Commit** `feat(server): fastify app with setup code, login and origin protection`

---

### Task 4: openGym-Zugang speichern und Basisadresse prüfen

**Files:**
- Move: `opengym.js` → `server/opengym.js`, `workout.js` → `server/workout.js`
- Modify: `server/opengym.js`, `server/app.js`
- Test: `test/opengym.test.js`, `test/save.test.js` (Importpfade, Basisadress-Prüfung async), neu `test/opengym-routes.test.js`

**Interfaces:**
- Consumes: `buildApp`, `requireSession`, Vault.
- Produces: `checkOpenGymBase(base: string, { allowHttp: boolean, resolve }): Promise<URL>`. Wirft `fail(400)`.
  - `https:` immer erlaubt.
  - `http:` zu `localhost`, `127.0.0.1`, `[::1]` erlaubt.
  - Mit `allowHttp` zusätzlich private IPv4-Literale (10/8, 172.16/12, 192.168/16) und Hostnamen ohne Punkt, wenn `resolve(host, { family: 4 })` eine private Adresse liefert. Die Auflösung läuft vor jeder Anfrage.
  - Benutzername, Passwort, Query und Fragment bleiben verboten.
- Produces: `getPlans(input, request, options)` und `saveWorkout(input, request, options)` wie heute, mit `options = { allowHttp, resolve }`.
- Produces Routen (alle hinter `requireSession`):
  - `GET /api/opengym` → `{ configured: false }` oder `{ configured: true, base, scope, insecure: boolean }`.
  - `PUT /api/opengym { base, token }` prüft das Format und die Erreichbarkeit mit `GET /api/token/me` und speichert. `scope` ist der Hash wie in `shared/preferences.js` `serverScope`.
  - `DELETE /api/opengym`.
  - `POST /api/opengym/test` → `{ ok: true, scopes }`.
  - `GET /api/opengym/plans` → Ergebnis von `getPlans` plus `scope`.
  - `POST /api/opengym/workout { session }`.
  - Fehlercodes von openGym wie heute (400, 401, 403, 404, 409, 413, 429, sonst 502). Kein Zugang → 409 `{ error: 'not-configured' }`. `VaultError` → 409 `{ error: 'secret-unreadable' }`.

- [ ] **Step 1: Failing tests schreiben.**
  - In `test/opengym.test.js` die bestehenden Fälle für unsichere Transporte übernehmen (jetzt `await assert.rejects`). Neu `http only with the switch and only to the home network`:
    - ohne Schalter `http://192.168.1.5:8080` → abgelehnt;
    - mit Schalter angenommen: `http://192.168.1.5:8080`, `http://opengym:8080` (resolve → `172.18.0.4`);
    - mit Schalter abgelehnt: `http://8.8.8.8`, `http://gym.example.com`, `http://opengym` (resolve → `93.184.216.34`);
    - `https://gym.example.com` bleibt ohne Schalter erlaubt.
  - `test/opengym-routes.test.js` mit einem Mock-`request`:
    - `PUT` speichert. Die DB-Zeile enthält das Token nicht im Klartext. `GET` liefert kein Token.
    - `GET /api/opengym/plans` schickt `Authorization: Bearer <gespeichertes Token>`.
    - Ohne Zugang → 409 `not-configured`.
    - **Review Focus 3:** App mit einem anderen Vault neu bauen → `GET /api/opengym/plans` → 409 `secret-unreadable`, der Prozess läuft weiter.
    - `insecure: true` bei einer `http:`-Basis.

- [ ] **Step 2: Tests ausführen, sie schlagen fehl.**

- [ ] **Step 3: Implementieren.** `client()` wird async und ruft `checkOpenGymBase`. `openGymRequest` entfällt. Das alte `server.js` verliert `/api/opengym` und `/api/workout`. Die alte App ist ab hier ohne openGym, das ist akzeptiert (Referenz für den Vergleich ist `a50b5ed`).

- [ ] **Step 4: Tests ausführen.** Erwartet: PASS, `npm test` grün.

- [ ] **Step 5: Commit** `feat(server): stored opengym access with optional home-network http`

---

### Task 5: Zeitzone des Browsers für Trainings

**Files:**
- Modify: `server/workout.js` (nur `buildWorkout`)
- Test: `test/save.test.js`

**Interfaces:**
- Produces: `buildWorkout(session, routines)` liest `session.tz`. Gültig ist sie, wenn `Intl.supportedValuesOf('timeZone')` sie enthält. Dann gilt `tz = session.tz`, und `d` wird mit `Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' })` aus `start` berechnet. Sonst gilt das Verhalten von heute (Serverzeit).

- [ ] **Step 1: Failing test** `workout date follows the browser time zone`: Sitzung mit `start = Date.UTC(2026, 11, 17, 23, 30)`, `tz: 'Europe/Berlin'` → `d === '2026-12-18'`, `tz === 'Europe/Berlin'`. Mit `tz: 'America/New_York'` → `d === '2026-12-17'`. Mit `tz: 'Mars/Base'` → `tz === Intl.DateTimeFormat().resolvedOptions().timeZone`.

- [ ] **Step 2: Test schlägt fehl.** Run: `node --test test/save.test.js`

- [ ] **Step 3: Implementieren.**

- [ ] **Step 4: `npm test` grün.**

- [ ] **Step 5: Commit** `fix(server): date workouts in the browser's time zone`

---

### Task 6: Kameras speichern, Zertifikat bestätigen, Stream

**Files:**
- Move: `rtsp.js` → `server/rtsp.js`, `certificate.js` → `server/certificate.js`
- Create: `server/cameras.js`
- Modify: `server/rtsp.js` (Handler-Teil wird zu einer wiederverwendbaren Funktion), `server/app.js`
- Test: `test/rtsp.test.js` (Teile für `cameraUrl`, `decode` und das Zertifikat bleiben; die Teile für `/api/rtsp` wandern nach `test/cameras.test.js`)

**Interfaces:**
- Consumes: `cameraUrl(raw, resolve)`, `decode(url, cert)`, `inspectCertificate(url, hostname)` unverändert.
- Produces: `streamCamera({ link, trust, open, inspect, limiter, reply }): Promise<void>`. Die Daten von `child.stdout` laufen über genau einen `data`-Handler, der sie an die Antwort weitergibt. An diese Stelle hängt Projekt 2 die Aufnahme an; jetzt wird nichts aufgenommen. Das ist die heutige Logik aus `rtspHandler` ab der URL-Prüfung (Grenzen, Zeitlimits, Statuscodes 400/409/429/502/503/504/525), mit `trust = { fingerprint } | null` statt `input.fingerprint`. `limiter = { active: number }` wird von der App geteilt und lässt höchstens 2 Streams zu.
- Produces Routen (hinter `requireSession`):
  - `GET /api/cameras` → `[{ id, name, secure: boolean, trusted: boolean, frame, position }]`.
  - `POST /api/cameras { name, link, frame? }` prüft mit `cameraUrl` → 201 `{ id }`. Ungültig → 400 `{ error: 'invalid-link' }` ohne den Link.
  - `PATCH /api/cameras/:id { name?, link?, frame?, position? }`. Ein geänderter Link löscht die Zertifikatsbestätigung.
  - `DELETE /api/cameras/:id`.
  - `GET /api/cameras/:id/link` → `{ link }`.
  - `POST /api/cameras/:id/trust { fingerprint }` prüft das Zertifikat erneut. Stimmt der Fingerabdruck, werden `fingerprint` und `pem` gespeichert, sonst 409 mit `X-Certificate-SHA256`.
  - `DELETE /api/cameras/:id/trust`.
  - `POST /api/cameras/:id/stream` liefert MJPEG als `application/octet-stream`.
  - `frame` ∈ `'original' | 'portrait' | 'left' | 'right'` (Werte des heutigen Felds `#format`).

- [ ] **Step 1: Failing tests in `test/cameras.test.js`:**
  - `camera links are sealed and never listed`: `POST` speichert. Die DB-Spalte enthält weder `p%40ss` noch die Adresse. `GET /api/cameras` enthält keinen Link. `GET …/link` liefert ihn.
  - `invalid links are rejected without echo`: `rtsp://8.8.8.8/secret` → 400, der Antworttext enthält `secret` nicht.
  - `secure camera needs confirmed certificate`: Mit `inspect` → `{ name, fingerprint: 'AA', pem }` liefert der erste Stream 409 mit `X-Certificate-SHA256: AA`. `POST /trust { fingerprint: 'AA' }` → 200. Danach ruft der Stream `open` mit dem Zertifikat auf. Ändert `inspect` den Fingerabdruck auf `'BB'` → 409 mit `BB`. `/trust` mit `'AA'` bei aktuellem `'BB'` → 409.
  - **Review Focus 4** `ended streams free their slot`: Ein Fake-`open` liefert Kindprozesse mit `stdout` als `PassThrough`. Zwei Streams öffnen, beide Kinder mit `close` beenden, ein dritter Stream wird geöffnet (nicht 429). Drei gleichzeitig → der dritte bekommt 429.
  - Die heutigen Zeitlimits mit Fake-Timern: ohne Daten → 504.

- [ ] **Step 2: Tests schlagen fehl.**

- [ ] **Step 3: Implementieren.** `rtspHandler` entfällt. Das alte `server.js` bleibt ohne `/api/rtsp`, die alte App ist ab hier ohne IP-Kamera. Das ist akzeptiert, Referenz für den Vergleich ist der Stand `a50b5ed`.

- [ ] **Step 4: `npm test` grün.**

- [ ] **Step 5: Commit** `feat(server): stored cameras with certificate trust and stream route`

---

### Task 7: Präferenzen auf dem Server

**Files:**
- Create: `server/preferences.js`
- Modify: `server/app.js`
- Test: `test/preferences-routes.test.js`

**Interfaces:**
- Consumes: `PREF_PREFIX`, `LEGACY_PREFIX` aus `shared/preferences.js`.
- Produces Routen (hinter `requireSession`):
  - `GET /api/preferences` → `{ [key]: value }`.
  - `PUT /api/preferences/:key { value }`.
  - `DELETE /api/preferences/:key`.
  - `POST /api/preferences/import { entries: { [key]: value } }` → `{ imported: number }`.
  - Schlüssel müssen mit `PREF_PREFIX` beginnen und dürfen höchstens 512 Zeichen lang sein. Beim Import werden Schlüssel mit `LEGACY_PREFIX` auf `PREF_PREFIX` umgeschrieben. Andere Schlüssel werden ignoriert. Ein Wert darf als JSON höchstens 16 KiB groß sein, ein Import höchstens 500 Einträge haben. Bestehende Server-Werte gewinnen.

- [ ] **Step 1: Failing tests:** Speichern und Lesen. Ein fremder Präfix → 400. Ein Wert über 16 KiB → 413. Beim Import gewinnt ein bestehender Wert, `satzwerk.1.…` landet als `replens.1.…`, `other.key` wird ignoriert, und `imported` zählt nur die neu übernommenen Einträge.

- [ ] **Step 2: Tests schlagen fehl.** **Step 3: Implementieren.** **Step 4: `npm test` grün.**

- [ ] **Step 5: Commit** `feat(server): server-side preferences with one-time import`

---

### Task 8: Svelte-Grundgerüst, Einrichten, Anmelden, Einstellungen

**Files:**
- Create: `web/index.html`, `web/vite.config.js`, `web/src/main.js`, `web/src/App.svelte`, `web/src/lib/api.js`, `web/src/lib/router.js`, `web/src/lib/session.svelte.js`, `web/src/screens/Setup.svelte`, `Login.svelte`, `Settings.svelte`, `settings/OpenGymSettings.svelte`, `settings/CameraSettings.svelte`, `settings/AccountSettings.svelte`, `web/src/components/InsecureBanner.svelte`, `e2e/mock-opengym.js`
- Move: `public/vendor/` → `web/public/vendor/`, `public/style.css` → `web/src/styles/style.css`
- Modify: `package.json` (Skripte `"dev": "vite --config web/vite.config.js"`, `"build": "vite build --config web/vite.config.js"`, `"build:e2e": "vite build --config web/vite.config.js --mode e2e"`, `"e2e": "playwright test"`), `server/app.js` (Standard-`webRoot` = `dist/web`), `.gitignore`
- Test: `e2e/playwright.config.js`, `e2e/settings.spec.js`

**Interfaces:**
- Consumes: alle Routen aus Task 3, 4, 6, 7.
- Produces: `api(method: string, path: string, body?: any): Promise<any>`. Sendet `Content-Type: application/json` und `credentials: 'same-origin'`. Wirft `ApiError { status, error, headers }`. Bei 401 setzt es `session.authenticated = false`.
- Produces: `session` (Svelte-`$state`-Objekt) `{ ready, setup, authenticated }` und `refreshSession(): Promise<void>`.
- Produces: `route` (`$state`) aus dem Hash: `'training' | 'settings' | 'login' | 'setup'` (`#/`, `#/einstellungen`, `#/anmelden`, `#/einrichten`). Ohne Anmeldung leitet die App auf Login bzw. Setup um.
- Produces: `vite.config.js` mit `root: 'web'`, `build.outDir: '../dist/web'`, Svelte-Plugin, Dev-Proxy `/api` → `http://127.0.0.1:4318`.

- [ ] **Step 1: Abhängigkeiten installieren** (`svelte`, `vite`, `@sveltejs/vite-plugin-svelte`, `@playwright/test`; `npx playwright install chromium`). Playwright-Konfiguration: `webServer` baut mit `npm run build:e2e` und startet `node server/index.js` mit `REPLENS_DATA` in einem Temp-Verzeichnis, `REPLENS_SETUP_CODE=TEST-2345`, `REPLENS_HOST=127.0.0.1`, Port 4399. Chromium mit `--use-fake-device-for-media-stream --use-fake-ui-for-media-stream`.

- [ ] **Step 2: Failing Playwright-Test `e2e/settings.spec.js` schreiben:**
  - `first start asks for the setup code`: `/` zeigt „Einrichten“. Ein falscher Code zeigt einen Fehler. `TEST-2345` plus ein Passwort mit 10 Zeichen führt zum Trainingsbildschirm (vorläufig darf das ein Platzhalter mit der Überschrift „Training“ sein).
  - `login, logout and wrong password`.
  - `opengym settings never show the token`: Adresse und Token eines Mock-openGym-Servers eintragen (Playwright startet ihn in `e2e/mock-opengym.js` auf `127.0.0.1`, akzeptiert `ogt_` + 43 Zeichen). Ein Seiten-Reload zeigt die Adresse, aber kein Token im DOM. „Verbindung testen“ zeigt Erfolg. Bei einer `http:`-Adresse erscheint der Hinweis auf das unverschlüsselte Token.
  - `cameras can be added, renamed and removed`: Ungültiger Link → Fehlermeldung. „Anzeigen“ zeigt den Link erst nach Klick. „Zertifikat zurücksetzen“ ruft `DELETE /api/cameras/:id/trust` (Request mit `page.waitForRequest` prüfen).
  - `password change keeps this session`: Passwort ändern mit falschem aktuellem Passwort → Fehler. Mit richtigem → Erfolg, man bleibt angemeldet. Abmelden und mit dem neuen Passwort anmelden.
  - `account page links the source code`: Der Link „Quellcode“ zeigt auf `https://github.com/maginator/RepLens`, die Version aus `package.json` ist sichtbar.

- [ ] **Step 3: Test schlägt fehl.** Run: `npm run e2e -- settings.spec.js`

- [ ] **Step 4: Implementieren.**
  - Die Version kommt über Vite `define` als `__REPLENS_VERSION__`.
  - `InsecureBanner` zeigt den Text „Diese Verbindung ist nicht verschlüsselt. Die Webcam funktioniert so nicht, und die Anmeldung ist ungeschützt.“, wenn `location.protocol === 'http:'` und der Host weder `localhost` noch `127.0.0.1` ist.
  - Aussehen mit den Variablen und Klassen aus `style.css`.

- [ ] **Step 5: Tests grün** (`npm run e2e -- settings.spec.js` und `npm test`).

- [ ] **Step 6: Commit** `feat(web): svelte shell with setup, login and settings`

---

### Task 9: Trainingsbildschirm in Svelte

Portiert den Trainingsbildschirm aus `public/index.html`, `public/app.js`, `public/reports.js`, `public/drawing.js` und den Plan- und Kalibrierteilen. Abschluss und Senden folgen in Task 10. Verhaltensreferenz ist der Stand `a50b5ed`, bei Fragen zur alten Logik zählt der Code dort.

**Files:**
- Create: `web/src/training/TrainingView.svelte` (Layout, besitzt `SetFlow` und `PlanState`, Animationsschleife), `CameraPanel.svelte` (Video/Canvas, Overlay, Bildformat, Fokusmodus), `CameraDialog.svelte` (gespeicherte Kameras wählen, „Stream verbinden“, Zertifikat bestätigen, „Verwalten“), `GymDialog.svelte` (ohne Adresse/Token: „Routinen abrufen“, Routinenwahl, „Plan übernehmen“, Hinweis auf Einstellungen), `PlanPanel.svelte` (Routine-Tabelle, Zuordnungswahl), `SetPanel.svelte` (Zähler, Gewicht, Start/Ende, Pausenuhr, Kurve), `ReportPanel.svelte`, `PersonalDialog.svelte` (Kalibrierung)
- Create: `web/src/lib/stream.js` (aus `public/rtsp.js`: `jpegFrames` unverändert, `readCamera(cameraId, signal, onFrame)` ruft `POST /api/cameras/:id/stream`), `web/src/lib/pose.js`, `web/src/lib/scripted-pose.js`, `web/src/lib/drawing.js` (verschoben), `web/src/lib/preference-store.js`
- Test: `test/stream.test.js` (der Test `'FFmpeg frames survive arbitrary HTTP chunk boundaries'`, umgezogen), `e2e/training.spec.js`

**Interfaces:**
- Consumes: `SetFlow`, `exerciseFor`, `pickSide`, `PlanState`, die Texte aus `shared/texts.js`, `planFromRoutine`, `scheduled`, `frameGeometry`, `requestPortrait`, `Counter`, `Lesson`, `HoldClock` (alles aus `shared/`). `api()`, `route` aus Task 8.
- Produces: `loadPose(): Promise<{ detectForVideo(source, t): { landmarks: Landmark[][] } }>`. Im Modus `e2e` (`import.meta.env.MODE === 'e2e'`) liefert es `scriptedPose()`. Das erzeugt für die gewählte Übung Gelenkpunkte einer gleichmäßigen Wiederholung mit 2,5 s pro Zyklus, Sichtbarkeit 0,99, linke Seite. Die Zielwinkel kommen aus `exercises[id].start` und `.end`, ±8° darüber hinaus.
- Produces: `serverPreferenceStore(initial: Record<string, any>): { get, set }`. `set` aktualisiert den Cache sofort und schickt `PUT`/`DELETE` im Hintergrund. Schlägt das fehl, zeigt die Oberfläche „Browserspeicher nicht verfügbar. Zuordnung gilt nur für diesen Tab.“ wie heute. `importLegacyPreferences(storage = localStorage): Promise<number>` liest alle Schlüssel mit `replens.1.` und `satzwerk.1.`, ruft `/api/preferences/import` und entfernt sie danach lokal.
- Produces: `TrainingView` hält erfasste Sätze in einem `$state`-Array `sets`, das Task 10 übernimmt (Props `sets`, `onReviewOpen`).
- **Element-IDs:** Alle Elemente mit einer `id` in `public/index.html` behalten diese ID, solange es das Element noch gibt (`exercise`, `title`, `guide`, `first`, `second`, `pathlabel`, `routine`, `restClock`, `countdown`, …). Der Vergleich in Task 10 baut darauf auf.

- [ ] **Step 1: Failing Playwright-Test `e2e/training.spec.js`** (nach Setup und Login aus einem Fixture):
  - `all 20 exercises show their texts`: Für jede Option in `#exercise` ist `#title` nicht leer, `#guide` nicht leer, und `#first`/`#second` entsprechen `exercises[id].first`/`.second`.
  - `a scripted webcam set counts repetitions`: Kamera „Webcam“ verbinden (Fake-Gerät), Übung `curl`, „Satz starten“, nach dem Countdown 8 s warten, Satz mit der Leertaste beenden. Der Zähler zeigt mindestens 2, die Pausenuhr läuft, der Satzbericht nennt „Wdh.“.
  - `focus mode and escape`.
  - `mapping and calibration persist on the server`: Zuordnung in einer importierten Mock-Routine ändern, neu laden, sie ist noch da. `GET /api/preferences` enthält den Schlüssel.
  - `legacy browser preferences are imported once`: Vor dem Laden `localStorage['satzwerk.1.…']` setzen. Nach der Anmeldung ist der Eintrag lokal entfernt und auf dem Server vorhanden.

- [ ] **Step 2: `test/stream.test.js` umziehen** (Import aus `../web/src/lib/stream.js`). Run: `node --test test/stream.test.js` → PASS.

- [ ] **Step 3: Playwright-Test ausführen, er schlägt fehl.**

- [ ] **Step 4: Komponenten implementieren.**
  - Die Logik aus `public/app.js` wird auf die Komponenten verteilt: `setup`, `ui`, `track`, `loop`, `finish`, `calibrate`, `openPersonal`, `applyPersonal`, Plan- und Kamerafunktionen. Die DOM-Manipulation wird zu Svelte-Markup und Zustand.
  - Die Animationsschleife bleibt `requestAnimationFrame` in `TrainingView`.
  - Die Leertaste beendet den Satz unter denselben Bedingungen wie heute.
  - Eine Änderung des Bildformats bei einer IP-Kamera wird mit `PATCH /api/cameras/:id { frame }` gespeichert und beim nächsten Verbinden übernommen.

- [ ] **Step 5: Tests grün** (`npm run e2e -- training.spec.js`, `npm test`).

- [ ] **Step 6: Commit** `feat(web): training screen in svelte`

---

### Task 10: Abschluss, Senden, Vergleich mit der alten Oberfläche, Altlasten entfernen

**Files:**
- Create: `web/src/training/ReviewDialog.svelte` (aus `public/review.js` und dem Dialog `#review`), `e2e/review.spec.js`, `e2e/compare/compare.mjs`, `e2e/compare/README.md`
- Delete: `public/` (Rest), `server.js`, `test/server.test.js`, `test/live.test.js`, `test/video.test.js` (Assertions, die nicht `index.html` lesen, nach `test/camera.test.js` übernehmen)
- Modify: `Start.command` (`npm run build`, falls `dist/web` fehlt, dann `REPLENS_HOST=127.0.0.1 REPLENS_DATA=./data node server/index.js`, Browser öffnen), `package.json` (Skript `prestart` entfällt; `start` bleibt `node server/index.js`)

**Interfaces:**
- Consumes: `sets` aus `TrainingView`, `POST /api/opengym/workout`, `csvRows`/`csvText` aus `shared/texts.js`.
- Produces: Die Nutzlast an `/api/opengym/workout` ist `{ session }`. `session` sieht aus wie heute in `public/review.js` `payload()`, plus `tz: Intl.DateTimeFormat().resolvedOptions().timeZone`. Die Trainings-ID `replens-<uuid>` bleibt im Tab stabil.

- [ ] **Step 1: Failing Playwright-Test `e2e/review.spec.js`:**
  - `review edits, csv and send to mock opengym`: Zwei geskriptete Sätze, eine Wiederholungszahl korrigieren, einen Satz abwählen, die CSV laden (Download-Ereignis, enthält beide Sätze). „An openGym senden“ → Der Mock erhält genau einen Workout-Eintrag mit dem korrigierten Wert und `tz`. Die Bestätigung erscheint.
  - `one-sided exercise pairs sides` mit `dbrow`, links und rechts.
  - **Review Focus 1** `expired session keeps sets`: Nach zwei Sätzen das Cookie löschen (`context.clearCookies()`), „An openGym senden“ → Die Anmeldung erscheint als Dialog über dem Training, die Sätze bleiben. Nach dem Login geht das Senden durch, der Mock hat einen Eintrag.

- [ ] **Step 2: Test schlägt fehl.** **Step 3: `ReviewDialog` implementieren.** Die Behandlung von 401 zeigt `Login.svelte` als Dialog, ohne die Route zu wechseln. **Step 4: Test grün.**

- [ ] **Step 5: Vergleichsskript `e2e/compare/compare.mjs` schreiben und einmal ausführen.**
  - Referenz: `git worktree add ../replens-ref a50b5ed`, dort `node server.js` auf Port 4319.
  - Neu: gebaute App auf 4318 mit angemeldeter Sitzung und geskripteter Pose.
  - Das Skript durchläuft in beiden: alle 20 Übungen × Seitenwahl `auto`/`0`/`1`, den Dialog zur persönlichen Kalibrierung, die Planansicht, den openGym-Dialog mit Mock-Routine, einen ganzen Satz, den Abschluss mit zwei Sätzen und die CSV.
  - Es vergleicht für jedes Element mit `id` Text, `value`, Sichtbarkeit und `disabled` und gibt Abweichungen aus.
  - **Erlaubte Abweichungen:**
    - die Fehlermeldung 403 „Öffne RepLens direkt über die lokale Adresse …“,
    - Hinweise, dass Link oder Zertifikat nur „für diesen Tab“ oder „bis zum Neuladen“ gelten,
    - die entfallenen Felder für Adresse, Token und Kamera-Link in den beiden Kopfzeilen-Dialogen und deren Texte,
    - `#bootNotice`.
  - Jede andere Abweichung wird behoben.
  - Ergebnis und Datum kommen in `e2e/compare/README.md`. Das Skript läuft nicht in CI.

- [ ] **Step 6: Altlasten entfernen, `npm test` und `npm run e2e` grün.** `grep -rn "X-RepLens\|localhost.*Port\|/api/rtsp" server web shared` → keine Treffer.

- [ ] **Step 7: Commit** `feat(web): review and send in svelte, remove vanilla ui`

---

### Task 11: HTTPS-Modi, Docker, Veröffentlichung, Lizenz, Doku

**Files:**
- Create: `server/tls.js`, `Dockerfile`, `.dockerignore`, `docker-compose.yml`, `.github/workflows/image.yml`, `LICENSE` (vollständiger AGPL-3.0-Text von gnu.org)
- Modify: `server/index.js` (HTTPS), `README.md` (neu gegliedert)
- Test: `test/tls.test.js`

**Interfaces:**
- Produces: `ensureSelfSigned({ dir: string, hosts: string[], run = execFile }): Promise<{ cert: string, key: string }>`. Vorhandene `cert.pem`/`key.pem` werden wiederverwendet. Sonst ruft es `openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -days 825 -subj /CN=RepLens -addext subjectAltName=<DNS:… bzw. IP:…>` auf. Der Schlüssel bekommt Modus `0o600`.
- `server/index.js`: Bei `tls.mode === 'self-signed'` wird `ensureSelfSigned({ dir: <dataDir>/tls, hosts: tls.hosts.length ? tls.hosts : ['localhost'] })` genutzt, bei `file` die angegebenen Dateien. Beides geht als `https`-Option an Fastify.

- [ ] **Step 1: Failing test `test/tls.test.js`:** Ein Fake-`run` zeichnet Argumente auf und schreibt Dateien. `hosts ['replens.lan', '10.0.0.2']` → das `-addext`-Argument ist `subjectAltName=DNS:replens.lan,IP:10.0.0.2`. Beim zweiten Aufruf ruft es `run` nicht erneut auf. `key.pem` hat Modus `0o600`.

- [ ] **Step 2: Test schlägt fehl.** **Step 3: `server/tls.js` und HTTPS in `server/index.js` implementieren.** **Step 4: Test grün.**

- [ ] **Step 5: `Dockerfile` schreiben.**
  - Stufe `build`: `node:24-trixie`, `npm ci`, `npm run build`, `npm prune --omit=dev`.
  - Stufe `runtime`: `node:24-trixie-slim`, `apt-get install --no-install-recommends ffmpeg openssl ca-certificates`, Kopie von `node_modules`, `server/`, `shared/`, `dist/web/`, `package.json`, `LICENSE`.
  - Umgebung: `ENV REPLENS_DATA=/data NODE_ENV=production`, `VOLUME /data`, `EXPOSE 4318`, `USER node`, `HEALTHCHECK CMD node -e "fetch('http://127.0.0.1:4318/api/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"`.
  - Bei `REPLENS_TLS` ≠ `off` den Health-Check per `https` mit `NODE_TLS_REJECT_UNAUTHORIZED=0` nur im Check-Befehl ausführen.
  - Labels `org.opencontainers.image.source=https://github.com/maginator/RepLens`, `org.opencontainers.image.licenses=AGPL-3.0-only`.
  - `/data` gehört `node`.

- [ ] **Step 6: FFmpeg im Image prüfen:** `docker build -t replens:dev .` und `docker run --rm replens:dev ffmpeg -hide_banner -h protocol=tls` → Die Ausgabe enthält `verifyhost` und `ca_file`. `docker run --rm replens:dev ffmpeg -hide_banner -protocols` → enthält `rtsps` und `tls`. Fehlt etwas, eine neuere FFmpeg-Quelle wählen und das im Commit begründen.

- [ ] **Step 7: Container-Test von Hand, Ergebnis im Commit:**
  - Leeres Volume → `docker logs` zeigt `Einrichtungscode:`. Einrichten im Browser, Health-Check `healthy`.
  - `docker restart` → Anmeldung und gespeicherte Zugänge bleiben erhalten.
  - `docker exec <c> node server/cli.js reset-password` → neuer Code, alte Sitzung ungültig.
  - `REPLENS_TLS=self-signed` → HTTPS antwortet.
  - Eine RTSPS-Testkamera oder ein lokaler RTSP-Testserver (z. B. FFmpeg mit `-f rtsp` gegen einen MediaMTX-Testcontainer nur für den Test) liefert Bilder.

- [ ] **Step 8: `docker-compose.yml`:** ein Dienst `replens` mit `image: ghcr.io/maginator/replens:latest`, `build: .`, `ports: ["4318:4318"]`, `volumes: ["replens-data:/data"]`, `restart: unless-stopped`, `environment` mit `TZ: Europe/Berlin` und allen anderen Variablen auskommentiert samt Kurzbeschreibung.

- [ ] **Step 9: Workflow `.github/workflows/image.yml`:**
  - Auslöser: `push` von Tags `v*` und `workflow_dispatch`.
  - Job `test`: `npm ci`, `npm test`, `npx playwright install --with-deps chromium`, `npm run e2e`.
  - Job `image` (`needs: test`, `permissions: packages: write`): `docker/setup-qemu-action`, `docker/setup-buildx-action`, `docker/login-action` für `ghcr.io`, `docker/metadata-action` (Tags: Version und `latest`), `docker/build-push-action` mit `platforms: linux/amd64,linux/arm64`.

- [ ] **Step 10: README neu schreiben** mit den Abschnitten aus dem Design („Doku“):
  - Compose-Installation, Caddy-Beispiel (`reverse_proxy replens:4318`, Hinweis auf `REPLENS_TRUST_PROXY=true`), Hinweise zu Traefik und Nginx Proxy Manager,
  - Tabelle aller Umgebungsvariablen aus den Global Constraints,
  - erster Start und Passwort zurücksetzen,
  - Backup von Volume und Schlüssel, mit dem Hinweis zum Schlüssel im Volume,
  - Kameras (keine `.local`-Namen),
  - openGym-Token und `REPLENS_OPENGYM_ALLOW_HTTP`,
  - Datenschutz,
  - Entwicklung (`npm run dev`, `npm test`, `npm run e2e`),
  - Lizenz AGPL-3.0 und Fremdlizenzen (MediaPipe Apache 2.0, FFmpeg aus dem Debian-Paket).

- [ ] **Step 11: Abschluss-Prüfung:** `npm test`, `npm run e2e`, `docker build .` grün. `grep -rn "ogt_[A-Za-z0-9_-]\{43\}" --exclude-dir=node_modules .` findet nur Testwerte.

- [ ] **Step 12: Commit** `feat: docker image, https modes, publishing workflow, AGPL license and docs`
