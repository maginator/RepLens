// Preferences (profile mappings, personal calibration) live on the server. The store keeps a
// copy for synchronous reads; writes update it at once and reach the server in the background.
import { api } from './api.js'
import { PREF_PREFIX, LEGACY_PREFIX, setPreferenceStore } from '../../../shared/preferences.js'

const path = (key) => '/api/preferences/' + encodeURIComponent(key)

// set() returns a promise of whether the server stored the value. It never rejects.
export function serverPreferenceStore(initial = {}) {
  const cache = new Map(Object.entries(initial))
  return {
    get: (key) => cache.get(key) ?? null,
    set(key, value) {
      if (value == null) cache.delete(key)
      else cache.set(key, value)
      const request = value == null ? api('DELETE', path(key)) : api('PUT', path(key), { value })
      return request.then(
        () => true,
        () => false,
      )
    },
  }
}

// Moves preferences that older versions kept in this browser to the server, then removes
// them locally. Returns how many new entries the server took over.
export async function importLegacyPreferences(storage = localStorage) {
  const entries = {}
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i)
    if (!key?.startsWith(PREF_PREFIX) && !key?.startsWith(LEGACY_PREFIX)) continue
    try {
      entries[key] = JSON.parse(storage.getItem(key))
    } catch {
      // not written by RepLens; leave it alone
    }
  }
  const keys = Object.keys(entries)
  if (!keys.length) return 0
  const { imported } = await api('POST', '/api/preferences/import', { entries })
  for (const key of keys) storage.removeItem(key)
  return imported
}

// After sign-in: import old browser values once, then read everything from the server.
export async function installServerPreferences() {
  try {
    await importLegacyPreferences()
  } catch {
    // the values stay in the browser and are offered again after the next sign-in
  }
  let initial = {}
  try {
    initial = await api('GET', '/api/preferences')
  } catch {
    // start empty; changes are still sent to the server
  }
  setPreferenceStore(serverPreferenceStore(initial))
}
