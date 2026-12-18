import { $, put, sec, deg } from './ui.js'
import { exercises, angleName, isTimed } from '../shared/exercises.js'
const avg = (list, key) => list.reduce((s, v) => s + v[key], 0) / list.length
function renderReport(sets, time) {
  const r = sets[Number($('sets').value)],
    { id, reps: rs, count: n } = r,
    v = exercises[id],
    hold = isTimed(id)
  const unit = hold ? ' s' : ' Wdh.',
    edited = r.detected !== n
  put(
    'result',
    n.toLocaleString('de-DE') +
      unit +
      ' in ' +
      time(r.duration) +
      (r.slot
        ? ' · ' +
          (n >= r.slot.min ? 'Ziel erreicht' : 'Unter Ziel') +
          ' · ' +
          r.slot.goal +
          ' · ' +
          (r.weight == null ? 'Gewicht offen' : r.weight.toLocaleString('de-DE') + ' ' + r.unit)
        : ''),
  )
  put(
    'meta',
    'Automatisch erfasst: ' +
      r.detected.toLocaleString('de-DE') +
      unit +
      (edited ? ' · Gesamtwert korrigiert, Einzelmessungen unverändert' : '') +
      (r.lost ? ' · ' + r.lost + ' unterbrochene Bewegungen verworfen' : '') +
      (r.scale ? ' · Wege grob geschätzt' : ' · ohne Maßstab'),
  )
  $('actual').value = n
  $('actual').step = hold ? 0.1 : 1
  put('correctLabel', hold ? 'Sekunden' : 'Wiederholungen')
  const advice = !r.tracking
    ? 'Keine stabilen Gelenkpunkte erkannt. Kameraposition prüfen.'
    : hold
      ? 'Gesamte Haltezeit im Zielbereich ' +
        r.band.map(deg).join(' – ') +
        ' · Bei verdeckten Gelenken und außerhalb des Bereichs pausiert die Uhr.'
      : !rs.length
        ? 'Kein vollständiger Zyklus erkannt. Prüfe Ansicht und gewählte Körperseite.'
        : v.first +
          ' Ø ' +
          sec(avg(rs, 'first')) +
          ' · ' +
          v.second +
          ' Ø ' +
          sec(avg(rs, 'second')) +
          ' · Bewegungsumfang Ø ' +
          deg(avg(rs, 'max') - avg(rs, 'min')) +
          (rs.length > 1
            ? ' · Letzte Wiederholung ' +
              sec(rs.at(-1).first + rs.at(-1).second) +
              ' gegenüber ' +
              sec(rs[0].first + rs[0].second) +
              ' bei der ersten.'
            : '')
  put(
    'feedback',
    advice +
      (id === 'push' && rs.length
        ? ' Unterarm jeweils am Umkehrpunkt unten, gemessen zur Senkrechten im Bild.'
        : ''),
  )
  $('thead').replaceChildren()
  $('tbody').replaceChildren()
  function row(id, data) {
    const tr = document.createElement('tr')
    for (const text of data) {
      const td = document.createElement(id === 'thead' ? 'th' : 'td')
      td.textContent = text
      tr.append(td)
    }
    $(id).append(tr)
  }
  if (rs.length) {
    row('thead', [
      'Wdh.',
      v.first,
      v.second,
      'Gesamt',
      angleName(v) + ' min / max',
      v.pathName + ' ↕',
      ...(id === 'push' ? ['Unterarm unten'] : []),
    ])
    rs.forEach((b, i) =>
      row('tbody', [
        i + 1,
        sec(b.first),
        sec(b.second),
        sec(b.first + b.second),
        deg(b.min) + ' / ' + deg(b.max),
        b.path === null ? '–' : '≈ ' + Math.round(b.path) + ' cm',
        ...(id === 'push' ? [Number.isFinite(b.forearm) ? deg(b.forearm) : '–'] : []),
      ]),
    )
  }
}

export { renderReport }
