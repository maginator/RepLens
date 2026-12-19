# Self-hosting RepLens

[Back to the README](../README.md) · [Deutsch](SELF_HOSTING.de.md)

[HTTPS](#https) · [Environment variables](#environment-variables) · [Backup](#backup) · [Cameras](#cameras) · [openGym](#opengym) · [Migration](#upgrading-from-the-local-version) · [Development](#development)

Start with the [Docker quick start](../README.md#quick-start-with-docker-compose). Run commands in the repository root. Read the migration section first if you are upgrading from the local version.

## First start

On the first start, RepLens writes a setup code to the log, exactly once:

```bash
docker compose logs replens | grep "Setup code"
```

Open the address in the browser and enter the code and a password with at least 10 characters. This way nobody else can take over a freshly started instance. If you do not want to read the code from the log, set your own with `REPLENS_SETUP_CODE`: at least 8 characters. RepLens refuses to start with a shorter code or with the placeholders `CHANGE-ME` and `ÄNDERE-MICH`.

The server limits sign-in attempts after five failures per minute from the same IP address. A session lasts 30 days and is extended while you use it.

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

The certificate is valid for 825 days. RepLens keeps using an existing certificate even when `REPLENS_TLS_HOSTS` changes. For a new certificate (new names, or expired), move aside the folder `/data/tls` and restart the container:

```bash
docker compose exec replens sh -ec 'test ! -e /data/tls.previous && mv /data/tls /data/tls.previous'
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

By default Compose mounts the named volume `replens-data` at `/data`. The volume contains the SQLite database, the key file and any certificates stored there. Anyone with both the database and the key can read saved camera URLs, openGym tokens and workout drafts. Protect your archive. If you set `REPLENS_SECRET_KEY` separately, keep a separate copy of the exact key. Losing it makes encrypted records unreadable.

### Save a running instance

Run this from the Compose directory. The commands pause RepLens, read the current container's volumes in read-only mode, check the archive and restart the service on exit. Wait until your current set has finished.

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

### Restore into a new volume

1. Use the full repository. Run `docker compose build replens` to make sure the image includes the verifier. Check any external key in the Compose configuration. Keep a note of your current `REPLENS_VOLUME` setting (default `replens-data`).
2. Replace the sample path with your trusted archive. Run the entire block. It checks the archive before extraction, refuses to write into a nonempty volume, then checks SQLite and tries to decrypt all stored tokens, camera links and drafts. With no encrypted records, only the key format can be verified.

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

3. **Stop if any check fails.** Only after success, copy the printed `REPLENS_VOLUME=…` line into the project's `.env`, replacing any previous value. A shell variable overrides `.env`, so unset any previous export. Check the volume name with `docker compose config --format json` locally. The output may contain secrets.
4. Switch with `docker compose up -d --no-build --pull never replens`. Sign in and check settings and drafts. To roll back, restore the previous volume setting and repeat the same command. Keep the old volume until you have verified the new one. Changes made after switching stay in the new volume.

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
3. Stop the local instance and archive the data directory including `secret.key` under a new filename.

   ```bash
   (set -C; umask 077; tar czf - -C ./data . > "$HOME/replens-local.tar.gz")
   ```

4. Follow [restore into a new volume](#restore-into-a-new-volume) with this archive. Your password and settings carry over.

If you do not want this, map the exercises again in the container. Either way, enter the same openGym address as before: the mappings belong to that address.

## Development

- `npm run dev` starts the interface with Vite (run the server separately with `npm start`).
- `npm test` runs the server and logic tests with Node.
- `npm run e2e` builds a test variant of the interface and runs the Playwright tests.
- `npm run build` writes the production interface to `dist/web`.
- `npm run i18n:check` checks the language files.
- `npm run screenshots` renews the images in `docs/screenshots/` for every complete language.
- Folders: `server/` (Fastify, SQLite, cameras and openGym), `shared/` (logic for server and browser, language files in `shared/locales/`), `web/` (Svelte interface), `e2e/` (browser tests and screenshots).
- [Test checklist of release 0.5.0](TEST_0.5.0.md) (German).

Pull requests to `main` run the production build, the Node tests and the Playwright tests. The job that publishes the image stays off for them.

Publishing uses the workflow `.github/workflows/image.yml`: a tag `v*` runs the tests and builds the image for `linux/amd64` and `linux/arm64` to `ghcr.io/maginator/replens`. Only a tag without a suffix such as `-rc.1` gets `latest`. A manual run publishes only an image tagged with the commit (`sha-…`). After the first release, the package must be set to "Public" on GitHub under Packages → Package settings; otherwise `docker compose pull` cannot load it without signing in.

## Translating RepLens

RepLens ships in English and German. A new language is one JSON file in `shared/locales/` plus two lines in `shared/i18n.js`; missing texts fall back to English. [docs/TRANSLATING.md](TRANSLATING.md) explains how.

## License

RepLens is licensed under the [GNU Affero General Public License, version 3](../LICENSE) (AGPL-3.0-only). Because RepLens runs as a network service, the license requires that users can get the source code: Settings → About RepLens links to the repository.

Bundled third-party parts:

- [MediaPipe Tasks Vision 0.10.22-rc.20250304](https://www.npmjs.com/package/@mediapipe/tasks-vision/v/0.10.22-rc.20250304) and [Pose Landmarker Lite, float16, version 1](https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task) under Apache 2.0, see `web/public/vendor/LICENSE.txt`.
- FFmpeg from the Debian package in the image, under Debian's licenses (mostly LGPL 2.1 or later, GPL depending on the build).
- Node.js, Fastify, better-sqlite3 and Svelte under their own licenses (MIT).
