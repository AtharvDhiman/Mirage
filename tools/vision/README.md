# Mirage Lens · screenshot readers

From the [Mirage homepage](https://atharvdhiman.github.io/Mirage/), select **Analyse screenshot** or [open Lens directly](https://atharvdhiman.github.io/Mirage/#/lens). The public site can read a screenshot on your device without installing Python, launching a server or entering an API key.

## Choose a reading mode

- **Browser OCR** starts automatically when you choose a PNG or JPEG on the public site. The file must fit both limits of 4 MiB and 8 megapixels. Tesseract.js 7 reads English text using its LSTM engine. Mirage serves the worker, WebAssembly and English data from the same site. Lens suggests fields for Flash and Harbor scorecards and summarizes visible text and numbers on other images.
- **Browser VisionPsy2** starts when you expand **VisionPsy2** and select **Run VisionPsy2 on this device**. A new reading replaces edits. It needs WebGPU with half-precision support (`shader-f16`), enough device memory and a connection to download roughly 810 MB of weights from Hugging Face plus 28 MB of runtime files. The [worker](vision-worker.mjs) uses Transformers.js and an [independent ONNX conversion by cynthiateeters](https://huggingface.co/cynthiateeters/VisionPsy2-850M-ONNX/tree/5ad0e427c20c9bb6b4c082f582412e0cdc16665b) with q4f16 and fp16 components. The screenshot stays in the browser. If the device cannot load the model, use OCR or review the figures manually.
- **Desktop VisionPsy2** uses the [QVAC VisionPsy2-850M checkpoint](https://huggingface.co/qvac/VisionPsy2-850M#usage) with Python. After [setup](#start-locally), choose a file and select **Read image**. Both VisionPsy2 paths use the [same transcription prompt](RESULTS.md#original-baseline--20-december-2026). Outputs may vary between runtimes.
- **Recorded examples** show [three baseline answers](results.json) and [four additional answers](challenge-results.json) from the desktop reader. The standalone `dist/Mirage.html` supports these examples and manual review of new images offline.

## Review a reading

Use a tightly cropped, upright card without personal information. For OCR, keep labels such as **Strategy**, **Total followers**, **Group net** and **Filled** visible. The [parser](../../apps/web/src/lens/extraction.ts) expects the sign and two decimal places in the amount. If Lens shows only a text summary for your card, choose **Review as a scorecard**.

Check the strategy, sign, amount and counts beside the image. Clear unreadable values and confirm your review when prompted. The simulation takes your reviewed strategy and follower count and checks the group net and fills against the original Mirage settings. A match cannot authenticate the image or establish a real return.

**Download report** excludes the image and filename. Browser OCR reports show extracted fields and omit the full OCR text. VisionPsy2 reports include the decoded response, so check it before sharing.

## Start locally

Run from the repository root in PowerShell with Node 22.13+ on the 22.x branch or Node 24.x, npm, Python 3.13 and uv. This installs dependencies into the project. The public checkpoint takes about 1.71 GB plus the Python packages and their cache. A network connection is needed for installation and the first model download. There is no paid API or login.

```powershell
npm ci
npm run build
uv venv --python 3.13 .tmp/vision
uv pip install --python .tmp/vision/Scripts/python.exe -r tools/vision/requirements.txt
.tmp/vision/Scripts/python.exe -B tools/vision/reader.py --download
.tmp/vision/Scripts/python.exe -B tools/vision/serve.py
```

On Linux or macOS use `.tmp/vision/bin/python` in place of `.tmp/vision/Scripts/python.exe`. The reader automatically uses CUDA if the installed PyTorch build supports the GPU. Otherwise it uses CPU float32, which needs more RAM and can be slower. See the [recorded configuration](RESULTS.md) for the tested CUDA build.

Open [Mirage Lens](http://127.0.0.1:4189/#/lens) and select a card from disk. On Windows, after the first setup and build, double-click [Start-Lens.cmd](../../Start-Lens.cmd) to launch the server and browser together. Run one server at a time. Allow time for the first read to load the checkpoint. Subsequent reads reuse the in-memory model. Stop the local server with Ctrl+C.

1. Choose [the flipped-sign card](examples/reversed.png) from disk and select **Read image**. Expand **Raw answer** to inspect the response. The screenshot claims a $2.00 gain, so keep the positive sign.
2. Select **Compare with replay**. The simulation gives a $2.00 loss. The comparison highlights the mismatch and shows the original reading beside your reviewed figures.
3. Try [the clipped card](examples/clipped.png). Enlarge the image if needed, leave the missing amount blank and confirm your review when prompted. A warning means the image deserves attention. It cannot identify every crop or blur.
4. Select **Download report** after comparing. The printable HTML file records the source mode, reviewed figures, warnings and simulation. For model readings it includes the decoded response and changes. It excludes the image and filename. Check the text before sharing.

The local `POST /read` endpoint only accepts requests from `http://127.0.0.1:4189`. Send raw PNG or JPEG bytes with the matching content type, up to 4 MiB and 8 megapixels. Use a single, tightly cropped, upright card. The Python CLI also accepts WebP. All inference uses local files.

## Reproduce or test

```powershell
# Default runs the original three cards. --all runs all seven.
.tmp/vision/Scripts/python.exe -B tools/vision/reader.py
.tmp/vision/Scripts/python.exe -B tools/vision/reader.py --all
.tmp/vision/Scripts/python.exe -B tools/vision/reader.py tools/vision/examples/covered.png
.tmp/vision/Scripts/python.exe -B tools/vision/test_reader.py
.tmp/vision/Scripts/python.exe -B tools/vision/test_server.py
```

The CLI prints one object per filename stem. Each object contains `strategy` (Flash or Harbor), `net` (signed decimal string), `filled`, `total` and the original decoded `raw` answer. Missing or malformed values become `null`. Never interpret a missing amount as zero. The optional `quality` array contains image checks calculated independently of the model. The codes are `blur`, `low-resolution`, `edge` and `low-contrast`. The reader and server tests need no checkpoint.

[The pinned revision](https://huggingface.co/qvac/VisionPsy2-850M/tree/f394118eec4441c9a3f3e282402778f550ca8241) lives under `.tmp/vision-model/f394118eec4441c9a3f3e282402778f550ca8241/`. The SHA-256 of the tested `model.safetensors` is `bdf263427062f5db29127a40411503cdb52a9b57a30d972c4f5a77c323c90de3`.

To rebuild the example images, install Chromium with `npx playwright install chromium`, then run `node tools/vision/cards.mjs` for the baseline and `node tools/vision/challenges.mjs` for the four additional cases. Fonts and rendering can vary by platform. Image generation and replay calculations run separately from inference. See the [pre-event results](RESULTS.md) for measurements and limits.
