import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { delimiter, isAbsolute, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { frameReader } from './frames.mjs'

// Ignore local working-directory executables and Windows Store launch aliases.
function python() {
  for (const dir of (process.env.PATH || '').split(delimiter)) {
    if (!isAbsolute(dir) || /[\\/]WindowsApps[\\/]?$/i.test(dir)) continue
    const exe = join(dir, 'python.exe')
    if (existsSync(exe)) return exe
  }
}

// Only called from the isolated capture child, after consent. Python has no
// key, socket or recording interface. The handshake only probes the library.
export function directShow(
  { ready, unavailable, onFrame, failed },
  launch = spawn,
  exe = python(),
) {
  if (!exe) {
    queueMicrotask(unavailable)
    return () => {}
  }
  const script = fileURLToPath(new URL('./webcam.py', import.meta.url))
  const proc = launch(exe, ['-I', '-B', '-u', script], {
    windowsHide: true,
    stdio: ['pipe', 'pipe', 'ignore'],
    env: Object.fromEntries(
      Object.entries(process.env).filter(([name]) =>
        /^(PATH|SystemRoot|WINDIR|LOCALAPPDATA|TEMP|TMP)$/i.test(name),
      ),
    ),
  })
  let started = false
  let closed = false
  let matched = 0
  const hello = Buffer.from('READY\n')
  const read = frameReader(onFrame)
  const timer = setTimeout(end, 6000)
  function stop() {
    if (closed) return
    closed = true
    clearTimeout(timer)
    proc.stdin.end()
    proc.stdout.destroy()
    if (proc.exitCode === null) setTimeout(() => proc.kill(), 600).unref()
  }
  function end() {
    if (closed) return
    stop()
    // Only a missing dependency can select native capture. Once the SDK
    // starts we never switch cameras or initiate a second measurement.
    if (!started) unavailable()
    else failed(proc.exitCode === 4 ? 9 : 7)
  }
  proc.once('error', end)
  proc.once('close', end)
  proc.stdin.on('error', end)
  proc.stdout.on('error', end)
  proc.stdout.on('data', (chunk) => {
    if (closed) return
    if (started) {
      try {
        read(chunk)
      } catch {
        failed(9)
      }
      return
    }
    for (const byte of chunk) if (byte !== hello[matched++]) return end()
    if (matched !== hello.length) return
    clearTimeout(timer)
    started = true
    try {
      ready()
      if (!closed) proc.stdin.write('G')
    } catch (error) {
      failed(error?.code)
    }
  })
  return stop
}
