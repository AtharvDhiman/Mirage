# Mirage benchmark method

**Was the profit real for everyone?** A solo gain leaves two practical questions. How many followers could buy within the promised limit? Could those followers sell later? Mirage models one burst of identical hypothetical spot orders at each of two fixed times.

## Reproduce a round

Use Node 22.19 and the repository lockfile. After `npm ci`, these commands work offline in PowerShell or a POSIX shell.

```sh
npm run verify:receipt -- evidence/mirage-flash-100.json
npm run verify:receipt -- evidence/mirage-harbor-100.json
node --import tsx tools/receipt.ts --signal evidence/mirage-agent.json 9
npm test -- packages/engine packages/data
npm run benchmark
```

[Flash at 100](../evidence/mirage-flash-100.json) is a complete, self-contained receipt. Compare [Harbor](../evidence/mirage-harbor-100.json) or adapt the [paper signal](../evidence/mirage-agent.json). The third command prints a receipt to standard output without transmitting the signal. An agent can emit this format directly. Use a unique issuer and ID. Keep `market.source` equal to `import`, `fixture` null and `network` equal to `offline`. Enter prices and quantities as positive integer strings in the stated scales. Source identity must equal venue, asset and quote joined by slashes. Keep each file within 65,536 UTF-8 bytes.

To save an example, run `node --import tsx tools/receipt.ts --sample Flash 100 > round.json` in a POSIX shell or PowerShell 7. In Windows PowerShell 5.1 use `node --import tsx tools/receipt.ts --sample Flash 100 | Set-Content -Encoding UTF8 round.json`. Reopen it with `npm run verify:receipt -- round.json`. For a fixture refresh, run `npm run verify:receipt -- --examples`.

## Assumptions before the first order

- The two [scripted examples](../packages/data/crossing.json) each issue one synthetic long-only HYPE/USD signal at the fixed fixture time. Both use the same rule. Try one unit with a $100 reference and a $101 maximum, then try to exit the full unit one hour later. Flash and Harbor have separate simulated books. Neither is a trained model or evidence of a bot's execution.
- An **ask** offers units for sale. A **bid** offers to buy them. **Depth** counts the units available at each price. A **rank** is a hypothetical place in the queue. There are no real user identities.
- Each follower reserves `cap × lot` in principal plus the maximum entry fee as a separate allowance. Orders never borrow. A miss leaves cash unused. The quoted solo result is equivalent to a fresh one-person run and removes no volume from the group.
- A scenario fixes the lot, maximum entry, fee, permitted cohort range, timing and market. Only compare equal principal, fee, lot, time horizon, capture policy, source class, denomination and scales. A dollar-budget comparison may span different venues or assets. The outcome measures group cash flow, leaving differences in asset risk unadjusted. A what-if change creates a separate signal copy.
- The synthetic commitment is dated 15 December 2026 at 12:00 UTC. The first window starts a minute later. Both windows are 60 seconds long with maximum source age 15 seconds. Begin inclusively and end exclusively. The source stamp and observation time must both fit. Reject future data, missing phases, gaps, stale snapshots, overlapping windows, incompatible sources and nonincreasing sequences. Paper timestamps are assertions. Only an independently checked registration can establish a prospective commitment.

## Replay

1. Check each side in its supplied order before combining adjacent equal prices. Accept at most 16 exact levels per side, positive uint64 prices and sizes, a strictly lower best bid than best ask and explicit completeness per side. Empty depth needs confirmation. A truncated book still needs its observed prefix. A changed market, unsupported adapter, extra fields or an aggregated bucket cannot silently enter this model.
2. Visit ranks in ascending order against **one** pool of entry asks. Preview enough size for the entire lot, lowest ask first. Every slice must cost at most the cap. Commit a cursor advance only when the lot is complete. Leave partial volume untouched. No later identical order can jump ahead.
3. A quote above the cap proves that no further order fits. Exhaustion of confirmed complete depth also proves a **miss**. If the last observed price is still eligible and deeper volume was omitted, record **unknown entry**. The number of proven full entries is the smaller of the cohort limit and the whole part of eligible quantity divided by lot.
4. Use one later bid pool in the same rank order, highest first. Complete sales become gains, losses or flats. Insufficient confirmed depth leaves an **open** position. Truncated bids may leave an **unknown exit**. Both retain the entry cost and fee as inventory basis. Neither receives hypothetical sale proceeds.
5. These seven categories sum to N. Entry coverage is filled divided by N. Closing coverage is closed divided by N. Show wins divided by N separately from wins divided by closed. The latter is undefined without sales. Within-reference counts require every entry slice to be at or below the reference. Average price is total gross divided by total atomic units traded on that side. Worst price is highest buy or lowest sale. Remaining asks count known units through the cap, remaining bids count known sale capacity.
6. Rank comparable cohorts only when at least one order closed and every other rank either closed or provably missed. Ties remain ties. Unknown depth, open inventory, missing windows and no fills preclude ranking. Prefix sums allow constant-time queries after one match. Compare every integer N to find changes, including transitions through ties. Profit need not be monotone.

## Exact arithmetic

`mirage.signal.v1` and `mirage.queue.v1` use positive uint64 quote atoms per atomic base unit. Quote and base scales range from 0 to 18 decimals. The demo uses cents and whole units. For a source price per whole asset, multiply its exact decimal by ten to the quote scale and divide by ten to the base scale. Reject a fractional result. Scale quantities separately. The helpers in [schema.ts](../packages/engine/schema.ts) reject unsupported precision, overflow and binary floating-point inputs. Totals use BigInt. Counts are bounded by 10,000. Source timestamps use Unix seconds within uint32. Source height and local block are distinct fields. Offline receipts require a null local block.

A basis point is 0.01%. For each completed side, sum the slice costs first, then charge `ceil(gross × feeBps / 10000)` once. A purchase costing 10,000 cents and a sale returning 10,050 cents incur 30 and 31 cents at 30 basis points, leaving −11 cents. No charge applies to an unfilled side.

**Realized net** equals proceeds minus exit fees minus entry cost and entry fees for closed ranks only. Equivalently, take proceeds minus all spend and both fees, then add back inventory basis. Track turnover separately as spent plus proceeds. A positive total on incomplete coverage cannot earn a ranking. All displayed rounding is for presentation only.

## Check the reversal by hand

| Followers | Flash gross | Harbor gross | Leader |
| ---: | ---: | ---: | --- |
| 1 | +$0.50 | +$0.20 | Flash |
| 8 | +$4.00 | +$1.60 | Flash |
| 11 | +$2.50 | +$2.20 | Flash |
| 12 | +$2.00 | +$2.40 | Harbor |
| 20 | −$2.00 | +$4.00 | Harbor |
| 100 | −$2.00 | +$8.00 | Harbor |

At zero fees Flash buys eight units at $100 and twelve at $101. Rank nine buys at $101 and sells at $100.50, losing $0.50. Rank 21 faces $102, above the cap. At 100, Flash spends $2,012 and receives $2,010. Eight gain, twelve lose and eighty miss.

Harbor buys sixty at $100 and twenty at $100.40. All eighty sell at $100.20. Harbor spends $8,008 and receives $8,016. Sixty gain, twenty lose and twenty miss.

The separate capacity fixture buys twelve at $100 and eight at $101. Its result is +$2 at 100. Remove the next quote and mark entry truncated to turn eighty misses into unknowns. Restrict confirmed sale depth to fifteen instead to leave five open positions. The steady fixture lets Flash lead through 10,000 followers.

## What the evidence establishes

A `mirage.receipt.v1` paper file contains the signal, N, aggregate, optional revision and a local integrity digest. For the digest, omit the digest field, recursively sort object keys using JavaScript string order, preserve array order, stringify BigInts as decimal strings and encode compact JSON as UTF-8. Compute Keccak-256 with viem. The verifier validates the bounded schema and repeats the replay. It checks synthetic labels against the bundled fixture at the declared settings. An editor can recompute a digest on fabricated imports. A match demonstrates reproducibility only. Paper files cannot carry a chain claim.

[Contract evidence](../contracts/canonical.ts) has a different format. The registry binds chain, registry, source configuration, issuer, model and policy via Solidity ABI encoding. Capture events include the normalized book and a digest binding the round, phase and source configuration. Replay those inputs against a trusted deployment to validate a capacity decision. An ordinary server can calculate identical hypothetical fills and charts. An HTTP price alone lacks size, ordering and a precommitted record of which data the contract used. The local adapter demonstrates this logic on controlled data. Native observation would still depend on the sequencer and the time a caller chooses within the window.

The [historical shock](COINGECKO.md) is an optional off-chain scenario. Preserve the original receipt. Lower only a copy of exit bids by the shock, floor to ticks and replay. A badge requires a positive stressed group net, at least four closed orders per five attempts and no unresolved ranks. This threshold is a product choice.

One instantaneous burst, equal lots, fixed ordering, all-or-none execution and unchanged future bids omit replenishment, cancellations, reactions to entry pressure, latency, competing orders, partial fills and venue-specific fees. Real markets can depart sharply from the exercise. These results establish neither fair ordering nor a forecast or investment recommendation.
