import { exercises, isTimed } from './exercises.js'
import { planFromRoutine, defaultId } from './plans.js'
import { isPersonal } from './calibration.js'

// Local-only. Never store the server token, stream URL, video or raw landmarks.
export async function serverScope(base) {
  const bytes = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(new URL(base).href.replace(/\/+$/, '')),
  )
  return [...new Uint8Array(bytes)].slice(0, 12).join('-')
}
const sessionValues = new Map()
const prefix = 'replens.1.'
// Versions before the rename stored the same values under this prefix.
// They move to the new key on first read, so mappings and calibrations survive.
const legacy = (key) => 'satzwerk.1.' + key.slice(prefix.length)
function readSetting(key) {
  if (sessionValues.has(key)) return sessionValues.get(key)
  try {
    const stored = localStorage.getItem(key)
    if (stored !== null) return JSON.parse(stored)
    const old = localStorage.getItem(legacy(key))
    if (old === null) return null
    localStorage.setItem(key, old)
    localStorage.removeItem(legacy(key))
    return JSON.parse(old)
  } catch {
    return null
  }
}
function saveSetting(key, value) {
  sessionValues.set(key, value)
  try {
    localStorage.removeItem(legacy(key))
    if (value == null) localStorage.removeItem(key)
    else localStorage.setItem(key, JSON.stringify(value))
    return true
  } catch {
    return false
  }
}
const prefKey = (...parts) => prefix + JSON.stringify(parts)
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
export function mappingPicker(item, changed) {
  const picker = document.createElement('select')
  picker.className = 'mapping'
  picker.setAttribute('aria-label', 'Bewegungsprofil für ' + item.name)
  const label = (id) => (id === 'hold' ? 'Seitstütz' : exercises[id].name)
  picker.add(
    new Option(
      item.automatic
        ? 'Auto · ' + label(item.automatic)
        : item.suggestion
          ? 'Prüfen · ' + label(item.suggestion) + '?'
          : 'Profil wählen …',
      '',
    ),
  )
  for (const id of Object.keys(exercises)) {
    if (isTimed(id) === item.timed)
      picker.add(new Option((item.suggestion === id ? 'Vorschlag · ' : '') + label(id), id))
  }
  picker.value = item.manual ? item.profile : ''
  picker.onchange = () => changed(picker.value)
  return picker
}
