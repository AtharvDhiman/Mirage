# Mirage registry and replay

**Local contract rehearsal** · Hardhat 31337 · simulated spot inputs · hypothetical orders. The [external gate](ENABLE_EL1READ.md) remains blocked. This repository contains no approved testnet deployment. No public explorer link can identify a local transaction.

## Reproduce the decision

Use Node 22.19.0 and npm 11.6.2. Run these commands from the repository root in PowerShell or POSIX after installing dependencies with `npm ci`. Windows PowerShell also accepts `npm.cmd`.

```sh
npm run test:contracts
npm run operator -- inspect
node node_modules/tsx/dist/cli.mjs contracts/check.ts evidence/chain-local.json
npm run operator -- plan --cap 10100
npm run deploy:dry-run
```

The first and last commands compile, rehearse deployment, run lifecycle tests, read canonical receipts back from the ephemeral provider and refresh the ABIs and evidence. Neither needs a public RPC. The inspection command displays the policy, units, timestamps and both books decoded from the actual EVM logs. The verifier checks a saved capture independently of the original process. Appending `--testnet` requests chain verification and returns an incomplete status for local data. The simulator starts at 2030-01-01 UTC to exercise prospective clock boundaries deterministically. These timestamps are simulated. Actual work dates belong in [the verification record](VERIFICATION.md).

| Question | Measured result | Evidence |
|---|---|---|
| How many whole orders fit through the cap? | A single preview of synthetic source block 703 proves 8 at $100 and 20 at $101. The next ask of $102 proves the limit. | [Preview and event bytes](../evidence/chain-local.json) |
| Does depth affect storage? | With the $101 cap unchanged, reducing the first ask from 8 to 2 moves the stored count from 20 to 14. The original stays at 20. | [Eight registered rounds](../evidence/chain-history.json) |
| Who could exit? | Source block 704 supplied 20 bids at $100.50, supporting 20 closed orders. The separate thin exit closes 15 of 20. | [Local EVM assertions](../contracts/rehearse.ts) |
| What did the queue earn? | The shared public engine reconstructed $2,012 spent and $2,010 received for 100 attempts. Gross group result was −$2. No fees. | [Event to engine conversion](../contracts/unpack.ts) |
| Which observations failed? | The log scan includes 3 complete rounds and 5 unresolved rounds. Two have unknown entry depth, one has open inventory and two missed a window. | [History generated from registration logs](../evidence/chain-history.json) |

## Lifecycle

[RegistryCore](../contracts/MirageRegistry.sol) has no owner, token transfers, payable method, updater or writer. An issuer commits publicly before entry via `registerSignal`. Its nonce can be used once per issuer. A second address can call `captureEntry` and `captureExit`. Only the signal ID is supplied. The adapter, market, scales and version are immutable. The [local feed and registry](../contracts/local/Rehearsal.sol) require chain 31337. Only that separate feed exposes a setter. The production registry constructor requires 99801 plus an approved source configuration. Its approval list is empty.

The registry checks the chain clock and normalized source stamp against the same half-open interval `[start, start + window)`. The stamp cannot be future-dated or older than `maxAge`. Every failed capture reverts. The first successful transaction closes that phase. The exit height must exceed the entry source height. No comparison between source height and local EVM height occurs. The event stores capture lag from scheduled start. Source age is observation time minus source stamp. The view `status(id)` derives scheduled, active, missed and captured states without a keeper.

Anyone can delay a capture within the window, omit an inconvenient signal or sponsor many issuers. A registration proves only the submitted commitment and timing. A captured round can still be incomplete. No contract operation guarantees reliable sampling, fills, profits, or fair ordering.

## Canonical records

The [viem definitions](../contracts/canonical.ts) and generated [registry ABI](../contracts/MirageRegistry.abi.json) define the exact order and widths. The [adapter ABI](../contracts/ISpotBook.abi.json) belongs solely to Mirage's normalized boundary. Prices are integer quote atoms per base atom. Sizes, lot, price and cap are positive uint64. The local scales are 2 quote decimals and 0 base decimals. Each side has at most 16 contiguous exact levels. Ordering must be ascending for asks and descending for bids. Adjacent equal quotes may merge only within uint64 size. Crossed, locked, unconfirmed empty, noncanonical, stale or malformed books fail closed. The local source stamp uses UTC seconds and a uint64 source height. Both windows and maximum age are 1–86,400 seconds. Fees are 0–10,000 bps per completed side. The maximum cohort is 10,000.

Every hash below is viem or Solidity Keccak-256 over `abi.encode` in the indicated order, except the model tag which hashes UTF-8 bytes directly. No packed encoding is used.

```text
model   = keccak256(utf8("mirage.queue.v1"))
config  = H("mirage.source.v1", chainId, adapter, market, priceDecimals, sizeDecimals, adapterVersion)
id      = H("mirage.signal.v1", chainId, registry, issuer, model, config, Policy)
book    = abi.encode(Book)
digest  = H("mirage.capture.v1", chainId, registry, config, id, phase, book)
```

`Policy` binds nonce, strategy, market, reference, lot, cap, entry and exit times, window, maximum age, fees and cohort. `phase` is uint8, 1 for entry and 2 for exit. The registration event publishes the policy. Both capture events publish reconstructible book bytes, the digest, measurements, decision and closed lower bound. The local adapter provides a controlled counterfactual. It cannot attest to market provenance.

For each side the contract sums eligible size into uint80 and floors once by whole lot size. It clips to the requested cohort. Code 0 means the request is met, 1 means the next ask exceeded the cap, 2 means confirmed exhaustion and 3 means a lower bound with unknown depth. Completeness concerns the requested decision. A truncated raw book can still prove the answer through a cap crossing. The closed lower bound is the smaller of entered and supported exits. No follower-level storage is required.

The separate `mirage.capture.v1` envelope carries registry evidence. Paper receipts use `mirage.receipt.v1` and cannot be upgraded to a chain recording by editing their labels. The [capture verifier](../contracts/verify.ts) bounds data, reconstructs the IDs, checks timing, recomputes capacity and runs the public queue engine. The sorted-key JSON checksum detects accidental edits. A recomputed checksum alone proves no origin. For a chain claim the verifier additionally requires reviewed deployment pins and a configured RPC, compares runtime hashes, and reads canonical receipts, block hashes, event origins and logs. The local tests exercise that comparison against Hardhat and reject a changed block, altered log, absent transaction or wrong registry. A public testnet remains untested.

## Resource budget

Measured in the offline Hardhat Cancun environment with solc 0.8.30, IR optimization and 200 optimizer runs. The full-book measurement uses the same 16 levels per side in both phases. Gas includes the local feed's storage reads. Real native execution costs are unknown.

| Local measurement | Amount |
|---|---:|
| LocalRegistry runtime | 10,437 bytes |
| Flash entry capture | 182,354 gas |
| Flash exit capture | 192,362 gas |
| 16×16 entry | 390,816 gas |
| 16×16 exit | 415,658 gas |

The [runner](../contracts/rehearse.ts) checks 20 groups including 96 seeded pairs of cap comparisons against a separate TypeScript calculation. Bounded loops process levels only. Keep the cap at 16 or reduce it based on authentic measurements. The contracts have received no independent audit.
