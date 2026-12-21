# Mirage Arena on Solana Devnet

The [Arena program](https://explorer.solana.com/address/6knQKvwJRaijHe7P8PTa9pwSVyzVphtgk7Gmzx1KFEPa?cluster=devnet) received a [Devnet upgrade](https://explorer.solana.com/tx/3Xk8hgYTjCeGtYt6ABh29eNDYZHgEyQJrkm5VTtSYJWvMBdroeUCCTmQWMy7CGZem7SKxeNyCmU52Bzh1BgndwPi?cluster=devnet) at finalized slot 535509595 on 21 December 2026 at 12:56:31 UTC. The upgrade added `prepare_seat` so a player can approve a room-specific session before MagicBlock takes control of the room. The program address, room layout and scoring rules stayed the same.

The [initial deployment](https://explorer.solana.com/tx/5taXY4eGDDkpm3phhDp8v8nDYuBAbAB3qzuTtKPBY2wEWwaPLTqUhm8ieKZpUJAXnxXFkkxNuhksKr5LVPQzCd4e?cluster=devnet) finalized at slot 535428881 at 07:34:23 UTC that day. Both transactions used the dedicated disposable Devnet deployer. All rent and fees use valueless Devnet units. Gameplay amounts use fictional cents.

## Recheck without a wallet

Run from the repository root after installing the pinned JavaScript packages.

```sh
node tools/arena/chain/verify.mjs
node tools/arena/chain/awards.mjs
```

The [deployment verifier](../../tools/arena/chain/verify.mjs) checks the Devnet genesis hash, upgradeable loader owner, executable flag, derived program data account, authority and ELF digest. It checks the version 1 upgrade transaction against the pinned slot, signer, loader instruction, account positions and success log. A missing RPC history record fails verification. See the [saved upgrade result](../../evidence/arena/program-devnet.json).

The [award verifier](../../tools/arena/chain/awards.mjs) independently reads four finalized accounts in one RPC snapshot. It checks the two canonical room addresses against their seeds, bound prize PDAs, rank order and realized results, Metaplex Core ownership, and embedded room and result metadata. The [saved claims](../../evidence/arena/program-awards.json) contain two different wallet owners. Ownership can change after a transfer. A wallet-controlled asset alone does not prove the contents of a historical room. The [network verifier](NETWORK.md) covers action history and replay.

| Ninth follower | Finalized room | Winner’s Core asset |
| --- | --- | --- |
| Original order | [2fKB…QzwL](https://explorer.solana.com/address/2fKBZiJQXAA4XxveVL67hAi87fqoQhjNNMWBSpx1QzwL?cluster=devnet) | [9SnE…Hw5r](https://explorer.solana.com/address/9SnEzEGPkhGXBfB1mvWKCegVXNfZeSQG7h8yx9ZVHw5r?cluster=devnet) |
| Reversed order | [FGcJ…dXJe](https://explorer.solana.com/address/FGcJijgNCuWxFaRXn2TZqCE6sPZxN583dtgxmJcJdXJe?cluster=devnet) | [74zs…E3Kw](https://explorer.solana.com/address/74zsCj8MYDuMdkkyLYPB2MCeZZw9AaUwDpDq47NmE3Kw?cluster=devnet) |

## What changes ownership

```text
Solana Devnet               MagicBlock Asia ER                    Solana Devnet
create room PDA
  -> optional prepare_seat
  -> delegate           -> join / ready / start
                           copy order / optional manual exit
                           settle / finalize                  -> returned room PDA
                                                                 winner claims once
                                                                 -> Core asset PDA
```

The [program](../../solana/programs/mirage_arena/src/lib.rs) initializes one room from the seed `arena-v1` and a 16-byte ID. The initial owner is the Arena program. Delegation transfers base ownership to the MagicBlock delegation program and fixes validator `MAS1Dt9qreoRMQ14YQuhg8UTZMMzDdKhmkZMECCzk57`. On the ER the program checks the native MagicProgram and validates the room PDA, bump and account owner. The room account is the only shared writable game account during normal play. Different rooms can progress independently. Each order is serialized against the room's two cursors.

The [rules](../../solana/programs/mirage_arena/src/rules.rs) and [additional modes](../../solana/programs/mirage_arena/src/extras.rs) fix modes 0–3, capacity 2–8, one-unit orders, a $101 cap and zero fees. The ninth-follower mode fixes two seats and seven preceding Flash orders. The eligible book levels match the existing [crossing fixture](../../packages/data/crossing.json). Tick catch-up aggregates at most 19 Flash/Harbor pairs in constant time. A rank determines its own finite entry and exit level. Misses stay outside closed P&L. Replaying the same wallet action ID and strategy is idempotent. A second choice conflicts.

All seats must be ready. Entry uses the program clock's Unix seconds in the half-open interval from start through the instant before start + 60. Accepted sequence resolves same-second ordering. There is no additional slot deadline. Anyone who can submit a valid transaction may advance a ready room or settle after timeout. A delegated lobby can expire after 300 seconds. An unfulfilled random draw times out after 60 seconds. An initialized but undelegated room needs delegation first. These are permissionless instructions, so a caller is still required. No process runs in the background to settle abandoned tables.

Before delegation, either player in The ninth follower can sign `prepare_seat` on Solana Devnet. It joins the guest if needed, marks that wallet ready and binds a SessionTokenV2 to the seat. The signed token can have up to 310 seconds remaining to accommodate clock skew. The room permission lasts at most 300 seconds and ends earlier if the token expires. The instruction rejects replacement of a prepared seat. A player using the original in-rollup binding path still has a 360-second upper bound.

The program checks the session token's PDA, target, signer, owner, validity and room binding. The scoped key may copy once. It cannot use that binding to sell, claim, transfer a player's funds or upgrade the program. The winner's wallet signs the claim on Solana. Settlement and cancellation clear the room bindings. Historical session and readiness instructions require access to transaction history.

The program selects the highest strictly positive, closed net after at least two real seat actions. Ties use earliest accepted sequence and then the wallet key. Unresolved timed sales make the room ineligible. After commitment and undelegation, the base program can issue exactly one prize at the seed `prize-v1` plus the room address. The closed room and award pointer remain allocated. A failed claim can retry. The client verifies the cluster and waits for finality, while the program enforces the base layer, account owner and signer on the executing fork.

Metadata is an on-chain JSON data URI containing the room, rank, net and an original nested SVG data URI. The v1 title includes a literal number sign in the inner URI. The verifier escapes that character before loading it. Some external wallets may omit the thumbnail if they treat it as a fragment or do not render data URIs. The ownership check uses the Core account bytes.

## Reproduce the checks

Tested on Ubuntu under WSL2 with Rust 1.98.0, Anchor 1.1.2, Agave build tools 3.1.10, platform tools v1.57, Python 3 and one Cargo job. The [program manifest](../../solana/programs/mirage_arena/Cargo.toml) pins ephemeral-rollups-sdk 0.16.2, session-keys 3.1.1 and mpl-core 0.12.1. [MagicSVM](../../solana/tests-svm/Cargo.toml) is pinned to 0.3.1. Keep compilation output under the Linux account cache. The supplied check uses Windows Node when available, otherwise Linux Node. On a fresh machine install the matching official [Solana tools](https://solana.com/docs/intro/installation), [Anchor CLI](https://www.anchor-lang.com/docs/installation), Python 3 and the repository's npm dependencies first.

```powershell
npm.cmd run arena:test:program *> program-check.log
node tools/arena/chain/summary.mjs program-check.log
```

The Linux equivalent is `bash tools/arena/chain/check.sh`. The first run fetches the compiler, Cargo dependencies and a read-only dump of the official Devnet Metaplex Core program. A pinned SHA-256 check guards the dump. An upstream Core upgrade requires reviewing the new artifact before changing that digest. The rest uses local SVM ledgers and ephemeral identities. No public transactions run during this check.

The [check](../../tools/arena/chain/check.sh) rebuilds sBPF v3, regenerates the Anchor IDL with `--no-docs`, byte-compares it with the [checked-in IDL](../../solana/idl/mirage_arena.json), runs the program's tests, and compares against 1,226 independently generated [TypeScript vectors](../../tools/arena/vectors.ts). These cover each strategy at ranks 1–100, rank 10,000 and seeded probes. The [Rust integration cases](../../solana/programs/mirage_arena/tests/rules.rs) also cover half-open time bounds, stale session keys, conflicts, ties, capacity, timeouts and overflow. Nonzero fees, arbitrary lots and incomplete external snapshots remain in the independent simulator and its tests.

The [four MagicSVM cases](../../solana/tests-svm/tests/arena.rs) exercise the deployed program bytes, delegation and commitment, both challenge permutations, a full eight-seat timeout and scoped VRF including a forged callback rejection. MagicSVM 0.3.1 retains delegation metadata after undelegation. To test a subsequent base write the test places the exact returned account into a fresh base instance, loads the checked Core binary and tests wrong recipient, valid mint, metadata, owner and duplicate rejection. The public claims above used the actual finalized accounts.

### Measured bounds

| Quantity | Observed result |
| --- | --- |
| Current sBPF v3 release | 450,912 bytes, SHA-256 `6ed0eef0898e11d9a5235a4d31cc3ffd7374c26671f506505b56a07c3f2c28cf` |
| Initial sBPF v3 release | 439,688 bytes, SHA-256 `d0e242205c42fd7f0107411322959de9a0fe709535495d692f391e29e3370630` |
| Current program and program-data accounts | 422,300 and 1,161,543,875 lamports |
| Fixed room including Anchor discriminator | 1,467 bytes, 4,107,125 lamports |
| Two challenge Core assets | 815 bytes and 3,928,225 lamports each |
| Initial eight-seat test | 54,636 CU for delegation, up to 14,395 CU per copy, 14,209 CU at settle and 21,305 CU to finalize |
| Initial challenge claims | 46,501 and 54,007 CU in MagicSVM |

The [local measurements](../../evidence/arena/program-checks.json) cover successful instructions, including duplicate idempotent calls. The eight-seat run signs one transaction per create, delegate, join, ready, start, copy, settle and finalize step. With all eight copying this requires 28 calls before a claim. The test leaves one seat idle, verifies a rejected boundary action and repeats settlement. These observations are workload samples. Public network charges and failures depend on the transaction and network.

## Deployment recovery

For the dedicated deployment operator, `wsl -d Ubuntu -- bash tools/arena/chain/cli.sh` extracts only the official [Agave v4.5.0 Linux CLI](https://github.com/anza-xyz/agave/releases/tag/v4.5.0) into the project-specific Linux cache and checks the release asset digest. `npm run arena:deploy:devnet` requires the original disposable key files in that private cache. No identity is distributed. It checks the explicit Devnet genesis and exact public keys, then refuses to replace a different deployed program. A matching installation is a read-only byte comparison. Do not use a production wallet. For public inspection use the read-only commands above.

The older CLI used an outdated activation address. On this Devnet, [Agave's SIMD-0500 gate](https://github.com/anza-xyz/agave/blob/v4.5.0/feature-set/src/lib.rs) was active at slot 528768000. The initial sBPF v0 and v2 attempts failed preflight. The final build used v3 with the matching release CLI and retained the original 3.1.10 build tools. The [obsolete v2 buffer receipt](../../evidence/arena/program-v2-buffer.json) records rent recovered to its original disposable authority. That cleanup left the running program and its program-data account untouched.

The [official MagicBlock examples](https://github.com/magicblock-labs/magicblock-examples/tree/788f335995f744d69cb31c773ce261b9649957a4) informed the delegation and callback flow. The code uses [Metaplex Core](https://www.metaplex.com/docs/smart-contracts/core) for ownership. The separate [network guide](NETWORK.md) explains signed rooms, public evidence and verification, and the [lab guide](LAB.md) covers the experimental modes.
