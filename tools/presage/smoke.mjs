import assert from 'node:assert/strict'

// Loading the root package links the native ABI. Never construct a session,
// ask for credentials or discover a camera in this check.
delete process.env.SMARTSPECTRA_CAPI_PATH
const { default: sdk } = await import('@smartspectra/node-sdk')
assert.equal(sdk.SmartSpectraSDK.version, '3.5.0')
assert.equal(sdk.MetricType.PULSE_RATE, 15)
assert.equal(typeof sdk.SmartSpectraSDK.prototype.stopAsync, 'function')
assert.equal(typeof sdk.decodeMetrics, 'function')
assert.ok(sdk.CameraSelection.default)
console.log('SmartSpectra 3.5.0 native runtime loaded. No session started.')
