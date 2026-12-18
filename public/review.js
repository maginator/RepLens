import { $, put } from './ui.js'
import { exercises, isTimed } from '../shared/exercises.js'
import { defaultId } from '../shared/plans.js'

const dialog = $('review')
const offline = location.protocol === 'file:'
let access = null,
  uid = crypto.randomUUID(),
  sent = false,
  sending = false
export function rememberServer(base, token) {
  access = { base, token }
  $('saveBase').value = base
}
export function forgetServer() {
  access = null
  $('saveToken').value = ''
}
export const finished = () => sent
const checked = (rows) => rows.filter((r) => r.include)
const errors = {
  400: 'Prüfe Serveradresse und API-Token.',
  401: 'Das Token ist ungültig oder abgelaufen.',
  403: 'Für dieses Token fehlt „Workouts · Direkt ändern“. Bitte ein passendes Token eintragen.',
  404: 'Die API ist unter dieser Serveradresse nicht verfügbar.',
  409: 'Der Verlauf hat sich geändert. Prüfe den Eintrag in openGym vor einem neuen Versuch.',
  412: 'Einheit stimmt nicht mit openGym überein. Prüfe kg und lb.',
  413: 'Der Trainingsverlauf ist für die Übertragung zu groß.',
  422: 'Prüfe Werte, Seiten und Einheiten. Ein Workout darf maximal 24 Stunden umfassen.',
  429: 'Zu viele Anfragen. Bitte später noch einmal versuchen.',
}
function line(r, index, refresh) {
  const el = document.createElement('div')
  el.className = 'setLine'
  const label = document.createElement('label')
  const toggle = document.createElement('input')
  toggle.type = 'checkbox'
  toggle.checked = r.include
  toggle.disabled = sent
  const text = document.createElement('span')
  const title = document.createElement('strong')
  title.textContent = r.slot?.name || exercises[r.id].name
  const note = document.createElement('small')
  note.textContent =
    'Satz ' +
    (index + 1) +
    ' · erkannt ' +
    r.detected.toLocaleString('de-DE') +
    (isTimed(r.id) ? ' s' : '')
  text.append(title, note)
  label.append(toggle, text)
  el.append(label)
  if (r.slot?.side) {
    const picker = document.createElement('select')
    picker.setAttribute('aria-label', 'Seite für Satz ' + (index + 1))
    picker.add(new Option('Seite wählen', ''))
    picker.add(new Option('Links', '0'))
    picker.add(new Option('Rechts', '1'))
    picker.value = r.side ?? ''
    picker.disabled = sent
    picker.onchange = () => {
      r.side = picker.value === '' ? null : Number(picker.value)
      refresh()
    }
    label.insertAdjacentElement('afterend', picker)
    el.classList.add('hasSide')
  }
  const inputs = []
  function field(key, caption, max, step) {
    const cell = document.createElement('label'),
      input = document.createElement('input')
    cell.textContent = caption
    input.type = 'number'
    input.min = key === 'weight' ? 0 : 1
    input.max = max
    input.step = step
    input.required = true
    input.value = r[key] ?? ''
    input.oninput = () => {
      if (input.validity.valid) r[key] = input.valueAsNumber
      refresh()
    }
    inputs.push(input)
    cell.append(input)
    el.append(cell)
  }
  field(
    'count',
    isTimed(r.id) ? 'Sekunden' : 'Wdh.',
    isTimed(r.id) ? 21600 : 1000,
    isTimed(r.id) ? '0.1' : '1',
  )
  field(
    'weight',
    r.unit +
      (r.slot?.dbLoad === 'each' ? ' je Hantel' : r.slot?.dbLoad === 'total' ? ' gesamt' : ''),
    r.unit === 'lb' ? 4409 : 2000,
    'any',
  )
  const update = () => {
    r.include = toggle.checked
    el.classList.toggle('skip', !toggle.checked)
    inputs.forEach((input) => (input.disabled = sent || !r.include))
  }
  toggle.onchange = () => {
    update()
    refresh()
  }
  update()
  return el
}

function payload(sets) {
  const entries = checked(sets)
  return {
    id: 'replens-' + uid,
    name: entries[0].planTitle,
    unit: entries[0].unit,
    rows: entries.map((r) => ({
      profile: r.id,
      id: r.slot?.gymId || defaultId(r.id),
      group: JSON.stringify([r.slot?.routineId || '', r.slot?.key || r.id]),
      count: r.count,
      weight: r.weight,
      side: r.slot?.side ? (r.side === 0 ? 'L' : 'R') : null,
      dbLoad: r.slot?.dbLoad,
      routineId: r.slot?.routineId,
      start: r.start,
      end: r.end,
    })),
  }
}
export function initReview(sets, changed, reset) {
  const button = $('sendWorkout')
  function refresh() {
    const rows = checked(sets)
    const units = new Set(rows.map((r) => r.unit))
    const error = !rows.length
      ? 'Wähle mindestens einen Satz aus.'
      : units.size > 1
        ? 'Wähle Sätze mit derselben Gewichtseinheit aus.'
        : rows.some((r) => r.slot?.side && r.side == null)
          ? 'Bitte wähle für den einseitigen Satz links oder rechts.'
          : rows.some((r) => !r.slot?.gymId && !defaultId(r.id))
            ? 'Für eine Übung fehlt die Zuordnung zu openGym.'
            : $('setRows').querySelector(':invalid')
              ? 'Prüfe die markierten Werte.'
              : ''
    put('reviewTotal', rows.length + ' / ' + sets.length + ' ausgewählt')
    put('saveStatus', sent ? 'In openGym gespeichert.' : error)
    button.disabled = !!error || sent || sending
  }
  function open() {
    if (!sets.length) return
    $('setRows').replaceChildren(...sets.map((r, i) => line(r, i, refresh)))
    $('destination').hidden = offline || sent
    $('saveCsv').hidden = false
    $('credentials').open = !access
    put(
      'destinationText',
      access ? 'Ziel · ' + new URL(access.base).host : 'Zum Senden mit openGym verbinden.',
    )
    put('credentialsText', access ? 'Zugang wechseln' : 'Zugang eingeben')
    button.hidden = offline || sent
    $('reviewIntro').hidden = sent
    refresh()
    if (!dialog.open) dialog.showModal()
  }
  for (const id of ['reviewOpen', 'reviewQuick', 'reviewReport']) $(id).onclick = open
  $('saveCsv').onclick = () => $('export').click()
  $('reviewClose').onclick = () => dialog.close()
  dialog.oncancel = (e) => {
    if (sending) e.preventDefault()
  }
  dialog.onclose = () => {
    $('saveToken').value = ''
    changed()
  }
  $('newSession').onclick = () => {
    if (
      !sent &&
      !confirm('Neues Training starten? Alle bisherigen Sätze werden aus diesem Tab entfernt.')
    )
      return
    sent = false
    uid = crypto.randomUUID()
    sets.length = 0
    forgetServer()
    reset()
    dialog.close()
  }
  button.onclick = async () => {
    if (sent || sending) return
    refresh()
    if (button.disabled) return
    const base = $('saveBase').value.trim(),
      token = $('saveToken').value.trim() || (base === access?.base ? access.token : '')
    if (!base || !token) {
      $('credentials').open = true
      put('saveStatus', 'Trage Serveradresse und Token ein.')
      return
    }
    sending = true
    dialog.querySelectorAll('button,input,select').forEach((el) => {
      if (!el.disabled) {
        el.dataset.pending = '1'
        el.disabled = true
      }
    })
    put('saveStatus', 'Training wird gespeichert …')
    let result
    try {
      const response = await fetch('/api/workout', {
        method: 'POST',
        headers: { 'X-RepLens': '1', 'Content-Type': 'application/json' },
        cache: 'no-store',
        redirect: 'error',
        body: JSON.stringify({ base, token, session: payload(sets) }),
      })
      if (!response.ok) {
        if ([400, 401, 403, 404].includes(response.status)) $('credentials').open = true
        throw Error(
          errors[response.status] ||
            'Speichern nicht bestätigt. Prüfe die Verbindung und versuche es erneut.',
        )
      }
      result = await response.json()
      if (!result.ok) throw Error('Keine Bestätigung erhalten.')
      sent = true
      forgetServer()
    } catch (e) {
      put(
        'saveStatus',
        e instanceof TypeError ? 'Verbindung unterbrochen. Versuche es erneut.' : e.message,
      )
    } finally {
      sending = false
      dialog.querySelectorAll('[data-pending]').forEach((el) => {
        el.disabled = false
        delete el.dataset.pending
      })
      if (sent) {
        open()
        put(
          'saveStatus',
          result.duplicate
            ? 'Dieses Training ist bereits in openGym gespeichert.'
            : 'Training erfolgreich in openGym gespeichert.',
        )
        changed()
      }
    }
  }
}
