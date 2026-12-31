import test from 'node:test'
import assert from 'node:assert/strict'
import { brightness } from '../web/src/tools/super-resolution.js'

const picture = (pixels) => Uint8ClampedArray.from(pixels.flat())
const near = (actual, expected) => assert(Math.abs(actual - expected) < 0.001, actual + ' is not ' + expected)

test('opaque pictures keep their exact brightness', () => {
  const values = brightness(picture([[255, 255, 255, 255], [0, 0, 0, 255], [255, 0, 0, 255], [0, 0, 255, 255]]), 2, 2)
  ;[1, 0, 0.299, 0.114].forEach((value, i) => near(values[i], value))
})
test('hidden and barely visible pixels continue the brightness next to them', () => {
  const values = brightness(picture([[200, 200, 200, 255], [255, 0, 0, 4], [0, 0, 0, 0], [0, 0, 0, 0]]), 4, 1)
  for (const value of values) near(value, 200 / 255)
})
test('only a margin around the cutout is filled, and an empty picture stays empty', () => {
  const row = Array.from({ length: 20 }, (_, i) => i ? [0, 0, 0, 0] : [255, 255, 255, 255])
  const values = brightness(picture(row), 20, 1)
  near(values[8], 1)
  assert.equal(values[9], 0)
  assert(brightness(new Uint8ClampedArray(64), 4, 4).every((value) => value === 0))
})
