// Checks the translation catalogs. `npm run i18n:check` prints a report; tests use the functions.
import { validCsvFormat } from '../shared/i18n.js'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const CATEGORIES = new Set(['zero', 'one', 'two', 'few', 'many', 'other'])
// Languages that ship and must be complete. Contributed ones may fall back to English.
export const COMPLETE = ['en', 'de']

const isPlural = (value) =>
  value && typeof value === 'object' && Object.keys(value).length > 0 &&
  Object.entries(value).every(([k, v]) => CATEGORIES.has(k) && typeof v === 'string')

// Leaves of a catalog as dotted key → string or plural object. _meta is not a text.
function flatten(node, prefix = '', out = new Map()) {
  for (const [key, value] of Object.entries(node)) {
    if (!prefix && key === '_meta') continue
    const path = prefix ? prefix + '.' + key : key
    if (typeof value === 'string' || isPlural(value)) out.set(path, value)
    else if (value && typeof value === 'object') flatten(value, path, out)
    else out.set(path, value)
  }
  return out
}

const placeholders = (value) => {
  const texts = typeof value === 'string' ? [value] : Object.values(value ?? {})
  return [...new Set(texts.flatMap((text) => [...String(text).matchAll(/\{(\w+)\}/g)].map((m) => m[1])))].sort()
}

export function checkCatalogs(catalogs) {
  const errors = []
  const missing = {}
  const english = flatten(catalogs.en)
  for (const [code, catalog] of Object.entries(catalogs)) {
    if (!catalog._meta?.name) errors.push(`${code}: _meta.name — missing`)
    if (catalog._meta?.csv !== undefined && !validCsvFormat(catalog._meta.csv))
      errors.push(`${code}: _meta.csv — choose a separator and a different decimal mark`)
    const keys = flatten(catalog)
    for (const [key, value] of keys) {
      if (typeof value !== 'string' && !isPlural(value)) {
        errors.push(`${code}: ${key} — must be a text or a plural object`)
        continue
      }
      if (isPlural(value) && typeof value.other !== 'string')
        errors.push(`${code}: ${key} — plural needs an "other" form`)
      if (code === 'en') continue
      if (!english.has(key)) {
        errors.push(`${code}: ${key} — not in English (extra key)`)
        continue
      }
      if (placeholders(value).join() !== placeholders(english.get(key)).join())
        errors.push(`${code}: ${key} — placeholders differ from English (${placeholders(english.get(key)).join(', ') || 'none'})`)
    }
    if (code === 'en') continue
    const absent = [...english.keys()].filter((key) => !keys.has(key))
    if (COMPLETE.includes(code)) for (const key of absent) errors.push(`${code}: ${key} — missing (${code} must be complete)`)
    else if (absent.length) missing[code] = absent
  }
  return { errors, missing }
}

// Static keys of t('…') calls. With groups (the top-level catalog keys), every quoted string
// that looks like a key of one of those groups counts too, so keys picked by a condition are found.
// Keys built by concatenation or template literals are dynamic and checked elsewhere.
export function usedKeys(source, groups = null) {
  const keys = [...source.matchAll(/\bt\(\s*(['"])([\w.-]+)\1/g)].map((m) => m[2])
  if (groups)
    for (const m of source.matchAll(/(['"])([a-zA-Z][\w-]*(?:\.[\w-]+)+)\1/g))
      if (groups.includes(m[2].split('.')[0]) && !keys.includes(m[2])) keys.push(m[2])
  return keys.filter((key) => !key.endsWith('.'))
}

function files(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) {
      if (name !== 'locales' && name !== 'vendor' && name !== 'node_modules') files(path, out)
    } else if (/\.(js|svelte)$/.test(name)) out.push(path)
  }
  return out
}

// Every key the code needs: static t() keys, exercise texts and the error codes the server sends.
export async function codeKeys() {
  const keys = new Set()
  const { catalogs } = await import(pathToFileURL(join(ROOT, 'shared/i18n.js')).href)
  const groups = Object.keys(catalogs.en).filter((key) => key !== '_meta')
  for (const file of [...files(join(ROOT, 'web/src')), ...files(join(ROOT, 'shared'))])
    for (const key of usedKeys(readFileSync(file, 'utf8'), groups)) keys.add(key)
  const { exercises } = await import(pathToFileURL(join(ROOT, 'shared/exercises.js')).href)
  for (const id of Object.keys(exercises))
    for (const field of ['name', 'guide', 'first', 'second', 'pathName']) keys.add(`exercises.${id}.${field}`)
  for (const file of files(join(ROOT, 'server')))
    for (const m of readFileSync(file, 'utf8').matchAll(/error: '([a-z0-9-]+)'/g)) keys.add('errors.' + m[1])
  for (const code of ['network', 'unknown', 'origin']) keys.add('errors.' + code)
  return [...keys].sort()
}

async function main() {
  const { catalogs } = await import(pathToFileURL(join(ROOT, 'shared/i18n.js')).href)
  const { errors, missing } = checkCatalogs(catalogs)
  const english = flatten(catalogs.en)
  const used = new Set(await codeKeys())
  const undefinedKeys = [...used].filter((key) => !english.has(key))
  const unused = [...english.keys()].filter((key) => !used.has(key) && !key.startsWith('test.'))
  for (const key of undefinedKeys) errors.push(`en: ${key} — used in code but missing`)
  for (const line of errors) console.log('error   ' + line)
  for (const [code, keys] of Object.entries(missing))
    console.log(`missing ${code}: ${keys.length} key(s) fall back to English: ${keys.join(', ')}`)
  if (unused.length) console.log(`unused  ${unused.length} key(s): ${unused.join(', ')}`)
  console.log(errors.length ? `${errors.length} error(s)` : 'Catalogs OK')
  process.exitCode = errors.length ? 1 : 0
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await main()
