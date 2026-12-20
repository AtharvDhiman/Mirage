# Mirage verification

**20 December 2026 UTC · Mirage.** Local checks finished at 04:16:04. The [machine report](../evidence/verification.json) records commands, exit codes and elapsed times. The [manifest](../evidence/manifest.json) binds 17 artifacts to source revision `b56c684a`. The [captioned walkthrough](../submission/REHEARSAL.webm) starts at `#/casebook/07`, opens a replay and lasts [176.36 seconds](../evidence/recording.json). All scenarios use synthetic data. The demo runs without a viewer account, payment or live trade. The owner’s GitHub account hosted the static site.

Windows x64, 12 logical cores, Node 22.19.0, npm 11.6.2, TypeScript 5.9.3, Vite 7.3.1, React 19.2.4, viem 2.47.5, Vitest 3.2.6, fast-check 4.5.3, Hardhat 2.26.3, solc 0.8.30, Playwright 1.58.2 and Chromium 145.0.7632.6. The [lockfile](../package-lock.json) pins the tree. npm reported deprecation notices for inflight, glob 8, uuid 8 and ESLint 9.39.2 during install. This was a functional verification, with no security audit or certification.

## Mirage story, Casebook and replay verification

Run `npm run evidence` to regenerate the offline checks, browser captures, examples and slides and validate the saved walkthrough. Use `npm run demo:record` after a build to record a new walkthrough. The table gives UTC start times on 20 December.

| UTC | Command | Exit | Observed result |
| --- | --- | ---: | --- |
| 04:12:15 | `npm run doctor` | 0 | 7 checks |
| 04:12:20 | `npm run typecheck` | 0 | Strict TypeScript |
| 04:12:28 | `npm run lint` | 0 | ESLint |
| 04:12:32 | `npm run test` | 0 | 52 passed |
| 04:12:40 | `npm run test:contracts` | 0 | 20 groups |
| 04:12:51 | `npm run deploy:dry-run` | 0 | Identical log evidence |
| 04:13:02 | `npm run verify:receipt -- --examples` | 0 | Regenerated public examples |
| 04:13:03 | `npm run verify:receipt -- evidence/mirage-flash-100.json` | 0 | Matched synthetic receipt |
| 04:13:05 | `npm run verify:receipt -- evidence/mirage-harbor-100.json` | 0 | Matched synthetic receipt |
| 04:13:06 | `npm run leaderboard -- 1 10` | 0 | Synthetic calibration |
| 04:13:08 | `npm run leaderboard -- 1 60` | 0 | Synthetic calibration |
| 04:13:09 | `npm run benchmark` | 0 | Two scenarios, nine timed runs each |
| 04:13:10 | `npm run build` | 0 | Static site and standalone HTML with procedural 3D scenes |
| 04:13:17 | `npm run test:e2e` | 0 | 39 passed |
| 04:15:59 | `npm run deck` | 0 | 5 slides and share image |

**Story.** [Four browser tests](../tests/story.spec.ts) cover chapter navigation, order book rotation, entry to Compare, phone layout, opt-in audio, the Casebook and graphics context loss. The accessible link text uses the correct singular and plural, and the previous route redirects to Mirage. The story and dashboard agree on the crossover and results at 100 followers. Separate offline Chromium runs exercised WebGL 2 at 1440×900 and an emulated 390×844, plus the Canvas fallback with WebGL disabled. The local 32-second preview uses scripted scrolling and a stepped browser clock. We checked playback and seeking at seven points in the video.

**Casebook.** [Browser tests](../tests/casebook.spec.ts) cover all three starting scenarios, a round trip through the lab, lens movement, queued turns, mouse wheel, phone drag, tablet swipe, keyboard control, reduced motion and an axe check. The offline viewer opens a replay with networking disabled. The diagrams and scenes are drawn locally. A 1280×720 check covers the axis labels and the figures inside the rings after entering from Compare. Moving labels onto the page layer fixed a Chromium rendering issue on tilted SVG charts.

**Motion between pages.** [Four browser tests](../tests/motion.spec.ts) check the five views, animated frames, pause and resume, navigation without replacing the canvas, rapid changes, browser history, mobile layout, reduced motion and Canvas fallback after simulated context loss. The earlier 26-second local preview uses a stepped clock to sample the built UI at 25 frames per second. Its playback and seeking were checked in Chromium. The sampling rate is independent of real-time rendering speed. The captioned rehearsal and motion preview were captured on revision `4cee41e`, before the mouse wheel controller was separated from the intro. The manifest and final browser suite cover the updated build.

**Depth and scrolling.** [Three browser tests](../tests/depth.spec.ts) check native wheel handling, the projected chart, the two dials, keyboard selection, the first 100 orders and reduced-motion checkpoints on a small touch screen. The queue test measures the painted canvas at one and 100 orders and checks the 20 and 80 fills against the crossing scenario. The preview leaves the selected count at nine until the viewer applies the 12-follower checkpoint. Additional checks covered lab input changes, receipt totals, history filters, hover, pause and layouts between 320 and 1440 pixels wide.

**Integrated models.** [Five browser tests](../tests/explore.spec.ts) check natural scroll in both directions, drag, keyboard control, the shared URL, edited caps, invalid inputs, imported signals, filtered scenarios and reduced motion. A 320×568 touch check keeps the canvas above the scrolling content. The [queue tests](../tests/depth.spec.ts) cover the two 100-place boards alongside the graph and cards. The controls keep the selected comparison unchanged until the viewer applies a preview count.

**Public site.** [Mirage](https://atharvdhiman.github.io/Mirage/) opened in fresh signed-out Chromium profiles at 1366×820 and an emulated 390×844. Both profiles reached all four animated landing chapters in WebGL 2 and opened Compare. All five dashboard routes showed the relevant scene immediately, reached their final step and returned to the initial state with reverse scrolling. Hard reload preserved the route. Casebook advanced to Case 08 and opened its replay. With animation enabled, each of the 200 rank buttons was the hit target at its center on both layouts. Both grids opened rank 9 by click or tap and rank 10 by keyboard. All 20 current public file hashes matched the build. The previous 26-second local preview uses a stepped browser clock and passed playback and twelve seek checks. A separate desktop check covered the crossover, Case 09, ranks 9 and 21, a shared URL opened in a second context and a receipt download. The original matched on import and a copy with changed quantity was rejected.

**Interaction.** Two [scene tests](../tests/journey.spec.ts) sample actual browser pixels during playback and while paused. They cover Enter and Space, reduced motion, the switch between 11 and 12, and the response to 100 and 10,000 followers. The offline test also samples the animation before checking receipt export. Simulated touch paused the scene before the rank inspection.

**Color and contrast.** The story, Casebook, replay and slides use Exo 2 on graphite with silver lettering. Flash uses champagne and Harbor uses ice blue. Checked keyboard navigation and contrast on Compare, Run lab, Evidence, History and Method. Extra layout checks covered 16 viewport sizes.

**Motion measurements on 20 December.** On the same Windows PC with AMD Radeon graphics, Chromium ran the previous and updated (`b56c684a`) standalone builds three times each, alternating which went first. At 1440 × 900, Compare showed 100 followers per strategy. A scripted 2.1-second scroll moved down 730 pixels and back. A separate mouse wheel input requested 320 pixels. The last sample followed navigation to Run lab for 735 ms.

| Median of three runs | Previous | Updated |
| --- | ---: | ---: |
| Compare animation frames per second | 20 | 58 |
| Frame intervals over 50 ms during the scroll | 20 | 0 |
| Time to reach 315 of 320 requested pixels | 488 ms | 47 ms |
| Longest frame interval while switching from Compare to Run lab | 59 ms | 18 ms |

The test sampled browser animation callbacks. The wheel measurement includes input dispatch and the earlier build’s intentional easing. The results describe this machine and scenario. They do not measure network latency or physical phone performance.

**Earlier motion checks.** In a separate local Chromium run on an earlier release, rendering stayed near the 30 fps scheduling limit across samples with 1, 100 and 10,000 followers. This measures canvas draws over short samples on this machine. Other displays and devices may differ. Manually triggered checks verified the pause setting across navigation, runtime changes to reduced motion and the dashboard fallback with the canvas context disabled. Additional width checks included 32 sizes between 320 and 1920 pixels.

**Previous baseline.** The original local handoff remains in Git at `6d34025` and the first 3D release at `1d0980d`. Its clean install and build comparison used revision `33edcce` at 08:21 UTC. The earlier external checks below were retained. This UI change made no network calls to the sponsor or testnet.

## Separate external gates from 19 December

| UTC | Command or check | Exit | Meaning |
| --- | --- | ---: | --- |
| 08:07:15 | `npm run probe:elysium` | 2 | [Healthy chain 99801](../evidence/chain-probe.json), blocks 37044246 through 37044250. No supported spot ABI and units established. Quickstart redirected, explorer and faucet returned 429. Native call, gas access and deployment unverified. |
| 08:07:21 | `node --import tsx contracts/check.ts evidence/chain-local.json --testnet` | 1 | Correctly refused to treat local events as a testnet record. |
| 08:22:52–57 | `npm run deploy:live -- --chain 99901` and `npm run deploy:live` | 2 each | Expected guard refusals for wrong network and absent approval. No signer or broadcast. |
| 08:22:57 | `npm run probe:coingecko` | 2 | Missing approved Demo key. No provider call, authentic market observation or sponsor verification. |
| 16:45 | [GitHub Pages](https://github.com/AtharvDhiman/Mirage/commit/a9a4befca7d961ca951d22d9af4d743c92142240) | 0 | HTTPS site accessible without an account. Browser and asset checks passed. |
| Pending | External wallet and contest accounts | — | Signing, authentic chain verification and contest registration remain untested. |

## What was reviewed

**Correctness.** Compared every golden boundary, independent reference replay, seeded properties, stale or truncated depth and held basis. The reversal occurs at 12. The local preview changes from 8 to 20 accepted on the same book. Gas was 182,354 at entry and 192,362 at exit. See [contract measurements](CHAIN.md). Median 10,000-rank builds measured 3.081 ms on crossing and 9.099 ms on the fully matched fixture. Scanning all 10,000 cached prefixes took 0.383 and 0.074 ms respectively. These are Node wall times on the local development machine. They exclude layout and device-specific rendering.

**Product.** Fresh browser contexts exercised 1 → 11 → 12 → 100, ranks 9 and 21, fees, both shock histories, export, reload, tamper, offline and incomplete results, invalid links, wrong chain, unavailable relay, thin exits and 10,000 followers. The file-only test disables networking and checks for HTTP attempts. Tested 1440×900, 1280×720, 768×1024, 390×844 and 360×800. Reviewed [desktop](../submission/ASSETS/desktop.png), [comparison](../submission/ASSETS/comparison.png), [phone](../submission/ASSETS/mobile-100.png), [inspector](../submission/ASSETS/rank-9.png) and [stress](../submission/ASSETS/stress.png). Keyboard focus, simulated touch and reduced motion were exercised. Automated axe checks covered WCAG 2.0/2.1 A and AA tags on the five views. No physical device, manual screen-reader or other browser certification is implied.

**Demo.** Initial issues included a font path, conflicting Playwright core versions, a broad selector, lost focus after Escape and an extra file input visible under authored CSS. Corrected the causes, kept the behavior assertions, repeated tests and re-recorded. Reopened the final WebM in Chromium. Checked playback progression, length and seeking to the Casebook, comparison, rank 9, contract preview, stress verdict, receipt import and close. The supplied narration is separate. The video visibly identifies rehearsal data. Replacing missing shots requires new real evidence and a new recording.

File digests include the recorded revision so an otherwise identical receipt from a later build can have a different digest. Check the original file with the CLI.
