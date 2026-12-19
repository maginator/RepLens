import { formatNumber } from './i18n.js'

export const num = (x) => formatNumber(x, 1),
  sec = (x) => num(x) + ' s',
  deg = (x) => Math.round(x) + '°'
