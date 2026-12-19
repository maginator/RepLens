// Translations from bundled JSON catalogs. No DOM, no Svelte: used by the browser, shared/ and tests.
// Adding a language: one catalog in ./locales, one import and one entry in `catalogs` below.
import en from './locales/en.json' with { type: 'json' }
import de from './locales/de.json' with { type: 'json' }

export const FALLBACK = 'en'
export const catalogs = { en, de }

let current = FALLBACK
const plurals = new Map()
const warned = new Set()

export function registerCatalog(code, data) {
  catalogs[code] = data
}

export function languages() {
  return Object.entries(catalogs).map(([code, data]) => ({ code, name: data._meta?.name ?? code }))
}

export function language() {
  return current
}

export function setLanguage(code) {
  current = Object.hasOwn(catalogs, code) ? code : FALLBACK
  return current
}

// First browser language whose primary subtag has a catalog, otherwise English.
export function matchLanguage(preferred = []) {
  for (const tag of preferred) {
    const code = String(tag).toLowerCase().split('-')[0]
    if (Object.hasOwn(catalogs, code)) return code
  }
  return FALLBACK
}

function lookup(catalog, key) {
  let node = catalog
  for (const part of key.split('.')) {
    if (node == null || typeof node !== 'object') return undefined
    node = node[part]
  }
  return node
}

function pluralRules(code) {
  if (!plurals.has(code)) plurals.set(code, new Intl.PluralRules(code))
  return plurals.get(code)
}

function fill(text, params) {
  return text.replace(/\{(\w+)\}/g, (match, name) => (params && name in params ? String(params[name]) : match))
}

// Whether a key has a text in the active language or in English.
export function hasText(key) {
  return [current, FALLBACK].some((code) => {
    const value = lookup(catalogs[code], key)
    return typeof value === 'string' || typeof value?.other === 'string'
  })
}

// Text for a dotted key in the active language, English when the active catalog lacks it.
export function t(key, params) {
  for (const code of [current, FALLBACK]) {
    const value = lookup(catalogs[code], key)
    if (typeof value === 'string') return fill(value, params)
    if (value && typeof value === 'object' && typeof value.other === 'string') {
      const form = pluralRules(code).select(Number(params?.count ?? 0))
      return fill(value[form] ?? value.other, params)
    }
  }
  if (!warned.has(key)) {
    warned.add(key)
    console.warn('Missing translation: ' + key)
  }
  return key
}

export function formatNumber(x, decimals) {
  const fixed = decimals == null ? {} : { minimumFractionDigits: decimals, maximumFractionDigits: decimals }
  return new Intl.NumberFormat(current, { useGrouping: false, ...fixed }).format(x)
}

export function formatDate(date, options) {
  return new Intl.DateTimeFormat(current, options).format(date)
}

export function validCsvFormat(csv) {
  return [',', ';', '\t'].includes(csv?.separator) && ['.', ','].includes(csv?.decimal) && csv.separator !== csv.decimal
}

export function csvFormat() {
  const preferred = catalogs[current]._meta?.csv
  const csv = validCsvFormat(preferred) ? preferred : catalogs[FALLBACK]._meta.csv
  return { separator: csv.separator, decimal: csv.decimal }
}
