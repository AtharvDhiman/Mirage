# Mirage Lens · local screenshot reader

Read a synthetic Mirage replay card on your computer. [QVAC VisionPsy2-850M](https://huggingface.co/qvac/VisionPsy2-850M#usage) sees only the image pixels and a short transcription instruction. Check the sign, amount and counts against the card before comparing with the deterministic replay. A matching result does not authenticate a screenshot or establish a real return.

## Choose a reading mode

- **[Public demo](https://atharvdhiman.github.io/Mirage/)** opens Lens directly. Seven examples use the [three baseline answers](results.json) and [four extra answers](challenge-results.json). Choose your own screenshot for manual entry. It stays in the browser.
- **Local AI** runs the model on your computer. After setup, choose a file and select **Read image**. Built-in examples initially show saved answers. Select **Read example locally** to run the model on that exact image again.

Use fictional examples and keep personal information out of screenshots. Lens supports Flash and Harbor with Mirage's original simulation settings.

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

Open [Mirage Lens](http://127.0.0.1:4189/) and select a card from disk. On Windows, after the first setup and build, double-click [Start-Lens.cmd](../../Start-Lens.cmd) to launch the server and browser together. Run one server at a time. Allow time for the first read to load the checkpoint. Subsequent reads reuse the in-memory model. Stop the local server with Ctrl+C.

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
