---
title: Mirage Pulse — Can you catch the flip?
published: false
tags: devchallenge, presagechallenge
---

*This is a submission for the [Presage SmartSpectra SDK Challenge: Round Two](https://dev.to/challenges/presage-2026-12-09)*

<!-- DRAFT ONLY. The live camera run and video have not been rehearsed or verified.
Before publishing, complete the demo below and remove the draft note and placeholders.
Personally confirm eligibility under https://dev.to/page/official-hackathon-rules, age 18+, solo authorship, one entry, new work for Round Two and no reused November entry. Confirm rights and credits for prior work, approve the article in your own voice and verify all links while signed out.
Review the consent copy and provider terms before using a real camera. Only publish a screen recording with consent to disclose what it shows, including any visible pulse estimate. Never show a key, account details, faces or bystanders. -->

## What I Built

Flash has $2.50. Harbor has $2.20. One more person joins each queue. Now Flash has $2.00, Harbor has $2.40, and your window to tap has already opened.

**Mirage Pulse** is a one-tap timing game. You get 20 arrivals and one chance to catch the first moment the blue line takes the lead. In live mode, your pulse sets the pace.

The two lines track the total simulated gains of two groups following fictional strategies. Flash gets the cheapest offers first. Every follower who arrives after those offers run out eats into the group's gains. Harbor earns a smaller, steady amount. How many cheap offers are left? That's the part I hide.

## Demo

**Draft blocker — live camera run and recording pending.** [Replace this paragraph with a public video link after verifying a real SmartSpectra round. Show consent, camera start, the live BPM label, paced arrivals, one call and camera shutdown. Record only information you agree to publish. The existing simulator rehearsal predates Pulse.]

[Try the three-step walkthrough](https://atharvdhiman.github.io/Mirage/?learn=1#/pulse) or [play a Practice round in your browser](https://atharvdhiman.github.io/Mirage/#/pulse). Choose 60 ticks per minute for one arrival per second. Tap **Call the flip** when Harbor first moves above Flash. Ties don't count. Practice uses a simulated clock and needs no account or camera.

## Code

[Source on GitHub](https://github.com/AtharvDhiman/Mirage/tree/codex/source) · [Windows setup, consent and tests](https://github.com/AtharvDhiman/Mirage/blob/codex/source/docs/PULSE.md)

Live play uses a local Windows x64 computer, Node.js 24, a webcam and your own Presage developer key with sufficient free credits. The setup guide includes a camera-free test suite and a native SDK load check. GitHub Pages runs Practice only.

I built Pulse for this round on top of the earlier [Mirage simulator](https://github.com/AtharvDhiman/Mirage/tree/codex/source/packages/engine). I reused its simulated order books, replay logic and visual language. The game, timing rules, Pulse arena, consent flow and local SmartSpectra integration are new. The [project notices](https://github.com/AtharvDhiman/Mirage/blob/codex/source/docs/NOTICES.md) credit the application's dependencies.

## How It Responds to Human Signals

After consent, a [local Node server](https://github.com/AtharvDhiman/Mirage/blob/codex/source/tools/presage/server.mjs) starts one camera process. The [adapter](https://github.com/AtharvDhiman/Mirage/blob/codex/source/tools/presage/capture.mjs) uses Presage's SmartSpectra Node SDK 3.5.0, requests only `PULSE_RATE` and decodes the latest pulse estimate. A reading must be fresh, stable and at least 70 out of 100 in confidence to reach the game.

The [clock](https://github.com/AtharvDhiman/Mirage/blob/codex/source/apps/web/src/pulse/game.ts) accumulates a fraction of an arrival each frame. At 75 BPM, an arrival takes about 800 milliseconds. At 90 BPM, it takes about 667. A new estimate changes the pace during play. Ticks follow the estimated rate and can fall between actual heartbeats. The clock stays between 36 and 150 ticks per minute.

If the game goes three seconds without a usable estimate, it pauses. A fresh reading picks up where you left off. There's no simulated fallback in a live round.

## Prize Categories

**Best Game or Interactive Experience.** You can see Flash begin to lose ground before Harbor catches it. Tap at the first hint of a decline and you're early. Wait for a comfortable lead and you're late. The number of cheap offers changes from round to round, and the live pace changes how long you have to react. Your score depends entirely on the arrival you pick. There's no reward for trying to change your pulse.

## Consent and Data Handling

Live play is for adults aged 18+ playing alone. Before each round, the player reviews the camera and data notice, consents and selects **Start camera**. They can stop at any time. Calling the flip, finishing the round, hiding the tab, leaving the page or disconnecting ends capture. The server imposes a 90-second maximum including warm-up.

Video stays on the computer. The game uses no microphone. A loopback WebSocket carries the pulse estimate and confidence to the browser. Mirage keeps readings in memory, saves no video or reading history and clears the displayed rate when play pauses or ends. The score lasts until the player leaves the page or refreshes. A key placed in the ignored local settings file remains there until its owner removes it.

I disabled [SDK telemetry](https://presagetech.com/docs/smartspectra-sdk/telemetry-and-privacy) before starting the camera. Authentication, model delivery and provider usage processing still apply. **Presage says automatic AI Insights cannot be disabled.** Its [SDK privacy policy](https://presagetech.com/legal/privacy-policy#b) says the SDK sends derived measurements and session metadata to Presage, which shares measurements with Anthropic for Insights. Mirage sends no prompts, uses no optional AI service during play and does not use Insights for scoring.

Presage retains Insights requests and responses while the developer account is active and deletes them within 60 days after account closure. Usage and log records can last up to 365 days, backups up to 90 days and security or audit records up to seven years. For access or deletion requests, contact [Presage support](mailto:support@presagetech.com). [The full notice](https://github.com/AtharvDhiman/Mirage/blob/codex/source/docs/PULSE.md#camera-notice) covers provider handling. Anyone who prefers to avoid this processing can play Practice.

This is an entertainment game with fictional orders. It makes no health assessment and has no diagnostic or treatment use.

## Agent Session

I used OpenAI Codex to help implement Mirage Pulse, review the SDK documentation, build tests and draft this post. No agent transcript is attached.
