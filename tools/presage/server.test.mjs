import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter, once } from 'node:events'
import { WebSocket } from 'ws'
import messages from '@smartspectra/node-sdk/messages'
import { createBridge } from './server.mjs'
import { capture } from './capture.mjs'

// Only the SDK's protobuf codec is used here. Discovery, native capture,
// credentials and a provider connection are never needed to run these tests.
function camera({ failure = false } = {}) {
  const events = [],
    output = []
  const device = new EventEmitter()
  const epoch = Date.UTC(2026, 11, 20)
  const sdk = {
    MetricType: { PULSE_RATE: 15 },
    CameraSelection: { default: { kind: 'default' } },
    ValidationCode: { kOk: 0 },
    ProcessingStatus: { kIdle: 1, kRunning: 3, kError: 5 },
    SmartSpectraLogLevel: { kNone: 4 },
    decodeMetrics: messages.decodeMetrics,
    SmartSpectraSDK: class {
      constructor(options) {
        assert.deepEqual(options, {
          apiKey: 'test-only',
          requestedMetrics: [15],
          enableTelemetry: false,
          enableAccumulatedOutput: false,
          logLevel: 4,
        })
      }
      on(event, callback) {
        device.on(event, callback)
      }
      useCamera(selection) {
        assert.deepEqual(selection, { kind: 'default' })
        events.push('selected')
      }
      start() {
        events.push('started')
        if (failure) throw new Error('test-only')
      }
      async stopAsync() {
        events.push('stop')
        if (failure) throw new Error('test-only')
      }
      async destroy() {
        events.push('destroy')
      }
    },
  }
  let time = epoch
  const stop = capture(
    sdk,
    'test-only',
    (e) => output.push(e),
    () => time,
  )
  function pulse(ms, entries) {
    time = epoch + ms
    const pulseRate = entries.map((s) => ({
      value: 74,
      confidence: 80,
      stable: true,
      timestamp: time * 1000,
      ...s,
    }))
    device.emit('metrics', messages.Metrics.encode({ cardio: { pulseRate } }).finish())
  }
  return { device, events, output, stop, pulse, epoch }
}

test('only fresh stable high-confidence pulse is relayed, in native percentage units', async () => {
  const { device, output, stop, pulse, events, epoch } = camera()
  pulse(100, [{ stable: false }])
  pulse(200, [{ confidence: 69 }])
  pulse(300, [{ confidence: 101 }])
  pulse(400, [{ value: 0 }])
  pulse(500, [{ value: Infinity }])
  pulse(600, [{ timestamp: (epoch + 1000) * 1000 }])
  pulse(5600, [{ timestamp: (epoch + 1700) * 1000 }])
  pulse(5700, [{ timestamp: (epoch + 5600) * 1000 }, { stable: false }])
  device.emit('validationStatus', 1, 0, 'do not forward')
  pulse(5800, [{}])
  device.emit('validationStatus', 0)
  pulse(6000, [{ confidence: 70 }])
  pulse(6000, [{}])
  pulse(6100, [{ timestamp: (epoch + 5999) * 1000 }])
  await Promise.all([stop(), stop()])
  pulse(6500, [{}])
  assert.deepEqual(
    output.filter((x) => x.type === 'pulse'),
    [{ type: 'pulse', bpm: 74, confidence: 70 }],
  )
  assert.doesNotMatch(JSON.stringify(output), /test-only|do not forward/)
  assert.deepEqual(events, ['selected', 'started', 'stop', 'destroy'])
})
test('native failures destroy once and sanitize all diagnostics', async () => {
  for (const failure of [true, false]) {
    const { device, events, stop, output } = camera({ failure })
    if (!failure) device.emit('error', 2, 'test-only', false)
    await stop()
    assert.deepEqual(events, ['selected', 'started', 'stop', 'destroy'])
    assert.ok(output.some((e) => e.type === 'error'))
    assert.doesNotMatch(JSON.stringify(output), /test-only/)
  }
})

async function bridge(t, { enabled = true, hang = false, limit } = {}) {
  const children = []
  const { server, shutdown } = createBridge({
    getKey: () => (enabled ? 'test-only' : undefined),
    limit,
    spawn() {
      const c = new EventEmitter()
      children.push(c)
      c.connected = true
      c.send = (msg) => {
        if (msg.type === 'start') {
          assert.equal(msg.apiKey, 'test-only')
          c.emit('message', { type: 'pulse', bpm: 74, confidence: 80 })
        } else {
          c.stopping = true
          if (!hang) setImmediate(() => c.emit('close'))
        }
      }
      c.kill = (signal) => {
        c.killed = signal
        c.emit('close')
      }
      return c
    },
  })
  t.after(shutdown)
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = '127.0.0.1:' + server.address().port
  const origin = 'http://' + address
  function socket(path = '/pulse', from = origin) {
    return new WebSocket('ws://' + address + path, { origin: from })
  }
  async function open(msg) {
    const ws = socket()
    const got = [],
      closed = once(ws, 'close')
    ws.on('message', (raw) => got.push(JSON.parse(raw)))
    await once(ws, 'open')
    ws.send(JSON.stringify(msg))
    return { ws, got, closed }
  }
  return { origin, socket, children, open }
}
const start = { type: 'start', consent: true }
test('refuses other origins, paths, private files, invalid consent and missing configuration', async (t) => {
  const { origin, socket, children, open } = await bridge(t, { enabled: false })
  for (const path of ['/server.mjs', '/.env.local', '/assets/hidden.map', '/Mirage.html'])
    assert.equal((await fetch(origin + path)).status, 404)
  await once(socket('/pulse', 'https://example.invalid'), 'error')
  await once(socket('/pulse?bad'), 'error')
  for (const msg of [
    { type: 'start' },
    { ...start, consent: 'yes' },
    { ...start, extra: true },
    start,
  ]) {
    const { got, closed } = await open(msg)
    await closed
    assert.deepEqual(
      got.map((x) => x.type),
      ['error', 'stopped'],
    )
  }
  assert.equal(children.length, 0)
})
test('one owner, clean stop and connection-loss teardown', async (t) => {
  const { open, children } = await bridge(t)
  const first = await open(start)
  await once(first.ws, 'message')
  const second = await open(start)
  await second.closed
  assert.equal(children.length, 1)
  assert.match(second.got[0].message, /active/)
  first.ws.send(JSON.stringify({ type: 'stop' }))
  await first.closed
  assert.deepEqual(
    first.got.map((x) => x.type),
    ['status', 'pulse', 'stopped'],
  )
  assert.doesNotMatch(JSON.stringify(first.got), /test-only/)
  assert.equal(children[0].stopping, true)
  const next = await open(start)
  await once(next.ws, 'message')
  const released = once(children[1], 'close')
  next.ws.terminate()
  await released
  assert.equal(children[1].stopping, true)
})
test('the deadline terminates even a blocked camera process', async (t) => {
  const { open, children } = await bridge(t, { hang: true, limit: 60 })
  const { got, closed } = await open(start)
  await closed
  assert.equal(children[0].killed, 'SIGKILL')
  assert.equal(got.at(-1).type, 'stopped')
})
test('a native failure stops the process and blocks later samples', async (t) => {
  const { open, children } = await bridge(t)
  const { ws, got, closed } = await open(start)
  await once(ws, 'message')
  children[0].emit('message', { type: 'error', message: 'Session stopped.' })
  children[0].emit('message', { type: 'pulse', bpm: 70, confidence: 97 })
  await closed
  assert.deepEqual(
    got.map((e) => e.type),
    ['status', 'pulse', 'error', 'stopped'],
  )
  assert.equal(children[0].stopping, true)
})
