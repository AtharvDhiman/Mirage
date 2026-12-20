import test from 'node:test'
import assert from 'node:assert/strict'
import { frameReader } from './frames.mjs'

const epoch = 1_798_000_000_123_456

function header(us = epoch, width = 320, height = 240) {
  const bytes = Buffer.alloc(16)
  bytes.writeBigUInt64LE(BigInt(us), 0)
  bytes.writeUInt32LE(width, 8)
  bytes.writeUInt32LE(height, 12)
  return bytes
}

function packet(us = epoch, width = 320, height = 240) {
  const pixels = Buffer.alloc(width * height * 3).fill(Buffer.from([3, 77, 240, 9, 66, 15]))
  return Buffer.concat([header(us, width, height), pixels])
}

test('contiguous BGR frames are delivered in order, directly from the chunk', () => {
  const first = packet(1)
  const second = packet(Number.MAX_SAFE_INTEGER, 1280, 720)
  const chunk = Buffer.concat([first, second])
  const frames = []
  const push = frameReader((bytes, ...info) => {
    assert.equal(bytes.buffer, chunk.buffer)
    frames.push([bytes, ...info])
  })
  push(chunk)
  assert.deepEqual(frames, [
    [first.subarray(16), 320, 240, 1],
    [second.subarray(16), 1280, 720, Number.MAX_SAFE_INTEGER],
  ])
})

test('split headers and partial payloads produce nothing until the last byte', () => {
  const input = packet()
  const frames = []
  const push = frameReader((...frame) => frames.push(frame))
  for (let i = 0; i < 16; i++) push(input.subarray(i, i + 1))
  push(Buffer.alloc(0))
  for (let i = 16; i < input.length - 1; i += 37) {
    push(input.subarray(i, Math.min(input.length - 1, i + 37)))
  }
  assert.equal(frames.length, 0)
  push(input.subarray(-1))
  assert.deepEqual(frames, [[input.subarray(16), 320, 240, epoch]])
})

test('a chunk can finish a frame, contain a whole frame and start the next header', () => {
  const first = packet()
  const second = packet(epoch + 10, 640, 480)
  const third = packet(epoch + 20, 322, 242)
  const frames = []
  const push = frameReader((...frame) => frames.push(frame))
  push(first.subarray(0, 23))
  push(Buffer.concat([first.subarray(23), second, third.subarray(0, 9)]))
  assert.equal(frames.length, 2)
  push(third.subarray(9))
  assert.deepEqual(frames, [
    [first.subarray(16), 320, 240, epoch],
    [second.subarray(16), 640, 480, epoch + 10],
    [third.subarray(16), 322, 242, epoch + 20],
  ])
})

test('invalid headers fail immediately without exposing data or attempting resync', () => {
  for (const input of [
    header(0),
    header(2n ** 53n),
    header(2n ** 64n - 1n),
    ...[0, 318, 321, 1282, 0xffffffff].map((width) => header(epoch, width)),
    ...[0, 238, 241, 722, 0xffffffff].map((height) => header(epoch, 320, height)),
  ]) {
    const push = frameReader(() => assert.fail('Unexpected frame'))
    push(input.subarray(0, 15))
    assert.throws(() => push(input.subarray(15)), { message: 'Invalid frame header' })
    assert.throws(() => push(header()), { message: 'Invalid frame header' })
  }
})
