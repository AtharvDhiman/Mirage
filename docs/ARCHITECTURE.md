# Mirage architecture

The [browser entry point](../apps/web/src/main.tsx) opens Mirage at `/` or `#/mirage` and replaces the legacy `#/northline` hash with `#/mirage`. The four chapters and the Signal casebook at `#/casebook/07` use the same synthetic fixtures and replay engine as Compare. The scene controls select a view of a replay. They cannot change order matching, available liquidity or accounting.

A separate local EVM exercises prospective signal commitments. An optional loopback service can supply a historical stress parameter. The three parts have distinct evidence and failure states.

```text
Fixture or paper JSON ──→ strict signal checks ──────────┐
                                                         ↓
Local registry events ──→ ABI checks ──→ book copy ──→ shared queue ──→ chart and ranks
           │                                             │
           ↓                                             ↓
    bounded capacity                               paper receipt ──→ browser or CLI replay
                                                         │
Synthetic history or permitted relay ──→ shock ──→ copied exit book ──→ badge decision
```

## From a screenshot to a replay

The homepage’s **Analyse screenshot** link opens [Lens](../apps/web/src/lens/Lens.tsx) at `#/lens`. On the hosted site, selecting a PNG or JPEG up to 4 MiB and 8 megapixels starts [English OCR](../apps/web/src/lens/ocr.ts). The build serves Tesseract.js 7, its LSTM engine and English data from `reader/`. The browser extracts candidate Flash or Harbor fields and can summarize other screenshots as text and numbers.

The optional [WebGPU worker](../tools/vision/vision-worker.mjs) runs an independent ONNX conversion of VisionPsy2-850M. Selecting that reader starts the model download from Hugging Face on compatible devices. Both browser readers process pixels locally. The separate [desktop service](../tools/vision/README.md) accepts images on loopback for the Python checkpoint. The standalone HTML viewer offers saved examples and manual review.

After the user reviews the fields, [comparison logic](../apps/web/src/lens/review.ts) runs the synthetic replay for the chosen strategy and follower count. The [report](../apps/web/src/lens/report.ts) labels the source and distinguishes extracted, reviewed and simulated values. It omits the image, filename and full OCR text. VisionPsy2 reports include the original model answer.

## From a scene to a replay

[The benchmark](../apps/web/src/story/benchmark.ts) replays the Flash and Harbor `crossing` fixtures. For each crowd size from 1 to 100 it stores the two formatted group totals and a Compare link. The first losing Flash rank comes from individual fills. The crossover comes from the first crowd size at which Harbor's group net exceeds Flash's.

[Scroll controls](../apps/web/src/story/scroll.ts) use Lenis to smooth wheel input once. On each GSAP tick the four camera paths, masks and captions read the same scroll position. The signal introduces one follower. Order book lets the user rotate the price levels. Crossover shows the change of leader at 12 and the first loss at rank 9. The crowd pulls back from one order to 100, of which Flash fills 20. The [HTML overlay](../apps/web/src/story/Overlay.tsx) maps scroll progress to a whole follower count and updates both the readout and its link together. Clicking the readout opens Compare at that count. The chapter links to rank 9 and the full crowd use fixed counts.

[Three.js](../apps/web/src/story/renderer.ts) renders the [procedural geometry](../apps/web/src/story/market.ts) in WebGL 2. The [compositor](../apps/web/src/story/compositor.ts) blends the chapter transitions and applies pointer effects. A [Canvas 2D renderer](../apps/web/src/story/canvasStory.ts) draws the same sequence if WebGL 2 is unavailable or animation would need software emulation. Sustained slow frames reduce the WebGL pixel budget. The replay values and links are independent of the renderer.

[Casebook](../apps/web/src/Casebook.tsx) maps cases 07, 08 and 09 to `crossing` at 1 follower, `capacity` at 100 and `thin` at 20. The [SVG plates](../apps/web/src/JournalBook.tsx) pair a line chart with a radial view of orders. The [lens](../apps/web/src/caseLens.ts) translates pointer or touch coordinates into page coordinates as the book tilts. The lens samples the chart when motion is enabled. **Open replay** always uses the starting count for the selected case.

[Vite](../vite.config.ts) packages the viewer as a static site and a single offline file, `dist/Mirage.html`. The scenes, casebook plates and dashboard animation are generated in the browser. Development and production builds require no media downloads or artwork caches. See the [third-party notices](NOTICES.md) for the libraries and fonts.

## Boundaries and trade-offs

| Component | Responsibility | What can be trusted |
| --- | --- | --- |
| [Web app](../apps/web/src) | React views, SVG chart, keyboard controls, imports and exports | Displays the public model. A screenshot omits the information needed for verification. |
| [Data](../packages/data/index.ts) | Versioned fixtures, strict provenance labels and receipt comparison | A matching fixture reproduces the shipped example. Imported claims remain unverified. |
| [Engine](../packages/engine/index.ts) | Shared-volume matching, fees, outcomes, eligibility and prefix queries | Exact arithmetic under declared assumptions. See [Method](METHOD.md). |
| [Registry](../contracts/MirageRegistry.sol) | Prospective policy, capture order, timing, source checks, aggregate capacity | The local deployment uses a controlled mock. No live configuration is approved. |
| [Event verifier](../contracts/verify.ts) | Registry identity, event origin, canonical hashes, block and transaction checks | Offline consistency and an authenticated chain recording are separate results. |
| [Stress SDK](../packages/sponsor/index.ts) | Scenario copy and badge verdict for a requested N | A calibration or permitted derived input can change the off-chain badge only. |
| [Provider client](../packages/sponsor/provider.ts) | Optional fixed-asset server requests, source checks and quotas | Depends on API accuracy and operator permissions. No keys in the browser. |
| [Local tools](../tools) | Receipt verification, benchmarks, evidence and recordings | Each command reports its own result. External probes run separately. |

**Static by default.** Vite emits relative assets and the browser reads validated hash routes. A shared link identifies a public fixture version and bounded settings. Private imports stay in tab memory. Reloading clears them. There is no central user database, sign-in requirement, persistent run history, wallet or analytics on the paper path. Exported files remain under the user's control. A host can still log page requests. The optional relay has a short in-memory cache on the operator's machine.

**One model, independent checks.** The app, CLI, example leaderboard and event reconstruction use the same TypeScript engine. Validation rejects unsupported scales or source flags before matching. A separate [test oracle](../packages/engine/reference.test-helper.ts) expands small books into individual units and removes only full orders. This checks the production cursor algorithm independently of the UI. It cannot establish actual market origin.

**Bounded work.** One pass through N followers and L levels builds prefix totals in O(N + L) time and space. A lookup for a new N is O(1). Finding all ranking changes scans the prefixes. The chart may group marks, while exact ranks remain available. The [benchmark](../evidence/benchmark.json) separates build time from scanning all 10,000 prefixes. These Node measurements exclude browser rendering. The current design avoids worker transfer and serialization overhead. Reassess on slower devices or if snapshot and cohort limits increase.

**Dashboard motion.** Compare, Run lab, Evidence, History and Method share [one header canvas](../apps/web/src/FlowScene.tsx). The [WebGL renderer](../apps/web/src/ribbon.ts) uses the landing page's procedural lighting. Each scene has a pair of 3D paths. Over 480 ms the renderer blends their positions and folds, including the fine strands and moving particles. Changing pages halfway through a transition uses the current shape as the new starting point. The [Canvas fallback](../apps/web/src/flow.ts) projects the same five motifs in software if WebGL 2 is unavailable or its context is lost.

The champagne ribbon represents Flash and the pale blue ribbon represents Harbor. The engine supplies the leader and follower count. Pointer movement changes the camera angle. The animation is illustrative. Exact values remain in the chart, table, ranks and receipts. Pause applies across the five views. The renderers stop scheduling frames off screen and in hidden tabs. Reduced motion starts with still projections, skips page motion and keeps all controls available. If no canvas is available, all dashboard calculations still work.

[Scroll motion](../apps/web/src/depth.ts) uses the untransformed positions of the cards and history rows. The browser handles wheel, trackpad, touch and keyboard scrolling. Each model follows the scroll position. The browser moves a cached background layer and the app updates only the elements that use a changing depth value. Visible panels pass their progress to the [graph](../apps/web/src/Chart.tsx), [fill dials](../apps/web/src/Compare.tsx) and [instruments](../apps/web/src/Instruments.tsx). The graph projects its back edges in SVG while front edges stay at the original price coordinates. The lab uses the matcher for its capacity preview. The receipt bars encode its 32 digest bytes.

[Queue replay](../apps/web/src/QueueChapter.tsx) projects 100 positions per strategy with a [Canvas camera](../apps/web/src/queueField.ts). Raised tiles correspond to ranks with an entry. The preview reads the current fixtures and settings and has a separate count. Only the confirmation button writes that count into Compare. Checkpoints work with motion paused and in short landscape windows without a sticky scroll track.

[Navigation](../apps/web/src/navigation.ts) animates the incoming title, model and content together while the ribbons continue to move. A browser view transition blends the landing page, Casebook and dashboard when supported. Other browsers animate the entrance. Returning home skips the opening countdown. [Casebook filaments](../apps/web/src/caseAura.ts) follow the book tilt and 580 ms page turns. The magnifier moves with a transform so it can follow the pointer without repositioning the page layout.

## The prospective lifecycle

1. Before entry, an issuer calls `registerSignal`. The ID binds issuer and nonce, the fixed policy, strategy, market, source configuration, model, chain and registry. A duplicate nonce or late registration fails. No secret salt is required.
2. A public `preview` reads the same book for two alternative caps without persisting either decision. No observation is silently substituted if the source fails. Anyone may request entry and exit captures in their respective windows. The first valid capture locks each phase. A failed read leaves its window available until expiry. View functions expose missed windows without a keeper.
3. Entry accepts whole lots up through the fixed cap. Exit counts available bid lots. The smaller proven count is the closing lower bound. The contract distinguishes a satisfied request, a cap boundary, confirmed exhaustion and unknown depth. It validates source height separately from the chain block and requires strictly increasing source observations. The caller still chooses a moment within each window.
4. The registry stores bounded decisions and digests. Events carry both normalized sides and metadata for reconstruction. [Canonical encoding](../contracts/canonical.ts) uses viem with the exact Solidity ABI tuples. A configuration binds chain, adapter, market, scales and adapter version. A capture binds chain, registry, that configuration, signal ID, phase and ABI-encoded book. Domain tags separate configuration, commitment and capture.
5. [Unpacking](../contracts/unpack.ts) creates an offline copy for arithmetic, preserving the original chain coordinates in the separate capture file. `mirage.capture.v1` and `mirage.receipt.v1` cannot substitute for each other. A testnet claim needs a reviewed deployment manifest and canonical reads from the configured RPC. A local EVM proof can only establish a local rehearsal.

**Local gas budget.** The read accepts up to 16 levels per side. Storage grows by round and phase, with no per-follower loop or storage. The local rehearsal recorded a 10,437-byte registry runtime, 2,313,067 gas for deployment, 189,180 for registration, 182,354 for entry and 192,362 for exit. Check the current [rehearsal file](../evidence/chain-local.json) after recompilation. The `npm run test:contracts` output also measures fully populated 16-by-16 books. Before any external action simulate the final adapter and exact target, check actual limits and reduce depth if necessary. Local gas figures cannot price a native operation.

## Why use a contract?

A regular service can compute the chart, stress rule, aggregate profit and every rank just as well. Its published JSON is only as credible as the party selecting the snapshots. A native read inside a committed contract could make the cap, observation time and eligibility calculation inspectable together by unrelated reviewers. An HTTP price alone cannot prove available size or establish which book a contract observed. A sequencer-attested read would still represent one snapshot with no guarantee of execution.

The current release uses the [guarded local path](DEPLOY.md). A testnet deployment requires a documented native interface, supported spot mapping, verified scales and timing, a reviewed configuration and specific authorization. See [EL1Read requirements](ENABLE_EL1READ.md), [provider restrictions](COINGECKO.md) and [threat model](THREAT_MODEL.md).

To replay the complete [Flash example](../evidence/mirage-flash-100.json), run `npm run verify:receipt -- evidence/mirage-flash-100.json`. To independently recalculate the local EVM result, run `node --import tsx contracts/check.ts evidence/chain-local.json`.
