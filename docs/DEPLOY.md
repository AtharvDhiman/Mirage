# Run, rehearse and publish Mirage

**[Open the public site](https://atharvdhiman.github.io/Mirage/).** The [source branch](https://github.com/AtharvDhiman/Mirage/tree/codex/source) includes the application, contracts, tests and rehearsal materials. The [Pages branch](https://github.com/AtharvDhiman/Mirage/tree/main) serves the compiled demo. The viewer works without a wallet, registration, API key or payment. The contracts have only been rehearsed locally.

After installing dependencies, run `npm run build` and double-click `dist/Mirage.html`. This standalone viewer includes the replay model, synthetic examples, local evidence, fonts and notices. The browser draws the 3D scenes, casebook plates and dashboard animation from code. Development and builds require no separate media downloads or caches. The build excludes the previous artwork and video.

Mirage opens at `/` or `#/mirage`. Older `#/northline` links redirect to `#/mirage`. Choose **Start replay** or **Open app** to compare one follower. Scroll through the chapters and click the changing group totals to compare the displayed crowd size. **Menu → Casebook** opens `#/casebook/07`. Choose **Open replay** to load the selected case's starting crowd in Compare.

In file mode, the share action exposes just a hash suffix that works on a second copy. Use `npm run demo` for an HTTP link or access to the optional loopback relay.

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

## Refresh and freeze evidence

- Use `npm run evidence` for the local evidence workflow and `npm run demo:record` for the browser rehearsal. Verify the actual results in [Verification](VERIFICATION.md) and [Readiness](../submission/READINESS.md). A rehearsal does not demonstrate either external integration.
- Use `npm run handoff` to prepare a clean source archive. Review its file listing before any transfer. Keep credentials, registration information, private imports, dependency folders, caches, local logs and unauthorized third-party content out of all releases. Keep required license notices.
- Record the actual revision with `git rev-parse HEAD`. Keep the baseline and later build-window diff. Hash the final archive with `Get-FileHash -Algorithm SHA256 -LiteralPath <archive>` in PowerShell or `shasum -a 256 <archive>` on POSIX, replacing the placeholder with the real path. Save the exact release and hashes separately. Avoid regenerating the submitted files during the access-repair interval.

## GitHub Pages release

[Pages e41d7a2](https://github.com/AtharvDhiman/Mirage/commit/e41d7a28e8b2f7c0659583b414db613d9d9dfd75) went live on 20 December 2026 at 06:26 UTC from [source 2a114a57](https://github.com/AtharvDhiman/Mirage/commit/2a114a57b0c7d7f7e1ec2acde70a9e493e6759e5). All 23 public files matched the staged hashes. The [Pulse walkthrough](https://atharvdhiman.github.io/Mirage/?learn=1#/pulse) passed at widths of 320, 390 and 1155 CSS pixels. Signed-out mobile and desktop sessions completed Practice, checked all three Lens cards and opened the corresponding replay with no browser errors. Only a local setup can verify live sensor input.

[Pages e896caf](https://github.com/AtharvDhiman/Mirage/commit/e896cafcc1f2e70005a358a795d20eed5eba353c) finished building on 20 December 2026 at 05:19:13 UTC. Its app code is [c78b0dc0](https://github.com/AtharvDhiman/Mirage/commit/c78b0dc0ed3e69cc95b3758fd7416dc8746a6a7b). [Pulse](https://atharvdhiman.github.io/Mirage/#/pulse) offers Practice and instructions for a local live game. [Lens](https://atharvdhiman.github.io/Mirage/#/lens) serves three recorded model outputs. Their three PNGs are separate assets fetched as needed. The standalone build embeds the same cards for offline use.

A signed-out check on the public site matched all 23 current file hashes with the staged build. Both mobile emulation at 390 × 844 and desktop at 1366 × 820 reached all four chapters, opened the five scrollable dashboards, returned from Casebook to the replay and checked all 200 rank hit targets. Both layouts completed a practice round, switched to Lens, reviewed the three example images and opened the twelve-follower replay. No external service or webcam was needed.

The [20 December performance update](https://github.com/AtharvDhiman/Mirage/commit/8392988b14fb3f4797d3ba2b6045044c659b9412) went live at 04:09 UTC. It uses [source revision b22bfc1](https://github.com/AtharvDhiman/Mirage/commit/b22bfc1b8e178aa1dee2f80d2de059788725bc81). The [update at 04:16 UTC](https://github.com/AtharvDhiman/Mirage/commit/69f417fe997c31c1268d3fef65dfd11a31902524) adds [separate compositing for rank highlights](https://github.com/AtharvDhiman/Mirage/commit/b56c684a5b36a0d6efbf21426a14aaa0a99949ff). Previous hashed bundles remain available for clients holding a cached copy of the page.

Local source revision `2e1af825` produced the files published on 19 December 2026 as [Pages commit a9a4bef](https://github.com/AtharvDhiman/Mirage/commit/a9a4befca7d961ca951d22d9af4d743c92142240). GitHub Pages serves the root of `main` over HTTPS. The [public source snapshot](https://github.com/AtharvDhiman/Mirage/commit/609197a2cf7a96f7af8d77325be3953603cc2fab) matches the complete local handoff `b27c6e1e`. Earlier commit IDs in the evidence refer to the original local history. Use `codex/source` for source changes and a separate checkout of `main` for site releases.

1. From a reviewed checkout run `npm run check`. Inspect `dist/index.html`, bundled JS, local assets and licenses. Retain the hypothetical-data labels and privacy notice. No sponsor key or signing code belongs in the bundle. Vite uses relative asset paths and hash routes, so a subdirectory host does not need a route rewrite.
2. Stage only `index.html`, `assets/`, `mirage.svg`, `Inter-LICENSE.txt`, `Manrope-LICENSE.txt`, `NOTICES.md` and an empty `.nojekyll` in a separate checkout of the public repository. Check that the JS and CSS filenames match the page and keep the previous release’s hashed CSS and JavaScript until cached pages have expired.
3. When an update is authorized, push the reviewed release commit to the public repository and check the [Pages build](https://github.com/AtharvDhiman/Mirage/actions). Retain the previous working commit for rollback. [GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages) supports public repositories on GitHub Free.
4. Open the real HTTPS URL in a new signed-out browser profile. Check the four chapters at `#/mirage`, click the readout at 12 and confirm Compare shows the same two group totals. Visit `#/casebook/09` and verify **Open replay** loads 20 followers with five positions still open. Return to `#/compare` for the ranking reversal example. Hard-reload Compare, move from 1 to 11 to 12 to 100, inspect Flash ranks 9 and 21, export and re-import a receipt, reject a tampered copy, open the share link in a second fresh context and reload Evidence. Repeat on a phone. Verify no authentication, mixed content, missing fonts or unexpected external market requests. Check the repository, video, deployment and transaction permissions separately. Record URL, UTC time, revision and outcome only after successful checks.
5. If a release breaks, restore access to the same pinned files. During contest lock follow the [access rules](RULES.md). Keep development after that deadline separate.

## External gates

**Elysium.** `npm run probe:elysium` is a separate public read-only check. Review [the report](../evidence/chain-probe.json). The current live command rejects every external write. The [enablement procedure](ENABLE_EL1READ.md) documents exact operator commands, required testnet ABI and market checks, target verification, gas, simulation and per-action approvals. No mainnet transaction, trading order, purchase, bridge, deposit or funded wallet is part of this workflow.

**CoinGecko.** The [provider guide](COINGECKO.md) describes the free Demo configuration, `npm run probe:coingecko` and `npm run relay`. Keep the relay on loopback. It is unnecessary for the synthetic build. A public integration would require separately authorized data rights, security controls, operator disclosures and confirmation that usage cannot incur charges. Never upload environment files or provider histories.
