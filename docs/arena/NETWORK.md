# Signed Arena rooms on Devnet

This guide covers the network client. Practice and signed local rooms have separate receipts and cannot award an asset. The expected program address below identifies the target. Confirm the actual deployment using the read-only preflight and release evidence.

## Play and inspect

1. Choose **Devnet rooms**. Use a dedicated Devnet test account through Wallet Standard, for example Phantom or Solflare. Signatures, rent, the optional session and collectible creation can require valueless test SOL.
2. Choose the rules and seat count. **The ninth follower** locks two wallets and seven simulated Flash orders. **Classic** and **Random scenario** allow two to eight seats. One scripted Flash buyer then one Harbor buyer enter at each three-second boundary through second 57. **Timed market** requires signed exits and valid MagicBlock observations.
3. For Phantom, use **The ninth follower**. Create the room, reconnect and share the player invite before delegation. Both players select **Prepare my seat** in their respective browsers. Check the expected Devnet program, session rent and fees. Cancel any failed simulation or unexpected wallet warning. Keep the same tab open. Refreshing the browser or disconnecting discards the temporary key.
4. Once both seats are ready, the host selects **Delegate room to MagicBlock**. Start the round and use **Copy instantly** within 60 seconds. One choice is binding. Unstarted lobbies expire five minutes after creation. The watch link is read-only and needs no signature.
5. In the two-seat challenge, both players can choose Flash. Compare the $100 and $101 buys with the $100.50 exit. Reverse the arrival order in a fresh round. Use the hypothetical view to inspect Harbor from the same pre-action depth.
6. Select **Settle the round** and **Commit and return to Solana**. Once the room is finalized, the recorded winner can claim the Devnet Core collectible. This test asset has no monetary value. A later transfer changes the observed owner.
7. Scrub through accepted entries and remaining liquidity. Download a performance card or a receipt. Under **Join or watch**, check the complete JSON receipt. A card is a shareable summary.

The prepared path creates a GUM session token and binds the player's own seat in one Solana Devnet transaction. The token gets no top-up. The game caps the seat permission at five minutes and checks the owner, program and ephemeral signer. Only one order can take effect for the seat. Settlement clears the binding. The winning wallet approves the separate Metaplex Core claim.

For direct signing in another mode, the host delegates first. Each player then joins and readies their seat on MagicBlock. A wallet simulating the rollup transaction on the base chain may fail to recognize the blockhash or delegated room. Stop if the wallet cannot simulate it.

Missed orders and unclosed positions have no realized net. Awards require two participating wallets and a positive closed result. Highest realized net wins. Ties use earlier accepted sequence, then public key. Unresolved timed positions prevent an award.

## Fixed routes

| Check | Expected value |
| --- | --- |
| [Solana Devnet RPC](https://api.devnet.solana.com) | Genesis `EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG` |
| [Arena program](https://explorer.solana.com/address/6knQKvwJRaijHe7P8PTa9pwSVyzVphtgk7Gmzx1KFEPa?cluster=devnet) | [Generated IDL](../../solana/idl/mirage_arena.json) |
| [MagicBlock Asia](https://devnet-as.magicblock.app) | Validator `MAS1Dt9qreoRMQ14YQuhg8UTZMMzDdKhmkZMECCzk57` |
| Delegation | `DELeGGvXpWV2fqJUhqcF5ZSYMS4JTLjteaAMARRSaeSh` |
| Metaplex Core | `CoREENxT6tW1HoK8ypY1SxRMZTcVPm7R94rH4PZNhX7d` |
| Sessions | `KeyspM2ssCJbqUhQ4k7sveSiY4WjnYsrXkC8oDbwde5` |
| MagicBlock VRF | `Vrf1RNUjXmQGjmQrQLvJHs9SNkvDJEsRVFPkfSQUwGz` |
| VRF queue | `5hBR571xnXppuCPveTrctfTU7tJLSN94nq7kv7FRK5Tc` |
| SOL/USD | `ENYwebBThHzmzwPLAQvCucUTsjyfBSZdD9ViXksS4jPu` |

The client checks the same-origin IDL name and program address. Anchor JS 0.32.1 builds the Borsh account and instruction codecs. The browser uses web3.js 1.99.0 and Wallet Standard. [Tests](../../tests/arena/network.test.ts) compare the address derivations with MagicBlock SDK 0.20.1. The delegation buffer derives from the Arena program. The delegation record and metadata derive from the Delegation Program.

Before signing, the client checks Devnet genesis and the executable program. ER writes also check the configured validator, Magic Program, delegated account owner and delegation record. Decoding checks the discriminator, account size, round-derived address, bump, host and seat count. Before a claim, a finalized read must show the signer's winning seat and an unclaimed award.

The Arena client sets a zero priority price and a 200,000 unit compute limit before requesting any wallet or session signatures. This prevents Phantom from adding those instructions while signing. The client compares the entire returned message with the original bytes and checks every required signature. A changed message or missing signature stops submission. Actual Devnet play can still use test SOL for base fees and account costs.

The optional one-click copy uses a five-minute session. The wallet signs token creation with no top-up, then binds it to this room. The temporary key stays in memory. The owner can revoke room access or authorize again after reload. Direct signing remains available. Revoking a room binding does not close the rent-bearing external session account.

After verifying delegation, the room display reads the active game directly from MagicBlock for up to ten seconds between Solana ownership checks. A base account change, reconnect or failed read forces a new ownership check. Each signature, settlement, receipt and claim uses fresh checks. The client backs off when a public provider returns HTTP 429. Push notifications trigger canonical account reads. Bounded polling and focus or reconnect refresh recover missed updates. Old sequences, regressive slots and unexpected layer transitions are rejected. A timed-out write must be reconciled against authoritative state before a retry. Reload drops the in-memory session and pending signature cache. The one-order policy remains on-chain.

## Observed on 21 December 2026

All five two-wallet rounds below settled on MagicBlock Asia and returned to Solana Devnet. The receipt links contain account bytes and signatures. A second JSON file beside each receipt records timing, requests and the outcome of the original history check. The program and both award owners have [separate observations](../../evidence/arena/program-awards.json).

| Round | Observed outcome in simulated USD | Finalized account read at slot |
| --- | --- | --- |
| [Ninth follower](../../evidence/arena/network/2fKBZiJQXAA4XxveVL67hAi87fqoQhjNNMWBSpx1QzwL.receipt.json) | Host +$0.50, second wallet −$0.50. [Host collectible](https://explorer.solana.com/address/9SnEzEGPkhGXBfB1mvWKCegVXNfZeSQG7h8yx9ZVHw5r?cluster=devnet) | 535429143 |
| [Reversed order](../../evidence/arena/network/FGcJijgNCuWxFaRXn2TZqCE6sPZxN583dtgxmJcJdXJe.receipt.json) | Second wallet +$0.50, host −$0.50. [Second wallet collectible](https://explorer.solana.com/address/74zsCj8MYDuMdkkyLYPB2MCeZZw9AaUwDpDq47NmE3Kw?cluster=devnet) | 535429309 |
| [Classic with session](../../evidence/arena/network/7MeM3hNQCXv8pMib3h4rkCFWvd6gJHQBvE4DdTnD95WX.receipt.json) | Bound a session, revoked it, checked it cleared, then authorized a new session and used it for the host's copy. Both +$0.50, ranks 1 and 3 | 535430083 |
| [Timed market](../../evidence/arena/network/Dt8PW59G9uQY4PryP71MiHJjDiqSZAKVkpveMgSjWb4n.receipt.json) | Two buys followed by two signed sales in reverse order. Second wallet exited first for +$0.50, host exited flat | 535431163 |
| [Random scenario](../../evidence/arena/network/7KCPeSau22cDpLBTCF1EUjifE2NXt5jMLGYnsE1ge5GC.receipt.json) | A single draw produced byte 204 and scenario 1. Both +$0.50 | 535431313 |

The host and second wallet were controlled by separate disposable signers in a Windows CLI. Ten copies took 1,160–1,335 ms each from invocation through a reconciled account read. Five finalizations took 3,019–3,149 ms each through a finalized read. No failures were recorded in these five runs. These observed timings include signing and polling overhead. They vary with network conditions.

The market opened at $58.99429331 per SOL and observed $58.99423541 and $58.99378259 on sale. Both movements rounded to zero whole basis points. The first seller consumed the better simulated bid. The public account records each distinct sample, confidence, publish time, acceptance time and sequence.

For the random scenario, the independent history check located ER signature `3ytWs5RB1ZjvntxFWkrNXmjNfuCkDTLfLXsw5E5J7RhmJ6W9rpTpYigSs5nmG9sSXii82vSTDc4t9vZNJ8bJrsfd` in slot 1386258669. The verifier checks the VRF program, queue, inner Arena callback, room and exact random bytes between draw and start. Loss of provider history results in an unavailable status.

The room shows the actual Core artwork only when the finalized address, owner, name, room, rank, gain and entire embedded SVG match the template minted by Arena. The browser never renders arbitrary XML or requests a metadata URL.

## Inspect and reproduce

Use the project root for these read-only checks.

```sh
npm run arena:smoke:devnet
npm run arena:verify:chain -- path/to/room.receipt.json
npm run arena:verify:chain -- --recheck=2fKBZiJQXAA4XxveVL67hAi87fqoQhjNNMWBSpx1QzwL
npm exec -- vitest run tests/arena/network.test.ts --maxWorkers=1 --minWorkers=1
```

The verifier parses a bounded 128 KiB `mirage.arena.devnet.v1` file, decodes room bytes, replays the fixed books, reads the finalized account and checks any claimed Core owner. It also checks base and ER transaction histories. The revision, RPC slot and offline annotations provide context. Editing an exported file cannot change the fetched account. Claiming an award changes the room bytes, so refresh the receipt afterward.

The CLI exits 0 for verified, 1 for mismatch and 2 for pending or unavailable. A missing history endpoint cannot yield verified status. Only base signatures link to Solana Explorer. ER evidence is queried on the pinned ER.

The read-only `--recheck=ROOM_PDA` option builds a fresh receipt from both public histories and reports the current verifier revision, UTC time, program data slot and SHA-256 digests of the verifier file, IDL, deployed executable and room bytes. Run it from a clean checkout for a revision identifier. The earliest receipts retain their original `unversioned` marker because the source was still changing. A recheck describes the code and state observed at recheck time. It leaves original files unchanged.

The following commands sign Devnet transactions and run separately from normal checks. They require the two preconfigured disposable development accounts and never choose a default wallet. A fresh checkout without those accounts can play through the browser or perform the read-only checks. Test identities remain outside the repository.

```sh
npm run arena:smoke:devnet -- --execute
npm run arena:smoke:devnet -- --execute --reverse
npm run arena:smoke:devnet -- --execute --classic
npm run arena:smoke:devnet -- --execute --session
npm run arena:smoke:devnet -- --execute --market
npm run arena:smoke:devnet -- --execute --random
npm run arena:smoke:devnet -- --execute --resume=ROOM_PDA
```

Keep the original direction and mode flags when resuming an interrupted run. Existing receipts are protected against replacement. Only the two ninth-follower runs claim awards. In that mode the smoke tool can provision the secondary test account with 0.01 Devnet SOL for rent and signatures. It saves sanitized observations in `evidence/arena/network/`. Timings measure request to observed account change, with separate return-to-finalization timing. They include signing, RPC and polling overhead. A scripted smoke does not establish wallet extension compatibility.

### Browser races

The local browser harness uses two isolated test signers and a signed-out observer. Run `npm run arena:smoke:browser -- --execute` against the local preview for competing Flash orders. Add `--split` for a Flash and Harbor race. To resume that variant, keep `--split` and add `--resume=ROOM_PDA`. These commands sign on Devnet and can claim the winner's test collectible.

In [the split race](https://atharvdhiman.github.io/Mirage/arena/#/arena/watch/BcYdzGsiSNheak1XMvWKiqzLK2cZ7LtBCRqWoaj24o8r), an HTTP 429 interrupted the first attempt after both players were ready. The clients resumed the same room, finished the game and confirmed ownership on reload. Flash took rank 8 for +$0.50 and Harbor took rank 1 for +$0.20 in simulated proceeds. The [independent check](../../evidence/arena/rechecks/BcYdzGsiSNheak1XMvWKiqzLK2cZ7LtBCRqWoaj24o8r.json) verified all 11 transaction references and the Core owner.

### Standings

Standings rebuild from finalized program accounts, deduplicated by room PDA. Each mode has an all-time table and UTC monthly seasons. A month begins at 00:00 UTC on day one and excludes the start of the next month. Closed signed results sum by wallet. Ties use wins, earliest settlement and address. Wallet count is distinct from a verified human count.

References include [MagicBlock docs](https://docs.magicblock.gg/llms.txt), the [examples revision](https://github.com/magicblock-labs/magicblock-examples/tree/788f335995f744d69cb31c773ce261b9649957a4), [Solana transaction history](https://solana.com/docs/rpc/http/gettransaction), [Anchor](https://www.anchor-lang.com/docs) and [Metaplex Core](https://www.metaplex.com/docs/smart-contracts/core).
