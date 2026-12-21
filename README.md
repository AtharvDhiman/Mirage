# Mirage

[Mirage home](https://atharvdhiman.github.io/Mirage/) opens the interactive 3D story. Use **Analyse screenshot** for [Lens](https://atharvdhiman.github.io/Mirage/#/lens) or **Play Arena** for the game. The menu groups chapters under Story, tools under Explore and game modes under Play.

Select **Watch Demo** on the homepage for a 3-minute, 12-second walkthrough of Lens, the market simulator and Arena. The player streams the [720p60 film](https://atharvdhiman.github.io/Mirage/media/mirage-demo-v1.mp4) only when opened. [Download the full HD version and English or Hinglish subtitles](https://github.com/AtharvDhiman/Mirage/releases/tag/mirage-demo-v1) for offline viewing.

## Mirage Arena

**Same signal. Different result.** Two players compete for one last $100 fill. The next player pays $101. Check both signed orders and the winning collectible on Solana Devnet.

[Play live](https://atharvdhiman.github.io/Mirage/arena/) · [Compare two verified rounds](https://atharvdhiman.github.io/Mirage/arena/#/arena/proof) · [Watch the 77-second game demo](https://atharvdhiman.github.io/Mirage/blitz/) · [Judge guide](submission/magicblock/README.md) · [Build and verify](docs/arena/README.md) · [Evidence matrix](submission/magicblock/VERIFICATION.md)

This branch adds the Solana Blitz V11 game to [the earlier Mirage release](https://github.com/AtharvDhiman/Mirage/tree/18195b2170c0acf40d3040209a577ce510d7ec02). Arena loads separately at `/Mirage/arena/`. Choose **Menu → Mirage home** to return to the story.

![Mirage Arena showing the last cheap unit](submission/magicblock/screens/home.png)

## Mirage Lens

**Can a shared scorecard be reproduced?** Lens checks fictional Flash and Harbor screenshots against an independent order-book simulation. A $2.00 gain on a screenshot can turn into a $2.00 loss when you run the same strategy and crowd size.

[Mirage home](https://atharvdhiman.github.io/Mirage/) · [Try Lens](https://atharvdhiman.github.io/Mirage/#/lens) · [Reading modes](tools/vision/README.md) · [Seven measured examples](tools/vision/RESULTS.md) · [DoraHacks draft](submission/DORAHACKS.md) · [Submission status](submission/READINESS.md)

## Check your own screenshot

1. On the 3D homepage, select **Analyse screenshot**. In Lens, choose, drop or paste a PNG or JPEG up to 4 MiB and 8 megapixels. The public site needs no launcher, account, API key, payment or wallet.
2. Lens automatically reads English text on your device using Tesseract.js 7. It suggests fields for Flash and Harbor scorecards. Other screenshots get a summary of detected text and numbers.
3. Check the strategy, follower count, signed group net and filled orders against the image. Correct mistakes and leave unreadable values blank. Confirm your review if prompted and choose **Compare with replay**. A match only indicates agreement with this simulation.

For a second reading on a compatible WebGPU device, expand **VisionPsy2** and choose **Run VisionPsy2 on this device**. First use downloads about 810 MB of model weights from Hugging Face plus 28 MB of runtime files. Both browser readers process the image on your device. [Desktop VisionPsy2](tools/vision/README.md#start-locally) is also available.

## Try a recorded example

1. Select **Flipped sign** and expand **Raw answer**. QVAC VisionPsy2-850M read the positive amount shown on the image.
2. Choose **Compare with replay**. See which fields differ and compare the model output with your edits and the simulator.
3. Try **Cropped amount**. Confirm what you can see and leave missing values blank. **Download report** gives you a printable HTML record without the screenshot or its filename.

The seven examples use saved answers from the desktop model. The [evaluation](tools/vision/RESULTS.md) covers those readings only. Reports identify the reader and your corrections. Browser OCR reports omit the full screenshot text for privacy. Check any model response for personal details before sharing.

## Behind the comparison

The simulation follows the crowd after the cheapest offers disappear. It gives each strategy a separate finite order book, fills each order in sequence, and checks whether buyers could sell an hour later.

![Mirage comparing Flash and Harbor at 100 hypothetical followers](submission/ASSETS/comparison.png)

## Open Mirage

[Launch the public demo](https://atharvdhiman.github.io/Mirage/) or [open Compare](https://atharvdhiman.github.io/Mirage/#/compare) directly. The calculations run in your browser.

The default branch, [`codex/source`](https://github.com/AtharvDhiman/Mirage/tree/codex/source), contains the full project. GitHub Pages serves the [compiled site on `main`](https://github.com/AtharvDhiman/Mirage/tree/main). Pushing changes to the source branch leaves the live site in place.

For offline use, [build the project](#run-from-source) and double-click `dist/Mirage.html`. Lens in the standalone file supports the seven recorded examples and manual review of new files. Use the hosted site for automatic screenshot reading.

Open [Story](https://atharvdhiman.github.io/Mirage/#/mirage). Scroll through the four chapters or choose one from the menu. The readout shows how much Flash and Harbor earn or lose **as a group** at the current follower count. Click the readout to open **Compare** at that exact count. The figures come from the same synthetic replay in both views.

| Chapter | What to try |
| --- | --- |
| The signal | Start with one follower. Flash earns $0.50 and Harbor earns $0.20. Select the readout to open this comparison. |
| Order book | Drag sideways to rotate the price levels. Flash has eight units at $100 and twelve more at $101. Harbor has sixty at $100. |
| Crossover | At 12 followers Harbor takes the lead, earning $2.40 against Flash's $2.00. **Replay rank 9** opens the first nine orders, including Flash's first loss. |
| The crowd | Look for the 20 Flash fills among 100 orders. **Compare all 100** and the closing **Open replay** button open that full group. |

The browser draws the scenes locally and uses Canvas 2D if WebGL 2 is unavailable. Sound is optional. To go straight to a view, append its hash to the standalone file's address or use these links with the local server running.

| View | Route |
| --- | --- |
| Story (3D homepage) | [`/`](http://127.0.0.1:5173/) or [`#/mirage`](http://127.0.0.1:5173/#/mirage) |
| Mirage Lens | [`#/lens`](http://127.0.0.1:5173/#/lens) |
| Signal casebook | [`#/casebook/07`](http://127.0.0.1:5173/#/casebook/07) |
| Compare | [`#/compare`](http://127.0.0.1:5173/#/compare) |

Older `#/northline` links redirect to `#/mirage`.

## Explore the Signal casebook

In Story, choose **Menu → Casebook**. Each spread pairs a line chart with a circular diagram of orders. With motion enabled, move the lens over the chart to inspect results at different follower counts. Drag the lens on touch screens. With motion off, choose **Open replay** to inspect each count in Compare. Use the arrow keys, the numbered links or a swipe outside the book to change cases.

| Case | Starting crowd | Question to investigate |
| --- | ---: | --- |
| [07 · Ranking reversal](http://127.0.0.1:5173/#/casebook/07) | 1 | What happens to the solo winner when 100 people follow? |
| [08 · Entry limit](http://127.0.0.1:5173/#/casebook/08) | 100 | Why can only 20 followers buy within the cap? |
| [09 · Thin exit](http://127.0.0.1:5173/#/casebook/09) | 20 | What happens when 20 people buy but only 15 can sell? |

**Open replay** loads the selected case at its starting crowd size. In Compare, choose **Casebook** to return to the matching spread or the Mirage logo to return home.

## Try the replay in a minute

Choose **Menu → Compare** in Story or go straight to [Compare on the local server](http://127.0.0.1:5173/#/compare).

1. With one follower, Flash gains $0.50 and Harbor gains $0.20. Press **Try 100 followers**. Flash now loses $2 while Harbor gains $8. Click **Jump to 12** to find the first reversal, then return to 100.
2. Expand **Why did the winner change?** or select Flash's losses. Rank 9 pays $101 and sells at $100.50. Rank 21 misses the trade because the next offer is $102. Check the $101 limit.
3. Open Flash's **Inspect receipt**, then **Export JSON** and **Import and replay**. Try a changed quantity. The viewer shows exactly which check failed and retains the original file. **Replay local EVM logs** is a separate proof about the local registry.
4. Return to one follower. Open **CoinGecko stress test**. The two synthetic hourly series lower Flash's exit bid to $100.39 and $99.89 respectively. The badge changes from pass to fail.

Move the pointer over the ribbons to tilt them. In Compare, champagne represents Flash and pale blue represents Harbor. More followers add lights and the leading ribbon comes forward. Use the chart, **Show table** and individual ranks for exact values.

Change tabs to see the two ribbons twist into a helix in Run lab, form linked rings in Evidence, trace waves in History and close into a replay loop in Method. **Pause motion** holds the artwork across these views. With reduced motion enabled, the pages open still. The Casebook has its own pause control.

In **Compare**, scroll through the profit graph and the two strategy cards. The queue moves with them. Each board has one tile per follower for the first 100 orders. The raised tiles show fills. Scroll forward or backward, or choose a checkpoint. **Use 12 in comparison**, for example, sends that count to the chart. Until you choose it, the preview leaves your selection alone. With motion paused, the checkpoints work without scrolling. You can also focus the profit graph and use the arrow keys, Home or End.

The models sit next to their matching sections on desktop and above them on mobile. As you scroll, the current panel or row lights up. Drag the model to turn it. Scroll in either direction or select a checkpoint. The arrow keys, Home and End move between checkpoints. A short screen or reduced motion keeps the buttons available without pinning the page.

- **Run lab** previews the first 100 followers at most. The stacks show up to three price levels on either side. Totals include every captured level.
- **Evidence** opens the selected receipt into its entry, settlement and exit cards. The 32 spokes show its digest, one byte per spoke.
- **History** turns the filtered Flash scenarios into columns. Height shows closed trades. Empty dashed slots mark unavailable results. Choose **Inspect scenario** to open that example.
- **Method** follows the original Flash example. Its 100 paper orders separate into fills and misses, then into gains and losses for the 20 filled orders.

**Synthetic replay.** The scripted signals model hypothetical long-only spot trades. They have separate snapshots of a simulated HYPE/USD market. Both examples use equal order sizes and complete orders only. There is no replenishment or market response. An open position has an inventory basis, never a fictional sale price. A verified calculation cannot establish execution, future performance, timing fairness or complete disclosure by the issuer.

## Run from source

Use Node 22.19.0, npm 11.6.2, the lockfile and PowerShell 7 or a POSIX shell. Use `npm.cmd` or `npx.cmd` on Windows if needed.

```sh
git clone https://github.com/AtharvDhiman/Mirage.git
cd Mirage
npm ci
npm run demo
```

The first `npm ci` needs network access if the packages are missing from your cache. Development and builds require no separate media files or downloads. Run `npm run build` to create the static site and `dist/Mirage.html`. The standalone file includes the replay engine, synthetic examples, local evidence, fonts and notices.

Open [127.0.0.1:5173](http://127.0.0.1:5173/) or the local URL printed by Vite. The server listens on loopback. **Run lab** changes the policy on a copy. **History** separates synthetic examples from every local contract round and testnet results. **Method** explains the model. Hash links carry only the built-in example and settings. A standalone copy can share the hash suffix without revealing a file path.

Install the matching Playwright browser once if needed. Offline runs then use the local toolchain.

```sh
npx playwright install chromium
npm run doctor
npm run check
npm run verify:receipt -- evidence/mirage-flash-100.json
npm run leaderboard -- 1 60
```

| Command after npm run | What it does |
| --- | --- |
| `demo`, `dev` | Serve the viewer locally with live code reload |
| `build`, `preview` | Emit a static directory and standalone HTML, or serve the built directory |
| `typecheck`, `lint`, `test` | Strict TypeScript, ESLint and Vitest including the independent reference matcher |
| `test:contracts`, `deploy:dry-run` | Compile using the pinned solc, deploy to local Hardhat and replay bounded decisions |
| `test:e2e` | Exercise the production build and refresh screenshots in Chromium |
| `check` | Run type, lint, unit, contract, build and browser checks in sequence |
| `doctor`, `benchmark` | Inspect offline dependencies and evidence, or time the 10,000-rank replay |
| `verify:receipt`, `operator -- inspect` | Replay a paper receipt, or inspect the actual local contract events |
| `leaderboard`, `relay` | Run the SDK example, or start the optional loopback provider service |
| `probe:elysium`, `probe:coingecko` | Separate opt-in public read checks. They report unavailable evidence with a nonzero exit |
| `deploy:live` | Print intent and refuse an unsupported or unapproved broadcast. No live configuration is pinned |
| `deck`, `demo:record` | Generate the offline pitch or record the captioned local browser rehearsal |
| `evidence`, `handoff` | Refresh offline checks and evidence or package the approved committed source files |
| `handoff -- --versioned` | Package the current source with the first eight characters of its Git revision in the filename and keep earlier archives intact |

## Review the implementation

- [Method](docs/METHOD.md), [architecture](docs/ARCHITECTURE.md), [threat model](docs/THREAT_MODEL.md), [notices](docs/NOTICES.md) and [Windows guide in Hinglish](START-HERE-HI.md)
- [Registry](contracts/MirageRegistry.sol), [event verifier](contracts/verify.ts), [local proof](evidence/chain-local.json), [contract tests and gas](docs/CHAIN.md) and [native interface gate](docs/ENABLE_EL1READ.md)
- [Sponsor SDK](packages/sponsor/index.ts), [free access and endpoint mapping](docs/COINGECKO.md), [operator workflow](docs/PRODUCT.md) and [example paper signal](evidence/mirage-agent.json)
- [Checks and measured results](docs/VERIFICATION.md), [deployment](docs/DEPLOY.md), [rules](docs/RULES.md) and [build history](docs/BUILD_LOG.md)
- [Readiness](submission/READINESS.md), [TAIKAI draft](submission/TAIKAI.md), [offline pitch](submission/PITCH.html), [judge questions](submission/QA.md), [video](submission/REHEARSAL.webm) and [narration](submission/DEMO.md)

## Earlier testnet rehearsal

Before publishing, review the [third-party notices](docs/NOTICES.md) and confirm the owner's approval and rights for the code, branding, any market data and submission materials.

The earlier Elysium materials are archived separately from the Lens prototype. The public site runs the synthetic demo. The [RPC probe](evidence/chain-probe.json) observed advancing blocks on Elysium Testnet 99801. No supported native spot call was established. Only the local adapter was used. The CoinGecko relay is implemented, but no approved API credential was available. Observed sponsor evidence, native deployment, registration and award eligibility remain open. The static release used no funds or blockchain transactions.
