function frameGeometry(w, h, mode) {
  const turn = mode === 'left' ? -1 : mode === 'right' ? 1 : 0
  const sw = mode === 'portrait' && w > h ? Math.round((h * 9) / 16) : w
  return { x: (w - sw) / 2, y: 0, sw, sh: h, width: turn ? h : sw, height: turn ? sw : h, turn }
}

export { frameGeometry, requestPortrait }

// Request a real vertical stream. Never manufacture it by cropping an HD feed.
async function requestPortrait(track) {
  const vertical = () => {
    const { width, height } = track.getSettings()
    return height > width
  }
  if (vertical()) return true
  if (!track.applyConstraints) return false
  try {
    await track.applyConstraints({
      width: { exact: 720 },
      height: { exact: 1280 },
      resizeMode: { exact: 'none' },
    })
  } catch (error) {
    if (error.name === 'OverconstrainedError' || error.name === 'NotSupportedError') return false
    throw error
  }
  return vertical()
}
