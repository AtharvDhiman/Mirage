# Mirage Lens · Check a scorecard screenshot

**[VisionPsy Hackathon](https://dorahacks.io/hackathon/2527/detail) · Everyday Apps · Pre-event draft**

## Who it helps

People comparing results from a trading simulator often share screenshots. Copying four values is easy until someone misses a minus sign. Lens helps a reviewer check whether a fictional scorecard agrees with its underlying simulation.

## How it works

[QVAC VisionPsy2-850M](https://huggingface.co/qvac/VisionPsy2-850M) receives a scorecard and a transcription prompt without the expected results. It proposes a strategy, follower count, signed amount and filled orders. A reviewer checks its answer beside the image and clears unreadable values. A separate simulation uses the reviewed strategy and crowd size to compute the group net in cents and count the fills. Lens highlights disagreements and exports a printable report with the original response and corrections.

The [public site](https://atharvdhiman.github.io/Mirage/) starts with an interactive 3D replay. Choose **Analyse screenshot** for Lens. Its default reader is self-hosted Tesseract.js 7, which automatically reads English text on-device. To run VisionPsy2 in the browser, explicitly select that option on compatible WebGPU hardware. This downloads about 810 MB of weights from Hugging Face for the [independent ONNX conversion](https://huggingface.co/cynthiateeters/VisionPsy2-850M-ONNX/tree/5ad0e427c20c9bb6b4c082f582412e0cdc16665b). The public workflow needs no desktop launcher or paid API.

## Try it

1. [Open Lens](https://atharvdhiman.github.io/Mirage/#/lens). Select **Flipped sign** and expand **Raw answer**. The saved desktop model answer correctly transcribed a gain of $2.00. **Compare with replay** shows a loss of $2.00. A correct transcription can still reveal an incorrect claim.
2. Choose **Cropped amount**. The model read only the plus sign and currency symbol. The numeric field stays blank. Confirm the review and export the incomplete comparison.
3. Choose a new PNG or JPEG up to 4 MiB and 8 megapixels. Inspect the OCR suggestions for a Flash or Harbor card, or a summary of text and numbers for a general screenshot. Check the values against the image before comparing. The OCR report omits the full screenshot text.
4. For a fresh reading, expand **VisionPsy2** and choose **Run VisionPsy2 on this device**. Alternatively, follow the [desktop setup](../tools/vision/README.md#start-locally) and load the [example images](../tools/vision/examples) from disk. The seven saved results below use the desktop reader.

## Evaluation and limits

[Results](../tools/vision/RESULTS.md) include seven controlled cases, expected and observed outputs, hardware, prompt, review decisions and research feedback. [Baseline answers](../tools/vision/results.json) and [additional layouts](../tools/vision/challenge-results.json) preserve the decoded text. A partial value such as a signed currency symbol should ideally be reported as missing. We would also like field-level uncertainty for hard-to-read signs. A match covers only the synthetic Flash and Harbor simulation with the original settings. It cannot authenticate an image or verify actual market performance.

## Build history and credits

The simulator, 3D story, desktop and browser readers, example cards, quality checks, comparison UI and report described here were developed before the January event. QVAC provides VisionPsy2. The WebGPU option uses the conversion by cynthiateeters. OpenAI Codex helped with programming and verification. The [source repository](https://github.com/AtharvDhiman/Mirage/tree/codex/source) excludes VisionPsy2 weights.

**Before submission** document new event-week work separately, link its commits and evaluation, list the contributors, confirm registration and check any reuse questions with the organizers. No January work is claimed in this draft.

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
