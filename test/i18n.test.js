import test from 'node:test'
import assert from 'node:assert/strict'
import {
  t,
  setLanguage,
  language,
  languages,
  matchLanguage,
  formatNumber,
  csvFormat,
  registerCatalog,
  hasText,
  catalogs,
} from '../shared/i18n.js'
import { checkCatalogs, usedKeys, codeKeys } from '../scripts/i18n-check.js'

test('lookup, placeholders and fallback', () => {
  setLanguage('de')
  assert.equal(t('test.hello', { name: 'Ada' }), 'Hallo Ada')
  registerCatalog('xx', { _meta: { name: 'Test' }, test: {} })
  setLanguage('xx')
  assert.equal(language(), 'xx')
  assert.equal(t('test.hello', { name: 'Ada' }), 'Hello Ada')
  assert.equal(setLanguage('zz'), 'en')
  assert.equal(language(), 'en')
})

test('plural forms follow Intl.PluralRules', () => {
  setLanguage('de')
  assert.equal(t('test.sets', { count: 1 }), '1 Satz')
  assert.equal(t('test.sets', { count: 2 }), '2 Sätze')
  setLanguage('en')
  assert.equal(t('test.sets', { count: 1 }), '1 set')
  assert.equal(t('test.sets', { count: 0 }), '0 sets')
})

test('languages lists bundled catalogs with their own names', () => {
  const list = languages()
  assert.ok(list.some((l) => l.code === 'en' && l.name === 'English'))
  assert.ok(list.some((l) => l.code === 'de' && l.name === 'Deutsch'))
})

test('matchLanguage', () => {
  assert.equal(matchLanguage(['de-CH', 'en']), 'de')
  assert.equal(matchLanguage(['en-GB']), 'en')
  assert.equal(matchLanguage(['pt-BR']), 'en')
  assert.equal(matchLanguage([]), 'en')
})

test('number formatting and csv format follow the language', () => {
  setLanguage('de')
  assert.equal(formatNumber(12.5, 1), '12,5')
  assert.deepEqual(csvFormat(), { separator: ';', decimal: ',' })
  setLanguage('en')
  assert.equal(formatNumber(12.5, 1), '12.5')
  assert.equal(formatNumber(1234.5, 1), '1234.5')
  assert.deepEqual(csvFormat(), { separator: ',', decimal: '.' })
})

test('catalogs are consistent', () => {
  const { errors } = checkCatalogs(catalogs)
  assert.deepEqual(errors, [])
})

test('checkCatalogs finds extra keys, placeholder mismatches and bad plurals', () => {
  const en = { _meta: { name: 'English' }, a: 'Hi {name}', p: { one: '1', other: '{count}' } }
  const { errors, missing } = checkCatalogs({
    en,
    de: { _meta: { name: 'Deutsch' }, a: 'Hallo {nom}', p: { one: '1' }, extra: 'x' },
    xx: { _meta: { name: 'X' } },
  })
  assert.ok(errors.some((e) => e.includes('de') && e.includes(' a ') && e.includes('placeholder')), errors.join('\n'))
  assert.ok(errors.some((e) => e.includes('de') && e.includes(' p ') && e.includes('other')), errors.join('\n'))
  assert.ok(errors.some((e) => e.includes('de') && e.includes('extra')), errors.join('\n'))
  assert.deepEqual(missing.xx, ['a', 'p'])
})

test('en and de must be complete', () => {
  const { errors } = checkCatalogs({ en: { _meta: { name: 'E' }, a: 'x' }, de: { _meta: { name: 'D' } } })
  assert.ok(errors.some((e) => e.includes('de') && e.includes(' a ')), errors.join('\n'))
})

test('usedKeys finds static t() keys', () => {
  assert.deepEqual(usedKeys('t(\'a.b\'); t("c.d", { x }); t(`e.${id}`)'), ['a.b', 'c.d'])
  assert.deepEqual(usedKeys("t('plan.status.' + key); t(x ? 'a.on' : 'a.off')"), [])
  assert.deepEqual(usedKeys("t(x ? 'a.on' : 'a.off'); import './b.js'; 'c.d'", ['a']), ['a.on', 'a.off'])
})

test('hasText tells whether a key exists in the active language or English', () => {
  setLanguage('de')
  assert.equal(hasText('test.hello'), true)
  assert.equal(hasText('test.nothing'), false)
})

test('every key the code uses exists in English', async () => {
  const english = new Set()
  const walk = (node, prefix) => {
    for (const [k, v] of Object.entries(node)) {
      if (!prefix && k === '_meta') continue
      const key = prefix ? prefix + '.' + k : k
      if (typeof v === 'string' || typeof v?.other === 'string') english.add(key)
      else walk(v, key)
    }
  }
  walk(catalogs.en, '')
  assert.deepEqual((await codeKeys()).filter((key) => !english.has(key)), [])
})

test('partial CSV settings cannot corrupt numeric fields in a contributed locale', () => {
  const { errors } = checkCatalogs({ ...catalogs, fr: { _meta: { name: 'Français', csv: { separator: ';' } } } })
  assert.ok(errors.some((e) => e.includes('_meta.csv')))
})
