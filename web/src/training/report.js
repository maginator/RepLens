// Texts and table of the set report, from public/reports.js. No DOM access.
import { sec, deg } from '../../../shared/format.js'
import { exercises, angleName, isTimed } from '../../../shared/exercises.js'
import { time } from '../../../shared/texts.js'
import { t, formatNumber } from '../../../shared/i18n.js'

const avg = (list, key) => list.reduce((s, v) => s + v[key], 0) / list.length

export function reportView(r) {
  const { id, reps: rs, count: n } = r,
    v = exercises[id],
    hold = isTimed(id)
  const amount = (count) => t(hold ? 'report.seconds' : 'report.reps', { count, n: formatNumber(count) }),
    edited = r.detected !== n
  const result =
    t('report.result', { count: amount(n), time: time(r.duration) }) +
    (r.slot
      ? ' · ' +
        [
          t(n >= r.slot.min ? 'report.reached' : 'report.below'),
          r.slot.goal,
          r.weight == null ? t('report.weightOpen') : formatNumber(r.weight) + ' ' + r.unit,
        ].join(' · ')
      : '')
  const meta = [
    t('report.detected', { count: amount(r.detected) }),
    edited && t('report.edited'),
    r.lost && t('report.lost', { count: r.lost }),
    t(r.scale ? 'report.scaled' : 'report.unscaled'),
  ]
    .filter(Boolean)
    .join(' · ')
  const advice = !r.tracking
    ? t('report.noTracking')
    : hold
      ? t('report.hold', { band: r.band.map(deg).join(' – ') })
      : !rs.length
        ? t('report.noCycle')
        : t('report.tempo', {
            first: v.first,
            a: sec(avg(rs, 'first')),
            second: v.second,
            b: sec(avg(rs, 'second')),
            range: deg(avg(rs, 'max') - avg(rs, 'min')),
          }) +
          (rs.length > 1
            ? ' · ' +
              t('report.fatigue', {
                last: sec(rs.at(-1).first + rs.at(-1).second),
                first: sec(rs[0].first + rs[0].second),
              })
            : '')
  const feedback = advice + (id === 'push' && rs.length ? ' ' + t('report.forearmNote') : '')
  const head = rs.length
    ? [
        t('report.head.rep'),
        v.first,
        v.second,
        t('report.head.total'),
        t('report.head.angle', { angle: angleName(v) }),
        v.pathName + ' ↕',
        ...(id === 'push' ? [t('report.head.forearm')] : []),
      ]
    : null
  const rows = rs.map((b, i) => [
    i + 1,
    sec(b.first),
    sec(b.second),
    sec(b.first + b.second),
    deg(b.min) + ' / ' + deg(b.max),
    b.path === null ? '–' : '≈ ' + Math.round(b.path) + ' cm',
    ...(id === 'push' ? [Number.isFinite(b.forearm) ? deg(b.forearm) : '–'] : []),
  ])
  return {
    result,
    meta,
    feedback,
    head,
    rows,
    step: hold ? 0.1 : 1,
    correctLabel: t(hold ? 'report.correctSeconds' : 'report.correctReps'),
  }
}
