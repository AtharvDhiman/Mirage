# Mirage Lens · local screenshot reader

Read a synthetic Mirage replay card on your computer. [QVAC VisionPsy2-850M](https://huggingface.co/qvac/VisionPsy2-850M#usage) sees only the image pixels and a short transcription instruction. Check the sign, amount and counts against the card before comparing with the deterministic replay. A matching result does not authenticate a screenshot or establish a real return.

The public static demo uses [recorded answers](results.json). Live inference requires the loopback server below. Use fictional examples and keep personal information out of screenshots.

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

Open [Mirage Lens](http://127.0.0.1:4189/#/lens) and select a card from disk. Try [Flash](examples/flash.png) first, then the [covered example](examples/covered.png). Allow time on the first read for the checkpoint to load. Subsequent reads reuse the in-memory model. Stop the local server with Ctrl+C.

The local `POST /read` endpoint only accepts requests from `http://127.0.0.1:4189`. Send raw PNG or JPEG bytes with the matching content type, up to 4 MiB and 8 megapixels. Use a single, tightly cropped, upright card. The Python CLI also accepts WebP. All inference uses local files.

## Reproduce or test

```powershell
.tmp/vision/Scripts/python.exe -B tools/vision/reader.py
.tmp/vision/Scripts/python.exe -B tools/vision/reader.py tools/vision/examples/covered.png
.tmp/vision/Scripts/python.exe -B tools/vision/test_reader.py
.tmp/vision/Scripts/python.exe -B tools/vision/test_server.py
```

The CLI prints one object per filename stem. Each object contains `strategy` (Flash or Harbor), `net` (signed decimal string), `filled`, `total` and the original decoded `raw` answer. An unreadable or invalid field becomes `null`. Never interpret a missing amount as zero. The parser tests need no checkpoint.

[The pinned revision](https://huggingface.co/qvac/VisionPsy2-850M/tree/f394118eec4441c9a3f3e282402778f550ca8241) lives under `.tmp/vision-model/f394118eec4441c9a3f3e282402778f550ca8241/`. The SHA-256 of the tested `model.safetensors` is `bdf263427062f5db29127a40411503cdb52a9b57a30d972c4f5a77c323c90de3`.

To rebuild the three included images with the local logo and Inter font, install Chromium with `npx playwright install chromium`, then run `node tools/vision/cards.mjs`. Image generation and replay calculations run separately from inference. See the [pre-event baseline](RESULTS.md) for the original measurements and their limits.
