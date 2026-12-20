# Mirage Lens · PRE-EVENT baseline

**20 December 2026 · Three controlled, fictional cards.** These measurements document work that predates the event. They cover one layout and two strategies. They do not estimate general screenshot accuracy.

## What the model saw

[The renderer](cards.mjs) drew three 704 × 448 PNG scoreboards in Chromium. Each says “Synthetic replay”. A striped rectangle replaces the net amount in the third card. There are no hidden digits under it. The reader passed an RGB image first and the following instruction second. It supplied no filename, replay parameters, reference values or answer choices.

> Transcribe the scoreboard. Return only a JSON object with keys strategy (name), net (signed dollar amount including the sign), filled (integer), total (total followers as an integer). Use null for any hidden or unreadable value. Do not guess.

| Input | Expected visible fields | Parsed answer | Review and final check against Mirage |
| --- | --- | --- | --- |
| [Flash](examples/flash.png) | Flash · −$2.00 · 20 of 100 | Flash · −2.00 · 20 of 100 | Dollar symbol omitted. Signed amount and both counts match. |
| [Harbor](examples/harbor.png) | Harbor · +$8.00 · 80 of 100 | Harbor · +8.00 · 80 of 100 | Dollar symbol normalized. Signed amount and both counts match. |
| [Covered](examples/covered.png) | Flash · unreadable · 12 of 12 | Flash · null · 12 of 12 | Leave the amount blank. The replay yields +$2.00, which cannot be checked from this card. |

**Manual review** found 11 matching visible fields after normalization and one appropriate abstention. No manual data corrections were needed. The replay value for the covered net was never used to fill the blank. To complete that comparison a reviewer needs an unobscured source. None of these checks verify the origin or authenticity of a screenshot.

## Original decoded answers

[CLI capture](results.json) preserves each response in `raw`. The parser only normalizes a well-formed signed amount and count strings after generation.

### Flash

```json
{
    "strategy": "Flash",
    "net": "-2.00",
    "filled": 20,
    "total": 100
}
```

### Harbor

```json
{
    "strategy": "Harbor",
    "net": "+$8.00",
    "filled": 80,
    "total": 100
}
```

### Covered

```json
{
    "strategy": "Flash",
    "net": null,
    "filled": 12,
    "total": 12
}
```

## Independent replay check

From the repository root after `npm ci`, run the following in PowerShell. The engine reports net amounts in cents.

```powershell
@'
import { replay } from './packages/engine/index.ts'
import { sample } from './packages/data/index.ts'
for (const [strategy, n] of [['Flash',100], ['Harbor',100], ['Flash',12]]) {
  const row = replay(sample(strategy, 'crossing')).at(n)
  console.log(strategy, n, row.net, row.filled)
}
'@ | node --import tsx --input-type=module
```

```text
Flash 100 -200n 20
Harbor 100 800n 80
Flash 12 200n 12
```

## Reproduction and feedback

[Setup and commands](README.md) cover downloading the public [QVAC checkpoint](https://huggingface.co/qvac/VisionPsy2-850M/tree/f394118eec4441c9a3f3e282402778f550ca8241) and running [reader.py](reader.py) over these images locally. The tested environment used Windows, an AMD Ryzen 5 5600H, an NVIDIA GeForce GTX 1650 with 4 GB VRAM, CUDA FP16, Python 3.13.9, torch 2.13.0+cu126, torchvision 0.28.0+cu126, Transformers 5.27.1, NumPy 2.3.5 and Pillow 12.0.0. The isolated environment reused the machine’s CUDA PyTorch installation.

Generation used greedy decoding, a 96-token limit and `enable_thinking=False`. Transformers warned that the processor ignored this option. The pinned [chat template](https://huggingface.co/qvac/VisionPsy2-850M/blob/f394118eec4441c9a3f3e282402778f550ca8241/chat_template.jinja) unconditionally inserts an empty thinking block. PyTorch used reference kernels for convolution and gated delta attention. Other runtimes can produce different text or latency.

The hidden field worked on this clear mask. A partly cropped minus sign is a harder untested case because the remaining digits can look valid. The two clean answers also differ in currency formatting. A useful follow-up would score missing signs and abstentions separately across partial masks, compression and unfamiliar layouts. Until then, keep the signed amount visible beside the source during review.
