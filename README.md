English | [Deutsch](README.de.md)

# RepLens

**Counts your reps from the camera, right in the browser, on your own server.**

[![License: AGPL-3.0](https://img.shields.io/badge/license-AGPL--3.0-blue)](LICENSE)
[![Container: ghcr.io/maginator/replens](https://img.shields.io/badge/container-ghcr.io%2Fmaginator%2Freplens-2496ED?logo=docker&logoColor=white)](https://github.com/maginator/RepLens/pkgs/container/replens)

![RepLens during a set: skeleton, repetition counter and joint angle curve](docs/screenshots/en/training.png)

## What RepLens does

- **Counts repetitions and holds from the camera.** RepLens follows your joints, counts each repetition, times holds such as a plank, and shows the joint angle, the phase of the movement and the tempo of the last repetition.
- **Analyses locally.** Pose detection runs in your browser. Video, images and joint data never leave your browser and your server. There is no telemetry and no external CDN.
- **Follows your plan.** Start with the built-in plan or load your routines from an [openGym](https://github.com/DuarteSantos8/openGym) server. After the workout, review the sets and send them back to openGym, or save them as CSV.
- **Works with webcams and IP cameras.** Besides the webcam, RepLens can read `rtsp://` and `rtsps://` streams from cameras on your network.
- **Belongs to you.** RepLens runs as one container on your own server, for one person: one password, no account with a third party.
- **Speaks your language.** The app is available in English and German and is [open to more languages](docs/TRANSLATING.md).

| Plan | Review | Settings |
| --- | --- | --- |
| ![Training plan with progress per exercise](docs/screenshots/en/plan.png) | ![Review of the recorded sets before sending](docs/screenshots/en/review.png) | ![Account settings with the language choice](docs/screenshots/en/settings.png) |

The screenshots are made with `npm run screenshots` from a scripted movement. They show the skeleton only, never a camera picture.

## Using RepLens

### Setting up a workout

Under "Settings → Account" you choose the language and can enter your body height. Under "Training → Live options" you choose the side of the body, the camera and the picture format. With a connected camera and a saved height you can calibrate the scale for measuring distances there. The question mark in the header opens the help for the current exercise.

The plan shows the progress per exercise and for the whole workout. Between sets you can open the plan and choose the next exercise. A connected camera stays active. The movement analysis pauses until you return to the training screen.

### Language

Before you sign in, RepLens uses your browser's language if it is available and English otherwise. After you sign in, the language saved under "Settings → Account → Language" applies on every device. Changing it takes effect at once, without reloading the page, and does not interrupt a set.

Texts that are stored or sent keep the language they were created in: set labels in a draft and the workout name sent to openGym stay as they are. Names of exercises that come from openGym are shown as they are in openGym.

### Continuing a workout

After each finished set and each valid correction, RepLens writes an encrypted draft to its SQLite database. Wait for "Draft saved" before reloading. If the connection fails, keep the tab open and choose "Save again". Repetitions still in progress cannot be restored after a crash.

- After signing in or reloading, you can pick a draft by date, time and number of sets. "Continue" restores the applied plan, the current exercise, side, weight, finished sets and the analysis. Reconnect the camera and recalibrate the scale if needed.
- Opening the settings ends a running set and disconnects the camera. Plan and results are kept.
- If two tabs open the same draft, an older state cannot overwrite newer changes. On a conflict, save the local sets as CSV and reload the page.
- Only "Send to openGym" transfers the selected sets. If the access has changed, check the new target address, confirm the access and send again. Saving a token again also needs a confirmation.
- After a successful send, the whole draft is deleted, including sets you deselected. Save all sets as CSV first if you need them. "Discard" deletes the chosen draft without sending it.

### What the camera detects

The exercise comes from the plan and the chosen profile. The camera measures angles and phases of the movement. The distance in centimetres is an estimate of the vertical travel of one body point, such as the wrist. More on the limits and the [ideas for the movement analysis](docs/FUTURE_FEATURES.md) (German).

## Install with Docker Compose

1. Put the file `docker-compose.yml` from this repository into an empty folder.
2. Run `docker compose up -d`.
3. Open `http://<server>:4318`.

The image is published to `ghcr.io/maginator/replens` for `linux/amd64` and `linux/arm64` when a release is tagged. Until the first release, build it yourself with `docker compose build` in the repository.

The data lives in the volume `replens-data` (`/data` in the container; the name is fixed in the Compose file): the database, the key for saved access data and, if used, certificates.

Browsers allow the webcam only over HTTPS (or on `localhost`). For everyday use you need one of the options under "HTTPS".

## First start

On the first start, RepLens writes a setup code to the log, exactly once:

```bash
docker compose logs replens | grep "Setup code"
```

Open the address in the browser and enter the code and a password with at least 10 characters. This way nobody else can take over a freshly started instance. If you do not want to read the code from the log, set your own with `REPLENS_SETUP_CODE`: at least 8 characters. RepLens refuses to start with a shorter code or with the placeholders `CHANGE-ME` and `ÄNDERE-MICH`.

Five failed sign-ins per minute and IP address are allowed; after that the server waits. A session lasts 30 days and is extended while you use it.

### Forgot your password

```bash
docker compose exec replens node server/cli.js reset-password
```

The command removes the password, ends all sessions and prints a new setup code. Saved openGym access, cameras and settings are kept. Restarting the container replaces a code printed this way with a new one in the log (or with `REPLENS_SETUP_CODE`).

## HTTPS

### Behind a reverse proxy (the usual case)

RepLens then speaks plain HTTP and the proxy handles the certificate. Set `REPLENS_TRUST_PROXY=true` so RepLens reads `X-Forwarded-Proto` and `X-Forwarded-For`. The cookie then gets the `Secure` flag, and the limit on sign-in attempts applies per client address instead of per proxy.

RepLens reads these headers only when the connection comes from a loopback address or a private network (10/8, 172.16/12, 192.168/16, `fc00::/7`, `fe80::/10`), for example from the proxy in the Docker network. The RepLens port should still be reachable only by the proxy: remove the `ports:` section from `docker-compose.yml` or bind it locally (`"127.0.0.1:4318:4318"`), and put the proxy into the same Docker network. Otherwise a client on the LAN can reach RepLens past the proxy and set `X-Forwarded-For` itself.

Caddy (`Caddyfile`):

```
replens.example.org {
    reverse_proxy replens:4318
}
```

Caddy and RepLens must run in the same Docker network. Also set `REPLENS_TRUST_PROXY=true` and `REPLENS_PUBLIC_URL=https://replens.example.org`.

- **Traefik:** add a router with TLS certificate resolution to the service on port `4318`. Traefik sends `X-Forwarded-*` itself.
- **Nginx Proxy Manager:** add a proxy host with target `replens`, port `4318`, scheme `http`, request an SSL certificate and turn on "Force SSL".

Notes:

- `REPLENS_TRUST_PROXY=true` trusts exactly one proxy. With two proxies in a row, the sign-in protection sees the address of the inner proxy, and all clients share one limit.
- On every write, RepLens checks that the browser's `Origin` matches the address. Without `REPLENS_PUBLIC_URL` it uses the request's `Host` header. Set `REPLENS_PUBLIC_URL` as soon as RepLens can be reached from outside your LAN. Without `REPLENS_TRUST_PROXY`, RepLens rejects requests behind a proxy with 403 and names the variable once in the log.
- With `REPLENS_PUBLIC_URL`, sign-in and all writes work only through exactly that address, no longer through the IP address on the LAN.

### Self-signed certificate

`REPLENS_TLS=self-signed` creates a certificate in `/data/tls/` on the first start and makes RepLens speak HTTPS itself. `REPLENS_TLS_HOSTS` takes the names and addresses you use to open RepLens (for example `replens.lan,192.168.1.20`; without it, only `localhost`). The browser warns once because it does not know the certificate. After you accept it, it allows the webcam.

The certificate is valid for 825 days. RepLens keeps using an existing certificate even when `REPLENS_TLS_HOSTS` changes. For a new certificate (new names, or expired), delete the folder `/data/tls` and restart the container:

```bash
docker compose exec replens rm -rf /data/tls
```

```bash
docker compose restart replens
```

### Your own certificate

`REPLENS_TLS=file` with `REPLENS_TLS_CERT` and `REPLENS_TLS_KEY` as paths to PEM files in the container, for example from a mounted folder.

## Environment variables

| Variable | Default | Meaning |
| --- | --- | --- |
| `REPLENS_PORT` | `4318` | Port RepLens listens on. |
| `REPLENS_HOST` | `0.0.0.0` | Address RepLens listens on. `Start.command` sets `127.0.0.1`. |
| `REPLENS_DATA` | `/data` (container), `./data` (local) | Folder for database, key and certificates. Must be writable for the user `node` (UID 1000). |
| `REPLENS_TLS` | `off` | `off`, `self-signed` or `file`. |
| `REPLENS_TLS_HOSTS` | empty | Comma-separated names and IP addresses for the self-signed certificate. |
| `REPLENS_TLS_CERT` | – | Path to the certificate with `REPLENS_TLS=file`. |
| `REPLENS_TLS_KEY` | – | Path to the key with `REPLENS_TLS=file`. |
| `REPLENS_TRUST_PROXY` | `false` | `true` trusts exactly one reverse proxy (`X-Forwarded-Proto`, `X-Forwarded-For`) when it connects from loopback or a private network. |
| `REPLENS_PUBLIC_URL` | – | Public address, such as `https://replens.example.org`. Sets the expected `Origin` and the cookie's `Secure` flag. Sign-in then works only through this address. |
| `REPLENS_SETUP_CODE` | random, in the log | Your own setup code for the first setup, at least 8 characters. |
| `REPLENS_SECRET_KEY` | file in the volume | Key (32 bytes, Base64) for saved access data. Without it, RepLens creates `/data/secret.key`. |
| `REPLENS_OPENGYM_ALLOW_HTTP` | `false` | `true` allows openGym over `http://` on your home network (see below). |
| `NODE_EXTRA_CA_CERTS` | – | Path to a CA file (PEM) in the container, if openGym uses a certificate from your own CA (see below). |
| `TZ` | – | Time zone of the server, for example `Europe/Berlin`. The date of a workout follows the browser's time zone. `TZ` applies only when the browser sends no time zone or an unknown one. |

## Backup

The volume is called `replens-data`. Stop RepLens for the backup so the database is in a consistent state:

```bash
docker compose stop
docker run --rm -v replens-data:/data -v "$PWD":/backup debian:trixie-slim tar czf /backup/replens-data.tar.gz -C /data .
docker compose start
```

Restoring replaces the contents of the volume with the backup:

```bash
docker compose stop
docker run --rm -v replens-data:/data -v "$PWD":/backup debian:trixie-slim sh -c 'find /data -mindepth 1 -delete && tar xzf /backup/replens-data.tar.gz -C /data && chown -R 1000:1000 /data'
docker compose start
```

The volume holds the database and the key that encrypts the openGym token, camera links and workout drafts. Backing up the volume backs up both together: anyone who can read the backup can also decrypt the saved access data. Keep the backup protected accordingly. If you prefer, set `REPLENS_SECRET_KEY` and keep the key apart from the volume.

A database without the matching key stays usable. Saved drafts and access data can no longer be read; RepLens says so in the settings, and you enter them again.

## Cameras

Add IP cameras under "Settings → Cameras". RepLens stores the link encrypted and shows it only on request ("Show").

- Allowed are `rtsp://` and `rtsps://` to private IPv4 addresses (10/8, 172.16/12, 192.168/16), over TCP. At most two streams at the same time.
- Do **not use `.local` names**. Inside the container, mDNS names usually do not resolve. An IP address or a name that resolves through DNS works.
- The container reaches the LAN through the Docker network via NAT. If the camera is in another VLAN, the firewall has to allow it.
- For RTSPS with a self-signed certificate, RepLens shows the SHA-256 fingerprint. Compare it with a trusted copy of the device certificate and confirm it only if they match. If the certificate changes later, RepLens asks again.
- For RTSPS on port 7441, RepLens removes the `enableSrtp` option and carries the video inside the TLS connection. There is no automatic fallback to unencrypted RTSP. Use unencrypted RTSP only on a network you trust.
- FFmpeg delivers the preview with up to 1280 pixels on the long side and 15 frames per second. The image contains FFmpeg with TLS support.

## openGym

1. On your openGym server, create a key under Settings → Integrations → API tokens with read access to "Plans and routines". To save workouts, also enable "Workouts · Change directly". The server must support [API tokens](https://github.com/DuarteSantos8/openGym/blob/main/docs/API_TOKENS.md).
2. In RepLens, enter the HTTPS base address (without an API path) and the key under "Settings → openGym". RepLens stores the base address and encrypts the key on the server. The browser never gets the key back.
3. Under "Plan → Plan from openGym", load the routines, apply the plan you want and choose an exercise. Under "Review" you check and send the sets.

By default only `https://` is allowed, and `http://` only for `localhost`, `127.0.0.1` and `[::1]`.

If RepLens cannot reach openGym, it answers with 502 and writes the reason as a code to the log (such as `ECONNREFUSED`, `ENOTFOUND` or `UNABLE_TO_VERIFY_LEAF_SIGNATURE`), without address and token:

```bash
docker compose logs replens | grep openGym
```

### openGym with a certificate from your own CA

If openGym uses a certificate from your own (private) CA, Node.js does not know that CA and the connection fails. Put the CA as a PEM file next to `docker-compose.yml`, mount it and name it in `NODE_EXTRA_CA_CERTS`:

```yaml
    volumes:
      - replens-data:/data
      - ./ca.pem:/certs/ca.pem:ro
    environment:
      NODE_EXTRA_CA_CERTS: /certs/ca.pem
```

### openGym on your home network over HTTP

With `REPLENS_OPENGYM_ALLOW_HTTP=true`, `http://` is also allowed for targets on your home network: IPv4 addresses in 10/8, 172.16/12 and 192.168/16, and host names without a dot, such as Docker service names like `opengym`. RepLens resolves the name before the request and rejects public addresses. One gap remains: the request resolves the name once more itself, so an attacker who changes the DNS record between the check and the request (DNS rebinding) could swap the target. That requires control over your DNS server. Over HTTP the token also travels unencrypted. Turn the option on only on a network you trust.

## Privacy

- Video, images and joint data stay in your browser and on your server. There is no telemetry and no external CDN. RepLens serves the MediaPipe files itself.
- The only outgoing call is the one to the configured openGym server.
- openGym token, camera links, password and session tokens are never stored in plain text in the database, the log or process arguments. The password is stored as a hash, tokens and links encrypted (AES-256-GCM). The exceptions are the setup code, logged once, and "Show" in the camera settings.
- Only the result of the workout is sent (exercises, sets, repetitions, times, weight), never images.

## Running without Docker

You need Node.js 24 or newer and, for IP cameras, FFmpeg with TLS on the path.

- `npm install`, `npm run build` and `npm start` start RepLens on `http://localhost:4318` with the data in `./data`. `npm start` listens on all addresses (`0.0.0.0`), so RepLens can also be reached from the LAN. For local only, use `REPLENS_HOST=127.0.0.1 npm start`.
- The starter `Start.command` (macOS, zsh) does this in one step: it installs if needed, builds the interface, listens only on `127.0.0.1` and opens the browser.

Locally, too, you sign in with the setup code from the terminal.

## Upgrading from the local version

The earlier local version stored exercise mappings and personal profiles in the browser. RepLens moves them to the server on the first sign-in, but only from the browser at the same address (`http://127.0.0.1:4318`). At the container's address the browser cannot see this data.

To keep it:

1. Start the new version once locally with `Start.command`. It runs on `http://127.0.0.1:4318`.
2. Set up or sign in with the setup code from the terminal. RepLens moves the settings from the browser into `./data`.
3. Stop RepLens locally and copy `./data`, including `secret.key`, into the volume. The files must belong to the user with UID 1000:

   ```bash
   docker compose create
   docker run --rm -v replens-data:/data -v "$PWD/data":/src:ro debian:trixie-slim sh -c 'cp -a /src/. /data/ && chown -R 1000:1000 /data'
   docker compose start
   ```

   `docker compose create` creates the volume without starting RepLens. The password and everything you set up locally come along.

If you do not want this, map the exercises again in the container. Either way, enter the same openGym address as before: the mappings belong to that address.

## Development

- `npm run dev` starts the interface with Vite (run the server separately with `npm start`).
- `npm test` runs the server and logic tests with Node.
- `npm run e2e` builds a test variant of the interface and runs the Playwright tests.
- `npm run build` writes the production interface to `dist/web`.
- `npm run i18n:check` checks the language files.
- `npm run screenshots` renews the images in `docs/screenshots/` for every complete language.
- Folders: `server/` (Fastify, SQLite, cameras and openGym), `shared/` (logic for server and browser, language files in `shared/locales/`), `web/` (Svelte interface), `e2e/` (browser tests and screenshots).
- [Test checklist of release 0.5.0](docs/TEST_0.5.0.md) (German).

Pull requests to `main` run the production build, the Node tests and the Playwright tests. The job that publishes the image stays off for them.

Publishing uses the workflow `.github/workflows/image.yml`: a tag `v*` runs the tests and builds the image for `linux/amd64` and `linux/arm64` to `ghcr.io/maginator/replens`. Only a tag without a suffix such as `-rc.1` gets `latest`. A manual run publishes only an image tagged with the commit (`sha-…`). After the first release, the package must be set to "Public" on GitHub under Packages → Package settings; otherwise `docker compose pull` cannot load it without signing in.

## Translating RepLens

RepLens ships in English and German. A new language is one JSON file in `shared/locales/` plus two lines in `shared/i18n.js`; missing texts fall back to English. [docs/TRANSLATING.md](docs/TRANSLATING.md) explains how.

## License

RepLens is licensed under the [GNU Affero General Public License, version 3](LICENSE) (AGPL-3.0-only). Because RepLens runs as a network service, the license requires that users can get the source code: Settings → About RepLens links to the repository.

Bundled third-party parts:

- [MediaPipe Tasks Vision 0.10.22-rc.20250304](https://www.npmjs.com/package/@mediapipe/tasks-vision/v/0.10.22-rc.20250304) and [Pose Landmarker Lite, float16, version 1](https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task) under Apache 2.0, see `web/public/vendor/LICENSE.txt`.
- FFmpeg from the Debian package in the image, under Debian's licenses (mostly LGPL 2.1 or later, GPL depending on the build).
- Node.js, Fastify, better-sqlite3 and Svelte under their own licenses (MIT).
