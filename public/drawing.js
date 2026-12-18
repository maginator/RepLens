function visible(q) {
  return q && q.x >= 0 && q.y >= 0 && q.x <= 1 && q.y <= 1 && (q.visibility ?? 1) > 0.48
}
function drawOverlay(layer, e, p, s, w, h, id) {
  if (layer.width !== w || layer.height !== h) {
    layer.width = w
    layer.height = h
  }
  const g = layer.getContext('2d'),
    n = Math.max(2, w / 340)
  g.clearRect(0, 0, w, h)
  if (!p || s === null) return
  const xy = (i) => [p[i + s].x * w, p[i + s].y * h]
  g.lineCap = 'round'
  g.shadowColor = '#080a12'
  g.shadowBlur = n
  for (const [i, j] of [
    [11, 23],
    [23, 25],
    [25, 27],
    [27, 31],
    [11, 13],
    [13, 15],
  ]) {
    if (!visible(p[i + s]) || !visible(p[j + s])) continue
    g.beginPath()
    g.moveTo(...xy(i))
    g.lineTo(...xy(j))
    g.lineWidth = n
    g.strokeStyle = e.joints.includes(i) && e.joints.includes(j) ? '#78e6c6' : '#d5e0e6ae'
    g.stroke()
  }
  if (id === 'push' || id === 'front' || id === 'hold' || id === 'raiseHold') {
    g.save()
    g.strokeStyle = '#ffae84'
    g.lineWidth = n * 0.85
    g.setLineDash([n * 2, n * 1.6])
    g.beginPath()
    if (id === 'push') {
      const [x, y] = xy(15)
      const [a, b] = xy(13)
      g.moveTo(x, y)
      g.lineTo(x, y - Math.hypot(a - x, b - y) * 1.3)
    } else if (id === 'raiseHold') {
      const [x, y] = xy(11),
        [a, b] = xy(23),
        [c, d] = xy(13)
      const length = Math.hypot(c - x, d - y) * 1.15
      const direction = Math.sign((a - x) * (d - y) - (b - y) * (c - x)) || 1
      for (const limit of [e.start, e.end]) {
        const theta = Math.atan2(b - y, a - x) + (direction * limit * Math.PI) / 180
        g.moveTo(x, y)
        g.lineTo(x + Math.cos(theta) * length, y + Math.sin(theta) * length)
      }
    } else {
      g.moveTo(...xy(11))
      g.lineTo(...xy(27))
    }
    g.stroke()
    g.restore()
  }
  for (const i of e.joints) {
    if (!visible(p[i + s])) continue
    g.beginPath()
    g.arc(...xy(i), n * 1.9, 0, Math.PI * 2)
    g.fillStyle = i === e.joints[1] ? '#78e6c6' : '#ffffff'
    g.fill()
    g.strokeStyle = '#1b1b20'
    g.lineWidth = n * 0.5
    g.stroke()
  }
  if (visible(p[e.pathJoint + s])) {
    g.beginPath()
    g.arc(...xy(e.pathJoint), 4 * n, 0, Math.PI * 2)
    g.strokeStyle = '#78e6c6'
    g.lineWidth = n * 0.8
    g.stroke()
  }
}
function drawGraph(t, chart, traces) {
  const w = chart.clientWidth,
    h = chart.clientHeight
  if (!w || !h) return
  if (chart.width !== w * 2 || chart.height !== h * 2) {
    chart.width = w * 2
    chart.height = h * 2
  }
  const g = chart.getContext('2d')
  g.setTransform(2, 0, 0, 2, 0, 0)
  g.clearRect(0, 0, w, h)
  g.font = '11px monospace'
  g.fillStyle = '#a5a9bd'
  g.strokeStyle = '#363947'
  g.lineWidth = 1
  const y = (a) => h - 9 - ((h - 18) * a) / 180
  for (const a of [0, 90, 180]) {
    g.fillText(a + '°', 0, y(a) + 4)
    g.beginPath()
    g.moveTo(36, y(a))
    g.lineTo(w, y(a))
    g.stroke()
  }
  g.beginPath()
  let last = -20
  for (const [tt, a] of traces) {
    const x = w - 4 - ((t - tt) / 12) * (w - 40)
    if (tt - last > 0.45) g.moveTo(x, y(a))
    else g.lineTo(x, y(a))
    last = tt
  }
  g.strokeStyle = '#78e6c6'
  g.lineWidth = 2.6
  g.stroke()
}

export { visible, drawOverlay, drawGraph }
