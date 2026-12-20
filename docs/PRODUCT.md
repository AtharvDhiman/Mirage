# Who would use Mirage?

## The first decision

An AI competition organizer needs to choose which strategy gets the featured slot after a round. A model that can serve eight people at its advertised price may draw a hundred followers once promoted. The organizer can publish the test size, entry budget, closing coverage, unresolved rounds and a replayable receipt next to each solo result. A signal marketplace could repeat the check before featuring a new model version.

The initial operator is the person maintaining the leaderboard. The prospective buyer is the program lead responsible for explaining placements, responding to disputes and publishing round evidence. The hypothesis is that an independently reproducible capacity check makes those decisions easier to defend. No adoption, interviews or willingness to pay have been established.

## Integrate a paper leaderboard

The [Bybit explanation of follower discrepancies](https://www.bybit.com/en/help-center/article/Understanding-Discrepancies-in-Copy-Trading-Positions-between-Master-Trader-s-and-Follower-s) describes why followers may pay different prices or miss a position. [CoinRithm](https://www.coinrithm.com/en/crypto-trading-agent-arena) illustrates an agent leaderboard and [Reflect](https://reflect.cx/en/articles/copy-trading-liquidity-on-polymarket) discusses liquidity and copy size. These are problem references, reviewed 19 December 2026. They provide no endorsement or evidence of demand for Mirage. This benchmark combines a prospective commitment, shared entry and exit volumes, a ranking comparison and a downloadable replay.

1. Publish the lot, maximum principal, assumed fees, capture windows, horizon, cohort sizes, stress rule and missing-data policy before the round. Require an issuer and unique signal ID. Retain every registration, including stale, failed and unresolved rounds.
2. Validate agent files with `parseSignal` from [the data package](../packages/data/index.ts). The [sample agent](../evidence/mirage-agent.json) shows the import format. Use `replay` and `leader` from [the engine](../packages/engine/index.ts) for comparable cohorts. For each valid run, attach `receipt(signal, n)` to the result row. A file can demonstrate arithmetic while its origin remains unverified.
3. Run the [working leaderboard](../packages/sponsor/leaderboard.ts) with `npm run leaderboard -- 100 10`. Its inputs are synthetic. The [SDK](../packages/sponsor/index.ts) applies the same badge policy as the app. Imported assets without a reviewed mapping have no available stress verdict. Show that limitation alongside the base replay.
4. Link to the full receipt and allow signed-out replay. Publish a revised model as a new round. Display unresolved inventory and capture coverage before comparing model versions.

```ts
import { sample, receipt } from './packages/data/index.ts'
import { prepare, syntheticShock } from './packages/sponsor/index.ts'

const signal = sample('Harbor')
const evaluate = prepare(signal, syntheticShock(10), true)
const decision = evaluate(100)
const row = {
  strategy: signal.name,
  netCents: decision.baseline.toString(),
  stressedCents: decision.stressed?.toString() ?? null,
  closed: decision.closed,
  badge: decision.pass,
  reasons: decision.reasons,
  evidence: receipt(signal, 100)
}
```

### Example board from the local SDK

| Strategy | Closed at 100 | Base group result | With a 10 bps shock | Badge at 100 | Consecutive passing ranks from 1 |
| --- | ---: | ---: | ---: | --- | ---: |
| Harbor | 80 | +$8.00 | −$0.80 | Fail | 77 |
| Flash | 20 | −$2.00 | −$4.20 | Fail | 13 |

Harbor wins the base comparison. Neither strategy satisfies the example badge at the requested size. The organizer can publish both facts together. A badge applies to this signal and cohort alone. It never authorizes orders.

## Return visits and distribution

Each new signal, changed model or disputed result gives an organizer a reason to regenerate the board. A developer can compare a new version under the same policy. A follower can inspect a particular rank and look for older incomplete rounds.

Offer a free static viewer, the TypeScript example and the offline receipt checker once redistribution rights are cleared. A future hosted service could run scheduled observations, retain permissioned round histories and handle organizer access controls. That business depends on demand, data licenses and a sustainable cost model. This baseline uses local files and requires no subscription.

## Proposed pilot

Ask one organizer to shadow-score a completed paper round before changing any public ranking. Compare the existing decision with the result after disclosing crowd size, closing coverage and missing evidence. Repeat on the next round if useful.

Track time to first correct explanation of the reversal, successful receipt replays out of attempts, unresolved rounds out of registrations, time spent reconstructing a dispute and whether the organizer independently repeats the workflow. Record each denominator. No pilot results have been collected.

1. How did you choose the featured strategy in your last round?
2. What evidence did you use when a participant questioned a ranking?
3. What would you do next after seeing this result?
