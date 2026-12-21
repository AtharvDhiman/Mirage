# Mirage Lens · Check a scorecard screenshot

**[VisionPsy Hackathon](https://dorahacks.io/hackathon/2527/detail) · Everyday Apps · Pre-event draft**

## Who it helps

People comparing results from a trading simulator often share screenshots. Copying four values is easy until someone misses a minus sign. Lens helps a reviewer check whether a fictional scorecard agrees with its underlying simulation.

## How it works

[QVAC VisionPsy2-850M](https://huggingface.co/qvac/VisionPsy2-850M) reads a screenshot locally, without seeing the expected results. It extracts the strategy, follower count, signed amount and fills. A reviewer checks its answer beside the image. Lightweight image checks prompt a closer look at blur, low contrast, small text and possible cropping. A separate integer-cent simulation compares the reviewed numbers and highlights disagreements. The reviewer can export a printable report with the original response and corrections.

## Try it

1. [Open Lens](https://atharvdhiman.github.io/Mirage/). Select **Flipped sign** and expand **Raw answer**. The model correctly read a gain of $2.00. **Compare with replay** shows a loss of $2.00. A correct transcription can still reveal an incorrect claim.
2. Choose **Cropped amount**. The model read only the plus sign and currency symbol. The numeric field stays blank. Confirm the review and export the incomplete comparison.
3. To reproduce the model run, follow the [local setup](../tools/vision/README.md) and load the [example images](../tools/vision/examples) from disk. The public site uses saved answers and allows manual entry for new uploads.

## Evaluation and limits

[Results](../tools/vision/RESULTS.md) include seven controlled cases, expected and observed outputs, hardware, prompt, review decisions and research feedback. [Baseline answers](../tools/vision/results.json) and [additional layouts](../tools/vision/challenge-results.json) preserve the decoded text. A partial value such as a signed currency symbol should ideally be reported as missing. We would also like field-level uncertainty for hard-to-read signs. A match covers only the synthetic Flash and Harbor simulation with the original settings. It cannot authenticate an image or verify actual market performance.

## Build history and credits

The simulator, 3D story, local reader, example cards, quality checks, comparison UI and report described here were developed before the January event. The QVAC authors provide the model. OpenAI Codex helped with programming and verification. The [source repository](https://github.com/AtharvDhiman/Mirage/tree/codex/source) does not include weights.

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
