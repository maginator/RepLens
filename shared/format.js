export const num = (x) => x.toFixed(1).replace('.', ','),
  sec = (x) => num(x) + ' s',
  deg = (x) => Math.round(x) + '°'
