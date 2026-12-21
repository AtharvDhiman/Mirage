# Mirage Lens · DoraHacks readiness

**December 2026 · Pre-event prototype.** Registration is unconfirmed. The project has not been submitted. The target is [VisionPsy Hackathon · Everyday Apps](https://dorahacks.io/hackathon/2527/detail).

## What a reviewer can try

| Task | Where to start | What to check |
| --- | --- | --- |
| Review an example | [Open Lens](https://atharvdhiman.github.io/Mirage/#/lens) | Choose one of seven scorecards, inspect the recorded desktop response and compare with the simulation. |
| Check a fresh image | [Homepage](https://atharvdhiman.github.io/Mirage/) → **Analyse screenshot** | Choose a PNG or JPEG up to 4 MiB and 8 megapixels. Tesseract.js reads English text automatically in the browser. Check the suggested scorecard fields or the summary of text and numbers. |
| Run VisionPsy2 | [Reader guide](../tools/vision/README.md) | Choose WebGPU on a compatible browser for the independent ONNX conversion (about 810 MB from Hugging Face), or use the desktop QVAC model. Record which path ran. |
| Review a difficult case | [Examples and evaluation](../tools/vision/RESULTS.md) | Compare a flipped sign or a hidden amount. Record corrections and leave unreadable values blank. |
| Inspect the result | **Download report** in Lens | Check the source, extracted fields, edits, warnings and replay. VisionPsy2 reports include the model response. OCR reports omit the full text. Open the HTML offline. |

## Before submitting

1. Confirm the team’s registration and review the [event requirements](../docs/RULES.md). Submissions open **11 January 2027 at 17:30 IST**. Registration and submissions close **17 January at 21:30 IST**.
2. Save the last pre-event revision. Include all December work in the reuse disclosure, including the simulator, Lens UI, model integration, examples, quality checks, reports and rehearsal materials. Record actual January changes, commits, contributors and roles in the [submission draft](DORAHACKS.md).
3. Re-run VisionPsy2 and the replay on the submitted revision. Document at least three examples with the input, expectation, raw answer, corrections and final outcome. Include a difficult image and explain what the model could improve. Track browser OCR, WebGPU and desktop results separately.
4. Record the full task in **two minutes or less**. Show a fresh local reading, a challenging case, any edits and the resulting comparison. Attach the public link with **+ Video**. Check that signed-out viewers can play it.
5. Link the reviewed repository with **+ GitHub Repo**, document the tested device, setup, prompt, model and tools, and link the measured results. Remove private information, review rights and credits, and test all links signed out. Save the submitted URL, exact revision and video.

The [Windows guide](../START-HERE-HI.md) and [release procedure](../docs/DEPLOY.md) cover setup and handoff. A reviewer can use the static viewer without a paid service or account.

## Historical rehearsal

The [earlier simulator walkthrough](REHEARSAL.webm), its [recording metadata](../evidence/recording.json) and the [historical verification log](../docs/VERIFICATION.md) document previous work. The 176-second walkthrough exceeds this event’s limit. Use a new Lens video for DoraHacks.
