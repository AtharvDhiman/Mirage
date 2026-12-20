# Enabling EL1Read

**Production integration blocked.** On 19 December 2026 the [read-only probe](../evidence/chain-probe.json) got chain ID 99801 and advancing, fresh Elysium blocks. The [HyperCore market data page](https://elysium.kinetiq.xyz/docs/hypercore-market-data) describes stamped reads. Its [EL1Read quickstart](https://elysium.kinetiq.xyz/docs/el1read) redirected to [What is Elysium](https://elysium.kinetiq.xyz/docs/what-is-elysium). The [contract list](https://elysium.kinetiq.xyz/docs/contract-addresses) covers mainnet. The [building guide](https://elysium.kinetiq.xyz/docs/building-on-elysium) describes a planned upgrade. We found no official testnet sample with a usable EL1Read address, encoding, unit scales or spot-market mapping. This leaves activation unknown. Mirage sent no speculative precompile calls.

The [network page](https://elysium.kinetiq.xyz/docs/connecting-to-elysium) confirms the testnet name, public endpoint, test HYPE gas and explorer host. Direct checks of the [faucet](https://elysium.kinetiq.xyz/testnet-faucet) and [testnet explorer](https://elysium.kinetiq.xyz/testnet-explorer) returned HTTP 429 checkpoints. Free gas access and explorer paths for individual transactions remain unconfirmed. Follow the **Builder Support on Telegram** link on the [organizer overview](https://taikai.network/en/kinetiq/hackathons/ElysiumPrecompilesHackathon/overview) for official assistance. No contact was made.

## How to recheck

From the repository root in Windows PowerShell or a POSIX terminal, with dependencies installed, run the following commands. In Windows PowerShell use `npm.cmd` if script execution is restricted.

```sh
npm run probe:elysium
npm run operator -- inspect
npm run operator -- plan --cap 10000
npm run deploy:dry-run
```

The probe checks official documents, redirects, dates and network fields. It calls only `eth_chainId` and `eth_getBlockByNumber` on a fixed public endpoint, checks ID 99801 (`0x185d9`), checks head progression and reports head age. The command saves a sanitized JSON report and exits 2 while no reviewed native integration is pinned. HTTP success and an advancing EVM alone cannot pass the gate. The other commands are offline. The plan uses synthetic limits in cents and shows clock windows for illustration. Planning never commits a signal. To revisit a particular scheduled time pass the printed Unix entry value to `npm run operator -- plan --entry <seconds>`.

## Required evidence before a testnet build

1. **Native interface.** Obtain the official 99801 EL1Read deployment announcement, quickstart version and matching source example. Review exact target, operation/selector, argument and return layouts, gas and depth limits, bytes for stale, empty, unsupported and partial reads, plus the timestamp unit and rounding contract. Pin those references and test vectors in source. A precompile can have no deployed bytecode.
2. **Market.** Obtain the official Elysium testnet spot namespace, token IDs, pair ID, native market ID, and precise price and size scales. Prefer a confirmed HYPE/stable pair. Review whether levels are aggregate buckets, how order and contiguity are guaranteed, and how each side signals its depth limit. Mainnet token addresses, HTTP book IDs, perpetual instruments and similarly named networks cannot establish these facts.
3. **Read-only integration.** Extend `contracts/probe.ts` with the reviewed, fixed native call. Reject an empty successful response. Decode only bounded canonical bytes. Compare known vectors and current source height and timestamp against the documented clock, confirm non-crossed prices and positive quantities, report data age separately from the Elysium block. Pin an explicit error for any missing source evidence. Save only permitted data. Retain a failed status until a fresh observation succeeds.
4. **Adapter.** Write a production-only wrapper implementing Mirage's [normalized ISpotBook interface](../contracts/MirageRegistry.sol) with immutable source and verified market. Check chain 99801 within the wrapper and reject all other networks. Normalize exact quantities with integer ratios. Preserve the original timestamp and unit in the adapter's evidence, compare at their true precision, and only use the seconds interface if the conversion is demonstrably conservative at both window boundaries. Increase the schema version if finer units are needed. Refuse gaps or unsound truncation. For aggregated or partial information implement a versioned limited mode that claims only a defensible bound. For best price alone decide cap eligibility. For a reference alone use a precommitted deviation band. Never infer quantity from price.
5. **Review.** Run the native decoder against documented vectors, malformed inputs, stale responses and same-block quotes, then run `npm run check`. Keep `contracts/local` isolated. In a new reviewed revision replace the empty approval list in `MirageRegistry` with the single exact configuration, including the new adapter address. Add a reviewed runtime code hash check. The registry rejects every deployment in its current production form.
6. **Operator approval.** Have the owner confirm a dedicated test-only wallet, free test gas without a deposit or payment, the chain, each exact target and calldata, and zero value. Implement the owner-reviewed wallet bridge against this configuration. Simulate each operation and show its intent, rejecting wallet refusal, any network change, stale data, mismatched code or unapproved calls. Never use discovered accounts or request private keys. Keep local mock artifacts unreachable from testnet tooling.
7. **Capture.** After approval deploy the adapter and registry, verify source on the testnet explorer and publish their actual runtime hashes, successful transaction hashes and block hashes in the approved manifest. Update `approved()` in `contracts/verify.ts` only from these reviewed pins. Resolve actual explorer paths first. Before registration use one fresh `preview` to compare two distinct limits around observed asks. Freeze the chosen terms and inspect the registration receipt. Prompt a human operator inside each capture window. On failure retry only inside that window. Keep missed, incomplete and unchanged rounds visible. Check the actual transaction origins, status and canonical block references using fresh RPC reads. Compare a second trusted RPC when available.
8. **Evidence.** Extend `contracts/unpack.ts` and the evidence schema with the verified token mapping, exact units and raw allowed native metadata. Keep previews separate from captures, especially if their books differ. Store exact raw levels for replay if permitted. Record the changed decision, registration and both captures, plus signed-out replay and real deployment links. Recheck eligibility and dates before updating readiness.

## Explicit guards

These commands document the CLI inputs. They currently **refuse** all external writes, including on the right chain. They contain no signer, broadcaster, funded action or working production deployment. Revisit them only after implementing the reviewed native revision and obtaining separate actual authorization for each step.

```sh
npm run deploy:live -- --chain 99801 --approve deploy
npm run operator -- register --chain 99801 --approve register
npm run operator -- captureEntry --chain 99801 --approve captureEntry
npm run operator -- captureExit --chain 99801 --approve captureExit
```

An owner can run the [local rehearsal](CHAIN.md) without any of the above external dependencies. Native market state is sequencer-attested under the [documented trust model](https://elysium.kinetiq.xyz/docs/hypercore-market-data). Even after a valid recording, the follower outcomes would remain hypothetical.
