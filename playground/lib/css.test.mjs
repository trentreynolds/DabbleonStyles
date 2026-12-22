import assert from 'node:assert/strict'
import { test } from 'node:test'
import { applyUse, at, declarations, leaves, modulePrefixes, normalMedia, normalSelector, splitTop } from './css.ts'

const use = (over) => ({ file: 'a.css', selector: '.a', media: '', prop: 'color', at: [[0, 0]], was: 'var(--fg)', label: 'A', ...over })

test('splitting ignores separators inside parentheses and quotes', () => {
  assert.deepEqual(splitTop('a, b(c, d), "e, f"', /,/), ['a', 'b(c, d)', '"e, f"'])
  assert.deepEqual(declarations('color: red; background: url(data:x;y)'), [['color', 'red'], ['background', 'url(data:x;y)']])
})

test('leaves opens functions but keeps var() and colors whole', () => {
  assert.deepEqual(leaves('max(var(--a, 2px), 13px)').map((l) => l.text), ['var(--a, 2px)', '13px'])
  assert.deepEqual(leaves('rgb(1 2 3 / 50%) 1px').map((l) => l.text), ['rgb(1 2 3 / 50%)', '1px'])
})

test('one value inside a shorthand is replaced and the rest is untouched', () => {
  assert.equal(at('1px solid var(--border)', [2, 0]).text, 'var(--border)')
  const next = applyUse([['border', '1px solid var(--border)']], use({ prop: 'border', at: [[2, 0]], was: 'var(--border)' }), '--local-x')
  assert.deepEqual(next, [['border', '1px solid var(--local-x)']])
})

test('a rule without the property gets it, with anything it needs', () => {
  const next = applyUse([['color', 'red']], use({ prop: 'border-width', at: null, also: [['border-style', 'solid']] }), '--local-x')
  assert.deepEqual(next, [['color', 'red'], ['border-style', 'solid'], ['border-width', 'var(--local-x)']])
})

test('nothing is written over CSS that changed since, and wiring twice changes nothing', () => {
  assert.equal(applyUse([['color', 'blue']], use(), '--local-x'), null)
  const once = applyUse([['color', 'var(--fg)']], use(), '--local-x')
  assert.deepEqual(applyUse(once, use(), '--local-x'), once)
})

test('minified and hand-written selectors and media queries come out the same', () => {
  assert.equal(normalSelector('.a > .b,\n .c::before'), normalSelector('.a>.b,.c:before'))
  assert.equal(normalMedia('(width >= 768px)'), normalMedia('(min-width: 768px)'))
})

test('module prefixes are matched to files, including ones that start with an underscore', () => {
  const sheet = (file, classes) => ({ file, module: true, classes, rules: [] })
  const found = modulePrefixes(['_2fM_hero', '_2fM_name', 'krt_card'], [sheet('page.module.css', ['hero', 'name']), sheet('card.module.css', ['card'])])
  assert.deepEqual([...found], [['_2fM_', 'page.module.css'], ['krt_', 'card.module.css']])
  // Two files that fit equally well could be either.
  assert.equal(modulePrefixes(['x_card'], [sheet('a.module.css', ['card']), sheet('b.module.css', ['card'])]).size, 0)
})
