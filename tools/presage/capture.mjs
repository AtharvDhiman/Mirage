import { directShow } from './directshow.mjs'

// Only fixed text goes back to the player. Never pass through a native error,
// diagnostic payload, camera identifier or validation hint.
const errors = new Map([
  [2, 'Presage rejected this key. Check the active key in your developer portal.'],
  [3, 'The SDK could not configure pulse measurement. Check the SDK version.'],
  [4, 'No Presage credits available. Stop here or use Practice.'],
  [5, 'Presage could not connect. Check your internet connection.'],
  [6, 'Presage service unavailable. Try later.'],
  [7, 'Webcam unavailable. Close other camera apps and check desktop camera access.'],
  [8, 'SmartSpectra could not process the video. Check camera settings and lighting.'],
  [9, 'Camera frame format unavailable. Try the standard camera resolution.'],
  [10, 'The camera clock moved backwards. Check your Windows clock.'],
  [11, 'The camera frame stream was interrupted. Close other video apps.'],
  [13, 'Presage has not enabled pulse measurement for this key.'],
  [14, 'Frame rate too low. Close other camera apps and use brighter light.'],
])
const hints = new Map([
  [1, 'No face detected. Look at the camera in even light.'],
  [3, 'Move to the center of the camera view.'],
  [4, 'Adjust your distance so your whole face is in view.'],
  [5, 'Too dark. Add light in front of you.'],
  [6, 'Too bright. Avoid direct light on your face.'],
  [10, 'Camera adjusting. Hold still in steady light.'],
  [11, 'Camera frame rate low. Close other camera apps.'],
  [12, 'Too much movement. Keep the camera and your head still.'],
  [13, 'Move a little farther from the camera.'],
  [14, 'Move a little closer to the camera.'],
  [15, 'Your face is too high in the frame. Tilt the camera up slightly.'],
  [16, 'Your face is too low in the frame. Tilt the camera down slightly.'],
  [17, 'Look straight at the camera.'],
])

// The readiness reason is free text. Use it only to choose a safe local hint.
function readinessIssue({ verdict, reason }) {
  if (verdict === 'ready') return null
  if (verdict === 'limited')
    return 'Device performance is too low. Close other video apps and try again.'
  if (/credit|quota/i.test(reason)) return errors.get(4)
  if (/auth|access denied|api key|credential/i.test(reason)) {
    return 'Presage access check failed. Check the active key and pulse access in the developer portal.'
  }
  if (/network|server|offline|internet|connect.*presage/i.test(reason)) return errors.get(5)
  if (/permission|camera|input|webcam/i.test(reason)) return errors.get(7)
  if (verdict === 'blocked')
    return 'Presage blocked the device check. Check camera permissions and API access.'
  return 'Device check inconclusive. Check connectivity and close other webcam apps.'
}

// This module runs in a disposable native camera process. The parent controls
// the deadline even if a camera driver blocks the SDK's synchronous start().
export function capture(
  {
    SmartSpectraSDK,
    MetricType,
    CameraSelection,
    PixelFormat,
    SmartSpectraLogLevel,
    ValidationCode,
    ProcessingStatus,
    decodeMetrics,
  },
  apiKey,
  send,
  now = Date.now,
  connect,
) {
  const sdk = new SmartSpectraSDK({
    apiKey,
    requestedMetrics: [MetricType.PULSE_RATE],
    enableTelemetry: false,
    enableAccumulatedOutput: false,
    logLevel: SmartSpectraLogLevel.kNone,
  })
  const sessionStart = now()
  let latest = sessionStart * 1000 - 1
  let checking,
    closing,
    closeSource,
    failureTimer,
    watchdog,
    deadline,
    receivedMetrics = false
  let ready = true,
    running = false,
    previous = ''
  function status(message) {
    if (closing || previous === message) return
    previous = message
    send({ type: 'status', message })
  }
  function stop() {
    closeSource?.()
    closeSource = null
    clearTimeout(watchdog)
    clearTimeout(deadline)
    clearTimeout(failureTimer)
    // Defer beyond the current native callback. Always destroy, including on a
    // failed start or a rejection from stopAsync.
    closing ??= Promise.resolve()
      .then(async () => {
        try {
          if (checking) await checking.catch(() => {})
          else await sdk.stopAsync()
        } finally {
          await sdk.destroy()
        }
      })
      .catch(() => send({ type: 'error', message: 'Camera shutdown failed. Close this session.' }))
    return closing
  }
  function fail(code, safeMessage) {
    if (closing) return
    stop()
    send({
      type: 'error',
      message:
        safeMessage ??
        errors.get(code) ??
        'SmartSpectra could not measure. Check camera access and SDK authorization.',
    })
  }
  try {
    sdk.on('error', (code) => fail(code))
    let frameSeen = false,
      delivered = false,
      lastFrame,
      receivedEstimate = false,
      chestWarning = false,
      firstPulse = false,
      positionConfirmed = false
    let windowStart,
      frames = 0,
      lowInput = false
    const shoulders = 'Center your face and both shoulders in the frame. Sit still in even light.'
    function observeInput(stamp) {
      // Use the capture timestamps, not the requested device mode or IPC delivery bursts.
      windowStart ??= stamp
      const span = stamp - windowStart
      frames++
      if (span < 3_000_000) return
      const fps = ((frames - 1) * 1_000_000) / span
      windowStart = stamp
      frames = 1
      const slow = fps < 24.5
      if (lowInput !== slow && ready && !firstPulse && !chestWarning)
        status(slow ? errors.get(14) : 'Frame rate recovered. Hold still for a stable pulse.')
      lowInput = slow
    }
    function armFirstReading() {
      if (closing || firstPulse) return
      clearTimeout(deadline)
      // Slow device startup and initial repositioning should not use up the
      // entire measurement window. Reserve time for gameplay before the hard cap.
      const budget = Math.min(40_000, Math.max(0, sessionStart + 60_000 - now()))
      deadline = setTimeout(() => {
        if (!closing && !firstPulse) fail(null, firstReadingTimeout())
      }, budget)
      deadline.unref()
    }
    function firstReadingTimeout() {
      if (!ready && previous) return previous
      if (frameSeen && now() - lastFrame > 3000)
        return 'SmartSpectra stopped receiving frames. Close other camera apps and check your webcam.'
      if (lowInput) return errors.get(14)
      if (receivedEstimate)
        return 'SmartSpectra returned estimates, but none met the live signal checks. Keep still in even light or use Practice.'
      if (chestWarning)
        return 'No pulse estimate arrived. Try centering your face and shoulders in even light.'
      if (receivedMetrics)
        return 'SmartSpectra sent sensor data without a pulse estimate. Check pulse access in your developer portal.'
      if (frameSeen)
        return 'SmartSpectra received video but returned no pulse estimate. No round started.'
      if (delivered)
        return 'The webcam delivered video but SmartSpectra did not process it. Check Presage service access.'
      return 'No usable camera frames arrived. Free the webcam and check desktop camera permissions.'
    }
    function processing(code) {
      if (closing) return
      // An initial idle callback can still be queued when start() returns running.
      if (code === ProcessingStatus.kError || (running && code === ProcessingStatus.kIdle)) {
        // Never call into the native SDK from its own callback. A queued idle
        // event can already be obsolete, and a specific error may follow.
        failureTimer ??= setTimeout(() => {
          failureTimer = undefined
          if (closing) return
          try {
            if (
              code === ProcessingStatus.kError ||
              sdk.processingStatus !== ProcessingStatus.kRunning
            )
              fail()
          } catch (error) {
            fail(error?.code)
          }
        }, 200)
        return
      }
      if (!running && code === ProcessingStatus.kRunning) {
        running = true
        if (ready && !chestWarning && !frameSeen && !receivedMetrics)
          status('SDK running. Waiting for camera data.')
      }
    }
    sdk.on('processingStatus', processing)
    sdk.on('frameSentThrough', (sent) => {
      if (!sent || closing) return
      lastFrame = now()
      if (frameSeen) return
      frameSeen = true
      armFirstReading()
      if (ready && !chestWarning && !receivedMetrics)
        status('Camera frames received. Hold still in even light.')
    })
    sdk.on('validationStatus', (code) => {
      if (closing) return
      if (code === ValidationCode.kMultipleFacesFound) {
        return fail(
          null,
          'More than one face detected. The session stopped. Only you should be in view. Check for faces in mirrors, photos and screens behind you.',
        )
      }
      const before = ready && !chestWarning
      // CHEST_NOT_VISIBLE is specific to breathing and torso metrics.
      // Only PULSE_RATE is requested. Always verify the estimate itself below.
      chestWarning = code === ValidationCode.kChestNotVisible
      ready = code === ValidationCode.kOk || chestWarning
      if (!ready) status(hints.get(code) ?? 'Center one face in steady light and hold still.')
      else if (chestWarning) {
        if (!firstPulse) status(shoulders)
      } else {
        if (!positionConfirmed) {
          positionConfirmed = true
          armFirstReading()
        }
        if (!before) status('Position looks good. Hold still for a stable pulse.')
      }
    })
    sdk.on('metrics', (buffer) => {
      if (closing) return
      if (!receivedMetrics) {
        receivedMetrics = true
        clearTimeout(watchdog)
        if (ready && !chestWarning && !lowInput)
          status('Sensor data received. Waiting for a pulse estimate.')
      }
      if (!ready) return
      try {
        const rates = decodeMetrics(buffer).cardio?.pulseRate
        if (!rates?.length) return
        receivedEstimate = true
        // SDK timestamps are Unix microseconds (protobuf Long). Read only
        // the newest estimate, even if an older one has better confidence.
        const sample = rates.reduce((a, b) => (Number(b.timestamp) > Number(a.timestamp) ? b : a))
        const stamp = Number(sample.timestamp)
        const age = now() * 1000 - stamp
        if (!Number.isSafeInteger(stamp) || stamp <= 0)
          return status('No valid timestamp on the pulse estimate.')
        if (age < 0 || age > 3_000_000)
          return status('The pulse timestamp is outside the live window. Check the system clock.')
        if (stamp <= latest) return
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
          status(
            chestWarning
              ? shoulders
              : lowInput
                ? errors.get(14)
                : 'Waiting for a stable signal. Hold still.',
          )
          return
        }
        firstPulse = true
        clearTimeout(deadline)
        previous = ''
        send({ type: 'pulse', bpm, confidence })
      } catch {
        fail()
      }
    })
    const cameras =
      process.platform === 'win32' || connect ? SmartSpectraSDK.availableCameras?.() : null
    const single = cameras?.length === 1 && cameras[0].id
    if (single && connect) {
      // Windows custom input is only for an unambiguous single camera.
      // The SDK readiness probe only supports SDK-owned camera inputs.
      status('Preparing the Windows camera adapter.')
      let prev = 0
      closeSource = connect({
        ready() {
          if (closing) return
          sdk.useCustomInput()
          status('Starting SmartSpectra with Windows camera input.')
          begin()
        },
        unavailable: native,
        failed: (code) => fail(code),
        onFrame(bytes, width, height, stamp) {
          if (closing || stamp <= prev || now() * 1000 - stamp > 500_000) return
          try {
            sdk.sendFrame(bytes, width, height, width * 3, PixelFormat.kBGR, stamp)
            prev = stamp
            observeInput(stamp)
            if (!delivered && !frameSeen && ready && !chestWarning && !receivedMetrics)
              status('Windows webcam connected. Waiting for SmartSpectra to process frames.')
            delivered = true
          } catch (error) {
            // A gap (11) leaves the native timeline stuck. Only an out-of-order
            // frame (10) may safely be dropped without ending the session.
            if (error?.code !== 10) fail(error?.code)
          }
        },
      })
    } else native()

    function native() {
      if (closing) return
      try {
        if (single) {
          sdk.useCamera(CameraSelection.byId(single), { width: 1280, height: 720, fps: 30 })
        } else sdk.useCamera(CameraSelection.default)
        if (typeof sdk.checkDeviceReadiness !== 'function') return begin()
        status('Checking camera and Presage access. Allow up to 40 seconds.')
        checking = sdk.checkDeviceReadiness()
        checking
          .then((result) => {
            if (closing) return
            const issue = readinessIssue(result)
            if (issue) return fail(null, issue)
            checking = null
            status('Device check passed. Starting the pulse sensor.')
            begin()
          })
          .catch((error) => fail(error?.code))
      } catch (error) {
        fail(error?.code)
      }
    }

    function begin() {
      if (closing) return
      sdk.start()
      if (!closing) processing(sdk.processingStatus)
      if (!previous) status('SDK starting. Keep your face centered in steady light.')
      if (!closing && !receivedMetrics) {
        watchdog = setTimeout(() => {
          if (closing || receivedMetrics) return
          try {
            processing(sdk.processingStatus)
            if (ready && !closing)
              status(
                chestWarning
                  ? shoulders
                  : lowInput
                    ? errors.get(14)
                    : frameSeen
                      ? 'Frames are arriving. Waiting for SmartSpectra estimates.'
                      : delivered
                        ? 'Webcam frames sent. Still waiting for SmartSpectra startup.'
                        : running
                          ? 'No sensor data yet. Close Windows Camera and other apps using the webcam.'
                          : 'Still starting. Check internet access and close other camera apps.',
              )
          } catch (error) {
            fail(error?.code)
          }
        }, 15_000)
        watchdog.unref()
      }
      armFirstReading()
    }
  } catch (error) {
    fail(error?.code)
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
      if (!ending)
        stop = capture(
          sdk,
          message.apiKey,
          send,
          Date.now,
          process.platform === 'win32' ? directShow : undefined,
        )
    } catch {
      send({
        type: 'error',
        message: 'SmartSpectra runtime unavailable. Check the local installation.',
      })
    }
  })
}
