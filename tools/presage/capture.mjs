// This module runs in a disposable native camera process. The parent controls
// the deadline even if a camera driver blocks the SDK's synchronous start().
export function capture(
  {
    SmartSpectraSDK,
    MetricType,
    CameraSelection,
    SmartSpectraLogLevel,
    ValidationCode,
    ProcessingStatus,
    decodeMetrics,
  },
  apiKey,
  send,
  now = Date.now,
) {
  const sdk = new SmartSpectraSDK({
    apiKey,
    requestedMetrics: [MetricType.PULSE_RATE],
    enableTelemetry: false,
    enableAccumulatedOutput: false,
    logLevel: SmartSpectraLogLevel.kNone,
  })
  let latest = now() * 1000 - 1
  let closing
  let ready = true,
    running = false,
    previous = ''
  function status(message) {
    if (closing || previous === message) return
    previous = message
    send({ type: 'status', message })
  }
  function stop() {
    // Defer beyond the current native callback. Always destroy, including on a
    // failed start or a rejection from stopAsync.
    closing ??= Promise.resolve()
      .then(async () => {
        try {
          await sdk.stopAsync()
        } finally {
          await sdk.destroy()
        }
      })
      .catch(() => send({ type: 'error', message: 'Camera shutdown failed. Close this session.' }))
    return closing
  }
  function fail() {
    if (closing) return
    stop()
    send({
      type: 'error',
      message: 'SmartSpectra could not measure. Check camera access and SDK authorization.',
    })
  }
  try {
    sdk.on('error', fail)
    sdk.on('processingStatus', (code) => {
      if (code === ProcessingStatus.kError || (running && code === ProcessingStatus.kIdle)) fail()
      if (code === ProcessingStatus.kRunning) running = true
    })
    sdk.on('validationStatus', (code) => {
      ready = code === ValidationCode.kOk
      if (!ready) status('Center one face in steady light and hold still.')
      else if (previous) status('Measuring. Hold still for a stable pulse.')
    })
    sdk.on('metrics', (buffer) => {
      if (closing || !ready) return
      try {
        const rates = decodeMetrics(buffer).cardio?.pulseRate
        if (!rates?.length) return
        // SDK timestamps are Unix microseconds (protobuf Long). Read only
        // the newest estimate, even if an older one has better confidence.
        const sample = rates.reduce((a, b) => (Number(b.timestamp) > Number(a.timestamp) ? b : a))
        const stamp = Number(sample.timestamp)
        const age = now() * 1000 - stamp
        if (!Number.isSafeInteger(stamp) || stamp <= latest || age < 0 || age > 3_000_000) return
        latest = stamp
        const { value: bpm, confidence, stable } = sample
        if (
          stable !== true ||
          !Number.isFinite(bpm) ||
          bpm <= 0 ||
          !Number.isFinite(confidence) ||
          confidence < 70 ||
          confidence > 100
        ) {
          status('Waiting for a stable signal. Hold still.')
          return
        }
        previous = ''
        send({ type: 'pulse', bpm, confidence })
      } catch {
        fail()
      }
    })
    sdk.useCamera(CameraSelection.default)
    sdk.start()
    status('Measuring. Hold still for a stable pulse.')
  } catch {
    fail()
  }
  return stop
}

if (import.meta.filename === process.argv[1] && process.send) {
  let stop,
    ending = false
  function send(event) {
    if (process.connected && !ending) process.send(event)
    // Let a synchronous start failure return its cleanup handle first.
    if (event.type === 'error') queueMicrotask(finish)
  }
  async function finish() {
    if (ending) return
    ending = true
    await stop?.()
    if (process.connected) process.disconnect()
  }
  process.on('disconnect', finish)
  process.on('SIGTERM', finish)
  process.on('SIGINT', finish)
  process.on('message', async (message) => {
    if (message?.type === 'stop') return finish()
    if (message?.type !== 'start' || ending || stop) return
    try {
      const { default: sdk } = await import('@smartspectra/node-sdk')
      if (!ending) stop = capture(sdk, message.apiKey, send)
    } catch {
      send({
        type: 'error',
        message: 'SmartSpectra runtime unavailable. Check the local installation.',
      })
    }
  })
}
