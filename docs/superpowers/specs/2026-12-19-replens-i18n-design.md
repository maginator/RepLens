# RepLens international: languages, English README and screenshots

Status: design, 2026-12-19. Branch `replens-i18n` from `main` (5f3bec5, RepLens 0.5.0).

## Intent

RepLens is meant for people who self-host it as a container (see the self-hosting design of 2026-12-18). So far everything is German: the web app, the README, the container's messages. The owner wants RepLens to be usable internationally:

1. The README becomes English and more attractive, with screenshots.
2. The web app speaks English as well as German, and the language is a setting.
3. The structure is open for further languages contributed by others.

Success: someone who does not speak German can install, set up and train with RepLens, and a contributor can add a language by adding one file and running one check.

## Goals

- Every text the web app shows comes from a language file. German and English ship complete.
- Language choice:
  - Before sign-in (setup, login, loading and error screens) the app uses the browser's preferred languages (`navigator.languages`), first match among available languages, otherwise English. The last chosen language is also cached in `localStorage` (not secret) and wins over the browser language, so the login screen matches the chosen language.
  - After sign-in, „Einstellungen → Konto“ / "Settings → Account" offers a language select. The choice is stored on the server through the existing preference store (same mechanism as body height), so it applies on every device. Changing it takes effect at once, without a page reload.
  - The `<html lang>` attribute follows the active language.
- Dates, numbers and decimal separators follow the active language (`Intl`), replacing every hard-coded `de-DE`.
- Plurals use `Intl.PluralRules` categories (`one`, `other`, and whatever another language needs).
- Built-in exercise display texts are translated: name, camera guide, phase labels, path point name, and all sentences built in `shared/texts.js` (limits note, cues, personal calibration texts, report lines, help).
- CSV export: column headers translated. German keeps semicolon separator and decimal comma; English uses comma separator and decimal point *(Vorschlag: spreadsheet apps in each locale expect this)*. BOM and the formula-injection guard stay.
- Container logs and startup errors are English only (config errors, setup code banner, vault and database messages, log lines). Operators expect English logs and it makes them searchable.
- English `README.md` with screenshots near the top and a short "What RepLens does" section. The current German README moves to `README.de.md`, updated to the same content. Both link to each other at the top.
- `docs/TRANSLATING.md` (English): how to add a language, file format, placeholders, plurals, running the check, how to test it in the app.
- Reproducible screenshots: `npm run screenshots` writes `docs/screenshots/en/*.png` and `docs/screenshots/de/*.png`.
- Version 0.6.0 *(Vorschlag)*.

## Non-goals

- No further shipped languages in this project (only the structure for them).
- No translation of openGym data: exercise and routine names from openGym are shown as openGym delivers them.
- No translation of the documents under `docs/` other than the README and the new `docs/TRANSLATING.md` (test checklist, future features, design and plan documents stay German for now).
- No change to counting, calibration, openGym sync, security or storage behaviour.
- No right-to-left layout work (a future RTL language would need its own look at the CSS).

## Anti-goals (failure even if it technically works)

1. A German user sees different German texts than in 0.5.0, except where a text had to become a whole sentence template or is intentionally reworded. The existing German e2e tests must keep passing with the browser locale set to German, with only deliberate text changes.
2. Any runtime call to an external service: no machine translation, no locale files from a CDN. Language files are bundled.
3. Sentences glued together from translated fragments ("Gezählt wird nach einem Wechsel von " + "mindestens " + …). Every sentence a user reads is one template with named placeholders, so a translator can reorder words.
4. A missing key that shows a raw key like `training.repCue` to the user. Missing keys fall back to English; a missing English key is a test failure.
5. Screenshots containing a real person, a real camera image, a real openGym server or anything from the owner's machine.

## Constraints

- Runs everywhere the code runs today: browser (Svelte 5 runes), `shared/` modules imported by both browser and Node, and Node tests (`node --test`). No Svelte imports in `shared/`.
- No new runtime dependency.
- Language files are JSON (a format translation platforms such as Weblate or Crowdin can edit later).
- Plain JavaScript, no TypeScript (as in the rest of the project).
- The server API keeps speaking error codes (`wrong-password`, `not-configured`, …); the browser maps codes to texts.
- Existing tests: 138 unit tests and 25 e2e tests stay green.

## Approaches

Three ways were considered:

- **A · Own small translation module.** A function `t(key, params)` reads from one JSON file per language; plurals via `Intl.PluralRules`, dates and numbers via `Intl`. Works identically in the browser, in `shared/` and in Node tests; no dependency; JSON. Downside: no editor autocompletion for keys, a test catches typos instead.
- **B · svelte-i18n.** Widely used, ICU message format. Adds `intl-messageformat` (about 15–20 KB), built on Svelte stores rather than runes, and `shared/` would still need its own translation path.
- **C · Paraglide JS.** Compiler turns messages into typed functions, tree-shaken. Adds a compile step before build *and* tests and its own file format, which is a hurdle for community contributions; more machinery than about 400 texts need.

**Chosen: A** (owner's decision). It fits the project's line of little third-party code, it works in `shared/`, where the hardest part (`texts.js`, exercise profiles) lives, and JSON is the easiest format for contributors.

## Design

### Translation module

- `shared/i18n.js` (no Svelte): holds the loaded catalogs, the active language and these functions:
  - `t(key, params?)`: looks up a dotted key in the active language, falls back to English. Replaces `{name}` placeholders. If the value is a plural object (`{ "one": "…", "other": "…" }`), it picks the form by `Intl.PluralRules(lang).select(params.count)`. Every plural object has an `other` form.
  - `setLanguage(code)`, `language()`, `languages()` (code plus native name, e.g. `{ code: 'de', name: 'Deutsch' }`), `matchLanguage(preferences)` for browser languages.
  - Format helpers built on `Intl` for the active language: number (with fixed decimals where the app shows them today), date, date and time, weekday-day-month (training header).
- Catalogs: `shared/locales/en.json`, `shared/locales/de.json`. Nested keys grouped by screen or module (`app`, `setup`, `login`, `settings`, `training`, `plan`, `review`, `help`, `camera`, `opengym`, `errors`, `exercises.<id>.name|guide|first|second|pathName`, `csv`, …). The native language name lives in the catalog itself (`"_meta": { "name": "Deutsch" }`), so adding a language is one file plus one line in the list of bundled languages.
- Svelte reactivity: `web/src/lib/i18n.svelte.js` wraps the active language in `$state`, so a change re-renders every text. How components read it (a reactive `t` or a version counter) is left to the builder, as long as switching needs no reload and does not reset a running training.
- Error codes from the server map to `errors.<code>` keys in one place (today spread over `api.js`, `Setup.svelte`, `Login.svelte` and others).

### What moves where

- `shared/exercises.js` keeps only numbers and joint data. Display texts move to `exercises.<id>.*` in the catalogs. Code that read `e.name`, `e.guide`, `e.first`, `e.second`, `e.pathName` reads them through `t`.
- The built-in plan: entries that come from a built-in profile show the translated exercise name, also in plans already stored in drafts. Entries from openGym keep their openGym name. *(How to tell them apart, for example by a missing openGym name or a flag, is the builder's call.)*
- `shared/texts.js` returns texts built from `t` templates, with numbers formatted by the format helpers. Its function signatures stay as they are, so callers do not change apart from the language.
- `shared/plans.js` keeps its name matching (it already understands German and English exercise names). Its German comments may stay.
- `web/src/components/Help.svelte` and all screens and dialogs use `t`.
- `web/src/training/report.js`, `DraftBar.svelte`, `ReviewDialog.svelte`, `TrainingView.svelte`: `toLocaleString('de-DE', …)` becomes the format helpers.
- Server (`server/config.js`, `server/index.js`, `server/vault.js`, `server/db.js`, `server/tls.js`, `server/app.js` and log lines): messages in English. Tests that assert those messages change with them.

### Language of stored and sent texts *(Vorschlag)*

- Texts that are generated once and then stored or sent keep the language that was active when they were created. They are not re-rendered after a language switch. This covers:
  - set labels (`web/src/training/record.js`);
  - goal and load strings built by `planFromRoutine` (`je Seite`, `Körpergewicht`, `Variable Sätze`, fallback `Übung <id>`);
  - anything else inside encrypted drafts;
  - the workout name submitted to openGym.
  
  The data shape of plans and drafts does not change, so the draft recovery tests and the e2e recovery spec keep working. A language switch in the middle of a training is rare, and mixed labels in that one draft are acceptable.
- The one exception is the display name of built-in exercises, which is translated at display time as described above, because the built-in plan is the first thing a new user sees.
- Data from openGym (routine and exercise names, plan title) is passed through unchanged.

### Language preference *(Vorschlag)*

- Stored under the existing preference key scheme (`PREF_PREFIX`, `checkKey`) as a language code. The server stores it like any other preference value; the browser validates it against the bundled languages and ignores unknown codes, falling back to the detection rule.
- After sign-in the server value wins over `localStorage` and rewrites the cache. Until the preferences have loaded, the app renders in the cached or browser language. A brief switch after loading is acceptable when another device changed the language.

### CSV per language *(Vorschlag)*

- The active UI language decides separator and decimal mark, not the browser or the operating system.
- Both come from the catalog (`_meta.csv.separator`, `_meta.csv.decimal`): `de` gets `;` and `,`, `en` gets `,` and `.`. A contributed language sets its own and needs no code change; a missing `_meta.csv` falls back to English.

### Checks

- Unit test for the module: lookup, fallback to English, placeholders, plural selection for `en` and `de`, unknown language falls back to English, `matchLanguage` (`de-AT` → `de`, `fr-FR` → `en`).
- Catalog test, run by `npm test` and as `npm run i18n:check` with readable output:
  - `en` and `de` have exactly the same keys.
  - Any other language may miss keys (they fall back and are listed), but must not have keys English lacks.
  - Every value uses the same placeholders as its English counterpart; plural objects have an `other` form and only valid plural categories.
  - Every key used in code exists in English *(how the code is scanned, e.g. a regex over `t('…')` calls, is the builder's call; dynamic keys such as `exercises.${id}.name` are checked by iterating the exercise list, error codes by the list of codes the server sends)*.
  - Unused catalog keys do not fail the test; `npm run i18n:check` lists them *(Vorschlag)*.
- Guard test: no German text left outside the catalogs. Source files under `web/src` and `shared` (excluding `shared/locales`, the name-matching patterns in `shared/plans.js`, and comments) contain no `ä ö ü Ä Ö Ü ß`. *(The exact exclusions are the builder's call; the guard may also look for a short list of common German words.)*
- e2e:
  - The existing German specs run with Playwright `locale: 'de-DE'` and keep their assertions.
  - New English specs with `locale: 'en-US'`: setup, login, training screen with all 20 exercise texts, settings, review and CSV header.
  - Language switch: choose English in settings, texts change without reload, a reload keeps English, signing out shows the login screen in English.

### Screenshots

- `npm run screenshots` runs a Playwright script (not part of `npm test` or `npm run e2e`) on the existing e2e infrastructure: built app from `dist/e2e`, mock openGym, scripted pose, fresh data directory.
- Fixed viewport (1440 × 900, device scale factor 2), fixed clock (Playwright `page.clock`) so dates do not change between runs, dark theme as the app has today.
- Shots per language:
  - `training`: training screen during a set with skeleton and angle curve on a dark background.
  - `plan`: plan with progress.
  - `review`: review dialog with sets.
  - `settings`: settings, account section.
  - The exact framing is the builder's call.
- Output: `docs/screenshots/<lang>/<name>.png`, committed. Every language in the catalog list that is marked complete gets screenshots.
- The training shot shows only the skeleton, no camera image (owner's decision).
- The script drives the app through the UI with the existing e2e helpers (setup and login, scripted webcam set as in `e2e/training.spec.js`, review with sets as in `e2e/review.spec.js`, mock openGym routine for the plan). No seeded data directory *(Vorschlag)*. If `page.clock` conflicts with the timer-driven set, the clock is fixed only for the shots where a date is visible.

### README

- `README.md` (English), in this order:
  1. Title, one-line pitch, badges (license, container image).
  2. Training screenshot.
  3. "What RepLens does": counting reps and holds from the camera, local analysis, plans and syncing with openGym, IP cameras, self-hosting.
  4. A small gallery of the other screenshots.
  5. Quick start with Docker Compose, first start, HTTPS, environment variables, backup and restore, cameras, openGym, privacy, running without Docker, upgrading from the local version, development.
  6. "Translating RepLens" (link to `docs/TRANSLATING.md`).
  7. License and third-party notices.
- `README.de.md`: the same structure in German, using the German screenshots. Both start with a language link line ("English | Deutsch").
- The content is today's README, translated and brought up to date. No facts are added that the code does not support.
- The English README links to German-only documents with a "(German)" marker *(Vorschlag)*.
- The image badge points to `ghcr.io/maginator/replens`, the name the publishing workflow uses. The README states that the image is published by tagging a release (no public image exists yet).

### Where things are left to the builder

- Key names and grouping inside the catalogs.
- The reactivity mechanism in `i18n.svelte.js`.
- How built-in plan entries are recognised for translated names.
- The scanning method of the catalog test and the exclusions of the guard test.
- Screenshot framing and the badges used.
- Wording of English texts. They should sound natural and match the app's terse German tone. German texts stay as they are unless a sentence template forces a change.

## Rollout

- One branch `replens-i18n`, a pull request against `main`.
- Version 0.6.0.
- The running container is rebuilt by the owner after the merge.
