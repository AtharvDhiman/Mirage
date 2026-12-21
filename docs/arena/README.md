# Mirage Arena

[Play](https://atharvdhiman.github.io/Mirage/arena/) · [Two live results](https://atharvdhiman.github.io/Mirage/arena/#/arena/proof) · [Judge guide](../../submission/magicblock/README.md) · [Verification matrix](../../submission/magicblock/VERIFICATION.md) · [Progress](PROGRESS.md)

Two wallets can copy the same signal a second apart and finish on opposite sides of zero. The game makes one constraint visible. There is only one cheap unit left.

## Start here

Try **Copy Flash** in [Practice](https://atharvdhiman.github.io/Mirage/arena/#/arena/practice). The scripted rival just took the last $100 unit. Check the alternate Harbor outcome, then rematch to take the earlier slot. Replay needs no network once the practice interface has loaded. The two public [Devnet rooms](NETWORK.md) let visitors check the same question against signed orders. To play competitively, each player needs a separate Devnet account with faucet SOL and a compatible Wallet Standard signer. No deposit, real trade, wager, API key, analytics or paid server is involved. All dollar amounts are fictional.

### Local preview

Use the [source branch](https://github.com/AtharvDhiman/Mirage/tree/magicblock-arena) or extract the source archive into a new directory. Tested on Windows with Node 22.19.0, npm 11.6.2, Chromium and Ubuntu in WSL2. Use `npm` on Linux. Run from the directory containing `package-lock.json`.

```powershell
npm.cmd ci --ignore-scripts --no-audit --no-fund
npm.cmd run arena:doctor
npm.cmd run arena:build
npm.cmd run arena:preview
```

Open [the local homepage](http://127.0.0.1:4209/) and choose **Play Arena** to preview the published layout. Both `npm run build` and `npm run arena:build` produce the story in `dist/index.html` and the isolated game in `dist/arena/`. Old `/#/arena/…` links carry their entire room or replay hash to the game. The standalone `Mirage.html` keeps the story and offline tools without online game links.

Use [the local table preview](http://127.0.0.1:4209/arena.html#/arena) for signed local rehearsal. For hot reload use `npm.cmd run arena:dev` on port 4208. On Pages, [Mirage home](https://atharvdhiman.github.io/Mirage/) and [Arena](https://atharvdhiman.github.io/Mirage/arena/) have separate entry points. Select **Menu → Mirage home** in Arena to return to the story.

No Arena environment variables are required. Leave [.env.example](../../.env.example) unchanged. Its optional settings belong to the earlier CoinGecko tools. The [client constants](../../packages/arena-client/codec.ts) and [network table](NETWORK.md) pin the cluster, programs and validator. Invitations carry a room address. They cannot select a provider or set a score.

## One room, one queue

```text
Wallet A + wallet B   ── sign ──► Solana Devnet
                                  Room PDA (id, host, capacity, mode, clock)
                                        │ delegation record
                                        ▼
                                  MagicBlock Asia ER
 Optional room session ── copy ──► seats, sequence, consumed levels
  VRF or SOL/USD feed ── mode ──► accepted orders and exit snapshots
                                        │ settle, commit, undelegate
                                        ▼
 Signed-out verifier ── read ───► finalized Room PDA ── winner claim ──► Core asset PDA
                                  winner, ranks, net, asset pointer       current owner

 Two private card PDAs ──► permissioned ER ── reveal or expire ──► public pair
```

- **Practice and local tables** use [shared rules](../../packages/arena/index.ts) and the earlier independent [engine](../../packages/engine/index.ts). Local multiplayer is a loopback-only rehearsal. Separate browser profiles hold non-exportable signing keys in IndexedDB. The [local server](../../tools/arena/server.ts) checks commands, serializes writes and stores signed logs in `.tmp/arena-local`. The server controls local ordering and time. There are no ranked scores or awards here.
- **Competitive play** uses the [Anchor program](PROGRAM.md), its generated IDL and the [signed client](NETWORK.md). A 1,467-byte account holds up to eight seats. The program locks rules at creation and requires all seats ready. Start, close and recovery require a caller. The decision window is 60 seconds, excluding the end instant. Program time governs deadlines. Accepted sequence breaks same-second races. Each copy spends virtual cents from $10,000 in paper equity. No wallet balance is used to buy a unit.
- **Classic** advances the fixed crowd schedule before each action and at close. The ninth-follower challenge has seven prior Flash buys and no subsequent scripted arrivals. One-unit orders use the next executable rank for their own strategy, a $101 cap and zero fees. Each closed unit exits once against the frozen sale snapshot. Simulated and wallet totals have separate denominators. The highest positive closed wallet result wins after two wallets act. Ties use earlier sequence, then address. A hypothetical replaces that player's own choice at the same cutoff. Later choices stay fixed. A hypothetical never changes settlement.
- **Other rulesets** include signed manual exits priced against bounded SOL/USD changes, and one VRF selection among four books. Timed sales consume remaining depth in exit order. Stale samples fail closed. Unresolved positions block awards. No manual-exit counterfactual is inferred. The [lab guide](LAB.md) covers the two-card private extension, separate sealed practice, trained tree and dated ECB challenges. The private signer is CLI-only because an extension may send picks to a simulation service. The public browser verifier reads both released cards. Public replay cannot reconstruct earlier access restrictions.
- **Ownership** starts with a finalized result. Only its winner can claim the deterministic Metaplex Core asset. A retained room pointer prevents duplicates. A transfer changes the current owner. The in-app renderer validates the embedded artwork. Wallets that cannot display nested SVG data URIs may omit the thumbnail. Inventory, earnings and awards have no monetary value.
- **Profiles and standings** derive from finalized program accounts. Each mode has its own all-time and UTC calendar-month tables. Paging, address lookup and replay require no login. Wallet count does not establish distinct players. Practice, private rooms and model decisions stay out of rankings.

## Reproduce and verify

Install Chromium once with `node node_modules/playwright/cli.js install chromium` if needed. Keep ports 4193 and 4209 free during browser tests. Node dependencies stay on the host. WSL uses a separate Cargo cache. The [program guide](PROGRAM.md) lists compiler pins, first-run downloads and measured resource bounds.

| Operation | Command or location |
| --- | --- |
| Type checking, lint, all JS tests, both builds and browser suites | `npm run arena:check` |
| Focused rules and browser checks | `npm run arena:test -- --maxWorkers=1` then `npm run arena:e2e` after build |
| Rust, generated IDL, independent vectors, MagicSVM | `npm run arena:test:program` |
| Private program and IDL | `wsl -d Ubuntu -- bash solana/private/check.sh` |
| Local receipt up to 100 kB | `npm run arena:verify -- path/to/local.json` or **Verify a receipt** |
| Read-only network check | `npm run arena:smoke:devnet` |
| Full account and transaction check | `npm run arena:verify:chain -- --recheck=2fKBZiJQXAA4XxveVL67hAi87fqoQhjNNMWBSpx1QzwL` |
| Devnet receipt up to 128 KiB | `npm run arena:verify:chain -- path/to/round.receipt.json` or **Join or watch** |
| Private results and timeout | `node --import tsx tools/arena/lab/hidden.ts` and repeat with `--expire` |
| Byte and ownership checks | `node tools/arena/chain/verify.mjs` then `node tools/arena/chain/awards.mjs` |
| Signed-out site with file integrity, replays and standings | `node tools/arena/site.mjs --live` against the matching published build |
| Curated archives from a clean Git checkout | `npm run arena:build` then `npm run arena:package` |

The [local schema](../../packages/arena/receipt.ts) rebuilds all rows. The [Devnet verifier](../../packages/arena-client/receipt.ts) decodes the actual account bytes, recomputes economics and separately checks the trusted network, account equality, recorded transactions, VRF when applicable and current award ownership. A local match alone proves arithmetic. Missing history returns unavailable. A delegated account is pending. An edited result or changed post-claim account mismatches. Download a fresh receipt after claiming. Earlier unversioned captures remain intact. See [new independent observations](../../evidence/arena/rechecks/) for the verifier revisions and deployed byte hashes.

### Recovery and deployment

Use **Refresh** to reconcile pending results. Reconnect the same wallet after reload. A session authorizes only one room's copy, lives in memory and expires in five minutes. Reload discards the key. Removing a binding does not reclaim external session-account rent. The client coalesces duplicate events, polls after missed updates and retries short-lived read limits. If the public RPC returns 429, pause concurrent tabs, let the limit reset and rerun the read. Check the live room before attempting another signature. Another signer may advance or settle an abandoned delegated room. An undelegated account must be delegated first. An expired lobby can be cancelled. An already settled room can be finalized and claimed without replaying a match.

Signing and deployment are deliberately outside normal checks. The [operator notes](NETWORK.md) cover isolated disposable accounts and Devnet-only CLI runs. The opt-in browser test uses a local preview on 4210 and `npm run arena:smoke:browser -- --execute`. It checks each requested instruction against the generated IDL in Node, accepts two allowlisted disposable keys only and never injects them into a page. The test adapter lives outside the public build. This is separate from manual extension testing. Program deployment instructions and verification are in [PROGRAM.md](PROGRAM.md). No signing identity is distributed.

`dist-arena/public/` is the isolated static root. Only this directory belongs at `/Mirage/arena/`. In an authorized, independent, clean Pages checkout on `main`, use `node tools/arena/stage.mjs PATH_TO_CHECKOUT` from the source checkout. Inspect the staged diff in that checkout and verify every path begins with `arena/` before committing and pushing normally. Hashed files from earlier releases are retained for visitors with cached HTML. To roll back, inspect the scoped release commit and use `git revert RELEASE_COMMIT` in the Pages checkout, verify the path scope again and push normally. Do not reset the branch, overwrite the parent directory, or change the default branch. Verify [home](https://atharvdhiman.github.io/Mirage/) and [Lens](https://atharvdhiman.github.io/Mirage/#/lens) separately. A site rollback leaves public Devnet accounts intact.

### Provenance

Based on [Mirage at 18195b21](https://github.com/AtharvDhiman/Mirage/tree/18195b2170c0acf40d3040209a577ce510d7ec02). Story, Lens, Compare, Casebook, the finite book engine, Flash and Harbor, previous contracts and existing evidence predate this entry. The Blitz work added the game, two Solana programs, delegation, signed state changes, claims, private reveal, additional rulesets, model, history, standings, replay and independent verification. [Review the changes](https://github.com/AtharvDhiman/Mirage/compare/18195b2170c0acf40d3040209a577ce510d7ec02...magicblock-arena).

See the [official reference examples](https://github.com/magicblock-labs/magicblock-examples/tree/788f335995f744d69cb31c773ce261b9649957a4), [MagicBlock documentation](https://docs.magicblock.gg/llms.txt), [Solana](https://solana.com/docs), [Anchor](https://www.anchor-lang.com/docs), [Metaplex](https://www.metaplex.com/docs/smart-contracts/core), [project notices](../NOTICES.md) and [published dependency notices](https://atharvdhiman.github.io/Mirage/arena/ARENA-NOTICES.txt). The training data and historical rate sources are documented with the [lab](LAB.md).
