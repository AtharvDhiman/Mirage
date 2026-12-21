# Run and publish Mirage Lens

The [Mirage homepage](https://atharvdhiman.github.io/Mirage/) opens the 3D story. Choose **Analyse screenshot** or go straight to [Lens at `#/lens`](https://atharvdhiman.github.io/Mirage/#/lens). [Source](https://github.com/AtharvDhiman/Mirage/tree/codex/source) lives on `codex/source`. GitHub Pages serves a static build from [main](https://github.com/AtharvDhiman/Mirage/tree/main). Reviewing a fictional scorecard needs no launcher, payment, wallet or developer key.

## Choose how to run Lens

| Viewer | What it can do |
| --- | --- |
| Public site or `npm run demo` | Choose a PNG or JPEG up to 4 MiB and 8 megapixels. Self-hosted Tesseract.js 7 automatically reads English text on-device. Review the proposed Flash or Harbor figures, or inspect a summary of text and numbers on other images. |
| Optional [browser VisionPsy2](../tools/vision/README.md#choose-a-reading-mode) | On a compatible WebGPU device, select VisionPsy2 to download about 810 MB of weights from Hugging Face and run the independent ONNX conversion in the browser. |
| Standalone file | Run `npm run build` and open `dist/Mirage.html`. Review seven recorded answers or enter figures manually for a new image. The simulation, fonts, notices and 3D scenes work offline. |
| [Local model](../tools/vision/README.md) | After installing the reader and downloading the pinned weights, run `Start-Lens.cmd` on Windows or follow the reader guide. On [port 4189](http://127.0.0.1:4189/#/lens), choose an image and select **Read image** to run VisionPsy2 on this machine. |

Check each field against the image before comparing it with the simulation. A quality warning prompts you to review the figures and clear unreadable values. **Download report** saves a printable HTML record. Review the model text and corrections before sharing it. **Open this comparison** leads to the replay with the selected strategy and follower count.

## Explore the simulator

Choose [Story](https://atharvdhiman.github.io/Mirage/#/mirage) for the four animated chapters or [Compare](https://atharvdhiman.github.io/Mirage/#/compare) for the dashboard. The older `#/northline` route redirects to `#/mirage`. In Story, select a group total to compare the displayed crowd size or choose **Menu → Casebook**. The Casebook opens at `#/casebook/07`. **Open replay** loads the selected scenario.

## Reproduce on Windows

Start PowerShell in the project directory. Use the installed Node 22.19.0 and npm 11.6.2 versions to reproduce this build. Install dependencies and the matching Chromium and FFmpeg artifacts once with network access. Skip the browser installation when the matching Playwright browser is already present.

```powershell
Set-Location -LiteralPath 'D:\Mirage'
npm.cmd ci
npx.cmd playwright install chromium
npm.cmd run doctor
npm.cmd run check
npm.cmd run demo
```

## Reproduce on a POSIX machine

From the project root, use the same npm lockfile. The host must have the browser's usual OS libraries.

```sh
npm ci
npx playwright install chromium
npm run doctor
npm run check
npm run demo
```

Open [the local demo](http://127.0.0.1:5173/) on this computer. Use the printed URL if the default port is occupied. Stop the server with Ctrl+C. In a separate terminal the following commands work in both shells. Use `npm.cmd` on Windows if PowerShell blocks the npm script.

```sh
npm run deploy:dry-run
npm run operator -- inspect
npm run operator -- plan --cap 10000
npm run verify:receipt -- evidence/mirage-flash-100.json
node --import tsx contracts/check.ts evidence/chain-local.json
npm run build
npm run preview
```

The dry run compiles the pinned Solidity compiler locally, deploys controlled test contracts on an in-memory chain, advances a simulated clock and reconstructs the events. The plan shows candidate limits and schedule without storing a commitment. See [contract details](CHAIN.md). Rebuilding after the rehearsal includes its evidence in the static app. Preview serves [the production build locally](http://127.0.0.1:4173/). Stop preview before rerunning browser checks.

## Release evidence

- For Lens, rerun the [local reader checks](../tools/vision/README.md), record the actual [model answers and comparisons](../tools/vision/RESULTS.md) and follow the [DoraHacks checklist](../submission/READINESS.md). Keep the December baseline separate from event-week work.
- `npm run evidence` and `npm run demo:record` regenerate the older simulator evidence and rehearsal. The [verification log](VERIFICATION.md) identifies the revisions they cover. Record the Lens submission video separately.
- Use `npm run handoff -- --versioned` to package reviewed source files. Save the revision printed by the command. Check the archive contents, retain notices and exclude private data, model weights, logs, local inputs and credentials.

## GitHub Pages release

1. Run `npm run check` on the source revision. Check the generated `dist/index.html`, hashed assets, notices and standalone viewer. Verify the recorded examples work with networking disabled. The app uses hash routes and relative asset paths.
2. In a separate checkout of `main`, stage the generated `index.html`, `assets/`, `reader/`, `mirage.svg`, `Inter-LICENSE.txt`, `Manrope-LICENSE.txt`, `NOTICES.md` and an empty `.nojekyll`. Keep the complete `reader/` folder beside `index.html` so workers can find the runtimes and English data. Retain previous hashed JavaScript and CSS until cached pages have expired.
3. For an authorized release, push the reviewed changes to `main`, then check the [Pages build](https://github.com/AtharvDhiman/Mirage/actions) and compare published files with staged hashes. Keep the previous working revision for rollback.
4. Visit the public URL signed out at desktop and phone widths. Follow **Analyse screenshot** from the homepage and refresh `#/lens`. Run the [browser reading checks](VERIFICATION.md#browser-readers) with fresh files. Check the seven recorded examples, manual review, a sign mismatch and an unreadable field. Save a report and open it offline. Visit Compare, open Casebook, refresh each route and return to Lens. Record the actual revision, time and results.
5. Save the final submitted revision, video and access links together. Recheck the [event brief](RULES.md) when submitting.

## Previous releases

[Pages e41d7a2](https://github.com/AtharvDhiman/Mirage/commit/e41d7a28e8b2f7c0659583b414db613d9d9dfd75) went live on 20 December 2026 at 06:26 UTC from [source 2a114a57](https://github.com/AtharvDhiman/Mirage/commit/2a114a57b0c7d7f7e1ec2acde70a9e493e6759e5). All 23 public files matched the staged hashes. Signed-out mobile and desktop checks reviewed the three Lens cards available then and opened the replay.

[Pages e896caf](https://github.com/AtharvDhiman/Mirage/commit/e896cafcc1f2e70005a358a795d20eed5eba353c) finished building on 20 December 2026 at 05:19:13 UTC from [source c78b0dc0](https://github.com/AtharvDhiman/Mirage/commit/c78b0dc0ed3e69cc95b3758fd7416dc8746a6a7b). The 23 file hashes matched the staged build. Emulated mobile at 390 × 844 and desktop at 1366 × 820 reached the four chapters, five dashboard views, Casebook, 200 rank hit targets and three original Lens examples. These checks describe the earlier release.

The [20 December performance update](https://github.com/AtharvDhiman/Mirage/commit/8392988b14fb3f4797d3ba2b6045044c659b9412) went live at 04:09 UTC. It uses [source revision b22bfc1](https://github.com/AtharvDhiman/Mirage/commit/b22bfc1b8e178aa1dee2f80d2de059788725bc81). The [update at 04:16 UTC](https://github.com/AtharvDhiman/Mirage/commit/69f417fe997c31c1268d3fef65dfd11a31902524) adds [separate compositing for rank highlights](https://github.com/AtharvDhiman/Mirage/commit/b56c684a5b36a0d6efbf21426a14aaa0a99949ff). Previous hashed bundles remain available for clients holding a cached copy of the page.

Local source revision `2e1af825` produced the files published on 19 December 2026 as [Pages commit a9a4bef](https://github.com/AtharvDhiman/Mirage/commit/a9a4befca7d961ca951d22d9af4d743c92142240). GitHub Pages serves the root of `main` over HTTPS. The [public source snapshot](https://github.com/AtharvDhiman/Mirage/commit/609197a2cf7a96f7af8d77325be3953603cc2fab) matches the complete local handoff `b27c6e1e`. Earlier commit IDs in the evidence refer to the original local history. Use `codex/source` for source changes and a separate checkout of `main` for site releases.

## Archived integrations outside the Lens workflow

**Elysium.** `npm run probe:elysium` is a separate public read-only check. Review [the report](../evidence/chain-probe.json). The current live command rejects every external write. The [enablement procedure](ENABLE_EL1READ.md) documents exact operator commands, required testnet ABI and market checks, target verification, gas, simulation and per-action approvals. No mainnet transaction, trading order, purchase, bridge, deposit or funded wallet is part of this workflow.

**CoinGecko.** The [provider guide](COINGECKO.md) describes the free Demo configuration, `npm run probe:coingecko` and `npm run relay`. Keep the relay on loopback. It is unnecessary for the synthetic build. A public integration would require separately authorized data rights, security controls, operator disclosures and confirmation that usage cannot incur charges. Never upload environment files or provider histories.
