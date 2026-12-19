// The active language of the web app. Before sign-in: the cached choice, else the browser
// language. After sign-in: the account's language from the server, which also updates the cache.
import { setLanguage, matchLanguage, languages } from '../../../shared/i18n.js'
import { accountLanguage, saveLanguage } from '../../../shared/preferences.js'

const CACHE = 'replens.language'
export const ui = $state({ code: 'en' })

function apply(code) {
  ui.code = setLanguage(code)
  document.documentElement.lang = ui.code
  try {
    localStorage.setItem(CACHE, ui.code)
  } catch {
    // private mode: the browser language is used next time
  }
}

const bundled = (code) => languages().some((l) => l.code === code)

export function startLanguage() {
  let cached = null
  try {
    cached = localStorage.getItem(CACHE)
  } catch {
    // no storage
  }
  ui.code = setLanguage(bundled(cached) ? cached : matchLanguage(navigator.languages ?? [navigator.language]))
  document.documentElement.lang = ui.code
}

// After the preferences have loaded: a valid server value wins.
export function applyServerLanguage() {
  const code = accountLanguage()
  if (code && code !== ui.code) apply(code)
}

// Saves the choice on the server first. Nothing changes when that fails.
export async function chooseLanguage(code) {
  if (!bundled(code)) return false
  const previous = accountLanguage()
  if (!(await saveLanguage(code))) {
    saveLanguage(previous) // put the local copy back; the server still has the old value
    return false
  }
  apply(code)
  return true
}
