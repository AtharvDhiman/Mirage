// One screenshot per worker. Only the pinned model files can use the network.
const MODEL = 'cynthiateeters/VisionPsy2-850M-ONNX'
const REVISION = '5ad0e427c20c9bb6b4c082f582412e0cdc16665b'
const MODEL_BYTES = 808_930_799
const PROMPT =
  'Transcribe the scoreboard. Return only a JSON object with keys ' +
  'strategy (name), net (signed dollar amount including the sign), ' +
  'filled (integer), total (total followers as an integer). ' +
  'Use null for any hidden or unreadable value. Do not guess.'

function progress(message) {
  self.postMessage({ type: 'progress', message })
}

// Use the pinned byte count so progress stays monotonic when the browser
// serves cached files or a redirect omits the content length.
function loadingProgress() {
  const files = new Map()
  let bytes = 0
  let last = 0
  return ({ status, file, loaded }) => {
    if (status !== 'progress' || !Number.isFinite(loaded)) return
    const previous = files.get(file) ?? 0
    if (loaded <= previous) return
    files.set(file, loaded)
    bytes += loaded - previous
    const percent = Math.min(100, Math.floor((100 * bytes) / MODEL_BYTES))
    if (percent <= last) return
    last = percent
    progress(percent < 100 ? `Loading VisionPsy2 · ${percent}%` : 'Preparing the model on your GPU…')
  }
}

function flatten(bitmap) {
  const long = Math.max(bitmap.width, bitmap.height)
  const short = Math.min(bitmap.width, bitmap.height)
  if (short < 24 || long > 10 * short || long * short > 12_000_000) return null
  const scale = Math.min(1, 896 / long)
  const width = Math.round(bitmap.width * scale)
  const height = Math.round(bitmap.height * scale)
  const canvas = new OffscreenCanvas(width, height)
  const ctx = canvas.getContext('2d', { alpha: false })
  if (!ctx) return null
  ctx.fillStyle = '#121214'
  ctx.fillRect(0, 0, width, height)
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(bitmap, 0, 0, width, height)
  return ctx.getImageData(0, 0, width, height)
}

function configure(env) {
  env.allowLocalModels = false
  // Transformers.js 4.3.2 probes tokenizer_config.json without forwarding
  // the supplied revision. Pin the URL template and the cache key as well.
  env.remotePathTemplate = `{model}/resolve/${REVISION}/`
  env.useWasmCache = false
  const wasm = env.backends.onnx.wasm
  wasm.numThreads = 1
  wasm.proxy = false
  wasm.wasmPaths = new URL('./', import.meta.url).href
  const prefix = `https://huggingface.co/${MODEL}/resolve/${REVISION}/`
  env.fetch = (url, options) => {
    if (!String(url).startsWith(prefix)) throw new Error('Unexpected model path')
    return fetch(url, {
      ...options,
      method: 'GET',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    })
  }
}

async function read({ data }) {
  let failure = 'VisionPsy2 needs a WebGPU browser with half-precision support.'
  let model
  let bitmap = data?.bitmap
  try {
    progress('Checking your graphics device…')
    const adapter = await navigator.gpu?.requestAdapter()
    if (
      !adapter?.features.has('shader-f16') ||
      adapter.info?.isFallbackAdapter ||
      adapter.isFallbackAdapter
    ) {
      throw new Error()
    }
    failure = 'The graphics device cannot hold the VisionPsy2 buffers.'
    if (
      !(adapter.limits.maxBufferSize >= 256 * 1024 ** 2) ||
      !(adapter.limits.maxStorageBufferBindingSize >= 128 * 1024 ** 2)
    ) {
      throw new Error()
    }

    failure = 'Choose a single screenshot cropped to the scoreboard.'
    if (!(bitmap instanceof ImageBitmap)) throw new Error()
    const frame = flatten(bitmap)
    bitmap.close()
    bitmap = null
    if (!frame) throw new Error()

    failure = 'VisionPsy2 could not load. Check your connection and available device memory.'
    progress('Loading VisionPsy2 on this device…')
    const { AutoProcessor, Qwen3_5ForConditionalGeneration, RawImage, env } =
      await import('./transformers.min.js')
    configure(env)
    const options = { revision: REVISION, progress_callback: loadingProgress() }
    const processor = await AutoProcessor.from_pretrained(MODEL, options)
    model = await Qwen3_5ForConditionalGeneration.from_pretrained(MODEL, {
      ...options,
      device: 'webgpu',
      dtype: { embed_tokens: 'q4f16', vision_encoder: 'fp16', decoder_model_merged: 'q4f16' },
    })

    failure = 'VisionPsy2 could not read this screenshot. Try a closer crop.'
    progress('Reading the scoreboard on your device…')
    const image = new RawImage(frame.data, frame.width, frame.height, 4).rgb()
    const messages = [{ role: 'user', content: [{ type: 'image' }, { type: 'text', text: PROMPT }] }]
    const prompt = processor.apply_chat_template(messages, {
      add_generation_prompt: true,
      enable_thinking: false,
    })
    const inputs = await processor(prompt, image)
    const output = await model.generate({ ...inputs, max_new_tokens: 96, do_sample: false })
    const tokens = output.slice(null, [inputs.input_ids.dims.at(-1), null])
    const [raw] = processor.batch_decode(tokens, {
      skip_special_tokens: true,
      clean_up_tokenization_spaces: false,
    })
    if (!raw?.trim()) throw new Error()
    self.postMessage({ type: 'done', raw: raw.trim() })
  } catch {
    self.postMessage({ type: 'error', message: failure })
  } finally {
    bitmap?.close?.()
    await model?.dispose().catch(() => {})
    self.close()
  }
}

self.addEventListener('message', read, { once: true })
