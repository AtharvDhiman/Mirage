# Mirage readiness

Last local evidence refresh 20 December 2026 at 04:16 UTC. **Local rehearsal ready. Competition submission incomplete.** All work in this repository predates the stated build window. No funds were spent.

| Check | Local | Native chain | Sponsor | Public URL | Video | Human registration |
| --- | --- | --- | --- | --- | --- | --- |
| State | Passed | Blocked | Synthetic and mock tests passed | [Live demo](https://atharvdhiman.github.io/Mirage/) | Rehearsal only | Unconfirmed |
| Last check in UTC | 20 Dec 04:16 | 19 Dec 08:07 | 20 Dec 04:13 synthetic, 19 Dec 08:22 key check | 20 Dec 04:17 | 19 Dec 13:10 | Rules read 19 Dec |
| Evidence | [52 tests, 20 EVM groups, 39 browser tests](../docs/VERIFICATION.md) | [Advancing blocks, no confirmed EL1Read interface](../evidence/chain-probe.json) | [Method and fallback](../docs/COINGECKO.md) | [Deployment](../docs/DEPLOY.md) | [176.36 seconds](REHEARSAL.webm) and [hash](../evidence/recording.json) | [Rules and owner checklist](../docs/RULES.md) |
| Next requirement | Keep this baseline and tag later changes accurately | [Confirm the spot adapter](../docs/ENABLE_EL1READ.md), approve each testnet action, register, capture both phases and verify independently | Obtain approved free access and show an authentic input changing the badge. Check pool support and distribution rights | Recheck the public URL after each release | [Replace missing live shots](DEMO.md), show a real URL and check duration again | Each entrant registers. Complete team lead form, confirm eligibility, roles and rights |

## Owner handoff

- [Start on Windows](../START-HERE-HI.md) or [open the built copy on this machine](../dist/Mirage.html). The source archive excludes build products under dist. Regenerate them with `npm ci` and `npm run build`.
- Preserve the actual Git history. The final baseline is the handoff revision printed by `npm run handoff -- --versioned`. This local archive command checks a fixed list of committed files, rejects unexpected sensitive material, validates the video hash and reads the ZIP back. Review before authorizing a transfer. The archive contains no Git metadata, dependencies, private environment files or unlocked provider data.
- Complete the [draft](TAIKAI.md) only after recording substantial new build-window work. One project targets the Elysium main track and the CoinGecko bounty. No claims of acceptance or eligibility.
- Save a separate copy of the eventual submitted revision, video, receipt hashes and link permissions. Do not modify it during the access-repair window. Only restore access to that same submission.
