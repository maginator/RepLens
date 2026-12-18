import { initReview, rememberServer, forgetServer, finished } from './review.js'
import { readCamera } from './rtsp.js'
import { loadPose } from './pose.js'
import { renderReport } from './reports.js'
import { $, put, num, sec, deg } from './ui.js'
import { visible, drawOverlay, drawGraph } from './drawing.js'
import { frameGeometry, requestPortrait } from './camera.js'
import { Counter, angle, quality } from './motion.js'
import { Lesson, validHold, tilt, HoldClock, jointSample } from './calibration.js'
import {
  mappingPicker,
  resolveRoutine,
  changeMapping,
  personalSettings,
  serverScope,
} from './preferences.js'
import { exercises, angleName, plank, torso, isTimed } from './exercises.js'
import { initialPlan, scheduled } from './plans.js'
let activePlan = null,
  lesson,
  settings,
  measured
function assignProfile(item, id) {
  const stored = changeMapping(activePlan.data.scope, item, id)
  const current = ex.value
  slots = resolveRoutine(activePlan.data, activePlan.routine)
  exerciseChoices()
  const updated = slots.find((v) => v.key === item.key)
  if (updated.profile) selectExercise(updated)
  else {
    ex.value = [...ex.options].some((o) => o.value === current) ? current : ex.options[0].value
    ex.onchange()
  }
  if (!stored) message('Browserspeicher nicht verfügbar. Zuordnung gilt nur für diesen Tab.')
}
let slots = initialPlan,
  planKey = 'default',
  planTitle = 'Einfacher Start',
  imported
const selectedSlot = () => slots.find((item) => item.key === ex.value)
const profile = () => selectedSlot()?.profile || ex.value
const completed = (item, s) =>
  sets.filter(
    (r) =>
      r.planKey === planKey &&
      r.slot?.key === item.key &&
      r.count > 0 &&
      (!item.side || r.side === s),
  )
function info(item) {
  const count = (s) => Math.min(item.sets, completed(item, s).length) + '/' + item.sets
  return item.side ? 'L ' + count(0) + ' · R ' + count(1) : count(0)
}
function planView() {
  let next,
    done = 0
  const busy = active() || mode === 'loading'
  $('routine').replaceChildren()
  put('planTitle', planTitle)
  put('sessionName', planTitle)
  put('setCount', sets.length)
  $('reviewQuick').hidden = !sets.length
  for (const key of ['reviewOpen', 'reviewQuick', 'reviewReport'])
    $(key).disabled = busy || !sets.length
  $('correct').disabled = finished() || busy
  $('actual').disabled = finished() || busy
  $('gymOpen').disabled = busy
  for (const item of slots) {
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
    const result = !item.profile
      ? 'Ohne Analyse'
      : !full
        ? 'Offen'
        : items.every((r) => r.count >= item.max) && item.max !== item.min
          ? 'Oberes Ziel erreicht'
          : items.every((r) => r.count >= item.min)
            ? 'Ziel erreicht'
            : 'Unter Ziel'
    for (const val of [item.goal, item.load, item.profile ? info(item) : '–', result])
      tr.insertCell().textContent = val
    $('routine').append(tr)
  }
  const supported = slots.filter((s) => s.profile).length
  put(
    'progress',
    done +
      ' / ' +
      supported +
      ' Übungen' +
      (slots.length > supported ? ' · ' + (slots.length - supported) + ' ohne Analyse' : ''),
  )
  const current = selectedSlot()
  put(
    'target',
    current ? current.goal + ' · ' + current.load + '  |  ' + info(current) : 'Freies Training',
  )
  $('next').hidden = !next || busy
  if (next) {
    const suffix = next.side
      ? completed(next, 0).length <= completed(next, 1).length
        ? ' · links'
        : ' · rechts'
      : ''
    put('next', 'Weiter · ' + next.name + suffix)
    $('next').onclick = () => selectExercise(next)
  }
}
function selectExercise(item) {
  ex.value = item.key
  $('side').value = item.side
    ? completed(item, 0).length <= completed(item, 1).length
      ? '0'
      : '1'
    : 'auto'
  ex.onchange()
  $('screen').scrollIntoView({ block: 'center', behavior: 'smooth' })
}
function exerciseChoices() {
  ex.replaceChildren()
  const group = document.createElement('optgroup')
  group.label = planTitle
  for (const item of slots) if (item.profile) group.append(new Option(item.name, item.key))
  if (group.children.length) ex.append(group)
  const free = document.createElement('optgroup')
  free.label = 'Weitere Übungen'
  for (const [id, value] of Object.entries(exercises))
    if (activePlan || !slots.some((item) => item.profile === id))
      free.append(new Option(value.name, id))
  ex.append(free)
}
const gym = $('gym'),
  routineList = $('gymRoutine')
function gymStatus(msg) {
  put('gymStatus', msg)
}
function previewPlan() {
  const candidate = imported?.routines[routineList.value]
  const items = candidate ? resolveRoutine(imported, candidate) : initialPlan
  $('mapHint').hidden = !candidate
  const unsupported = items.filter((item) => !item.profile).length
  put(
    'gymSummary',
    items.length +
      ' Übungen · ' +
      (items.length - unsupported) +
      ' mit Analyse' +
      (unsupported ? ' · ' + unsupported + ' ohne Analyse' : ''),
  )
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
    imported = data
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
    r = imported?.routines[index]
  activePlan = r ? { data: imported, routine: r } : null
  slots = r ? resolveRoutine(imported, r) : initialPlan
  planKey = r ? JSON.stringify([imported.scope, r.id, imported.unit, r.ex]) : 'default'
  planTitle = r ? r.name : 'Einfacher Start'
  gym.close()
  exerciseChoices()
  const first = slots.find((item) => item.profile)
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
let mode = 'off',
  lastEnd = null,
  previousSlot = ''
const weight = $('weight')
function loadKey() {
  return JSON.stringify([planKey, ex.value])
}
function focusMode(enabled) {
  document.body.classList.toggle('focusMode', enabled)
  $('focus').setAttribute('aria-pressed', String(enabled))
  put('focus', enabled ? 'Zurück' : 'Fokus')
  requestAnimationFrame(() => drawChart(mode === 'run' ? now() - started : traces.at(-1)?.[0] || 0))
}
$('focus').onclick = () => {
  const enabled = !document.body.classList.contains('focusMode')
  focusMode(enabled)
  if (enabled) window.scrollTo(0, 0)
}
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !document.querySelector('dialog[open]')) focusMode(false)
})
function changeLoad() {
  if (previousSlot === loadKey()) return
  previousSlot = loadKey()
  const slot = selectedSlot()
  const saved = sets.findLast((r) => r.loadKey === previousSlot)
  weight.value =
    saved?.weight ??
    slot?.weight ??
    (['crunch', 'front', 'hold', 'dip', 'pull', 'push', 'squat'].includes(profile()) ? 0 : '')
  const unit = slot?.unit || (planKey === 'default' ? 'kg' : slots[0]?.unit || 'kg')
  fitLoad()
  weight.max = unit === 'lb' ? 4409 : 2000
  put(
    'loadLabel',
    'Gewicht · ' +
      unit +
      (slot?.dbLoad === 'each' ? ' je Hantel' : slot?.dbLoad === 'total' ? ' gesamt' : ''),
  )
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
let receiver = null
let pose,
  stream,
  e,
  counter,
  side = null,
  scale = null,
  points = [],
  sets = [],
  traces = [],
  stamp = 0,
  started = 0,
  deadline = 0,
  videoTime = -1,
  seen = -10,
  lastProcess = 0,
  token = 0,
  wake
const active = () => ['run', 'count', 'calibrate', 'learn'].includes(mode)
function message(s = '') {
  $('message').hidden = !s
  put('message', s)
}
function time(t) {
  return [Math.floor(t / 60), Math.floor(t % 60)].map((n) => String(n).padStart(2, '0')).join(':')
}
function setup() {
  const id = profile()
  e = { ...exercises[id] }
  const item = selectedSlot()
  settings = personalSettings(
    item?.routineId ? activePlan.data.scope : 'local',
    item,
    id,
    $('side').value,
  )
  if (settings.data) {
    e.start = settings.data.start
    e.end = settings.data.end
  }
  if (item) e.name = item.name
  $('forearm').hidden = id !== 'push'
  put('inclination', '–')
  changeLoad()
  counter = new Counter(e)
  traces = []
  side = null
  seen = -10
  put('countLabel', isTimed(profile()) ? 'Halten · s' : 'Wiederholungen')
  put('title', e.name)
  put('joint', angleName(e))
  put(
    'chartLabel',
    e.joints === torso ? 'Rumpfneigung Δ' : e.joints === plank ? 'Körperlinie' : angleName(e) + 'winkel',
  )
  put('guide', e.guide)
  put(
    'limits',
    'Für ' +
      e.name +
      ' wird der Winkel am Gelenk „' +
      angleName(e) +
      '“ verwendet. Gezählt wird nach einem Wechsel von ' +
      (e.start > e.end ? 'mindestens ' : 'höchstens ') +
      e.start +
      '° auf ' +
      (e.start > e.end ? 'höchstens ' : 'mindestens ') +
      e.end +
      '° und wieder zurück.',
  )
  put('first', e.first)
  put('second', e.second)
  put('pathlabel', e.pathName + ' ↕')
  if (e.joints === plank)
    put(
      'limits',
      'Haltezeit bei sichtbarer Schulter, Hüfte und Knöchel und einer Körperlinie ab ' +
        e.start +
        '° in annähernd waagerechter oder schräger Lage. Die Kamera kann nicht prüfen, ob der Körper abgestützt ist.',
    )
  if (id === 'raiseHold')
    put(
      'limits',
      'Zeit im Bereich von ' +
        e.start +
        '° bis ' +
        e.end +
        '° zwischen Rumpf und Oberarm auf der gewählten Seite.',
    )
  if (e.joints === torso)
    put(
      'limits',
      'Gezählt wird eine Änderung der Rumpfneigung um ' +
        e.end +
        '° und eine Rückkehr auf höchstens ' +
        e.start +
        '° über der Ausgangslage.',
    )
  $('phase').replaceChildren(
    ...(isTimed(profile())
      ? ['Bereit', 'Halten', 'Pause', 'Ziel']
      : ['Start', e.first, 'Wende', e.second]
    ).map((v) => {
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
  const running = mode === 'run',
    busy = active(),
    loading = mode === 'loading'
  document.body.dataset.mode = mode
  $('standby').hidden = !!stream && !loading
  $('stopCamera').hidden = !stream || loading
  $('webcam').hidden = loading || location.protocol === 'file:' || camera.value !== 'rtsp'
  $('notice').hidden = !stream || loading
  $('rest').hidden = !lastEnd || busy || finished()
  $('focusRest').hidden = $('rest').hidden
  if (lastEnd) put('focusRest', 'Pause ' + time(now() - lastEnd))
  if (mode === 'done') put('restClock', time(now() - lastEnd))
  if (mode === 'count' || running) {
    $('settings').hidden = true
    $('settingsToggle').setAttribute('aria-expanded', 'false')
  }
  $('settingsToggle').disabled = running || mode === 'count' || mode === 'learn'
  $('tune').disabled = loading || (busy && mode !== 'learn')
  put(
    'tune',
    mode === 'learn'
      ? 'Messung abbrechen'
      : settings.data
        ? 'Persönliches Profil · ' + e.start + (isTimed(profile()) ? '–' : '° → ') + e.end + '°'
        : 'Bewegungsprofil · Kalibrieren',
  )
  $('stopCamera').disabled = busy
  $('focus').hidden = !stream
  if (!stream && document.body.classList.contains('focusMode')) focusMode(false)
  put('reviewQuick', finished() ? 'Neues Training' : 'Abschließen')
  put(
    'standbyHint',
    loading
      ? 'Verbindung und Bewegungserkennung starten …'
      : 'Verbinde deine Kamera für die Live-Analyse.',
  )
  $('start').disabled = !stream || mode === 'learn' || mode === 'calibrate' || loading || finished()
  for (const key of ['weight', 'heavier', 'lighter'])
    $(key).disabled = busy || loading || finished()
  put('start', running ? 'Satz beenden' : mode === 'count' ? 'Abbrechen' : 'Satz starten · 5 s')
  if (finished()) put('start', 'Training gespeichert')
  $('scale').disabled = !stream || running || mode === 'learn' || mode === 'count' || loading
  put('scale', mode === 'calibrate' ? 'Abbrechen' : scale ? 'Maßstab erneuern' : 'Maßstab in cm')
  put('connect', loading ? 'Abbrechen' : stream ? 'Kamera aus' : 'Kamera verbinden')
  $('askPortrait').hidden =
    !stream || !!receiver || busy || loading || video.videoHeight > video.videoWidth
  $('connect').classList.toggle('primary', !stream)
  for (const id of ['exercise', 'height', 'camera', 'side', 'wifi', 'format'])
    $(id).disabled = busy || loading
  $('countdown').hidden = mode !== 'count'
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
    }[mode],
  )
  put('tag', stream ? (receiver ? '● ' + stream.protocol : '● KAMERA AN') : '○ KAMERA AUS')
  put(
    'cue',
    {
      loading: receiver
        ? 'RTSP-Verbindung und Analyse starten …'
        : 'Kamerazugriff erlauben · Modell wird geladen',
      off: 'IP-Kamera oder Webcam verbinden',
      preview: 'Position einnehmen',
      count: 'Startposition einnehmen',
      run: 'Startposition kurz halten',
      learn: 'Position einnehmen',
      calibrate: 'Aufrecht stehen · Kopf bis Füße im Bild',
      done: 'Auswertung unter dem Kamerabild',
    }[mode],
  )
}
function show(a, phase, t) {
  put('degrees', Number.isFinite(a) ? deg(a) : '–')
  put(
    'total',
    isTimed(profile()) ? num(mode === 'run' ? holdClock.seconds : 0) : counter.reps.length,
  )
  put('clock', time(t))
  Array.from($('phase').children).forEach((el, i) => el.classList.toggle('on', phase === i + 1))
  const last = counter.reps.at(-1)
  put('a', last ? sec(last.first) : '–')
  put('b', last ? sec(last.second) : '–')
  put('path', last?.path != null ? '≈ ' + Math.round(last.path) + ' cm' : '–')
  $('last').parentElement.hidden = isTimed(profile())
  put(
    'last',
    scale ? 'Letzte Wiederholung · Weg geschätzt' : 'Letzte Wiederholung · für cm kalibrieren',
  )
}
function graphPoint(t, a) {
  traces.push([t, a])
  while (traces.length && traces[0][0] < t - 12) traces.shift()
  drawChart(t)
}
exerciseChoices()
ex.onchange = $('side').onchange = (event) => {
  if (event?.target === ex) $('side').value = selectedSlot()?.side ? '0' : 'auto'
  mode = stream ? 'preview' : 'off'
  layer.width = layer.width
  setup()
  ui()
  message()
}
$('height').oninput = () => {
  scale = null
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
  const current = stream?.getVideoTracks?.()[0]?.getSettings().deviceId || camera.value
  camera.replaceChildren(new Option('IP-Kamera · RTSP', 'rtsp'), new Option('Standardkamera', ''))
  for (const d of list)
    camera.add(new Option(d.label || 'Kamera ' + (camera.length - 1), d.deviceId))
  camera.value = current === 'rtsp' || list.some((d) => d.deviceId === current) ? current : ''
}
let pendingCert = '',
  acceptedCert = ''
function toggleLink(show) {
  link.type = show ? 'text' : 'password'
  put('showLink', show ? 'Verbergen' : 'Anzeigen')
  $('showLink').setAttribute('aria-pressed', String(show))
}
$('showLink').onclick = () => toggleLink(link.type === 'password')
pair.onclose = () => toggleLink(false)
function resetTrust() {
  pendingCert = ''
  $('trustCert').hidden = true
  put('pairGo', 'Stream verbinden')
}
link.oninput = () => {
  resetTrust()
  acceptedCert = ''
  $('pairStatus').hidden = true
}
function openPair(fingerprint) {
  resetTrust()
  if (typeof fingerprint === 'string' && fingerprint) {
    pendingCert = fingerprint
    $('trustCert').hidden = false
    put('fingerprint', fingerprint)
    put('pairGo', 'Für diesen Tab vertrauen und verbinden')
  }
  $('pairStatus').hidden = true
  pair.showModal()
  if (pendingCert) $('pairClose').focus()
  else link.select()
}
$('wifi').onclick = openPair
$('pairClose').onclick = () => pair.close()
link.onkeydown = (ev) => {
  if (ev.key === 'Enter' && !pendingCert) $('pairGo').click()
}
$('pairGo').onclick = () => {
  link.value = link.value.trim().replace(/^(rtsps?)\\:/i, '$1:')
  if (!/^rtsps?:\/\/[^\s]+$/i.test(link.value.trim())) {
    put('pairStatus', 'Bitte den vollständigen Link mit rtsp:// oder rtsps:// einfügen.')
    $('pairStatus').hidden = false
    link.focus()
    return
  }
  if (pendingCert) acceptedCert = pendingCert
  pair.close()
  camera.value = 'rtsp'
  connect()
}
function startReceiver(key) {
  const controller = new AbortController()
  receiver = controller
  const canvas = document.createElement('canvas'),
    ctx = canvas.getContext('2d', { alpha: false })
  const feed = {
    canvas,
    serial: 0,
    protocol: /^rtsps:/i.test(link.value.trim()) ? 'RTSPS' : 'RTSP',
  }
  return new Promise((resolve, reject) => {
    controller.signal.addEventListener('abort', () => reject(Error('Abgebrochen')), { once: true })
    readCamera(link.value.trim(), acceptedCert, controller.signal, (bitmap) => {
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
      if (key !== token) return
      if (!feed.serial) reject(err)
      else {
        disconnect()
        message('RTSP-Verbindung unterbrochen. Bitte neu verbinden.')
      }
    })
  })
}
function disconnect() {
  token++
  if (mode === 'run') finish()
  lesson = null
  personalDialog.close()
  receiver?.abort()
  receiver = null
  mode = 'off'
  stream?.getTracks?.().forEach((tr) => tr.stop())
  stream = null
  video.srcObject = null
  $('frame').hidden = true
  video.hidden = false
  layer.width = layer.width
  scale = null
  videoTime = -1
  setup()
  ui()
  message()
}
async function connect() {
  const id = camera.value,
    ip = id === 'rtsp'
  disconnect()
  if (ip && !link.value.trim()) return openPair()
  const key = token
  mode = 'loading'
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
    if (key !== token) {
      fresh.getTracks?.().forEach((tr) => tr.stop())
      return
    }
    stream = fresh
    if (ip) {
      video.hidden = true
      cameraFrame()
    } else {
      video.srcObject = stream
      stream.getVideoTracks()[0].onended = () => {
        if (key === token) {
          disconnect()
          message('Kamera getrennt. Bitte neu verbinden.')
        }
      }
      await video.play()
      if (key !== token) return
      await cameras()
    }
    if (key !== token) return
    if (!pose) {
      const model = await loadPose()
      if (key !== token) {
        model.close()
        return
      }
      pose = model
    }
    mode = 'preview'
    $('settings').hidden = true
    $('settingsToggle').setAttribute('aria-expanded', 'false')
    ui()
  } catch (err) {
    if (key !== token) return
    const hasImage = !!stream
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
$('connect').onclick = () => (stream || mode === 'loading' ? disconnect() : connect())
camera.onchange = () => {
  if (camera.value === 'rtsp') {
    disconnect()
    openPair()
  } else if (stream) connect()
  else ui()
}
$('askPortrait').onclick = async () => {
  if (!stream || receiver || active()) return
  const key = token
  $('askPortrait').disabled = true
  try {
    const ok = await requestPortrait(stream.getVideoTracks()[0])
    if (key !== token) return
    format.value = 'original'
    format.onchange()
    message(
      ok
        ? 'Hochformat angefordert. Prüfe die Eingangsgröße.'
        : 'Diese Webcam liefert kein direktes Hochformat.',
    )
  } catch {
    if (key === token) message('Hochformat nicht verfügbar.')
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
  const w = stream?.canvas?.width || (stream && video.videoWidth) || 720,
    h = stream?.canvas?.height || (stream && video.videoHeight) || 1280
  const g = frameGeometry(w, h, format.value)
  const portrait = !!stream && g.width < g.height
  $('screen').classList.toggle('portrait', portrait)
  $('screen').style.setProperty('--ratio', Math.min(1, g.width / g.height))
  const target = portrait ? $('liveInfo') : $('stage')
  if ($('notice').parentNode !== target) target.append($('notice'))
  $('sourceInfo').hidden = !stream || (!stream.canvas && !video.videoWidth)
  put('whole', g.turn ? 'Drehung zurücksetzen' : 'Ganzes Bild zeigen')
  $('whole').hidden = format.value === 'original' || active() || mode === 'loading'
  if (stream && (stream.canvas || video.videoWidth)) {
    const source = receiver
      ? 'IP-Kamera · ' + stream.protocol
      : stream.getVideoTracks()[0]?.label || 'Browserkamera'
    const note =
      g.sw !== w
        ? 'Mittiger Zuschnitt auf ' + g.width + ' × ' + g.height
        : g.turn
          ? '90° gedreht · Ganzes Bild'
          : 'Ganzes Bild'
    put(
      'sourceLabel',
      source + (receiver ? ' · Vorschau ' : ' · Eingang ') + w + ' × ' + h + ' · ' + note,
    )
    put('frameSize', g.width + ' × ' + g.height + (g.sw !== w ? ' · Zuschnitt' : ''))
  } else put('frameSize', '')
}
function cameraFrame() {
  const input = stream.canvas || video,
    w = stream.canvas?.width || video.videoWidth,
    h = stream.canvas?.height || video.videoHeight
  const g = frameGeometry(w, h, format.value)
  const useCanvas = !!receiver || !!g.turn || g.sw !== w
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
  const calibrated = !!scale
  scale = null
  videoTime = -1
  layer.width = layer.width
  updateLayout()
  if (mode === 'preview') put('degrees', '–')
  message(calibrated ? 'Bildformat geändert. Bitte für Wegmessungen neu kalibrieren.' : '')
}
video.addEventListener('resize', () => {
  if (!receiver) imageResized()
})
function imageResized() {
  $('askPortrait').hidden =
    !stream || !!receiver || active() || mode === 'loading' || video.videoHeight > video.videoWidth
  if (scale && (stream?.canvas || video.videoWidth)) {
    scale = null
    message('Kameraformat geändert. Bitte vor dem nächsten Satz neu kalibrieren.')
  }
  updateLayout()
  videoTime = -1
  layer.width = layer.width
}
function calibrate(p, t) {
  const eye = [p?.[2], p?.[5]].filter(visible),
    feet = [p?.[29], p?.[30]].filter(visible)
  if (eye.length && feet.length && t > deadline - 3) {
    const top = Math.min(...eye.map((q) => q.y)),
      bottom = Math.max(...feet.map((q) => q.y)),
      span = (bottom - top) / 0.93
    if (span > 0.34 && top >= span * 0.055 && bottom < 0.999) points.push(span)
  }
  if (t >= deadline) {
    points.sort((a, b) => a - b)
    const mid = points[Math.floor(points.length / 2)]
    if (
      points.length >= 8 &&
      points[Math.floor(0.85 * points.length)] - points[Math.floor(0.15 * points.length)] <
        0.055 * mid
    ) {
      scale = Number($('height').value) / mid
      message('Maßstab geschätzt. Stativ, Entfernung und Zoom beibehalten.')
    } else
      message('Kalibrierung fehlgeschlagen. Kopf und beide Füße sichtbar halten und still stehen.')
    mode = 'preview'
    ui()
  } else put('cue', 'Aufrecht stehen · Kopf und Füße sichtbar · ' + Math.ceil(deadline - t) + ' s')
}
$('scale').onclick = () => {
  if (mode === 'calibrate') {
    mode = 'preview'
    ui()
    return
  }
  if (!$('height').value || !$('height').checkValidity()) {
    message('Bitte zuerst deine Körpergröße in cm eingeben (90–240).')
    $('height').focus()
    return
  }
  message()
  mode = 'calibrate'
  scale = null
  points = []
  deadline = now() + 7
  setup()
  ui()
}
const personalDialog = $('personal')
function openPersonal(result = null) {
  measured = result
  const id = profile(),
    timed = isTimed(id),
    saved = result || settings.data
  const sideName = { auto: 'Automatische Seite', 0: 'Links', 1: 'Rechts' }[$('side').value]
  put('personalName', e.name)
  put('personalProfile', exercises[id].name + ' · ' + angleName(e) + ' · ' + sideName)
  put('personalHeading', result ? 'Messung prüfen' : 'Bewegungsprofil')
  const values = saved || { start: e.start, end: e.end }
  const summary = timed
    ? 'Haltebereich ' + deg(values.start) + ' – ' + deg(values.end)
    : 'Zählschwellen ' + deg(values.start) + ' → ' + deg(values.end) + ' → ' + deg(values.start)
  put(
    'personalValues',
    (result ? 'Vorschlag' : saved ? 'Persönlich' : 'Standard') +
      ' · ' +
      summary +
      (saved
        ? timed
          ? ' · 3 s gehalten'
          : ' · 3 Wdh. von ' +
            deg(saved.from) +
            ' bis ' +
            deg(saved.to) +
            ' · typisches Tempo ' +
            sec(saved.tempo)
        : ''),
  )
  put(
    'personalHow',
    result
      ? 'Übernehmen speichert die Schwellen für diese Übung und Seitenwahl in diesem Browser. Die Messung zählt nicht als Satz.'
      : e.guide +
          ' ' +
          (timed
            ? 'Nach dem Countdown die gewünschte Position drei Sekunden ruhig halten.'
            : 'Nach dem Countdown die Startposition kurz halten. Dann drei gleichmäßige Wiederholungen mit Rückkehr zur Startposition ausführen.'),
  )
  const dominant = saved?.dominant
  put(
    'personalNote',
    result
      ? (dominant
          ? 'Größte sichtbare Winkeländerung im Bild bei ' +
            dominant.name +
            ' (ca. ' +
            deg(dominant.range) +
            '). '
          : '') + 'Bei einem anderen Kamerawinkel erneut messen.'
      : !stream
        ? 'Verbinde zuerst eine Kamera, um persönliche Werte zu messen.'
        : 'Nach 5 Sekunden beginnt die Messung. Bei einem anderen Kamerawinkel erneut messen. Es werden nur Messwerte gespeichert.',
  )
  $('resetPersonal').hidden = !settings.data || !!result
  $('learn').disabled = !stream
  $('learn').classList.toggle('primary', !result)
  put('learn', result ? 'Wiederholen' : 'Messung starten · 5 s')
  $('acceptPersonal').hidden = !result
  if (!personalDialog.open) personalDialog.showModal()
}
function endLesson(result = null) {
  lesson = null
  mode = stream ? 'preview' : 'off'
  setup()
  ui()
  if (result) openPersonal(result)
}
$('tune').onclick = () => (mode === 'learn' ? endLesson() : openPersonal())
$('personalClose').onclick = () => personalDialog.close()
function applyPersonal(value) {
  const stored = settings.save(value)
  personalDialog.close()
  ex.onchange()
  if (!stored) message('Browserspeicher nicht verfügbar. Änderung gilt nur für diesen Tab.')
}
$('acceptPersonal').onclick = () => applyPersonal(measured)
$('resetPersonal').onclick = () => applyPersonal(null)
$('learn').onclick = () => {
  if (!stream) return
  personalDialog.close()
  message()
  $('settings').hidden = true
  $('settingsToggle').setAttribute('aria-expanded', 'false')
  lesson = new Lesson(profile())
  mode = 'learn'
  deadline = now() + 5
  setup()
  ui()
  put('countLabel', isTimed(profile()) ? 'Messen · s' : 'Messen · Wdh.')
  put('total', '0 / 3')
  $('countdown').hidden = false
  put('countdown', '5')
  $('screen').scrollIntoView({ block: 'center' })
}
function track(p, t, w, h) {
  if (mode === 'calibrate') calibrate(p, t)
  const auto = $('side').value === 'auto',
    best = quality(p, e, 1) > quality(p, e, 0) ? 1 : 0
  if (!auto) side = Number($('side').value)
  else if (
    side === null ||
    (mode === 'learn' &&
      (t < deadline || lesson.last === null) &&
      quality(p, e, side) + 0.15 < quality(p, e, best)) ||
    (mode !== 'learn' && mode !== 'run' && quality(p, e, side) + 0.15 < quality(p, e, best)) ||
    (mode === 'run' &&
      !holdClock.seconds &&
      counter.stage < 2 &&
      t - seen > 1 &&
      counter.reps.length === 0)
  )
    side = best
  const ok = quality(p, e, side) > 0.53
  drawOverlay(layer, e, ok ? p : null, side, w, h, profile())
  const forearm =
    ok && profile() === 'push'
      ? tilt(
          { x: p[13 + side].x * w, y: p[13 + side].y * h },
          { x: p[15 + side].x * w, y: p[15 + side].y * h },
        )
      : null
  if (profile() === 'push' && mode !== 'done')
    put('inclination', Number.isFinite(forearm) ? deg(forearm) : '–')
  if (mode === 'learn' && t < deadline) return
  if (mode === 'count' || mode === 'calibrate') return
  const elapsed = t - started
  if (!ok) {
    holdClock.sample(t, false)
    if (mode === 'learn') {
      lesson.sample(t, NaN)
      put('total', (isTimed(profile()) ? '0' : lesson.cycles.length) + ' / 3')
    }
    if (mode === 'run') {
      counter.sample(elapsed, NaN, null)
      put('clock', time(elapsed))
      drawChart(elapsed)
    }
    if (mode !== 'done' && t - seen > 0.45) {
      put('cue', 'Gelenke verdeckt · Bildausschnitt prüfen')
      put('degrees', '–')
      for (const el of $('phase').children) el.classList.remove('on')
    }
    return
  }
  seen = t
  const pts = e.joints.map((i) => ({ x: p[i + side].x * w, y: p[i + side].y * h })),
    ref = p[e.pathJoint + side]
  let a =
    e.joints === torso
      ? (Math.atan2(pts[1].y - pts[0].y, Math.abs(pts[1].x - pts[0].x)) * 180) / Math.PI
      : angle(...pts)
  if (mode === 'preview' && isTimed(profile())) {
    put('degrees', deg(a))
    const within = validHold(
      profile(),
      a,
      { start: e.start, end: e.end },
      e.joints === plank ? 90 - tilt(pts[0], pts[2]) : null,
    )
    put('cue', within ? 'Im Zielbereich · Bereit' : 'Zielbereich ' + e.start + '–' + e.end + '°')
    return
  }
  if (mode === 'done') return
  put('tag', '● ' + (side ? 'RECHTS' : 'LINKS') + ' · ' + (mode === 'run' ? 'LIVE' : 'KAMERA AN'))
  const incline = e.joints === plank ? 90 - tilt(pts[0], pts[2]) : null
  if (mode === 'learn') {
    lesson.sample(t, a, incline, isTimed(profile()) ? null : jointSample(p, side, w, h))
    put('degrees', deg(a))
    put('cue', lesson.cue)
    put('total', isTimed(profile()) ? num(lesson.seconds) : lesson.cycles.length + ' / 3')
    if (lesson.result) endLesson(lesson.result)
    return
  }
  if (mode !== 'run') {
    if (mode === 'preview') put('degrees', deg(a))
    put('cue', mode === 'done' ? 'Satz beendet · Auswertung unten' : 'Gelenke erkannt · Bereit')
    return
  }
  if (isTimed(profile())) {
    const seconds = selectedSlot()?.max || 25
    const good = validHold(profile(), a, { start: e.start, end: e.end }, incline)
    const held = holdClock.sample(t, good)
    show(a, held >= seconds ? 4 : good ? 2 : 3, elapsed)
    graphPoint(elapsed, a)
    put(
      'cue',
      held >= seconds
        ? seconds + ' Sekunden erreicht'
        : good
          ? 'Zeit läuft'
          : profile() === 'raiseHold'
            ? 'Pause · Ziel ' + e.start + '–' + e.end + '°'
            : 'Zeit pausiert · Körperlinie prüfen',
    )
    return
  }
  if (e.joints === torso) {
    if (rest === null) {
      baseline.push([t, a])
      put('cue', 'Ausgangslage erfassen · kurz liegen bleiben')
      if (t - baseline[0][0] < 0.8) return
      rest = baseline.map((v) => v[1]).sort((a, b) => a - b)[Math.floor(baseline.length / 2)]
    }
    a = Math.max(0, a - rest)
  }
  const smooth = counter.sample(elapsed, a, scale && visible(ref) ? ref.y * scale : null, forearm)
  show(smooth, counter.stage, elapsed)
  graphPoint(elapsed, smooth)
  put(
    'cue',
    [
      e.joints === torso
        ? 'Kurz liegen bleiben'
        : e.start < e.end
          ? profile() === 'raise'
            ? 'Arm unten kurz halten'
            : 'Gebeugte Startposition kurz halten'
          : 'Gestreckte Startposition kurz halten',
      'Startposition erkannt',
      e.first,
      'Wendepunkt erreicht',
      e.second,
    ][counter.stage],
  )
}
function finish() {
  const id = profile(),
    r = {
      id,
      slot: selectedSlot(),
      band: [e.start, e.end],
      planKey,
      planTitle,
      loadKey: loadKey(),
      unit: selectedSlot()?.unit || (planKey === 'default' ? 'kg' : slots[0]?.unit || 'kg'),
      weight: weight.value === '' ? null : weight.valueAsNumber,
      end: Date.now(),
      start: Date.now() - Math.round(1000 * (now() - started)),
      side: side ?? ($('side').value === 'auto' ? null : Number($('side').value)),
      duration: Math.max(0, now() - started),
      reps: counter.reps,
      lost: counter.lost,
      count: isTimed(id) ? Math.floor(holdClock.seconds * 10) / 10 : counter.reps.length,
      scale: !!scale,
      tracking: seen >= started,
    }
  r.detected = r.count
  r.include = r.count > 0
  lastEnd = now()
  sets.push(r)
  mode = 'done'
  ui()
  put('clock', time(r.duration))
  wake?.release().catch(() => {})
  wake = null
  $('report').hidden = false
  $('sets').add(
    new Option(
      '#' + sets.length + ' · ' + e.name + (side === null ? '' : side ? ' · rechts' : ' · links'),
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
  const rows = [
    [
      'Satz',
      'Übung',
      'Seite',
      'Plangewicht',
      'Gewicht',
      'Gewichtseinheit',
      'Dauer (s)',
      'Gesamt',
      'Einheit',
      'Automatisch',
      'Wdh. Nr.',
      'Phase 1',
      'Zeit 1 (s)',
      'Phase 2',
      'Zeit 2 (s)',
      'Minimum (Grad)',
      'Maximum (Grad)',
      'Körperpunkt',
      'Vertikaler Weg ca. (cm)',
      'Unterarm zur Senkrechten unten (Grad)',
    ],
  ]
  sets.forEach((r, i) => {
    const v = exercises[r.id],
      base = [
        i + 1,
        r.slot?.name || v.name,
        r.side === null ? '' : r.side ? 'rechts' : 'links',
        r.slot?.load || '',
        String(r.weight ?? '').replace('.', ','),
        r.unit,
        num(r.duration),
        String(r.count).replace('.', ','),
        isTimed(r.id) ? 's' : 'Wdh.',
        String(r.detected).replace('.', ','),
      ]
    if (!r.reps.length) rows.push(base.concat(Array(10).fill('')))
    else
      r.reps.forEach((b, j) =>
        rows.push(
          base.concat([
            j + 1,
            v.first,
            num(b.first),
            v.second,
            num(b.second),
            Math.round(b.min),
            Math.round(b.max),
            v.pathName,
            b.path === null ? '' : num(b.path),
            Number.isFinite(b.forearm) ? Math.round(b.forearm) : '',
          ]),
        ),
      )
  })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(
    new Blob(
      [
        '\uFEFF' +
          rows
            .map((row) =>
              row
                .map((value) => {
                  const text = String(value)
                  return (
                    '"' + (/^[\s]*[=+@-]/.test(text) ? "'" : '') + text.replaceAll('"', '""') + '"'
                  )
                })
                .join(';'),
            )
            .join('\r\n'),
      ],
      {
        type: 'text/csv;charset=utf-8',
      },
    ),
  )
  a.download = 'RepLens-' + new Date().toISOString().slice(0, 10) + '.csv'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 3000)
}
let holdClock = new HoldClock(),
  baseline = [],
  rest = null
$('start').onclick = () => {
  if (mode === 'run') {
    finish()
    if (!document.body.classList.contains('focusMode'))
      $('report').scrollIntoView({ block: 'nearest', behavior: 'smooth' })
    return
  }
  if (mode === 'count') {
    mode = 'preview'
    ui()
    return
  }
  if (finished() || (mode !== 'preview' && mode !== 'done')) return
  if (!weight.reportValidity()) return
  message()
  mode = 'count'
  deadline = now() + 5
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
  if (lastEnd && !$('rest').hidden) {
    const elapsed = time(t - lastEnd)
    if ($('restClock').textContent !== elapsed) {
      put('restClock', elapsed)
      put('focusRest', 'Pause ' + elapsed)
    }
  }
  if (mode === 'learn') {
    $('countdown').hidden = t >= deadline
    if (t < deadline) put('countdown', Math.ceil(deadline - t))
    if (t > deadline + 65) {
      endLesson()
      message('Keine vollständige Messung. Kamera und Startposition prüfen und erneut versuchen.')
    }
  }
  if (mode === 'count') {
    if (t >= deadline) {
      mode = 'run'
      started = t
      holdClock = new HoldClock()
      baseline = []
      rest = null
      seen = -10
      ui()
      navigator.wakeLock
        ?.request('screen')
        .then((lock) => {
          if (mode === 'run') wake = lock
          else lock.release()
        })
        .catch(() => {})
    } else put('countdown', Math.ceil(deadline - t))
  }
  if (stream && pose && mode !== 'loading' && t - lastProcess > 0.038) {
    try {
      const serial = stream.canvas ? stream.serial : video.currentTime
      if ((stream.canvas || video.readyState >= 2) && serial !== videoTime) {
        videoTime = serial
        lastProcess = t
        const { image, width, height } = cameraFrame()
        const p = pose.detectForVideo(image, performance.now()).landmarks[0]
        track(p, t, width, height)
      } else if (t - lastProcess > 1) {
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
  if (stream || mode === 'loading') disconnect()
})
initReview(
  sets,
  () => {
    if (sets.length) report()
    if (!active() && mode !== 'loading') ui()
  },
  () => {
    lastEnd = null
    $('sets').replaceChildren()
    $('report').hidden = true
    previousSlot = ''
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
  drawGraph(t, chart, traces)
}

function report() {
  renderReport(sets, time)
}
