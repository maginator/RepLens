import { exercises, isTimed } from './exercises.js'
import { planFromRoutine, defaultId } from './plans.js'
import { isPersonal } from './calibration.js'
import { t, languages } from './i18n.js'

// Local-only. Never store the server token, stream URL, video or raw landmarks.
export async function serverScope(base) {
  const bytes = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(new URL(base).href.replace(/\/+$/, '')),
  )
  return [...new Uint8Array(bytes)].slice(0, 12).join('-')
}
export const PREF_PREFIX = 'replens.1.'
export const LEGACY_PREFIX = 'satzwerk.1.'
// Where values persist is up to the host: browser storage, the server API, or memory.
const memory = new Map()
let store = {
  get: (key) => memory.get(key) ?? null,
  set: (key, value) => (value == null ? memory.delete(key) : memory.set(key, value), true),
}
export function setPreferenceStore(next) {
  store = next
}
function readSetting(key) {
  try {
    return store.get(key) ?? null
  } catch {
    return null
  }
}
function saveSetting(key, value) {
  try {
    return store.set(key, value)
  } catch {
    return false
  }
}
const prefKey = (...parts) => PREF_PREFIX + JSON.stringify(parts)
const heightKey = prefKey('height')
export function accountHeight() {
  const cm = readSetting(heightKey)
  return Number.isInteger(cm) && cm >= 90 && cm <= 240 ? cm : null
}
export function saveHeight(cm) {
  if (cm !== null && (!Number.isInteger(cm) || cm < 90 || cm > 240)) return false
  return saveSetting(heightKey, cm)
}
const languageKey = prefKey('language')
const bundled = (code) => languages().some((l) => l.code === code)
export function accountLanguage() {
  const code = readSetting(languageKey)
  return bundled(code) ? code : null
}
export function saveLanguage(code) {
  if (code !== null && !bundled(code)) return false
  return saveSetting(languageKey, code)
}
const mapKey = (scope, id, timed) => prefKey('mapping', scope, id, timed)
export function resolveRoutine(data, routine) {
  return planFromRoutine(routine, data.unit, (id, timed) =>
    readSetting(mapKey(data.scope, id, timed)),
  )
}
export function changeMapping(scope, item, id) {
  return saveSetting(mapKey(scope, item.gymId, item.timed), id || null)
}
function personalKey(scope, item, id, side) {
  return prefKey('calibration', scope, item?.gymId || defaultId(id), id, side)
}
export function personalSettings(scope, item, id, side) {
  const key = personalKey(scope, item, id, side)
  const data = readSetting(key)
  return { data: isPersonal(id, data) ? data : null, save: (value) => saveSetting(key, value) }
}
export function profileLabel(id) {
  return id === 'hold' ? t('mapping.sidePlank') : exercises[id].name
}

export function mappingPicker(item, changed) {
  const picker = document.createElement('select')
  picker.className = 'mapping'
  picker.setAttribute('aria-label', t('mapping.label', { name: item.name }))
  picker.add(
    new Option(
      item.automatic
        ? t('mapping.auto', { name: profileLabel(item.automatic) })
        : item.suggestion
          ? t('mapping.check', { name: profileLabel(item.suggestion) })
          : t('mapping.choose'),
      '',
    ),
  )
  for (const id of Object.keys(exercises)) {
    if (isTimed(id) === item.timed)
      picker.add(new Option(item.suggestion === id ? t('mapping.suggestion', { name: profileLabel(id) }) : profileLabel(id), id))
  }
  picker.value = item.manual ? item.profile : ''
  picker.onchange = () => changed(picker.value)
  return picker
}
