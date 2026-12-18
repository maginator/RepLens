const $ = (id) => document.getElementById(id),
  put = (id, val) => {
    $(id).textContent = val
  },
  num = (x) => x.toFixed(1).replace('.', ','),
  sec = (x) => num(x) + ' s',
  deg = (x) => Math.round(x) + '°'

export { $, put, num, sec, deg }
