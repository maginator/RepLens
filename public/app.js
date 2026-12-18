import { initReview, rememberServer, forgetServer, finished } from './review.js'
import { readCamera } from './rtsp.js'
import { loadPose } from './pose.js'
import { renderReport } from './reports.js'
import { $, put, num, sec, deg } from './ui.js'
import { visible, drawOverlay, drawGraph } from './drawing.js'
import { frameGeometry, requestPortrait } from '../shared/camera.js'
import { angle, quality } from '../shared/motion.js'
import { Lesson, validHold, tilt, jointSample } from '../shared/calibration.js'
import {
  mappingPicker,
  resolveRoutine,
  changeMapping,
  personalSettings,
  serverScope,
  setPreferenceStore,
} from '../shared/preferences.js'
import { exercises, plank, torso, isTimed } from '../shared/exercises.js'
import { initialPlan, scheduled } from '../shared/plans.js'
import { SetFlow, exerciseFor, pickSide } from '../shared/setflow.js'
import { PlanState, slotResult, progressText, routineSummary } from '../shared/planstate.js'
import {
  time,
  exerciseTexts,
  phaseLabels,
  tuneLabel,
  repCue,
  holdCue,
  loadLabel,
  personalTexts,
  csvRows,
  csvText,
} from '../shared/texts.js'

// The browser keeps preferences in localStorage until the server takes over.
setPreferenceStore({
  get: (key) => {
    const stored = localStorage.getItem(key)
    return stored === null ? null : JSON.parse(stored)
  },
  set: (key, value) => {
    if (value == null) localStorage.removeItem(key)
    else localStorage.setItem(key, JSON.stringify(value))
    return true
  },
})

// Page state. Each object is owned by this module; the review dialog shares sets.
const flow = new SetFlow() // set in progress: mode, exercise, timing, side
const plan = new PlanState() // plan in use and imported openGym data
const sets = [] // recorded sets of this training
// Camera and pose model. token invalidates callbacks of an older connection.
const source = {
  pose: null,
  stream: null,
  receiver: null, // AbortController of the RTSP receiver
  token: 0,
  videoTime: -1,
  lastProcess: 0,
  wake: null,
  scale: null, // cm per normalised image height, from the scale calibration
}
const trust = { pending: '', accepted: '' } // RTSPS certificate fingerprints
let shownLoad = '' // loadKey() whose weight is in the weight field

function assignProfile(item, id) {
  const stored = changeMapping(plan.active.data.scope, item, id)
  const current = ex.value
  plan.remap()
  exerciseChoices()
  const updated = plan.slot(item.key)
  if (updated.profile) selectExercise(updated)
  else {
    ex.value = [...ex.options].some((o) => o.value === current) ? current : ex.options[0].value
    ex.onchange()
  }
  if (!stored) message('Browserspeicher nicht verfügbar. Zuordnung gilt nur für diesen Tab.')
}
const selectedSlot = () => plan.slot(ex.value)
const profile = () => selectedSlot()?.profile || ex.value
const completed = (item, s) => plan.completed(sets, item, s)
const info = (item) => plan.info(sets, item)
function planView() {
  let next,
    done = 0
  const busy = active() || flow.mode === 'loading'
  $('routine').replaceChildren()
  put('planTitle', plan.title)
  put('sessionName', plan.title)
  put('setCount', sets.length)
  $('reviewQuick').hidden = !sets.length
  for (const key of ['reviewOpen', 'reviewQuick', 'reviewReport'])
    $(key).disabled = busy || !sets.length
  $('correct').disabled = finished() || busy
  $('actual').disabled = finished() || busy
  $('gymOpen').disabled = busy
  for (const item of plan.slots) {
    const sides = item.side ? [0, 1] : [0]
    const items = sides.flatMap((s) => completed(item, s).slice(0, item.sets))
    const full = item.profile && items.length === item.sets * sides.length
    if (item.profile && !full && !next) next = item
    if (full) done++
    const tr = document.createElement('tr'),
      cell = tr.insertCell()
    if (item.profile) {
      const btn = document.createElement('button')
      btn.textContent = item.name
      btn.disabled = busy
      btn.onclick = () => selectExercise(item)
      cell.append(btn)
    } else cell.textContent = item.name
    if (item.eligible) {
      const picker = mappingPicker(item, (id) => assignProfile(item, id))
      picker.disabled = busy
      cell.append(picker)
    }
    tr.classList.toggle('chosen', item.key === ex.value)
    const result = slotResult(item, items, full)
    for (const val of [item.goal, item.load, item.profile ? info(item) : '–', result])
      tr.insertCell().textContent = val
    $('routine').append(tr)
  }
  const supported = plan.slots.filter((s) => s.profile).length
  put('progress', progressText(done, supported, plan.slots.length))
  const current = selectedSlot()
  put(
    'target',
    current ? current.goal + ' · ' + current.load + '  |  ' + info(current) : 'Freies Training',
  )
  $('next').hidden = !next || busy
  if (next) {
    const suffix = next.side ? (plan.nextSide(sets, next) ? ' · rechts' : ' · links') : ''
    put('next', 'Weiter · ' + next.name + suffix)
    $('next').onclick = () => selectExercise(next)
  }
}
function selectExercise(item) {
  ex.value = item.key
  $('side').value = item.side ? String(plan.nextSide(sets, item)) : 'auto'
  ex.onchange()
  $('screen').scrollIntoView({ block: 'center', behavior: 'smooth' })
}
function exerciseChoices() {
  ex.replaceChildren()
  const group = document.createElement('optgroup')
  group.label = plan.title
  for (const item of plan.slots) if (item.profile) group.append(new Option(item.name, item.key))
  if (group.children.length) ex.append(group)
  const free = document.createElement('optgroup')
  free.label = 'Weitere Übungen'
  for (const [id, value] of Object.entries(exercises))
    if (plan.active || !plan.slots.some((item) => item.profile === id))
      free.append(new Option(value.name, id))
  ex.append(free)
}
const gym = $('gym'),
  routineList = $('gymRoutine')
function gymStatus(msg) {
  put('gymStatus', msg)
}
function previewPlan() {
  const candidate = plan.imported?.routines[routineList.value]
  const items = candidate ? resolveRoutine(plan.imported, candidate) : initialPlan
  $('mapHint').hidden = !candidate
  put('gymSummary', routineSummary(items))
  $('gymApply').disabled = !items.length
}
$('gymOpen').onclick = () => {
  gym.showModal()
  previewPlan()
}
$('gymClose').onclick = () => gym.close()
gym.onclose = () => {
  $('gymToken').value = ''
}
routineList.onchange = previewPlan
$('gymFetch').onclick = async () => {
  const base = $('gymServer').value.trim(),
    token = $('gymToken').value.trim()
  if (!base || !token) {
    gymStatus('Bitte Serveradresse und API-Token eingeben.')
    return
  }
  $('gymFetch').disabled = true
  $('gymApply').disabled = true
  routineList.disabled = true
  gymStatus('Routinen werden geladen …')
  try {
    const result = await fetch('/api/opengym', {
      method: 'POST',
      headers: { 'X-RepLens': '1', 'Content-Type': 'application/json' },
      body: JSON.stringify({ base, token }),
      redirect: 'error',
      cache: 'no-store',
    })
    if (!result.ok)
      throw Error(
        {
          400: 'Prüfe die HTTPS-Adresse und das vollständige API-Token mit ogt_ am Anfang.',
          401: 'Token abgelaufen oder ungültig.',
          403: 'Das Token benötigt Leserechte für Pläne und Routinen.',
          404: 'API nicht gefunden. Prüfe Serveradresse, Version und ob API-Tokens aktiviert sind.',
          413: 'Die Antwort ist zu groß. Verwende ein Token nur für Pläne und Routinen.',
          429: 'Zu viele Anfragen. Versuche es in einer Minute erneut.',
        }[result.status] || 'Server nicht erreichbar. Prüfe HTTPS-Adresse und Zertifikat.',
      )
    const data = await result.json()
    data.scope = await serverScope(base)
    plan.imported = data
    rememberServer(base, token)
    const today = scheduled(data)
    routineList.replaceChildren(new Option('Einfacher Start · Standard', ''))
    data.routines.forEach((r, i) =>
      routineList.add(new Option((r.id === today ? 'Heute · ' : '') + r.name, String(i))),
    )
    routineList.value = data.routines.length
      ? String(
          Math.max(
            0,
            data.routines.findIndex((r) => r.id === today),
          ),
        )
      : ''
    gymStatus(
      data.routines.length
        ? data.routines.length +
            ' Routinen geladen.' +
            (today === 'rest' ? ' Heute ist ein Ruhetag.' : '')
        : 'Keine Routinen gefunden. Prüfe die Synchronisierung und die Leserechte.',
    )
  } catch (err) {
    gymStatus(err instanceof TypeError ? 'RepLens-Server nicht erreichbar.' : err.message)
  } finally {
    $('gymToken').value = ''
    $('gymFetch').disabled = false
    routineList.disabled = false
    previewPlan()
  }
}
$('gymApply').onclick = () => {
  const index = routineList.value,
    r = plan.imported?.routines[index]
  plan.apply(r)
  gym.close()
  exerciseChoices()
  const first = plan.slots.find((item) => item.profile)
  if (first) selectExercise(first)
  else {
    ex.onchange()
    $('planbox').scrollIntoView({ block: 'start' })
    message(
      'Prüfe die Bewegungsprofile im Plan. Bei einfachen Satzvorgaben kannst du selbst ein Profil wählen.',
    )
  }
}
const video = $('video'),
  camera = $('camera'),
  ex = $('exercise'),
  layer = $('layer'),
  chart = $('chart'),
  now = () => performance.now() / 1000
const weight = $('weight')
function loadKey() {
  return JSON.stringify([plan.key, ex.value])
}
function focusMode(enabled) {
  document.body.classList.toggle('focusMode', enabled)
  $('focus').setAttribute('aria-pressed', String(enabled))
  put('focus', enabled ? 'Zurück' : 'Fokus')
  requestAnimationFrame(() =>
    drawChart(flow.mode === 'run' ? now() - flow.started : flow.traces.at(-1)?.[0] || 0),
  )
}
$('focus').onclick = () => {
  const enabled = !document.body.classList.contains('focusMode')
  focusMode(enabled)
  if (enabled) window.scrollTo(0, 0)
}
document.addEventListener('keydown', (ev) => {
  if (ev.key === 'Escape' && !document.querySelector('dialog[open]')) focusMode(false)
})
function changeLoad() {
  if (shownLoad === loadKey()) return
  shownLoad = loadKey()
  const slot = selectedSlot()
  const saved = sets.findLast((r) => r.loadKey === shownLoad)
  weight.value =
    saved?.weight ??
    slot?.weight ??
    (['crunch', 'front', 'hold', 'dip', 'pull', 'push', 'squat'].includes(profile()) ? 0 : '')
  const unit = plan.unit(slot)
  fitLoad()
  weight.max = unit === 'lb' ? 4409 : 2000
  put('loadLabel', loadLabel(unit, slot))
}
function fitLoad() {
  const digits = weight.value.replace('.', ',').length
  weight.style.fontSize =
    digits >= 4
      ? 'min(' + (digits >= 5 ? '3.4vw' : '4.4vw') + ', ' + (digits >= 5 ? '49px' : '64px') + ')'
      : ''
  if (digits >= 4 && innerWidth < 740) weight.style.fontSize = digits >= 5 ? '26px' : '34px'
}
weight.oninput = fitLoad
window.addEventListener('resize', fitLoad)
for (const [id, delta] of [
  ['heavier', 0.5],
  ['lighter', -0.5],
]) {
  $(id).onclick = () => {
    weight.value = Math.max(0, Math.min(Number(weight.max), Number(weight.value) + delta))
    fitLoad()
  }
}
$('settingsToggle').onclick = () => {
  $('settings').hidden = !$('settings').hidden
  $('settingsToggle').setAttribute('aria-expanded', String(!$('settings').hidden))
}
$('stopCamera').onclick = () => disconnect()
$('webcam').onclick = () => {
  if (camera.value === 'rtsp') camera.value = ''
  connect()
}
const active = () => flow.active
function message(s = '') {
  $('message').hidden = !s
  put('message', s)
}
function setup() {
  const id = profile()
  const item = selectedSlot()
  const settings = personalSettings(plan.scope(item), item, id, $('side').value)
  flow.prepare(exerciseFor(id, item, settings.data), settings)
  $('forearm').hidden = id !== 'push'
  put('inclination', '–')
  changeLoad()
  for (const [key, text] of Object.entries(exerciseTexts(id, flow.exercise))) put(key, text)
  $('phase').replaceChildren(
    ...phaseLabels(id, flow.exercise).map((v) => {
      const s = document.createElement('span')
      s.textContent = v
      return s
    }),
  )
  put('clock', '00:00')
  show(null, 0, 0)
  drawChart(0)
}
function ui() {
  planView()
  updateLayout()
  const running = flow.mode === 'run',
    busy = active(),
    loading = flow.mode === 'loading'
  document.body.dataset.mode = flow.mode
  $('standby').hidden = !!source.stream && !loading
  $('stopCamera').hidden = !source.stream || loading
  $('webcam').hidden = loading || location.protocol === 'file:' || camera.value !== 'rtsp'
  $('notice').hidden = !source.stream || loading
  $('rest').hidden = !flow.lastEnd || busy || finished()
  $('focusRest').hidden = $('rest').hidden
  if (flow.lastEnd) put('focusRest', 'Pause ' + time(now() - flow.lastEnd))
  if (flow.mode === 'done') put('restClock', time(now() - flow.lastEnd))
  if (flow.mode === 'count' || running) {
    $('settings').hidden = true
    $('settingsToggle').setAttribute('aria-expanded', 'false')
  }
  $('settingsToggle').disabled = running || flow.mode === 'count' || flow.mode === 'learn'
  $('tune').disabled = loading || (busy && flow.mode !== 'learn')
  put('tune', tuneLabel(flow.mode, profile(), flow.exercise, !!flow.settings.data))
  $('stopCamera').disabled = busy
  $('focus').hidden = !source.stream
  if (!source.stream && document.body.classList.contains('focusMode')) focusMode(false)
  put('reviewQuick', finished() ? 'Neues Training' : 'Abschließen')
  put(
    'standbyHint',
    loading
      ? 'Verbindung und Bewegungserkennung starten …'
      : 'Verbinde deine Kamera für die Live-Analyse.',
  )
  $('start').disabled =
    !source.stream || flow.mode === 'learn' || flow.mode === 'calibrate' || loading || finished()
  for (const key of ['weight', 'heavier', 'lighter'])
    $(key).disabled = busy || loading || finished()
  put(
    'start',
    running ? 'Satz beenden' : flow.mode === 'count' ? 'Abbrechen' : 'Satz starten · 5 s',
  )
  if (finished()) put('start', 'Training gespeichert')
  $('scale').disabled =
    !source.stream || running || flow.mode === 'learn' || flow.mode === 'count' || loading
  put(
    'scale',
    flow.mode === 'calibrate' ? 'Abbrechen' : source.scale ? 'Maßstab erneuern' : 'Maßstab in cm',
  )
  put('connect', loading ? 'Abbrechen' : source.stream ? 'Kamera aus' : 'Kamera verbinden')
  $('askPortrait').hidden =
    !source.stream || !!source.receiver || busy || loading || video.videoHeight > video.videoWidth
  $('connect').classList.toggle('primary', !source.stream)
  for (const id of ['exercise', 'height', 'camera', 'side', 'wifi', 'format'])
    $(id).disabled = busy || loading
  $('countdown').hidden = flow.mode !== 'count'
  put(
    'status',
    {
      loading: 'Wird vorbereitet',
      off: 'Bereit',
      preview: 'Vorschau',
      run: 'Satz läuft',
      count: 'Start in 5 Sekunden',
      learn: 'Profil messen',
      calibrate: 'Maßstab',
      done: 'Satz beendet',
    }[flow.mode],
  )
  put(
    'tag',
    source.stream
      ? source.receiver
        ? '● ' + source.stream.protocol
        : '● KAMERA AN'
      : '○ KAMERA AUS',
  )
  put(
    'cue',
    {
      loading: source.receiver
        ? 'RTSP-Verbindung und Analyse starten …'
        : 'Kamerazugriff erlauben · Modell wird geladen',
      off: 'IP-Kamera oder Webcam verbinden',
      preview: 'Position einnehmen',
      count: 'Startposition einnehmen',
      run: 'Startposition kurz halten',
      learn: 'Position einnehmen',
      calibrate: 'Aufrecht stehen · Kopf bis Füße im Bild',
      done: 'Auswertung unter dem Kamerabild',
    }[flow.mode],
  )
}
function show(a, phase, t) {
  put('degrees', Number.isFinite(a) ? deg(a) : '–')
  put(
    'total',
    isTimed(profile())
      ? num(flow.mode === 'run' ? flow.holdClock.seconds : 0)
      : flow.counter.reps.length,
  )
  put('clock', time(t))
  Array.from($('phase').children).forEach((el, i) => el.classList.toggle('on', phase === i + 1))
  const last = flow.counter.reps.at(-1)
  put('a', last ? sec(last.first) : '–')
  put('b', last ? sec(last.second) : '–')
  put('path', last?.path != null ? '≈ ' + Math.round(last.path) + ' cm' : '–')
  $('last').parentElement.hidden = isTimed(profile())
  put(
    'last',
    source.scale
      ? 'Letzte Wiederholung · Weg geschätzt'
      : 'Letzte Wiederholung · für cm kalibrieren',
  )
}
function graphPoint(t, a) {
  flow.trace(t, a)
  drawChart(t)
}
exerciseChoices()
ex.onchange = $('side').onchange = (event) => {
  if (event?.target === ex) $('side').value = selectedSlot()?.side ? '0' : 'auto'
  flow.mode = source.stream ? 'preview' : 'off'
  layer.width = layer.width
  setup()
  ui()
  message()
}
$('height').oninput = () => {
  source.scale = null
  ui()
  message()
}
const pair = $('pair'),
  link = $('rtspUrl')
async function cameras() {
  let list = []
  try {
    list = (await navigator.mediaDevices.enumerateDevices()).filter(
      (d) => d.kind === 'videoinput' && d.deviceId,
    )
  } catch {}
  const current = source.stream?.getVideoTracks?.()[0]?.getSettings().deviceId || camera.value
  camera.replaceChildren(new Option('IP-Kamera · RTSP', 'rtsp'), new Option('Standardkamera', ''))
  for (const d of list)
    camera.add(new Option(d.label || 'Kamera ' + (camera.length - 1), d.deviceId))
  camera.value = current === 'rtsp' || list.some((d) => d.deviceId === current) ? current : ''
}
function toggleLink(show) {
  link.type = show ? 'text' : 'password'
  put('showLink', show ? 'Verbergen' : 'Anzeigen')
  $('showLink').setAttribute('aria-pressed', String(show))
}
$('showLink').onclick = () => toggleLink(link.type === 'password')
pair.onclose = () => toggleLink(false)
function resetTrust() {
  trust.pending = ''
  $('trustCert').hidden = true
  put('pairGo', 'Stream verbinden')
}
link.oninput = () => {
  resetTrust()
  trust.accepted = ''
  $('pairStatus').hidden = true
}
function openPair(fingerprint) {
  resetTrust()
  if (typeof fingerprint === 'string' && fingerprint) {
    trust.pending = fingerprint
    $('trustCert').hidden = false
    put('fingerprint', fingerprint)
    put('pairGo', 'Für diesen Tab vertrauen und verbinden')
  }
  $('pairStatus').hidden = true
  pair.showModal()
  if (trust.pending) $('pairClose').focus()
  else link.select()
}
$('wifi').onclick = openPair
$('pairClose').onclick = () => pair.close()
link.onkeydown = (ev) => {
  if (ev.key === 'Enter' && !trust.pending) $('pairGo').click()
}
$('pairGo').onclick = () => {
  link.value = link.value.trim().replace(/^(rtsps?)\\:/i, '$1:')
  if (!/^rtsps?:\/\/[^\s]+$/i.test(link.value.trim())) {
    put('pairStatus', 'Bitte den vollständigen Link mit rtsp:// oder rtsps:// einfügen.')
    $('pairStatus').hidden = false
    link.focus()
    return
  }
  if (trust.pending) trust.accepted = trust.pending
  pair.close()
  camera.value = 'rtsp'
  connect()
}
function startReceiver(key) {
  const controller = new AbortController()
  source.receiver = controller
  const canvas = document.createElement('canvas'),
    ctx = canvas.getContext('2d', { alpha: false })
  const feed = {
    canvas,
    serial: 0,
    protocol: /^rtsps:/i.test(link.value.trim()) ? 'RTSPS' : 'RTSP',
  }
  return new Promise((resolve, reject) => {
    controller.signal.addEventListener('abort', () => reject(Error('Abgebrochen')), { once: true })
    readCamera(link.value.trim(), trust.accepted, controller.signal, (bitmap) => {
      const resized = canvas.width !== bitmap.width || canvas.height !== bitmap.height
      if (resized) {
        canvas.width = bitmap.width
        canvas.height = bitmap.height
      }
      ctx.drawImage(bitmap, 0, 0)
      feed.serial++
      if (feed.serial === 1) resolve(feed)
      else if (resized) imageResized()
    }).catch((err) => {
      if (key !== source.token) return
      if (!feed.serial) reject(err)
      else {
        disconnect()
        message('RTSP-Verbindung unterbrochen. Bitte neu verbinden.')
      }
    })
  })
}
function disconnect() {
  source.token++
  if (flow.mode === 'run') finish()
  flow.lesson = null
  personalDialog.close()
  source.receiver?.abort()
  source.receiver = null
  flow.mode = 'off'
  source.stream?.getTracks?.().forEach((tr) => tr.stop())
  source.stream = null
  video.srcObject = null
  $('frame').hidden = true
  video.hidden = false
  layer.width = layer.width
  source.scale = null
  source.videoTime = -1
  setup()
  ui()
  message()
}
async function connect() {
  const id = camera.value,
    ip = id === 'rtsp'
  disconnect()
  if (ip && !link.value.trim()) return openPair()
  const key = source.token
  flow.mode = 'loading'
  if (ip && format.value === 'portrait') format.value = 'original'
  try {
    const pending = ip
      ? startReceiver(key)
      : navigator.mediaDevices.getUserMedia({
          video: { resizeMode: { ideal: 'none' }, ...(id ? { deviceId: { exact: id } } : {}) },
          audio: false,
        })
    ui()
    const fresh = await pending
    if (key !== source.token) {
      fresh.getTracks?.().forEach((tr) => tr.stop())
      return
    }
    source.stream = fresh
    if (ip) {
      video.hidden = true
      cameraFrame()
    } else {
      video.srcObject = source.stream
      source.stream.getVideoTracks()[0].onended = () => {
        if (key === source.token) {
          disconnect()
          message('Kamera getrennt. Bitte neu verbinden.')
        }
      }
      await video.play()
      if (key !== source.token) return
      await cameras()
    }
    if (key !== source.token) return
    if (!source.pose) {
      const model = await loadPose()
      if (key !== source.token) {
        model.close()
        return
      }
      source.pose = model
    }
    flow.mode = 'preview'
    $('settings').hidden = true
    $('settingsToggle').setAttribute('aria-expanded', 'false')
    ui()
  } catch (err) {
    if (key !== source.token) return
    const hasImage = !!source.stream
    disconnect()
    if (ip && err.fingerprint) return openPair(err.fingerprint)
    message(
      hasImage
        ? 'Vorschau oder Bewegungsanalyse konnte nicht starten. Bitte Seite neu laden.'
        : ip
          ? err instanceof TypeError
            ? 'RepLens-Server nicht erreichbar. Starte die Node-App erneut.'
            : err.message
          : err.name === 'NotAllowedError'
            ? 'Bitte den Kamerazugriff im Browser und im Betriebssystem erlauben.'
            : 'Kamera nicht verfügbar. Bitte eine andere Kamera wählen.',
    )
  }
}
$('connect').onclick = () => (source.stream || flow.mode === 'loading' ? disconnect() : connect())
camera.onchange = () => {
  if (camera.value === 'rtsp') {
    disconnect()
    openPair()
  } else if (source.stream) connect()
  else ui()
}
$('askPortrait').onclick = async () => {
  if (!source.stream || source.receiver || active()) return
  const key = source.token
  $('askPortrait').disabled = true
  try {
    const ok = await requestPortrait(source.stream.getVideoTracks()[0])
    if (key !== source.token) return
    format.value = 'original'
    format.onchange()
    message(
      ok
        ? 'Hochformat angefordert. Prüfe die Eingangsgröße.'
        : 'Diese Webcam liefert kein direktes Hochformat.',
    )
  } catch {
    if (key === source.token) message('Hochformat nicht verfügbar.')
  } finally {
    $('askPortrait').disabled = false
  }
}
navigator.mediaDevices?.addEventListener('devicechange', cameras)
cameras()
const format = $('format'),
  frame = $('frame'),
  frameCtx = frame.getContext('2d', { alpha: false })
function updateLayout() {
  const w = source.stream?.canvas?.width || (source.stream && video.videoWidth) || 720,
    h = source.stream?.canvas?.height || (source.stream && video.videoHeight) || 1280
  const g = frameGeometry(w, h, format.value)
  const portrait = !!source.stream && g.width < g.height
  $('screen').classList.toggle('portrait', portrait)
  $('screen').style.setProperty('--ratio', Math.min(1, g.width / g.height))
  const target = portrait ? $('liveInfo') : $('stage')
  if ($('notice').parentNode !== target) target.append($('notice'))
  $('sourceInfo').hidden = !source.stream || (!source.stream.canvas && !video.videoWidth)
  put('whole', g.turn ? 'Drehung zurücksetzen' : 'Ganzes Bild zeigen')
  $('whole').hidden = format.value === 'original' || active() || flow.mode === 'loading'
  if (source.stream && (source.stream.canvas || video.videoWidth)) {
    const origin = source.receiver
      ? 'IP-Kamera · ' + source.stream.protocol
      : source.stream.getVideoTracks()[0]?.label || 'Browserkamera'
    const note =
      g.sw !== w
        ? 'Mittiger Zuschnitt auf ' + g.width + ' × ' + g.height
        : g.turn
          ? '90° gedreht · Ganzes Bild'
          : 'Ganzes Bild'
    put(
      'sourceLabel',
      origin +
        (source.receiver ? ' · Vorschau ' : ' · Eingang ') +
        w +
        ' × ' +
        h +
        ' · ' +
        note,
    )
    put('frameSize', g.width + ' × ' + g.height + (g.sw !== w ? ' · Zuschnitt' : ''))
  } else put('frameSize', '')
}
function cameraFrame() {
  const input = source.stream.canvas || video,
    w = source.stream.canvas?.width || video.videoWidth,
    h = source.stream.canvas?.height || video.videoHeight
  const g = frameGeometry(w, h, format.value)
  const useCanvas = !!source.receiver || !!g.turn || g.sw !== w
  video.hidden = useCanvas
  frame.hidden = !useCanvas
  if (!useCanvas) return { image: video, width: w, height: h }
  if (frame.width !== g.width || frame.height !== g.height) {
    frame.width = g.width
    frame.height = g.height
  }
  frameCtx.setTransform(1, 0, 0, 1, g.width / 2, g.height / 2)
  if (g.turn) frameCtx.rotate((g.turn * Math.PI) / 2)
  frameCtx.drawImage(input, g.x, g.y, g.sw, g.sh, -g.sw / 2, -g.sh / 2, g.sw, g.sh)
  return { image: frame, width: g.width, height: g.height }
}
$('whole').onclick = () => {
  format.value = 'original'
  format.onchange()
}
format.onchange = () => {
  const calibrated = !!source.scale
  source.scale = null
  source.videoTime = -1
  layer.width = layer.width
  updateLayout()
  if (flow.mode === 'preview') put('degrees', '–')
  message(calibrated ? 'Bildformat geändert. Bitte für Wegmessungen neu kalibrieren.' : '')
}
video.addEventListener('resize', () => {
  if (!source.receiver) imageResized()
})
function imageResized() {
  $('askPortrait').hidden =
    !source.stream ||
    !!source.receiver ||
    active() ||
    flow.mode === 'loading' ||
    video.videoHeight > video.videoWidth
  if (source.scale && (source.stream?.canvas || video.videoWidth)) {
    source.scale = null
    message('Kameraformat geändert. Bitte vor dem nächsten Satz neu kalibrieren.')
  }
  updateLayout()
  source.videoTime = -1
  layer.width = layer.width
}
function calibrate(p, t) {
  const eye = [p?.[2], p?.[5]].filter(visible),
    feet = [p?.[29], p?.[30]].filter(visible)
  if (eye.length && feet.length && t > flow.deadline - 3) {
    const top = Math.min(...eye.map((q) => q.y)),
      bottom = Math.max(...feet.map((q) => q.y)),
      span = (bottom - top) / 0.93
    if (span > 0.34 && top >= span * 0.055 && bottom < 0.999) flow.points.push(span)
  }
  if (t >= flow.deadline) {
    flow.points.sort((a, b) => a - b)
    const mid = flow.points[Math.floor(flow.points.length / 2)]
    if (
      flow.points.length >= 8 &&
      flow.points[Math.floor(0.85 * flow.points.length)] -
        flow.points[Math.floor(0.15 * flow.points.length)] <
        0.055 * mid
    ) {
      source.scale = Number($('height').value) / mid
      message('Maßstab geschätzt. Stativ, Entfernung und Zoom beibehalten.')
    } else
      message('Kalibrierung fehlgeschlagen. Kopf und beide Füße sichtbar halten und still stehen.')
    flow.mode = 'preview'
    ui()
  } else
    put('cue', 'Aufrecht stehen · Kopf und Füße sichtbar · ' + Math.ceil(flow.deadline - t) + ' s')
}
$('scale').onclick = () => {
  if (flow.mode === 'calibrate') {
    flow.mode = 'preview'
    ui()
    return
  }
  if (!$('height').value || !$('height').checkValidity()) {
    message('Bitte zuerst deine Körpergröße in cm eingeben (90–240).')
    $('height').focus()
    return
  }
  message()
  flow.mode = 'calibrate'
  source.scale = null
  flow.points = []
  flow.deadline = now() + 7
  setup()
  ui()
}
const personalDialog = $('personal')
function openPersonal(result = null) {
  flow.measured = result
  const texts = personalTexts({
    id: profile(),
    e: flow.exercise,
    choice: $('side').value,
    result,
    saved: result || flow.settings.data,
    connected: !!source.stream,
  })
  for (const [key, text] of Object.entries(texts)) put(key, text)
  $('resetPersonal').hidden = !flow.settings.data || !!result
  $('learn').disabled = !source.stream
  $('learn').classList.toggle('primary', !result)
  $('acceptPersonal').hidden = !result
  if (!personalDialog.open) personalDialog.showModal()
}
function endLesson(result = null) {
  flow.lesson = null
  flow.mode = source.stream ? 'preview' : 'off'
  setup()
  ui()
  if (result) openPersonal(result)
}
$('tune').onclick = () => (flow.mode === 'learn' ? endLesson() : openPersonal())
$('personalClose').onclick = () => personalDialog.close()
function applyPersonal(value) {
  const stored = flow.settings.save(value)
  personalDialog.close()
  ex.onchange()
  if (!stored) message('Browserspeicher nicht verfügbar. Änderung gilt nur für diesen Tab.')
}
$('acceptPersonal').onclick = () => applyPersonal(flow.measured)
$('resetPersonal').onclick = () => applyPersonal(null)
$('learn').onclick = () => {
  if (!source.stream) return
  personalDialog.close()
  message()
  $('settings').hidden = true
  $('settingsToggle').setAttribute('aria-expanded', 'false')
  flow.lesson = new Lesson(profile())
  flow.mode = 'learn'
  flow.deadline = now() + 5
  setup()
  ui()
  put('countLabel', isTimed(profile()) ? 'Messen · s' : 'Messen · Wdh.')
  put('total', '0 / 3')
  $('countdown').hidden = false
  put('countdown', '5')
  $('screen').scrollIntoView({ block: 'center' })
}
function track(p, t, w, h) {
  if (flow.mode === 'calibrate') calibrate(p, t)
  const e = flow.exercise,
    id = profile()
  flow.side = pickSide($('side').value, p, flow, t)
  const side = flow.side
  const ok = quality(p, e, side) > 0.53
  drawOverlay(layer, e, ok ? p : null, side, w, h, id)
  const forearm =
    ok && id === 'push'
      ? tilt(
          { x: p[13 + side].x * w, y: p[13 + side].y * h },
          { x: p[15 + side].x * w, y: p[15 + side].y * h },
        )
      : null
  if (id === 'push' && flow.mode !== 'done')
    put('inclination', Number.isFinite(forearm) ? deg(forearm) : '–')
  if (flow.mode === 'learn' && t < flow.deadline) return
  if (flow.mode === 'count' || flow.mode === 'calibrate') return
  const elapsed = t - flow.started
  if (!ok) {
    flow.holdClock.sample(t, false)
    if (flow.mode === 'learn') {
      flow.lesson.sample(t, NaN)
      put('total', (isTimed(id) ? '0' : flow.lesson.cycles.length) + ' / 3')
    }
    if (flow.mode === 'run') {
      flow.counter.sample(elapsed, NaN, null)
      put('clock', time(elapsed))
      drawChart(elapsed)
    }
    if (flow.mode !== 'done' && t - flow.seen > 0.45) {
      put('cue', 'Gelenke verdeckt · Bildausschnitt prüfen')
      put('degrees', '–')
      for (const el of $('phase').children) el.classList.remove('on')
    }
    return
  }
  flow.seen = t
  const pts = e.joints.map((i) => ({ x: p[i + side].x * w, y: p[i + side].y * h })),
    ref = p[e.pathJoint + side]
  let a =
    e.joints === torso
      ? (Math.atan2(pts[1].y - pts[0].y, Math.abs(pts[1].x - pts[0].x)) * 180) / Math.PI
      : angle(...pts)
  const incline = e.joints === plank ? 90 - tilt(pts[0], pts[2]) : null
  if (flow.mode === 'preview' && isTimed(id)) {
    put('degrees', deg(a))
    const within = validHold(id, a, { start: e.start, end: e.end }, incline)
    put(
      'cue',
      within ? 'Im Zielbereich · Bereit' : 'Zielbereich ' + e.start + '–' + e.end + '°',
    )
    return
  }
  if (flow.mode === 'done') return
  put(
    'tag',
    '● ' + (side ? 'RECHTS' : 'LINKS') + ' · ' + (flow.mode === 'run' ? 'LIVE' : 'KAMERA AN'),
  )
  if (flow.mode === 'learn') {
    flow.lesson.sample(t, a, incline, isTimed(id) ? null : jointSample(p, side, w, h))
    put('degrees', deg(a))
    put('cue', flow.lesson.cue)
    put('total', isTimed(id) ? num(flow.lesson.seconds) : flow.lesson.cycles.length + ' / 3')
    if (flow.lesson.result) endLesson(flow.lesson.result)
    return
  }
  if (flow.mode !== 'run') {
    if (flow.mode === 'preview') put('degrees', deg(a))
    put(
      'cue',
      flow.mode === 'done' ? 'Satz beendet · Auswertung unten' : 'Gelenke erkannt · Bereit',
    )
    return
  }
  if (isTimed(id)) {
    const seconds = selectedSlot()?.max || 25
    const good = validHold(id, a, { start: e.start, end: e.end }, incline)
    const held = flow.holdClock.sample(t, good)
    show(a, held >= seconds ? 4 : good ? 2 : 3, elapsed)
    graphPoint(elapsed, a)
    put('cue', holdCue(id, e, held, seconds, good))
    return
  }
  if (e.joints === torso) {
    if (flow.rest === null) put('cue', 'Ausgangslage erfassen · kurz liegen bleiben')
    a = flow.relative(t, a)
    if (a === null) return
  }
  const smooth = flow.counter.sample(
    elapsed,
    a,
    source.scale && visible(ref) ? ref.y * source.scale : null,
    forearm,
  )
  show(smooth, flow.counter.stage, elapsed)
  graphPoint(elapsed, smooth)
  put('cue', repCue(id, e, flow.counter.stage))
}
function finish() {
  const id = profile(),
    r = {
      id,
      slot: selectedSlot(),
      band: [flow.exercise.start, flow.exercise.end],
      planKey: plan.key,
      planTitle: plan.title,
      loadKey: loadKey(),
      unit: plan.unit(selectedSlot()),
      weight: weight.value === '' ? null : weight.valueAsNumber,
      end: Date.now(),
      start: Date.now() - Math.round(1000 * (now() - flow.started)),
      side: flow.side ?? ($('side').value === 'auto' ? null : Number($('side').value)),
      duration: Math.max(0, now() - flow.started),
      reps: flow.counter.reps,
      lost: flow.counter.lost,
      count: isTimed(id) ? Math.floor(flow.holdClock.seconds * 10) / 10 : flow.counter.reps.length,
      scale: !!source.scale,
      tracking: flow.seen >= flow.started,
    }
  r.detected = r.count
  r.include = r.count > 0
  flow.lastEnd = now()
  sets.push(r)
  flow.mode = 'done'
  ui()
  put('clock', time(r.duration))
  source.wake?.release().catch(() => {})
  source.wake = null
  $('report').hidden = false
  $('sets').add(
    new Option(
      '#' +
        sets.length +
        ' · ' +
        flow.exercise.name +
        (flow.side === null ? '' : flow.side ? ' · rechts' : ' · links'),
      sets.length - 1,
    ),
  )
  $('sets').value = sets.length - 1
  report()
}
$('sets').onchange = report
$('correct').onclick = () => {
  const el = $('actual')
  if (!el.reportValidity()) return
  const row = sets[Number($('sets').value)]
  row.count = el.valueAsNumber
  row.include = row.count > 0
  report()
  planView()
}
$('export').onclick = () => {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(
    new Blob([csvText(csvRows(sets))], {
      type: 'text/csv;charset=utf-8',
    }),
  )
  a.download = 'RepLens-' + new Date().toISOString().slice(0, 10) + '.csv'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 3000)
}
$('start').onclick = () => {
  if (flow.mode === 'run') {
    finish()
    if (!document.body.classList.contains('focusMode'))
      $('report').scrollIntoView({ block: 'nearest', behavior: 'smooth' })
    return
  }
  if (flow.mode === 'count') {
    flow.mode = 'preview'
    ui()
    return
  }
  if (finished() || (flow.mode !== 'preview' && flow.mode !== 'done')) return
  if (!weight.reportValidity()) return
  message()
  flow.mode = 'count'
  flow.deadline = now() + 5
  put('countdown', '5')
  setup()
  ui()
}
window.addEventListener('keydown', (ev) => {
  if (
    !personalDialog.open &&
    !$('review').open &&
    !gym.open &&
    !pair.open &&
    ev.code === 'Space' &&
    !ev.repeat &&
    !['INPUT', 'SELECT', 'BUTTON', 'SUMMARY'].includes(document.activeElement.tagName) &&
    !$('start').disabled
  ) {
    ev.preventDefault()
    $('start').click()
  }
})
$('start').addEventListener('click', () => $('start').blur())
function loop() {
  const t = now()
  if (flow.lastEnd && !$('rest').hidden) {
    const elapsed = time(t - flow.lastEnd)
    if ($('restClock').textContent !== elapsed) {
      put('restClock', elapsed)
      put('focusRest', 'Pause ' + elapsed)
    }
  }
  if (flow.mode === 'learn') {
    $('countdown').hidden = t >= flow.deadline
    if (t < flow.deadline) put('countdown', Math.ceil(flow.deadline - t))
    if (t > flow.deadline + 65) {
      endLesson()
      message('Keine vollständige Messung. Kamera und Startposition prüfen und erneut versuchen.')
    }
  }
  if (flow.mode === 'count') {
    if (t >= flow.deadline) {
      flow.begin(t)
      ui()
      navigator.wakeLock
        ?.request('screen')
        .then((lock) => {
          if (flow.mode === 'run') source.wake = lock
          else lock.release()
        })
        .catch(() => {})
    } else put('countdown', Math.ceil(flow.deadline - t))
  }
  if (source.stream && source.pose && flow.mode !== 'loading' && t - source.lastProcess > 0.038) {
    try {
      const serial = source.stream.canvas ? source.stream.serial : video.currentTime
      if ((source.stream.canvas || video.readyState >= 2) && serial !== source.videoTime) {
        source.videoTime = serial
        source.lastProcess = t
        const { image, width, height } = cameraFrame()
        const p = source.pose.detectForVideo(image, performance.now()).landmarks[0]
        track(p, t, width, height)
      } else if (t - source.lastProcess > 1) {
        track(null, t, layer.width, layer.height)
        put('cue', 'Kein aktuelles Kamerabild')
      }
    } catch (err) {
      disconnect()
      message('Tracking unterbrochen. ' + err.message)
    }
  }
  requestAnimationFrame(loop)
}
window.addEventListener('pagehide', () => {
  forgetServer()
  link.value = ''
  if (source.stream || flow.mode === 'loading') disconnect()
})
initReview(
  sets,
  () => {
    if (sets.length) report()
    if (!active() && flow.mode !== 'loading') ui()
  },
  () => {
    flow.lastEnd = null
    $('sets').replaceChildren()
    $('report').hidden = true
    shownLoad = ''
    ex.onchange()
    $('training').scrollIntoView()
  },
)
put(
  'dayStamp',
  new Date().toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' }),
)
setup()
ui()
$('bootNotice').hidden = true
loop()

function drawChart(t) {
  drawGraph(t, chart, flow.traces)
}

function report() {
  renderReport(sets, time)
}
