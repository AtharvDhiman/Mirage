# What could make a Mirage result misleading?

Mirage measures a hypothetical queue against two snapshots. A trustworthy report preserves the exact inputs, identifies how they were obtained and shows failures alongside successful rounds. The product has no funding step, exchange credentials, order submission or custody. This is an engineering review. No independent audit has been performed.

## What to trust

| Evidence | What someone can check | What remains an assertion |
|---|---|---|
| Screenshot, video, or copied score | Only the displayed claim | Edits, omitted failures, input source and version |
| Bundled fixture | Exact input match, rank outcomes, fees and sums against a known source revision | How real traders might behave |
| Imported paper signal or receipt | Format, declared time order, level ordering, replay and local digest | Issuer, completeness, timestamps, market state, declared revision and economic truth |
| Local contract rehearsal | Local events, encoded observations and bounded capacity calculation, reproducible on a fresh local EVM | Mock data is controlled by the test runner. Anyone can start a local chain. |
| Prospective testnet recording | With an approved deployment, a verifier can compare code, transactions and event data against canonical blocks. | Sequencer accuracy, RPC honesty, market depth surviving long enough to trade, and coverage of all intended signals |
| Historical stress | Reapply the selected shock, check sample and threshold rules, reproduce synthetic histories | Vendor measurements may change. A derived number alone cannot establish the external sample history. |

The [probe](../evidence/chain-probe.json) separates RPC health from native market access. No native deployment or sponsor observation is established by the bundled local artifacts.

## Contract guarantees and limits

The [registry](../contracts/MirageRegistry.sol) binds the issuer, nonce, strategy, market, policy and model to a chain, contract and immutable adapter configuration. The issuer cannot reuse a nonce, commit after entry starts, change the schedule or replace a valid capture. Registration remains public. A wallet address establishes neither a person's identity nor which agent actually generated a signal.

Anyone may request capture in a declared, nonoverlapping window. Both source time and observation must fit the phase. The contract rejects stale and future data, unsupported units, swapped markets, invalid or crossed levels, empty adapter responses and nonincreasing source blocks. A failed read allows another attempt while the window is open. A missed deadline becomes visible through the status calculation. No background keeper guarantees a timely call.

The contract counts whole lots in bounded depth, up to the requested cohort, and records a closed lower bound. One observed quote above the cap can settle an entry limit. A truncated side can leave capacity unresolved. The contract trusts the adapter's completeness information. It cannot discover a missing intermediate quote from a sorted but incomplete list. Individual profits, fees, exits and the optional badge are replay calculations. The contract does not decide them.

The local writer for mock inputs is isolated on chain 31337. The production constructor rejects deployment without a reviewed source configuration on chain 99801. The local mock cannot establish native observability. Never enable a production adapter until the [native read checklist](ENABLE_EL1READ.md) and an independently approved deployment manifest are in place.

## Risks and mitigations

| Risk | Practical safeguard | Residual limitation |
|---|---|---|
| Selective publication | Retain every commitment from a specified registry, issuer set and period, including expired and failed captures. Compare registration counts with complete rounds. | An issuer may skip bad signals, use multiple addresses, or only promote a winning interval. No global coverage guarantee. |
| Timing discretion | Commit both windows early. Check source stamp, observation, lag and source height for each phase. | A caller may wait for a favorable observation or allow the window to expire. Sequencers can affect ordering. |
| Market impact | Consume each unit once. Track unclosed inventory separately from realized group net. Keep unknown outcomes visible. | A real market replenishes or cancels orders. Other traders, latency, partial execution and entry pressure can change the exit book. |
| Fabricated imports | Use the bounded schema, exact bundled fixture comparison and replay verifier. Reject incompatible models and unsupported provenance fields. | Anyone can recompute a local checksum on a new fabricated import. Its digest provides no publisher authentication. |
| Cherry-picked policy | Compare the same budget, horizon, fees, scales and size. Keep a copy of the issued receipt. Publish all settings beside a badge. | A favorable cap, small lot or narrow benchmark period can inflate displayed performance. |
| Wrong registry or changed chain history | Use reviewed deployment pins and the fixed RPC. Compare chain ID, runtime hashes, event origins, transaction status and block hashes. Recheck after finality. | A single unavailable or dishonest RPC can obstruct checks. Test gas, markets and timing can differ from production. |
| Sponsor source mismatch | Resolve a fixed coin ID. Require network, pool, token metadata, direction and fresh completed observations. Disclose degraded coverage. | Mainnet wrapper behavior can diverge from the underlying. Infrequent trades and missing hours can distort a percentile. |
| Misleading summaries | Show coverage, unresolved ranks, fees and selected cohort next to any score. Share the receipt, exact revision and source status. | Cropped screenshots and edited captions can conceal caveats. |
| Local privacy | Process files on device. The optional relay receives only a fixed request and returns derived context. Keep it on loopback and close it after use. | Local files, browser downloads and a compromised workstation remain the operator's responsibility. |

Never put secrets, private strategy logic or personal information in a receipt. Public contract events are observable and effectively lasting. The [CoinGecko notes](COINGECKO.md) cover limits on retention, disclosure and hosting.

## Reporting a defective result

1. Withhold the affected ranking or badge. Preserve the original receipt, UTC observation time, source status, software revision, cohort, fee and a minimal reproducible example. Keep a private original if the public copy must be redacted.
2. Reproduce with `npm run verify:receipt -- path/to/receipt.json` or the Evidence view. For a chain claim, record the chain ID, registry, signal ID and public transaction hashes separately. Report the first differing rank or observation and the expected result. Include any unavailable verification step.
3. Contact the competition organizer or repository maintainer through their designated reporting channel. Keep sensitive material private. Exclude credentials, signing material, personal identifiers, raw provider histories and private RPC URLs.
4. Recheck the pinned revision and underlying events. Preserve the disputed result in the round history, label the correction, publish the new test and method revision and explain which rankings changed. Never silently alter an issued receipt.
