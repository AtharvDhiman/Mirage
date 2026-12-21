import { createWorker, OEM, PSM } from 'tesseract.js'

const base = new URL('./reader/', document.baseURI).href
type Progress = (message: string) => void

// Work from the displayed pixels, flatten transparency against the preview and
// remove faint grid lines. Cap the temporary bitmap on small-memory devices.
function forText(image: HTMLImageElement) {
  const canvas = document.createElement('canvas')
  const { naturalWidth: w, naturalHeight: h } = image
  const scale = Math.min(2.5, 2048 / Math.max(w, h), Math.sqrt(2_500_000 / (w * h)))
  canvas.width = Math.max(1, Math.round(w * scale))
  canvas.height = Math.max(1, Math.round(h * scale))
  const ctx = canvas.getContext('2d', { alpha: false })
  if (!ctx) throw Error()
  ctx.fillStyle = '#121214'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
  const frame = ctx.getImageData(0, 0, canvas.width, canvas.height)
  const p = frame.data
  let sum = 0
  for (let i = 0; i < p.length; i += 4) {
    p[i] = (3 * p[i] + 6 * p[i + 1] + p[i + 2]) / 10
    sum += p[i]
  }
  const invert = sum < 128 * (p.length / 4)
  for (let i = 0; i < p.length; i += 4) {
    const lum = invert ? 255 - p[i] : p[i]
    p[i] = p[i + 1] = p[i + 2] = (lum - 128) * 2.1 + 128
  }
  ctx.putImageData(frame, 0, 0)
  return canvas
}

export function browserRead(
  image: HTMLImageElement,
  vision: boolean,
  signal: AbortSignal,
  progress: Progress,
) {
  return new Promise<string>((resolve, reject) => {
    let stop = () => {}
    let ended = false
    const finish = (text?: string, message?: string) => {
      if (ended) return
      ended = true
      window.clearTimeout(timer)
      signal.removeEventListener('abort', cancel)
      stop()
      if (typeof text === 'string') resolve(text.trim().slice(0, 15999))
      else
        reject(
          Error(
            message || 'The reader could not start. Check your connection or try another image.',
          ),
        )
    }
    const cancel = () => finish(undefined, 'Analysis cancelled.')
    const timer = window.setTimeout(
      () =>
        finish(undefined, 'Analysis timed out. Try a smaller crop or enter the figures manually.'),
      vision ? 600000 : 75000,
    )
    signal.addEventListener('abort', cancel, { once: true })
    if (signal.aborted) return cancel()
    async function run() {
      if (vision) {
        const worker = new Worker(base + 'vision-worker.mjs', { type: 'module' })
        stop = () => worker.terminate()
        worker.onerror = () => finish(undefined, 'VisionPsy2 is unavailable in this browser.')
        worker.onmessage = ({ data }) => {
          if (data.type === 'progress') progress(data.message)
          else if (data.type === 'done') finish(data.raw)
          else finish(undefined, data.message)
        }
        const bitmap = await createImageBitmap(image)
        if (ended) return bitmap.close()
        worker.postMessage({ bitmap }, [bitmap])
        return
      }
      const folder = base.slice(0, -1)
      const worker = await createWorker('eng', OEM.LSTM_ONLY, {
        workerPath: base + 'worker.min.js',
        workerBlobURL: false,
        corePath: folder,
        langPath: folder,
        cacheMethod: 'none',
        errorHandler: () => finish(),
        logger: ({ status, progress: value }) => {
          if (!ended && status === 'recognizing text')
            progress('Reading English text · ' + Math.round(value * 100) + '%')
        },
      })
      stop = () => {
        void worker.terminate()
      }
      if (ended) return stop()
      await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK })
      if (ended) return
      const { data } = await worker.recognize(forText(image))
      finish(data.text)
    }
    run().catch(() => finish())
  })
}
