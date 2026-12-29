import test from 'node:test'
import assert from 'node:assert/strict'
import { linesFor } from '../web/src/tools/caption-lines.js'

// Every character is 10 px wide.
const ctx = { measureText: (text) => ({ width: [...text].length * 10 }) }

test('captions with spaces wrap between words', () => {
  assert.deepEqual(linesFor('A quiet morning by the lake', ctx, 150), ['A quiet morning', 'by the lake'])
  assert.deepEqual(linesFor('Short', ctx, 150), ['Short'])
})

test('captions without spaces wrap within the frame and keep every character', () => {
  for (const text of [
    '清晨的湖面上薄雾缓缓升起，第一缕阳光照亮了远处的群山，小船静静地停在岸边。',
    '朝の湖に霧がゆっくりと立ちのぼり、最初の光が遠くの山々を照らしています。',
    'หมอกลอยขึ้นจากทะเลสาบยามเช้าและแสงแรกส่องภูเขา',
  ]) {
    const lines = linesFor(text, ctx, 120)
    assert.ok(lines.length > 1)
    assert.ok(lines.every((line) => ctx.measureText(line).width <= 120))
    assert.equal(lines.join(''), text)
    assert.ok(lines.every((line) => !/^[，。、]/.test(line)))
  }
})

test('an opening bracket moves to the next line with its word', () => {
  const lines = linesFor('他说「你好」然后离开了这里', ctx, 50)
  assert.equal(lines.join(''), '他说「你好」然后离开了这里')
  assert.ok(lines.every((line) => !line.endsWith('「')))
})

test('a long link is split without squeezing the words around it', () => {
  const link = 'https://example.com/' + 'a'.repeat(40)
  const lines = linesFor('See ' + link + ' for more', ctx, 200)
  assert.ok(lines.every((line) => ctx.measureText(line).width <= 200))
  assert.equal(lines.join('').replaceAll(' ', ''), 'See' + link + 'formore')
})
