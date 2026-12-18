const $ = (id) => document.getElementById(id),
  put = (id, val) => {
    $(id).textContent = val
  }

export { $, put }
export { num, sec, deg } from '../shared/format.js'
