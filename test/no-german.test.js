// Guard: user-visible German text belongs in shared/locales, not in the code.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, dirname, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
// The name matcher and the fallback names of openGym exercise ids stand in for openGym data.
const SKIP = new Set(['shared/plans.js'])

function files(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) {
      if (!['locales', 'vendor', 'node_modules'].includes(name)) files(path, out)
    } else if (/\.(js|svelte)$/.test(name)) out.push(path)
  }
  return out
}

// Comments may stay German; they are not shown to users.
const stripComments = (text) =>
  text
    .replace(/<!--[\s\S]*?-->/g, (m) => m.replace(/[^\n]/g, ' '))
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
    .replace(/(^|[^:'"`\\])\/\/.*$/gm, '$1')

const GERMAN = /[äöüÄÖÜß]|\b(und|nicht|oder|mit|für|der|die|das|ein|eine|ist|Satz|Sätze|Übung|Übungen|Gewicht|Wiederholung|Kamera|Seite|speichern|laden|prüfen|wählen|Auswertung|Verwerfen|Fortsetzen|Weiter|Zurück|Fokus|Ziel|Wdh|Abbrechen|Bereit|Pause|Links|Rechts|Hochkant|Messen)\b/

test('no German text outside the catalogs', () => {
  const found = []
  for (const file of [...files(join(ROOT, 'web/src')), ...files(join(ROOT, 'shared'))]) {
    const rel = relative(ROOT, file)
    if (SKIP.has(rel)) continue
    stripComments(readFileSync(file, 'utf8'))
      .split('\n')
      .forEach((line, i) => {
        if (GERMAN.test(line)) found.push(`${rel}:${i + 1}: ${line.trim().slice(0, 100)}`)
      })
  }
  assert.deepEqual(found, [])
})

test('server messages are English', () => {
  const found = []
  for (const file of files(join(ROOT, 'server'))) {
    const rel = relative(ROOT, file)
    stripComments(readFileSync(file, 'utf8'))
      .split('\n')
      .forEach((line, i) => {
        // The old compose placeholder is still rejected.
        if (GERMAN.test(line) && !line.includes("'ÄNDERE-MICH'")) found.push(`${rel}:${i + 1}: ${line.trim().slice(0, 100)}`)
      })
  }
  assert.deepEqual(found, [])
})
