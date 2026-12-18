// One-time comparison of the old vanilla interface (commit a50b5ed) with the new Svelte one.
// Not part of CI. Usage, from the repository root:
//
//   git worktree add <dir> a50b5ed
//   node e2e/compare/compare.mjs <dir>
//   git worktree remove <dir>
//
// Both apps run side by side: the reference with `node server.js` on port 4319, the new e2e
// build on port 4318 with a signed-in session, both against the mock openGym on port 4397.
// The old app has no scripted pose, so its /pose.js is replaced by one built from
// web/src/lib/scripted-pose.js; both sides count the same repetitions.
//
// The script drives both pages through the same steps and compares, for every element with an
// id, its text, value, visibility and disabled state. It prints every deviation, marks the
// allowed ones, and exits with 1 if any other deviation is left.
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const REFERENCE = process.argv[2] && resolve(process.argv[2]);
const OLD_PORT = 4319;
const NEW_PORT = 4318;
const MOCK_PORT = 4397;
const MOCK = `http://127.0.0.1:${MOCK_PORT}`;
const TOKEN = 'ogt_' + 'c'.repeat(43);
const SETUP_CODE = 'COMPARE-2345';
const PASSWORD = 'compare-password-1';

if (!REFERENCE) {
  console.error('Usage: node e2e/compare/compare.mjs <checkout of a50b5ed>');
  process.exit(2);
}

// Allowed deviations (design spec „Erlaubte Abweichungen“ plus the controller rulings R8 to R11).
// Each rule names the ids it covers and, for text, the segments it may add or remove; states
// limits a rule to the named states.
const ALLOWED = [
  {
    reason: 'Fehlermeldung 403 „Öffne RepLens direkt über die lokale Adresse …“',
    text: /Öffne RepLens direkt über die lokale Adresse/,
  },
  {
    reason: 'Hinweis, dass Link oder Zertifikat nur „für diesen Tab“ oder „bis zum Neuladen“ gelten',
    text: /für diesen Tab|bis zum Neuladen in diesem Tab|bis zum Abschluss oder Neuladen im Tab/i,
  },
  {
    reason: 'entfallene Felder für Adresse, Token und Kamera-Link in den Kopfzeilen-Dialogen',
    ids: ['#rtspUrl', '#showLink', '#gymServer', '#gymToken', '#saveBase', '#saveToken'],
  },
  {
    reason: 'Texte der entfallenen Felder, im Abschluss-Dialog nach R10 (Beschriftungen und Hinweise)',
    ids: ['#gym', '#pair', '#credentials'],
    text: /^(Serveradresse|API-Token|API-Token mit „Workouts · Direkt ändern“|RTSP-Link|Link anzeigen|Link verbergen)$|Zugangsschlüssel|rtsp:\/\/|rtsps:\/\//,
  },
  {
    reason: 'neue Texte und ids von Task 9 an Stelle der entfallenen Felder (Kamera- und openGym-Dialog)',
    ids: ['#pairCamera', '#pairManage', '#pairEmpty', '#gymSettings'],
  },
  {
    reason: 'R10: Hinweis auf die Einstellungen an Stelle der entfallenen Felder im Abschluss-Dialog',
    ids: ['#credentials'],
    text: /^(Serveradresse und API-Token trägst du in RepLens unter|Einstellungen|ein\.)$/,
  },
  {
    reason: 'Kamera-Dialog: Text zum entfallenen Link-Feld, ersetzt durch die Auswahl gespeicherter Kameras (Task 9)',
    ids: ['#pair'],
    text: /^(Stream-Link|Füge den vollständigen Stream-Link deiner Netzwerkkamera ein\. RepLens erkennt RTSP und RTSPS automatisch\.|Wähle eine gespeicherte Netzwerkkamera\. RepLens erkennt RTSP und RTSPS automatisch\.|Kamera)$/,
  },
  {
    reason: 'R10: Rest eines Absatzes, dessen Hinweis „bis zum Neuladen“ entfiel (gleicher Wortlaut)',
    ids: ['#pair', '#gym'],
    text: /^(Nutze unverschlüsseltes RTSP nur in einem vertrauenswürdigen Netz\.|Erst „An openGym senden“ speichert dein Training auf dem Server\.)$/,
  },
  { reason: 'Ladehinweis bootNotice mit fester Adresse', ids: ['#bootNotice'] },
  {
    reason: 'R10: Kopfzeilen-Links zu den neuen Bildschirmen Einstellungen und Anmelden',
    ids: ['(body)'],
    text: /^(Einstellungen|Abmelden)$/,
  },
  {
    reason: 'R10: der gespeicherte openGym-Zugang bleibt nach dem Senden (alt: Token des Tabs vergessen)',
    ids: ['#destinationText', '#credentialsText'],
    text: /^(Zum Senden mit openGym verbinden\.|Ziel · .+|Zugang eingeben|Zugang wechseln)$/,
  },
  {
    reason: 'R8: Präferenzen liegen auf dem RepLens-Server statt „in diesem Browser“',
    ids: ['#mapHint', '#personalHow', '(body)'],
    text: /in diesem Browser|auf dem RepLens-Server/,
  },
  {
    reason: 'R11a: Edits im offenen Abschluss-Dialog gehen sofort in die Sätze; Bericht und Plan dahinter zeigen sie schon vor dem Schließen',
    states: /^Abschluss · (Wdh\. korrigiert|Satz 2 abgewählt|Seite fehlt|bereit)$/,
    ids: ['#actual', '#meta', '#target', '#routine'],
  },
  {
    reason: 'R9: „RepLens-Server nicht erreichbar.“ statt „… Starte die Node-App erneut.“',
    text: /^RepLens-Server nicht erreichbar\.( Starte die Node-App erneut\.)?$/,
  },
];

// Values that depend on the exact frame timing of each page (clocks, measured durations and
// angles). Their digits are compared as '#'; everything else in them must match exactly.
const TIMING = new Set([
  '#clock',
  '#restClock',
  '#focusRest',
  '#countdown',
  '#degrees',
  '#a',
  '#b',
  '#path',
  '#inclination',
  '#tbody',
  '#meta',
  '#feedback',
  '#result',
  '#personalProfile',
  '#personalValues',
  '#personalNote',
  '#graph',
]);

const children = [];
function start(name, command, args, options) {
  const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'], ...options });
  let log = '';
  child.stdout.on('data', (d) => (log += d));
  child.stderr.on('data', (d) => (log += d));
  child.on('exit', (code) => code && console.error(`${name} ended with ${code}\n${log}`));
  children.push(child);
  return child;
}

async function waitFor(url) {
  for (let i = 0; i < 100; i++) {
    try {
      if ((await fetch(url)).status < 500) return;
    } catch {
      // not up yet
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw Error('not reachable: ' + url);
}

// The old /pose.js, replaced by the scripted pose of the new e2e build.
function scriptedPoseModule() {
  const source = readFileSync(join(ROOT, 'web/src/lib/scripted-pose.js'), 'utf8').replace(
    "'../../../shared/exercises.js'",
    "'./exercises.js'",
  );
  if (!source.includes("from './exercises.js'")) throw Error('scripted-pose.js import changed');
  return (
    source +
    `
export async function loadPose() {
  // The selected exercise, or the profile of a plan slot (slot-0 of the mock routine is a curl).
  return scriptedPose(() => {
    const value = document.getElementById('exercise').value
    return value in exercises ? value : 'curl'
  })
}
`
  );
}

// State of one page: per id its text segments, value, visibility and disabled state. Text is
// split into the text nodes that belong to the element itself, not to a descendant with an id;
// form controls without an id appear as a [type=value] segment. Text outside any id is '(body)'.
function snapshot() {
  const norm = (s) => s.replace(/\s+/g, ' ').trim();
  // The mount point of the Svelte app is not part of the interface.
  const mount = (el) => el.id === 'app' && el.parentElement === document.body;
  // Camera device ids differ per origin; the chosen device is compared by its label.
  const device = (el) => (/^[0-9a-f]{64}$/.test(el.value) ? 'Gerät ' + el.selectedOptions[0]?.text : el.value);
  const control = (el) =>
    ['INPUT', 'SELECT', 'TEXTAREA'].includes(el.tagName)
      ? el.type === 'checkbox' || el.type === 'radio'
        ? String(el.checked)
        : el.tagName === 'SELECT'
          ? device(el)
          : el.value
      : null;
  function segments(root) {
    const out = [];
    const walk = (node) => {
      for (const child of node.childNodes) {
        if (child.nodeType === Node.TEXT_NODE) {
          const text = norm(child.textContent);
          if (text) out.push(text);
        } else if (child.nodeType === Node.ELEMENT_NODE && (!child.id || mount(child))) {
          if (['SCRIPT', 'STYLE'].includes(child.tagName)) continue;
          if (control(child) !== null)
            out.push(`[${child.type || child.tagName.toLowerCase()}=${control(child)}${child.disabled ? ' disabled' : ''}]`);
          if (child.tagName !== 'TEXTAREA') walk(child);
        }
      }
    };
    walk(root);
    return out;
  }
  const describe = (el) => ({
    text: segments(el),
    value: control(el),
    visible: el.checkVisibility(),
    disabled: 'disabled' in el ? el.disabled : null,
  });
  const state = { '(body)': { ...describe(document.body), visible: true } };
  for (const el of document.querySelectorAll('[id]')) {
    if (mount(el)) continue;
    let key = '#' + el.id;
    for (let n = 2; key in state; n++) key = '#' + el.id + '[' + n + ']';
    state[key] = describe(el);
  }
  return state;
}

// Longest common subsequence diff of two segment lists: removed (old only) and added (new only).
function diffSegments(a, b) {
  const m = a.length,
    n = b.length;
  const table = Array.from({ length: m + 1 }, () => new Int32Array(n + 1));
  for (let i = m - 1; i >= 0; i--)
    for (let j = n - 1; j >= 0; j--)
      table[i][j] = a[i] === b[j] ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1]);
  const removed = [],
    added = [];
  let i = 0,
    j = 0;
  while (i < m && j < n) {
    if (a[i] === b[j]) i++, j++;
    else if (table[i + 1][j] >= table[i][j + 1]) removed.push(a[i++]);
    else added.push(b[j++]);
  }
  removed.push(...a.slice(i));
  added.push(...b.slice(j));
  return { removed, added };
}

const masked = (v) => (typeof v === 'string' ? v.replace(/\d+/g, '#') : v);

function allowed(state, id, segment) {
  return ALLOWED.find(
    (rule) =>
      (!rule.states || rule.states.test(state)) &&
      (!rule.ids || rule.ids.includes(id.replace(/\[\d+\]$/, ''))) &&
      (!rule.text || (segment !== undefined && rule.text.test(segment))),
  );
}

const report = { states: 0, deviations: [], allowedDeviations: [], timing: 0 };
function record(state, id, what, segment) {
  const line = `[${state}] ${id} ${what}`;
  const rule = allowed(state, id, segment);
  if (rule) report.allowedDeviations.push(line + `  (erlaubt: ${rule.reason})`);
  else report.deviations.push(line);
}

function compare(state, before, after) {
  report.states++;
  for (const id of new Set([...Object.keys(before), ...Object.keys(after)])) {
    const a = before[id],
      b = after[id];
    if (!b) {
      record(state, id, 'nur alt' + (a.visible ? ' (sichtbar)' : ''));
      continue;
    }
    if (!a) {
      record(state, id, 'nur neu' + (b.visible ? ' (sichtbar)' : ''));
      continue;
    }
    const timing = TIMING.has(id);
    for (const prop of ['value', 'visible', 'disabled']) {
      if (a[prop] === b[prop]) continue;
      if (timing && masked(a[prop]) === masked(b[prop])) {
        report.timing++;
        continue;
      }
      record(state, id, `${prop}: ${JSON.stringify(a[prop])} → ${JSON.stringify(b[prop])}`, a[prop] ?? b[prop]);
    }
    const ta = timing ? a.text.map(masked) : a.text,
      tb = timing ? b.text.map(masked) : b.text;
    if (timing && a.text.join() !== b.text.join() && ta.join() === tb.join()) report.timing++;
    const { removed, added } = diffSegments(ta, tb);
    for (const s of removed) record(state, id, `text −${JSON.stringify(s)}`, s);
    for (const s of added) record(state, id, `text +${JSON.stringify(s)}`, s);
  }
}

// --- the run -------------------------------------------------------------------------------

const dataDir = mkdtempSync(join(tmpdir(), 'replens-compare-'));
let browser;
try {
  const build = spawnSync('npm', ['run', 'build:e2e'], { cwd: ROOT, stdio: 'inherit' });
  if (build.status !== 0) throw Error('build:e2e failed');
  start('mock', 'node', ['e2e/mock-opengym.js'], { cwd: ROOT, env: { ...process.env, MOCK_OPENGYM_PORT: String(MOCK_PORT) } });
  start('old', 'node', ['server.js'], { cwd: REFERENCE, env: { ...process.env, PORT: String(OLD_PORT) } });
  start('new', 'node', ['e2e/serve.mjs'], {
    cwd: ROOT,
    env: {
      ...process.env,
      REPLENS_DATA: dataDir,
      REPLENS_SETUP_CODE: SETUP_CODE,
      REPLENS_HOST: '127.0.0.1',
      REPLENS_PORT: String(NEW_PORT),
    },
  });
  await Promise.all([
    waitFor(MOCK + '/__mock/writes'),
    waitFor(`http://127.0.0.1:${OLD_PORT}/`),
    waitFor(`http://127.0.0.1:${NEW_PORT}/api/health`),
  ]);
  await fetch(MOCK + '/__mock/reset', { method: 'POST' });

  browser = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
  const options = { viewport: { width: 1280, height: 900 }, locale: 'de-DE', timezoneId: 'Europe/Berlin', acceptDownloads: true };
  const oldContext = await browser.newContext({ ...options, baseURL: `http://127.0.0.1:${OLD_PORT}` });
  const newContext = await browser.newContext({ ...options, baseURL: `http://127.0.0.1:${NEW_PORT}` });
  const pose = scriptedPoseModule();
  await oldContext.route('**/pose.js', (route) =>
    route.fulfill({ status: 200, contentType: 'text/javascript; charset=utf-8', body: pose }),
  );
  const oldPage = await oldContext.newPage();
  const newPage = await newContext.newPage();
  const errors = [];
  for (const [name, page] of [
    ['alt', oldPage],
    ['neu', newPage],
  ]) {
    page.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
    page.on('dialog', (d) => d.accept());
  }
  const both = (fn) => Promise.all([fn(oldPage, 'old'), fn(newPage, 'new')]);
  // Waits until #id shows text on both pages; on timeout the error names what each one shows.
  const showing = (id, text, timeout = 20_000) =>
    both(async (page, side) => {
      try {
        await page.locator(id).filter({ hasText: text }).waitFor({ timeout });
      } catch {
        throw Error(`${side}: ${id} shows ${JSON.stringify(await page.locator(id).textContent())}, expected ${text}`);
      }
    });
  const state = async (name) => {
    await new Promise((r) => setTimeout(r, 150)); // let both pages render the last change
    const [a, b] = await both((page) => page.evaluate(snapshot));
    compare(name, a, b);
  };

  // Start: the old page as it loads, the new one after setup with a stored openGym access.
  await oldPage.goto('/');
  await newPage.goto('/');
  await newPage.getByLabel('Einrichtungscode').fill(SETUP_CODE);
  await newPage.getByLabel('Passwort').fill(PASSWORD);
  await newPage.getByRole('button', { name: 'Einrichten' }).click();
  await newPage.locator('#exercise').waitFor();
  const stored = await newPage.evaluate(
    async ([base, token]) =>
      (
        await fetch('/api/opengym', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ base, token }),
        })
      ).status,
    [MOCK, TOKEN],
  );
  if (stored !== 200) throw Error('storing the openGym access failed: ' + stored);
  await newPage.reload();
  await both((page) => page.locator('#exercise').waitFor());
  await state('Start');

  await both((page) => page.locator('#settingsToggle').click());
  await state('Einstellungen offen');

  // All exercises with every side choice.
  const ids = await oldPage.locator('#exercise option').evaluateAll((list) => list.map((o) => o.value));
  if (ids.length !== 20) throw Error('expected 20 exercises, got ' + ids.length);
  for (const id of ids) {
    await both((page) => page.locator('#exercise').selectOption(id));
    await state(`Übung ${id}`);
    for (const side of ['auto', '0', '1']) {
      await both((page) => page.locator('#side').selectOption(side));
      await state(`Übung ${id} · Seite ${side}`);
    }
  }

  // The personal calibration dialog of every exercise.
  for (const id of ids) {
    await both((page) => page.locator('#exercise').selectOption(id));
    await both((page) => page.locator('#side').selectOption('auto'));
    await both((page) => page.locator('#tune').click());
    await both((page) => page.locator('#personal').waitFor());
    await state(`Bewegungsprofil ${id}`);
    await both((page) => page.locator('#personalClose').click());
  }

  // Plan view: an exercise picked in the plan, and the "next" button.
  await both((page) => page.locator('#routine tr').nth(2).locator('button').first().click());
  await state('Plan · dritte Übung gewählt');
  await both((page) => page.locator('#settingsToggle').click());
  await state('Einstellungen zu');

  // openGym dialog: fetch the mock routine, preview it, keep the default plan.
  await both((page) => page.locator('#gymOpen').click());
  await both((page) => page.locator('#gym').waitFor());
  await state('openGym offen');
  await oldPage.locator('#gymServer').fill(MOCK);
  await oldPage.locator('#gymToken').fill(TOKEN);
  await both((page) => page.locator('#gymFetch').click());
  await showing('#gymStatus', 'Routinen geladen');
  await state('openGym · Routinen geladen');
  await both((page) => page.locator('#gymRoutine').selectOption({ label: 'Mock Oberkörper' }));
  await state('openGym · Routine gewählt');
  await both((page) => page.locator('#gymRoutine').selectOption({ label: 'Einfacher Start · Standard' }));
  await state('openGym · Standard gewählt');
  await both((page) => page.locator('#gymApply').click());
  await state('openGym · Standard übernommen');

  // Whole sets with the scripted camera: a two-sided exercise and a one-sided one on both sides.
  await both((page) => page.locator('#exercise').selectOption('goblet'));
  await both((page) => page.locator('#webcam').click());
  await showing('#status', 'Vorschau', 20_000);
  await state('Kamera · Vorschau');
  await both((page) => page.locator('#focus').click());
  await state('Fokusmodus');
  await both((page) => page.keyboard.press('Escape'));
  await state('Fokusmodus beendet');

  const total = (page) => page.locator('#total').textContent().then(Number);
  async function wholeSet(name, reps) {
    await both((page) => page.locator('#start').click());
    await state(`${name} · Countdown`);
    await showing('#status', 'Satz läuft', 10_000);
    await state(`${name} · läuft`);
    for (let i = 0; i < 200; i++) {
      const [a, b] = await both(total);
      if (a >= reps && a === b) break;
      await new Promise((r) => setTimeout(r, 50));
    }
    await both((page) => page.keyboard.press('Space'));
    await showing('#status', 'Satz beendet');
    await state(`${name} · beendet`);
  }
  await wholeSet('Satz 1 goblet', 2);
  await both((page) => page.locator('#exercise').selectOption('dbrow'));
  await state('dbrow gewählt');
  await wholeSet('Satz 2 dbrow links', 2);
  await both((page) => page.locator('#settingsToggle').click());
  await both((page) => page.locator('#side').selectOption('1'));
  await both((page) => page.locator('#settingsToggle').click());
  await wholeSet('Satz 3 dbrow rechts', 2);
  await both((page) => page.locator('#sets').selectOption('0'));
  await state('Auswertung · Satz 1');

  // Review dialog: edit, CSV, send.
  await both((page) => page.locator('#reviewOpen').click());
  await both((page) => page.locator('#review').waitFor());
  await state('Abschluss offen');
  await both((page) => page.locator('#setRows .setLine').nth(0).locator('input[type=number]').first().fill('7'));
  await state('Abschluss · Wdh. korrigiert');
  await both((page) => page.locator('#setRows .setLine').nth(1).locator('input[type=checkbox]').uncheck());
  await state('Abschluss · Satz 2 abgewählt');
  await both((page) => page.locator('#setRows .setLine').nth(2).locator('select').selectOption(''));
  await state('Abschluss · Seite fehlt');
  await both((page) => page.locator('#setRows .setLine').nth(2).locator('select').selectOption('1'));
  await both((page) => page.locator('#setRows .setLine').nth(1).locator('input[type=checkbox]').check());
  await state('Abschluss · bereit');

  const csv = await both(async (page) => {
    const download = page.waitForEvent('download');
    await page.locator('#saveCsv').click();
    const file = await download;
    return { name: file.suggestedFilename(), text: await readFile(await file.path(), 'utf8') };
  });
  report.states++;
  if (csv[0].name !== csv[1].name) record('CSV', '(datei)', `Name ${csv[0].name} → ${csv[1].name}`);
  const rows = csv.map((c) => c.text.split('\r\n'));
  if (rows[0][0] !== rows[1][0]) record('CSV', '(kopfzeile)', `${rows[0][0]} → ${rows[1][0]}`);
  // Cells that come from frame timing are compared as '#', all others exactly.
  const cells = (line) => line.split(';').map((cell, i) => ([6, 7, 11, 12, 13, 14, 15, 16, 18, 19].includes(i) ? masked(cell) : cell));
  const { removed, added } = diffSegments(rows[0].slice(1).map((l) => cells(l).join(';')), rows[1].slice(1).map((l) => cells(l).join(';')));
  for (const s of removed) record('CSV', '(zeile)', `−${s}`);
  for (const s of added) record('CSV', '(zeile)', `+${s}`);

  for (const page of [oldPage, newPage]) {
    await page.locator('#sendWorkout').click();
    await page.locator('#saveStatus').filter({ hasText: 'gespeichert.' }).waitFor({ timeout: 20_000 });
  }
  await state('Abschluss · gesendet');
  const writes = await (await fetch(MOCK + '/__mock/writes')).json();
  if (writes.length !== 2) record('Senden', '(mock)', `${writes.length} Schreibvorgänge statt 2`);
  else {
    const [a, b] = writes.map((w) => w.state.workouts.at(-1));
    if (JSON.stringify(a.entries) !== JSON.stringify(b.entries))
      record('Senden', '(mock)', `Einträge ${JSON.stringify(a.entries)} → ${JSON.stringify(b.entries)}`);
    for (const key of ['name', 'd', 'routineId', 'vol']) {
      if (a[key] !== b[key]) record('Senden', '(mock)', `${key} ${JSON.stringify(a[key])} → ${JSON.stringify(b[key])}`);
    }
  }
  await both((page) => page.locator('#reviewClose').click());
  await state('Abschluss geschlossen');

  // The mock routine in the plan, with a profile for the unknown exercise.
  await both((page) => page.locator('#gymOpen').click());
  await oldPage.locator('#gymToken').fill(TOKEN); // the old dialog forgets the token after each fetch
  await both((page) => page.locator('#gymFetch').click());
  await showing('#gymStatus', 'Routinen geladen');
  await both((page) => page.locator('#gymRoutine').selectOption({ label: 'Mock Oberkörper' }));
  await both((page) => page.locator('#gymApply').click());
  await state('Routine übernommen');
  await both((page) => page.getByLabel('Bewegungsprofil für Spezialübung').selectOption('squat'));
  await state('Routine · Spezialübung zugeordnet');

  // A new training after sending.
  await both((page) => page.locator('#reviewQuick').click());
  await both((page) => page.locator('#newSession').click());
  await state('Neues Training');

  for (const e of errors) record('Seite', '(fehler)', e);
} catch (error) {
  // A step that cannot run is a deviation too; the states compared so far are still printed.
  record('Ablauf', '(abbruch)', error.message.split('\n')[0]);
} finally {
  await browser?.close();
  for (const child of children) child.kill();
  rmSync(dataDir, { recursive: true, force: true });
}

console.log(`\nVerglichene Zustände: ${report.states}`);
console.log(`Zeitabhängige Werte nur in Ziffern verschieden: ${report.timing}`);
console.log(`\nErlaubte Abweichungen (${report.allowedDeviations.length}):`);
for (const line of report.allowedDeviations) console.log('  ' + line);
console.log(`\nAbweichungen (${report.deviations.length}):`);
for (const line of report.deviations) console.log('  ' + line);
process.exitCode = report.deviations.length ? 1 : 0;
