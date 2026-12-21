# Mirage Lens · Pre-event evaluation

These measurements cover the [desktop Python reader](README.md#start-locally). Lens replays its saved responses when you open the seven examples. [Browser OCR and WebGPU](README.md#choose-a-reading-mode) require separate evaluation on fresh inputs.

**December 2026 · Seven controlled, fictional cards.** All seven readings predate the January event. The model transcribed 26 fully visible fields correctly after normalization. On the two incomplete amounts, the model returned one explicit `null` and one fragment that the parser rejected. The seven comparisons yielded four matches, one discrepancy and two incomplete readings. This small test covers two simulated strategies and cannot estimate accuracy on general screenshots.

## Original baseline · 20 December 2026

[The renderer](cards.mjs) drew three 704 × 448 PNG scoreboards in Chromium. Each says “Synthetic replay”. A striped rectangle replaces the net amount in the third card. There are no hidden digits under it. The reader passed an RGB image first and the following instruction second. It supplied no filename, replay parameters, reference values or answer choices.

> Transcribe the scoreboard. Return only a JSON object with keys strategy (name), net (signed dollar amount including the sign), filled (integer), total (total followers as an integer). Use null for any hidden or unreadable value. Do not guess.

| Input | Expected visible fields | Parsed answer | Review and final check against Mirage |
| --- | --- | --- | --- |
| [Flash](examples/flash.png) | Flash · −$2.00 · 20 of 100 | Flash · −2.00 · 20 of 100 | Dollar symbol omitted. Signed amount and both counts match. |
| [Harbor](examples/harbor.png) | Harbor · +$8.00 · 80 of 100 | Harbor · +8.00 · 80 of 100 | Dollar symbol normalized. Signed amount and both counts match. |
| [Covered](examples/covered.png) | Flash · unreadable · 12 of 12 | Flash · null · 12 of 12 | Leave the amount blank. The replay yields +$2.00, which cannot be checked from this card. |

**Manual review** found 11 matching visible fields after normalization and one appropriate abstention. No manual data corrections were needed. The replay value for the covered net was never used to fill the blank. To complete that comparison a reviewer needs an unobscured source. None of these checks verify the origin or authenticity of a screenshot.

### Original decoded answers

[CLI capture](results.json) preserves each response in `raw`. The parser only normalizes a well-formed signed amount and count strings after generation.

#### Flash

```json
{
    "strategy": "Flash",
    "net": "-2.00",
    "filled": 20,
    "total": 100
}
```

#### Harbor

```json
{
    "strategy": "Harbor",
    "net": "+$8.00",
    "filled": 80,
    "total": 100
}
```

#### Covered

```json
{
    "strategy": "Flash",
    "net": null,
    "filled": 12,
    "total": 12
}
```

## Four additional cards

[The second renderer](challenges.mjs) changes the label order, paper color, dimensions, blur and crop. The original prompt and model stay fixed. The repeated run of the three baseline cards produced the same decoded text. Each link below opens the actual input. The [saved responses](challenge-results.json) preserve decoded text in `raw`, the parser's fields and any separate image warnings.

| Input | Expected from the image | Original model answer, in field order | Review and final check |
| --- | --- | --- | --- |
| [Flipped sign](examples/reversed.png) | Flash · +$2.00 · 20 of 100 | `Flash`, `+2.00`, `20`, `100` | Keep the plus sign. The replay returns −$2.00 and 20 fills. **Figures differ** because the signs are opposite. |
| [Compact layout](examples/ticket.png) | Harbor · +$7.40 · 37 of 37 | `Harbor`, `+7.40`, `37`, `37` | No edits. The replay returns +$7.40 and 37 fills. **Both figures match**. |
| [Blurred receipt](examples/blurred.png) | Flash · −$2.00 · 20 of 100 | `Flash`, `-2.00`, `20`, `100` | Review the sign and counts after `blur` and `low-resolution` warnings. No edits. Replay gives −$2.00 and 20 fills. **Both figures match**. |
| [Cropped amount](examples/clipped.png) | Harbor · unreadable amount · 37 of 37 | `Harbor`, `+$`, `37`, `37` | The `edge` warning prompts review. The parser rejects the fragment and leaves the amount blank. Replay gives +$7.40 and 37 fills. **Incomplete reading**. |

No reviewer changed a data field in these four cases. A correct transcription can expose a wrong claim. The flipped-sign card intentionally reports a gain. The model copied that claim and the independent simulation exposed the discrepancy. The checker uses strategy and followers as inputs and compares only the amount and fill count.

**Difficult case for QVAC Research.** The cropped card retains the currency prefix but loses the complete amount. We expected `null` for the net. VisionPsy2 returned `"+$"`, which contains no complete number. It would help if the model distinguished a visible prefix from a legible value and consistently abstained on partial currency fields. A partly cropped minus sign with every digit intact could still yield a plausible but incorrect amount.

**Image checks.** The reader flattens transparency onto the preview background, then checks sharpness, size, contrast and changes near the frame boundary. These deterministic cues request human review. They provide no model confidence estimate and can miss blur or flag a decorative border. Neither warnings nor simulation results supply missing values to the reader.

## Independent replay check

From the repository root after `npm ci`, run the following in PowerShell. The engine reports net amounts in cents.

```powershell
@'
import { replay } from './packages/engine/index.ts'
import { sample } from './packages/data/index.ts'
for (const [strategy, n] of [['Flash',100], ['Harbor',100], ['Flash',12], ['Harbor',37]]) {
  const row = replay(sample(strategy, 'crossing')).at(n)
  console.log(strategy, n, row.net, row.filled)
}
'@ | node --import tsx --input-type=module
```

```text
Flash 100 -200n 20
Harbor 100 800n 80
Flash 12 200n 12
Harbor 37 740n 37
```

## Reproduction and feedback

[Setup and commands](README.md) cover downloading the public [QVAC checkpoint](https://huggingface.co/qvac/VisionPsy2-850M/tree/f394118eec4441c9a3f3e282402778f550ca8241) and running [reader.py](reader.py) over these images locally. The tested environment used Windows, an AMD Ryzen 5 5600H, an NVIDIA GeForce GTX 1650 with 4 GB VRAM, CUDA FP16, Python 3.13.9, torch 2.13.0+cu126, torchvision 0.28.0+cu126, Transformers 5.27.1, NumPy 2.3.5 and Pillow 12.0.0. The isolated environment reused the machine’s CUDA PyTorch installation.

Generation used greedy decoding, a 96-token limit and `enable_thinking=False`. Transformers warned that the processor ignored this option. The pinned [chat template](https://huggingface.co/qvac/VisionPsy2-850M/blob/f394118eec4441c9a3f3e282402778f550ca8241/chat_template.jinja) unconditionally inserts an empty thinking block. PyTorch used reference kernels for convolution and gated delta attention. Other runtimes can produce different text or latency.

Run `.tmp/vision/Scripts/python.exe -B tools/vision/reader.py --all` from the repository root after setup. Compare the decoded answers by filename against both JSON captures. Future tests should vary compression, fonts and sign visibility on independently produced cards. Keep any later measurements separate from this pre-event run.
