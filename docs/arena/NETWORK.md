# Signed Arena rooms on Devnet

This guide covers the network client. Practice and signed local rooms have separate receipts and cannot award an asset. The expected program address below identifies the target. Confirm the actual deployment using the read-only preflight and release evidence.

## Play and inspect

1. Choose **Devnet rooms**. Use a dedicated Devnet test account through Wallet Standard, for example Phantom or Solflare. Signatures, rent, the optional session and collectible creation can require valueless test SOL.
2. Choose the rules and seat count. **The ninth follower** locks two wallets and seven simulated Flash orders. **Classic** and **Random scenario** allow two to eight seats. One scripted Flash buyer then one Harbor buyer enter at each three-second boundary through second 57. **Timed market** requires signed exits and valid MagicBlock observations.
3. Create on Devnet, follow the room link and reconnect. Select **Delegate room to MagicBlock**. Invite another browser. The watch link is read-only and needs no signature. No secret belongs in a link.
4. Join, ready every seat and start. The program clock controls the half-open 60-second window. One copy is binding. A new room is needed for another round. Unstarted lobbies expire after five minutes. A signer can trigger the timeout path.
5. In the two-seat challenge, both players can choose Flash. Compare the $100 and $101 buys with the $100.50 exit. Reverse the arrival order in a fresh round. Use the hypothetical view to inspect Harbor from the same pre-action depth.
6. Select **Settle the round** and **Commit and return to Solana**. Once the room is finalized, the recorded winner can claim the Devnet Core collectible. This test asset has no monetary value. A later transfer changes the observed owner.
7. Scrub through accepted entries and remaining liquidity. Download a performance card or a receipt. Under **Join or watch**, check the complete JSON receipt. A card is a shareable summary.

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

The optional one-click copy uses a five-minute session. The wallet signs token creation with no top-up, then binds it to this room. The temporary key stays in memory. The owner can revoke room access or authorize again after reload. Direct signing remains available. Revoking a room binding does not close the rent-bearing external session account.

Push notifications trigger canonical account reads. Bounded polling and focus or reconnect refresh recover missed updates. Old sequences, regressive slots and unexpected layer transitions are rejected. A timed-out write must be reconciled against authoritative state before a retry. Reload drops the in-memory session and pending signature cache. The one-order policy remains on-chain.

## Inspect and reproduce

Use the project root for these read-only checks.

```sh
npm run arena:smoke:devnet
npm run arena:verify:chain -- path/to/room.receipt.json
npm exec -- vitest run tests/arena/network.test.ts --maxWorkers=1 --minWorkers=1
```

The verifier parses a bounded 128 KiB `mirage.arena.devnet.v1` file, decodes room bytes, replays the fixed books, reads the finalized account and checks any claimed Core owner. It also checks base and ER transaction histories. The revision, RPC slot and offline annotations provide context. Editing an exported file cannot change the fetched account. Claiming an award changes the room bytes, so refresh the receipt afterward.

The CLI exits 0 for verified, 1 for mismatch and 2 for pending or unavailable. A missing history endpoint cannot yield verified status. Only base signatures link to Solana Explorer. ER evidence is queried on the pinned ER.

The following commands sign Devnet transactions and run separately from normal checks. They require the two preconfigured disposable development accounts and never choose a default wallet. A fresh checkout without those accounts can play through the browser or perform the read-only checks. Test identities remain outside the repository.

```sh
npm run arena:smoke:devnet -- --execute
npm run arena:smoke:devnet -- --execute --reverse
npm run arena:smoke:devnet -- --execute --resume=ROOM_PDA
```

Keep the original direction flag when resuming. The smoke tool can provision the secondary test account with 0.01 Devnet SOL for rent and signatures. It saves sanitized observations in `evidence/arena/network/`. Timings measure request to observed account change, with separate return-to-finalization timing. They include signing, RPC and polling overhead. A scripted smoke does not establish wallet extension compatibility.

Standings rebuild from finalized program accounts, deduplicated by room PDA. Each mode has an all-time table and UTC monthly seasons. A month begins at 00:00 UTC on day one and excludes the start of the next month. Closed signed results sum by wallet. Ties use wins, earliest settlement and address. Wallet count is distinct from a verified human count.

References include [MagicBlock docs](https://docs.magicblock.gg/llms.txt), the [examples revision](https://github.com/magicblock-labs/magicblock-examples/tree/788f335995f744d69cb31c773ce261b9649957a4), [Solana transaction history](https://solana.com/docs/rpc/http/gettransaction), [Anchor](https://www.anchor-lang.com/docs) and [Metaplex Core](https://www.metaplex.com/docs/smart-contracts/core).
