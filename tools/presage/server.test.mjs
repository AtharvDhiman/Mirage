import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter, once } from 'node:events'
import { PassThrough } from 'node:stream'
import { directShow } from './directshow.mjs'
import { WebSocket } from 'ws'
import messages from '@smartspectra/node-sdk/messages'
import { createBridge } from './server.mjs'
import { capture } from './capture.mjs'

// Only the SDK's protobuf codec is used here. Discovery, native capture,
// credentials and a provider connection are never needed to run these tests.
function camera({ failure = false, readiness, connect, onSend } = {}) {
  const events = [],
    output = []
  const device = new EventEmitter()
  const epoch = Date.UTC(2026, 11, 20)
  const sdk = {
    MetricType: { PULSE_RATE: 15 },
    PixelFormat: { kBGR: 1 },
    CameraSelection: { default: { kind: 'default' }, byId: (id) => ({ kind: 'byId', id }) },
    ValidationCode: { kOk: 0, kMultipleFacesFound: 2, kChestNotVisible: 7 },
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
      static availableCameras() {
        return [{ id: 'test-camera' }]
      }
      checkDeviceReadiness = readiness
      useCustomInput() {
        events.push('custom')
      }
      sendFrame(bytes, width, height, stride, format, stamp) {
        onSend?.()
        events.push([bytes.byteLength, width, height, stride, format, stamp])
      }
      useCamera(selection, options) {
        if (process.platform === 'win32') {
          assert.deepEqual(selection, { kind: 'byId', id: 'test-camera' })
          assert.deepEqual(options, { width: 1280, height: 720, fps: 30 })
        } else assert.deepEqual(selection, { kind: 'default' })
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
    connect,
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
  return {
    device,
    events,
    output,
    stop,
    pulse,
    epoch,
    advance: (ms) => {
      time += ms
    },
  }
}

test('timeout distinguishes interrupted video, missing estimates and unstable estimates', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  for (const [scenario, reason] of [
    ['missing', /received video but returned no pulse/],
    ['interrupted', /stopped receiving frames/],
    ['unstable', /none met the live signal checks/],
    ['empty', /sensor data without a pulse/],
    ['warning', /centering your face and shoulders/],
  ]) {
    const { device, output, pulse, advance, stop } = camera()
    device.emit('frameSentThrough', true, 0)
    if (scenario === 'unstable') pulse(13000, [{ stable: false }])
    if (scenario === 'empty') pulse(13000, [])
    if (scenario === 'warning') device.emit('validationStatus', 7)
    advance(scenario === 'unstable' || scenario === 'empty' ? 27000 : 40000)
    if (scenario !== 'interrupted') device.emit('frameSentThrough', true, 40_000_000)
    t.mock.timers.tick(40_000)
    await stop()
    assert.equal(output.at(-1).type, 'error')
    assert.match(output.at(-1).message, reason)
    assert.ok(output.every((e) => e.type !== 'pulse'))
  }
})

test('a late first frame leaves a usable warmup window with an absolute limit', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const { device, output, advance, stop } = camera()
  const tick = (ms) => {
    advance(ms)
    t.mock.timers.tick(ms)
  }
  tick(22000)
  device.emit('frameSentThrough', true, 0)
  tick(19000)
  device.emit('validationStatus', 0)
  assert.equal(
    output.some((e) => e.type === 'error'),
    false,
  )
  tick(18000)
  assert.equal(
    output.some((e) => e.type === 'error'),
    false,
  )
  tick(1000)
  assert.equal(output.at(-1).type, 'error')
  await stop()
})

test('sensor callbacks during invalid positioning remain private and distinct from missing data', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const { device, output, pulse, stop } = camera()
  device.emit('validationStatus', 1)
  pulse(13000, [{}])
  assert.match(output.at(-1).message, /No face/)
  device.emit('validationStatus', 0)
  t.mock.timers.tick(40000)
  assert.match(output.at(-1).message, /sensor data without a pulse/)
  assert.equal(
    output.some((e) => e.type === 'pulse'),
    false,
  )
  await stop()
})

test('slow delivered frames, recovery and native timestamp gaps produce actionable feedback', async () => {
  let source,
    gap = false
  const { output, stop, epoch, advance } = camera({
    connect(callbacks) {
      source = callbacks
      return () => {}
    },
    onSend() {
      if (gap) throw Object.assign(new Error('private message'), { code: 11 })
    },
  })
  source.ready()
  let stamp = epoch * 1000
  function frame(ms) {
    advance(ms)
    stamp += ms * 1000
    source.onFrame(Buffer.alloc(3), 1, 1, stamp)
  }
  for (let i = 0; i < 32; i++) frame(100)
  assert.match(output.at(-1).message, /Frame rate too low/)
  for (let i = 0; i < 100; i++) frame(33)
  assert.match(output.at(-1).message, /recovered/)
  gap = true
  frame(2000)
  assert.equal(output.at(-1).type, 'error')
  assert.match(output.at(-1).message, /interrupted/)
  assert.doesNotMatch(JSON.stringify(output), /private message/)
  await stop()
})

test('Windows camera handshake requires SDK start, delivers fresh local frames and clears on stop', async () => {
  const proc = Object.assign(new EventEmitter(), {
    stdin: new PassThrough(),
    stdout: new PassThrough(),
    exitCode: 0,
  })
  const launch = (_exe, args, options) => {
    assert.equal(options.env.PRESAGE_API_KEY, undefined)
    assert.ok(!args.includes('test-only'))
    return proc
  }
  const { events, stop, output, epoch, pulse } = camera({
    connect: (callbacks) => directShow(callbacks, launch, 'test.exe'),
  })
  proc.stdout.write('REA')
  assert.equal(proc.stdin.read(), null)
  assert.deepEqual(events, [])
  proc.stdout.write('DY\n')
  assert.deepEqual(events, ['custom', 'started'])
  assert.equal(proc.stdin.read().toString(), 'G')
  const frame = Buffer.alloc(16 + 320 * 240 * 3)
  frame.writeUInt32LE(320, 8)
  frame.writeUInt32LE(240, 12)
  for (const stamp of [epoch - 501, epoch, epoch]) {
    frame.writeBigUInt64LE(BigInt(stamp * 1000))
    proc.stdout.write(frame)
  }
  assert.deepEqual(events.slice(2), [[230400, 320, 240, 960, 1, epoch * 1000]])
  assert.ok(output.every((item) => item.type === 'status'))
  pulse(200, [{}])
  assert.equal(output.at(-1).type, 'pulse')
  await stop()
  assert.ok(proc.stdin.writableEnded)
  assert.ok(proc.stdout.destroyed)
  assert.deepEqual(events.slice(-2), ['stop', 'destroy'])
})

test('a failed Windows camera worker cannot start another measurement', async () => {
  for (const scenario of ['missing', 'failed', 'stopped']) {
    const proc = Object.assign(new EventEmitter(), {
      stdin: new PassThrough(),
      stdout: new PassThrough(),
      exitCode: 3,
    })
    const { events, stop, output } = camera({
      connect: (callbacks) => directShow(callbacks, () => proc, 'test.exe'),
    })
    if (scenario === 'stopped') await stop()
    if (scenario !== 'missing') proc.stdout.write('READY\n')
    proc.emit('close')
    await stop()
    if (scenario === 'missing') assert.deepEqual(events, ['selected', 'started', 'stop', 'destroy'])
    if (scenario === 'failed') {
      assert.deepEqual(events, ['custom', 'started', 'stop', 'destroy'])
      assert.match(output.at(-1).message, /Webcam unavailable/)
    }
    if (scenario === 'stopped') assert.equal(events.includes('started'), false)
  }
})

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
test('a chest-only warning allows only fresh stable pulse readings and keeps face checks active', async () => {
  const { device, stop, output, pulse } = camera()
  device.emit('validationStatus', 7)
  pulse(12000, [{ stable: false }])
  pulse(12100, [{ confidence: 69 }])
  pulse(12200, [{}])
  device.emit('validationStatus', 1)
  pulse(12300, [{}])
  device.emit('validationStatus', 7)
  pulse(12400, [{}])
  device.emit('validationStatus', 2)
  pulse(12500, [{}])
  await stop()
  assert.equal(output.filter((e) => e.type === 'pulse').length, 2)
  assert.match(output[1].message, /shoulders/)
  assert.match(output.at(-1).message, /More than one face/)
})
test('multiple faces terminate capture before another sample can reach the game', async () => {
  const { device, stop, output, pulse, events } = camera()
  device.emit('validationStatus', 2, 0, 'private native hint')
  device.emit('validationStatus', 0)
  pulse(200, [{}])
  await stop()
  assert.equal(output.at(-1).type, 'error')
  assert.match(output.at(-1).message, /More than one face detected/)
  assert.equal(
    output.some((item) => item.type === 'pulse'),
    false,
  )
  assert.doesNotMatch(JSON.stringify(output), /private native hint|test-only/)
  assert.deepEqual(events, ['selected', 'started', 'stop', 'destroy'])
})

test('readiness, validation, clock and actual pulse are distinct stages', async () => {
  const { device, stop, output, pulse, events, epoch } = camera({
    readiness: async () => ({ verdict: 'ready' }),
  })
  await new Promise((resolve) => setImmediate(resolve))
  assert.deepEqual(events, ['selected', 'started'])
  device.emit('processingStatus', 3)
  device.emit('frameSentThrough', true, 0)
  assert.match(output.at(-1).message, /frames received/i)
  device.emit('validationStatus', 5, 0, 'private native hint')
  assert.match(output.at(-1).message, /dark/)
  device.emit('validationStatus', 0)
  pulse(4200, [{ timestamp: epoch * 1000 }])
  assert.match(output.at(-1).message, /timestamp/)
  pulse(4300, [{}])
  assert.equal(output.at(-1).type, 'pulse')
  assert.doesNotMatch(JSON.stringify(output), /private native hint|test-camera|test-only/)
  await stop()
})
test('a blocked check or a stop during readiness cannot start a measurement', async () => {
  for (const [verdict, reason] of [
    ['blocked', 'camera permission demo-secret'],
    ['inconclusive', 'network demo-secret'],
    ['limited', 'slow demo-secret'],
  ]) {
    const { events, stop, output } = camera({ readiness: async () => ({ verdict, reason }) })
    await new Promise((resolve) => setImmediate(resolve))
    await stop()
    assert.deepEqual(events, ['selected', 'destroy'])
    assert.equal(output.at(-1).type, 'error')
    assert.doesNotMatch(JSON.stringify(output), /demo-secret|test-camera|test-only/)
  }
  let release
  const { events, stop } = camera({
    readiness: () =>
      new Promise((resolve) => {
        release = resolve
      }),
  })
  const done = stop()
  release({ verdict: 'ready' })
  await done
  assert.deepEqual(events, ['selected', 'destroy'])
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
test('local check reports the delivery state without secrets or measurement values', async (t) => {
  const { origin, open, children } = await bridge(t)
  const path = origin + '/pulse-check'
  const headers = { 'X-Mirage-Check': '1' }
  const check = async () => {
    const response = await fetch(path, { headers })
    assert.equal(response.headers.get('cache-control'), 'no-store')
    return response.json()
  }
  assert.equal((await fetch(path)).status, 404)
  assert.equal(
    (await fetch(path, { headers: { ...headers, Origin: 'https://example.invalid' } })).status,
    404,
  )
  assert.deepEqual(await check(), { configured: true, active: false, check: null })
  assert.equal(children.length, 0)
  const { ws, closed } = await open(start)
  await once(ws, 'message')
  const observed = { stable: true, repeated: false, failed: false }
  assert.deepEqual(await check(), { configured: true, active: true, check: observed })
  children[0].emit('message', { type: 'pulse', bpm: 84, confidence: 91 })
  await once(ws, 'message')
  ws.send(JSON.stringify({ type: 'stop' }))
  await closed
  assert.deepEqual(await check(), {
    configured: true,
    active: false,
    check: { ...observed, repeated: true },
  })
  const second = await open(start)
  await once(second.ws, 'message')
  children[1].emit('message', { type: 'error', message: 'Session failed.' })
  await second.closed
  assert.deepEqual(await check(), {
    configured: true,
    active: false,
    check: { ...observed, failed: true },
  })
})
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
