# Arena labs

Open the isolated Arena preview at [Strategy lab](http://127.0.0.1:4209/arena.html#/arena/ai). Select a lab in the navigation. All five in-browser challenges are unranked. Their exports carry the schema `mirage.lab.v1` and `ranked: false`. Devnet room actions have their own network path and receipts. Lab exports are for inspection and never authorize a score or claim.

## Reproduction and evidence

These commands run from the repository root with the [locked dependencies](../../package-lock.json) installed. The network checks use public read-only requests. The native check uses the installed WSL Ubuntu tools and builds only the separate private program. It does not deploy.

```powershell
node node_modules/vitest/vitest.mjs run tests/arena/labs.test.ts tests/arena/lab-private.test.ts --maxWorkers=1 --minWorkers=1
node --import tsx tools/arena/lab/train.ts
node --import tsx tools/arena/lab/ecb.ts
node --import tsx tools/arena/lab/feed.ts
node --import tsx tools/arena/lab/tee.ts
node --import tsx tools/arena/lab/hidden.ts
node --import tsx tools/arena/lab/hidden.ts --expire
wsl -d Ubuntu -- bash solana/private/check.sh
```

Observed 21 December 2026 on Windows with Node 22.19 and WSL Ubuntu. Testing an adapter, checking a provider and observing a deployed match are separate evidence levels.

| Area | Evidence | Limitation |
| --- | --- | --- |
| Lab rules and client | [10 lab tests](../../tests/arena/labs.test.ts) and [5 protected card tests](../../tests/arena/lab-private.test.ts) passed. | Deterministic fixtures, saved records and generated interface checks. |
| SOL/USD | At 07:37:17 UTC the live US Devnet ER returned slot 1380291319, raw price 5905672171, confidence 0 and publish time 1797838641. | A real reference reading. No live trader, financial order or price guarantee. |
| Random scenarios | Tests checked all 256 possible first bytes, callback binding, window and book outcomes. | The browser exercise has no on-chain randomness proof. A live callback needs a corresponding Devnet room. |
| Private extension | Three Rust tests passed, including the Anchor ID check. The [IDL](../../solana/private/idl/mirage_private.json) matched. Finalized Solana Devnet bytes matched the 306,752-byte SBF v3 build at slot 535432532. | A separate, unranked game with no award. |
| TEE | Two wallet sessions and an unrelated spectator checked card access before and after sealing. The [completed match](../../evidence/arena/private.json) and [timeout](../../evidence/arena/private-timeout.json) both returned to Solana and passed replay. | Authenticated checks are observations from the run. A later public replay verifies only the released state. |
| Strategy | Retraining on 1,701 positions matched the saved tree. | The same synthetic fixture provides all labels. No measured generalization beyond it. |
| Historical | The ECB downloader reproduced the exact five bundled daily observations. | The book, fees and fills are simulated. |

## Manual exit

Open [Manual exit](http://127.0.0.1:4209/arena.html#/arena/market), start timed practice and pick a strategy. Sign the paper copy. Sell before the scripted rival, or let the rival sell first. The ephemeral Ed25519 key is a browser-generated, non-exportable practice identity. Each signed message binds the opening sample, action, observation and order sequence. A stale sample or rejected action leaves the position unchanged. An open position at 60 seconds remains unresolved, with its original basis. The same book cannot be sold twice.

[The reference implementation](../../packages/arena-lab/market.ts) uses a $100 unit, no fees and no synthetic prefix. The first Flash sale starts at 10,050 cents, followed by seven slots at 10,000. Harbor starts at 10,020 cents for four slots and 9,995 for four. Each strategy consumes its own finite levels in accepted exit order. The signed integer reference change in basis points is truncated toward zero, bounded to ±500 and applied to the next remaining bid. Cents round down. A price refresh never restores inventory.

The practice source is the [US Devnet ER](https://devnet-us.magicblock.app/). The ranked timed mode in **Create room** uses the appropriate feed on the room's ER through [the Anchor implementation](../../solana/programs/mirage_arena/src/extras.rs). Both pin SOL/USD ID 6, feed account `ENYwebBThHzmzwPLAQvCucUTsjyfBSZdD9ViXksS4jPu`, owner `PriCems5tHihc6UDXDjzjeawomAwBduWMGAi8ZUjppd`, discriminator `eaa10e24acef0fe8`, full verification, the 144-byte layout and embedded feed key. The [MagicBlock feed specification](https://docs.magicblock.gg/pages/tools/oracle/implementation) gives a scale of 10⁻⁸ USD. The positive layout field of 8 is checked independently. A sample must have a positive bounded price, confidence at most 1% of price and a timestamp from 20 seconds behind to 5 seconds ahead of observation. Confidence zero supplies no measured spread. No sample means no executable exit. Reconnection or refresh cannot extend the deadline.

## Random scenarios

[Draw the depth](http://127.0.0.1:4209/arena.html#/arena/random) uses 32 locally generated bytes. The initial draw stays fixed until a pick has been evaluated. **Inspect draw** shows the bytes. The first byte modulo four, plus one, selects books 1–4 with 8, 4, 12 or 16 units at $100. The remaining units up to twenty cost $101. [The independent TypeScript reference](../../packages/arena-lab/challenges.ts) reconstructs the modified fixture and reruns the queue.

For a Devnet attempt select **Random scenario** in **Create room**. [The MagicBlock VRF flow](https://docs.magicblock.gg/pages/templates/vrf-rewards) uses a program-scoped signer, a fixed ephemeral queue, room PDA bytes as seed and the room ID in the callback. A seated payer requests once after a complete ready roster. The callback checks the pending room and accepts a single response during the first 60 seconds from request. An expired draw cannot select a book. The deterministic ninth-follower round is independent.

## Hidden picks

[Hidden picks](http://127.0.0.1:4209/arena.html#/arena/sealed) works without a wallet. Select **Play a bot** or host a two-browser practice session. Give the other player the room code, lock one strategy, exchange commitment hashes and then exchange reveals. Do not share the reveal until the other seat's commitment is known. The [protocol](../../packages/arena-lab/sealed.ts) binds the room, seat, choice and a separate 32-byte random salt to a domain-separated SHA-256 commitment through Web Crypto. A room lasts 120 seconds. Withholding a reveal can void practice. A reload discards the local secret. There is no award, trusted clock or independent server enforcement in this path. No secret goes in a share URL.

### Verify the public result

Choose **Replay Devnet match**. Select **Completed match** or **Timeout**, then **Verify on Devnet**. This path needs no wallet, API key, authentication or local launcher. It derives both card addresses, checks the public program owner, participants and terminal state, then recalculates each simulated result. **Save record** downloads the published JSON. An unavailable RPC leaves the record unverified. Retry later if the public service is rate limited.

The [completed match](../../evidence/arena/private.json) ended at 07:50:17 UTC. The program accepted one pick per wallet. Both picked Harbor. Seat A took rank 1 and seat B took rank 2. Both made a simulated 20 cents. Before reveal each wallet could read its own card. The opposing wallet and the third authenticated spectator received no card data. The spectator also received no pick instruction data or transaction logs when querying both signatures. These are observations from the authenticated test. Addresses, signatures and timing can be visible. The exercise makes no anonymity claim.

The [timeout record](../../evidence/arena/private-timeout.json) covers an earlier room opened under the [first build](https://explorer.solana.com/tx/2MgEFRBGEVKAZL8LbQzf2vmCz59oFiueCSGSPJdRpEbFP7eRk1tijsYMaqC5AGr14FMNupco4qC2wXXUJUjo5sqf?cluster=devnet). The first build rejected a pick because the permission service included the owning program as a zero-flag default member. Both the adapter and the program now require that exact entry and only the designated user with the logs flag. After the [corrected deployment](https://explorer.solana.com/tx/3LWQhRz2Dc2x3n1JUHVLgtyQBUA53HQ899ZZfZpWLGGJFztfMfyvgAXMZVYKNNqTbq84uYzSTKBcjbDLKSQjN17h?cluster=devnet), the older room expired and was published at 07:49:49 UTC without any score. The completed match used the corrected build throughout.

**Check TEE** independently runs the SDK attestation, pins the validator returned by `getIdentity` and checks the program address on Solana Devnet. The [private Anchor extension](../../solana/private/src/lib.rs) follows the [MagicBlock private rock-paper-scissors example](https://github.com/magicblock-labs/magicblock-examples/tree/788f335995f744d69cb31c773ce261b9649957a4/rock-paper-scissor/anchor) and the [permissions overview](https://docs.magicblock.gg/pages/templates/rock-paper-scissors). Anchor 1.1.2, Rust SDK 0.16.2 with access control, JS SDK 0.20.1 and Agave 3.1.10 with platform tools 1.57 were used to build. Deployment used Agave CLI 4.5.0. The finalized SBF SHA-256 is `e9711e4854f4618cd21eaa03ae3c395b4f606e11beabb434182e2ffc6ef37b48`.

The compiled extension uses program `DsTrEQR8TANCSVnfyg3aiwKPXaa4wgrbcnFonoeZf7CS` and private validator `MTEWGuqxUpYZGFJQcp8tLN7x5v9BSeoFHYWQQ3n3xzo`. The [generated-IDL adapter](../../packages/arena-lab/privateRoom.ts) rejects an unavailable program before requesting authentication. It requires an explicit Devnet wallet transaction signer and a message signer. Tokens from [the authenticated channel](../../packages/arena-lab/private.ts) remain in memory. The browser practice path never signs a TEE pick.

### Signed CLI

The [test runner](../../tools/arena/lab/hidden.ts) reads the published files by default. It additionally checks the pinned program bytes and finalized Devnet deployment, opening and delegation slots. Public RPC history can become unavailable. An ER reference does not have a Solana explorer URL. Its slot records an observed status with no error during execution. Archived access checks describe phases 1 (protected) and 2 (sealed). The CLI leaves public test records immutable.

Private signing stays in this runner. A wallet extension may submit a transaction to a separate simulation service before approval, exposing a pick. The tested path signs locally and submits private transactions directly to the attested endpoint. Both test wallets are disposable, separate from any personal wallet. One runner controlled both seats for reproducibility. This demonstrates independent authorizations and a third authenticated view, with no claim of independent human participants.

For the development team only, a fresh signed test uses `node --import tsx tools/arena/lab/hidden.ts --execute --run=example1`. This writes Devnet transactions, consumes test SOL and requires both allowlisted disposable identities outside the repository. A missing or mismatched identity stops the run. A fresh public checkout supports **read-only verification** without those identities. Local results go to `.tmp`. Repeat without `--execute` and with the same run name to check a local result. To exercise nonparticipation, add `--expire` and repeat the same signed command after 300 seconds. Resume only with the same run name and unmodified local progress. Never send a key, session token or unsealed strategy to another party.

The integration sequence is as follows.

1. Pass each independent wallet and message callback to `privateParticipant`. Authenticate only against the attested private endpoint. Generate a fresh 16-byte public room ID.
2. The host calls `submit(id,{kind:'open',other})` on Devnet. Check confirmation. The two 76-byte cards are derived from `mirage-hidden-v1`, the ID and seat 0 or 1. Each is funded for one ephemeral permission.
3. Use `route` for each seat and wait for both delegation records. Use `protect` for each card on the TEE. Each program-owned PDA creates its own private permission. Each seat must see only its own card, never its opponent's.
4. Each player independently calls `submit` with `{kind:'pick',seat,strategy}` after checking the owner grant. Confirm an unrelated authenticated reader cannot inspect either pick, the transaction message or logs. Do not export authentication tokens, picks or private transaction details.
5. Call `reveal` once both seats have locked, then `publish`. The program makes both permissions public and commits both accounts. Equal choices follow seat order. After a missing pick at 300 seconds, reveal clears any pick and records expiration with no score.
6. A spectator uses `readPublicPair(id)` against finalized Solana accounts after undelegation. This checks both owners, room ID, seat positions, compatible phases and every fill against a fresh queue replay. Submitted transactions alone never qualify as confirmation. Close both sessions.

## Strategy and history

[Mirage CART 1](../../packages/arena-lab/tree.json) is a local decision tree trained using weighted Gini impurity on all 21 × 81 remaining-depth pairs. Labels use simulated after-fee net for the next buyer. Wait is preferred if neither positive close is available. Only Flash and Harbor remaining quantities are inputs at inference. **Run classifier** records the cutoff and decision path. **Reveal outcome** first checks the stored decision against the frozen tree, then runs the replay. The [training script](../../tools/arena/lab/train.ts) verifies the bundle by default. Use `--write` only to intentionally retrain and review the weights. The project-generated tree is offered under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/).

[One week in June](http://127.0.0.1:4209/arena.html#/arena/history) uses five [European Central Bank daily reference rates](https://www.ecb.europa.eu/stats/eurofxref/eurofxref-hist.xml), 3–7 June 2024, Frankfurt dates, USD per EUR. The [stored observations](../../packages/arena-lab/ecb.json) preserve the published values and attribution under the [ECB website terms](https://www.ecb.europa.eu/services/using-our-site/disclaimer/html/index.en.html). The source is freely available from the ECB. The local replay alone multiplies the simulated exit bid by the exit-to-entry reference-rate ratio and floors the result to cents. The ECB supplies no order book, simulated transaction or profit. The [importer](../../tools/arena/lab/ecb.ts) rejects missing dates or unexpected values and verifies the bundle without writing unless explicitly given `--write`.
