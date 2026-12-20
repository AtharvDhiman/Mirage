# Mirage Lens · Check the numbers in a screenshot

**Draft for [VisionPsy Hackathon · Build Agents That See](https://dorahacks.io/hackathon/2527/detail)**
**Track 1 · Everyday Apps**
**State on 20 December 2026 · Pre-event prototype. Submission pending.**

## Short description

Mirage Lens reads a fictional scorecard with [QVAC VisionPsy2-850M](https://huggingface.co/qvac/VisionPsy2-850M). You can check the extracted figures against the image, correct a misread and compare them against an independent simulation. A hidden number stays missing.

## Why use it

A screenshot may show 100 followers, 20 fills and a loss of two dollars. The difference between a gain and a loss can be a tiny minus sign. Manually copying the figures is tedious, and filling gaps from the expected result defeats the point of checking the claim.

Lens keeps the model answer beside the image. Reviewers can see which figures they changed and reset to the original reading. One button replays the selected strategy at that crowd size. The checker distinguishes a disagreement from a missing figure and opens the order-by-order breakdown.

## Try it

1. Open the [public example viewer](https://atharvdhiman.github.io/Mirage/#/lens). It replays recorded answers, so no login or GPU is needed.
2. Select **Flash · 100 followers**. Compare with replay. Flash loses $2.00 and fills only 20 orders. Try changing the sign, compare again and reset edits.
3. Select **Hidden net · 12 followers**. Leave the blank field empty. The table shows the simulation's $2.00 gain separately and marks the comparison incomplete.
4. For a fresh run, follow the [local setup](https://github.com/AtharvDhiman/Mirage/tree/codex/source/tools/vision), choose a PNG or JPEG and select **Read image**. The local server runs the model on that image. No API key or paid endpoint is needed.

## Model contribution and boundaries

The model sees pixels followed by a fixed question. It extracts strategy, signed group net, fills and follower count without receiving the filename, replay output or a list of expected answers. Python validates the decoded fields. React shows the original text and highlights edits. After user review, a TypeScript replay uses integer cents to compute an independent result. Model output never runs code or places an order.

The current scope is fictional Flash and Harbor cards using Mirage's default comparison. A match checks consistency with the simulation. It cannot establish that an image is authentic, verify a real trade or predict investment returns.

## Reproduction and feedback

- [Source](https://github.com/AtharvDhiman/Mirage/tree/codex/source) and [reader](https://github.com/AtharvDhiman/Mirage/blob/codex/source/tools/vision/reader.py)
- [Model revision](https://huggingface.co/qvac/VisionPsy2-850M/tree/f394118eec4441c9a3f3e282402778f550ca8241) and [pinned dependencies](https://github.com/AtharvDhiman/Mirage/blob/codex/source/tools/vision/requirements.txt)
- [Results, exact prompt, hardware, inputs and corrections](https://github.com/AtharvDhiman/Mirage/blob/codex/source/tools/vision/RESULTS.md) and [original answers](https://github.com/AtharvDhiman/Mirage/blob/codex/source/tools/vision/results.json)

On three controlled images the model read all 11 visible fields correctly after normalization. One answer omitted the currency symbol and one retained it. It returned null for a fully covered value. A clear mask is a small test. A partially cropped minus sign and low-resolution images warrant separate testing. A consistent representation of signed amounts and better uncertainty reporting would make review easier.

## Build history and credits

Mirage's order book, comparison engine, browser story and the entire Lens prototype described above predate the January event. The December baseline includes local inference, the web interface, three cases and a rehearsal video. Mirage Pulse is a separate project in the same repository. OpenAI Codex helped write and test the software and prepare the draft. The QVAC authors provide the model. Weights are downloaded separately.

**Before using this draft** record the actual work and commits from the January build period, contributors and roles. Link a new, dated evaluation and the final public demonstration. If the organizers do not accept the scope of reuse, clarify eligibility before entering. No January work has been claimed.

## Final recording plan

Use the event's **+ Video** field for a public clip of at most two minutes. Confirm the link plays while signed out.

| Time | Action |
| --- | --- |
| 0–12 s | Show one screenshot and explain what the reader will check. |
| 12–40 s | Choose the file on the local server, run VisionPsy2 and show the raw response. |
| 40–60 s | Review the signed amount and compare against the order book. |
| 60–95 s | Run a difficult image. Show an actual failure or abstention and what the reviewer does. |
| 95–115 s | Demonstrate the change built during the event and point to the evidence. |

The pre-event recording is for rehearsal only. A public final video and the submission receipt are pending.
