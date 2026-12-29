import test from 'node:test'
import assert from 'node:assert/strict'
import { captions } from '../web/src/media/captions.js'
import { readSubRip, subRip } from '../web/src/media/subrip.js'

test('SubRip round-trips millisecond timing, overlapping cues and Unicode', () => {
  const source = '\uFEFF9\r\n00:00:00,005 --> 00:01:00,000\r\n你好\r\n世界\r\n\r\n' +
    '00:00:59.999 --> 00:01:02.001\r\nTea & <milk>\r\n'
  const lines = readSubRip(source, 62.001)
  assert.deepEqual(lines, [
    { timestamp: [0.005, 60], text: '你好 世界' },
    { timestamp: [59.999, 62.001], text: 'Tea & <milk>' },
  ])
  const exported = subRip(captions(lines, 62.001))
  assert.equal(exported, '1\r\n00:00:00,005 --> 00:01:00,000\r\n你好 世界\r\n\r\n' +
    '2\r\n00:00:59,999 --> 00:01:02,001\r\nTea & <milk>\r\n')
  assert.deepEqual(readSubRip(exported, 62.001), lines)
})

test('reject invalid files and identify the offending cue before applying any changes', () => {
  const first = '1\n00:00:01,000 --> 00:00:02,000\nFirst\n\n'
  for (const second of [
    '2',
    'bad timing\nSecond',
    '00:00:01,500 --> 00:00:03,001\nSecond',
    '00:00:01,500 --> 00:00:01,500\nSecond',
    '00:00:00,000 --> 00:00:01,000\nSecond',
    '00:00:01,500 --> 00:00:60,000\nSecond',
    '00:00:01,500 --> 00:00:02,000',
  ]) assert.throws(() => readSubRip(first + second, 3), /(?:cue|caption) 2/)
  assert.throws(() => readSubRip('', 3), /at least one/)
  assert.throws(() => readSubRip(first.repeat(1001), 3), /1,000/)
})
