# CoinGecko stress test

**Does this signal still earn a leaderboard badge under a historical exit shock?** A competition organizer chooses the crowd size. Mirage changes exit prices on a separate copy and reports who closes, stressed group net and how far the badge holds.

## Status on 19 December 2026

The [TAIKAI bounty](https://taikai.network/en/kinetiq/hackathons/ElysiumPrecompilesHackathon/bounties) and its [builder guide](https://storage.googleapis.com/taikai-storage/others/87e27e20-f955-11f1-b8a5-e33cb9dba678hackathon.md) call for **Coingecko - Best DeFi Protocol Powered by the Coingecko API**. Demonstrate a real input changing a product decision in the app, name the bounty, explain each endpoint and supply the working demo, short write-up and video within three minutes. Deployment is optional for this bounty alone. The Elysium main track has separate precompile and deployment requirements.

**Local implementation tested. Authentic evidence outstanding.** The live probe at 08:00:38 UTC exited 2 with a missing Demo key. It sent no request. The tests use fabricated API responses exclusively. Public listings support the candidate mapping below, but an actual Demo response, current pool availability, coverage and sponsor eligibility remain unconfirmed.

## Reproduce without a key

Open Compare with one follower and choose **CoinGecko stress test**. Switch between the two synthetic histories. Expand the method and download the inputs. The two 72-hour series end before the sample commitments. Prices alternate between 10,000 and either 10,010 or 10,060 arbitrary fixed units. The normal replay uses neither history.

| Flash, one follower | Best bid | Group net | Badge | Passing sizes from one |
|---|---:|---:|---|---|
| Original, no fees | $100.50 | +$0.50 | Unassessed | — |
| Synthetic 10 bps | $100.39 | +$0.39 | Pass | 1–13 |
| Synthetic 60 bps | $99.89 | −$0.11 | Fail | None |

The SDK and [working leaderboard](../packages/sponsor/leaderboard.ts) run on the same inputs as the web app. Both commands below are offline.

```sh
npm run leaderboard -- 1 10
npm run leaderboard -- 1 60
```

Replay the supplied receipt with the 10 bps calibration downloaded into the project root. The command checks the receipt, compares every hourly observation and parameter with the versioned calibration and reruns the policy. A changed price fails even when the percentile would stay the same.

```sh
npm run leaderboard -- --replay evidence/mirage-flash-100.json mirage-calibration-10.json
```

An organizer can reuse the API in TypeScript. Invalid base signals throw before scoring. Missing, stale or incompatible stress inputs return a failed verdict with a null stressed amount and an explanation.

```ts
import { sample } from './packages/data/index.ts'
import { assess, prepare, syntheticShock } from './packages/sponsor/index.ts'

const shock = syntheticShock(10)
const badge = assess(sample('Flash'), 1, shock, true)
const at = prepare(sample('Harbor'), shock, true)
console.log(badge.pass, badge.prefix, at(100).reasons)
```

The last argument enforces a historical cutoff at or before commitment. The browser uses the separate **What-if using current conditions** mode for today's approved observations. There is no historical reconstruction from today's quotes. The SDK assumes a trusted caller supplies observed parameters. Only the loopback action supplies those values to the UI. An edited file cannot upgrade a paper receipt to a sponsored or on-chain result.

## Optional operator check

1. Check the [API terms](https://www.coingecko.com/en/api_terms), [Demo plan](https://www.coingecko.com/en/api/pricing), [attribution guide](https://brand.coingecko.com/resources/attribution-guide) and applicable sponsor permissions first. The pricing page lists 10,000 credits per month and 100 calls per minute for Demo with attribution. Check actual remaining quota. Use only an approved free Demo key with no spending or overages. The code has no paid plan or automatic fallback. Do not enter a paid or Analyst key into this Demo client.
2. At repository root copy `.env.example` to an absent `.env.local` using `Copy-Item .env.example .env.local` in PowerShell or `cp .env.example .env.local` on POSIX. Edit the ignored file locally. Set `COINGECKO_DEMO_KEY` and only after confirming your own permissions set `MIRAGE_CG_FREE_APPROVED=yes`. The latter records operator intent locally. It grants no rights by itself.
3. Run `npm run probe:coingecko`. With usable coverage, inspect the cutoff, coverage, selected basis points and Flash decision. With no valid source, read the sanitized reasons and exit status 2. No upstream archive is created.
4. Start `npm run relay` in one terminal and `npm run demo` in another. Use the default loopback URL on port 5173, or local preview on 4173. Open the stress test and select **Check local relay**. Compare the ordinary net with the applied shock and inspect the source details. With missing credentials or unavailable context the ordinary replay still works. Stop the relay with Ctrl+C after use.
5. For a real sponsor demonstration, obtain permission for the use, display and recording, recheck the current brief and show the observed value, source, coverage and actual outcome. A quiet market may give the same verdict. Explain the result and show the clearly identified calibration separately. Never substitute synthetic data for the API shot.

## Decisions and sources

The [endpoint overview](https://docs.coingecko.com/reference/endpoint-overview) describes Pro. The Demo references below establish the requested shapes. All remote calls use GET on `https://api.coingecko.com/api/v3` with the Demo header sent by the server only.

| Route and parameters | Transformation | Effect if unavailable |
|---|---|---|
| [Market chart](https://docs.coingecko.com/demo/reference/coins-id-market-chart) `/coins/hyperliquid/market_chart?vs_currency=usd&days=7` | [HYPE API ID](https://www.coingecko.com/en/coins/hyperliquid). Seven days select automatic hourly granularity. Parse anonymous price tuples from this fixed ID endpoint as Unix milliseconds and exact USD decimal lexemes. | Use validated pool alone if available. |
| [Networks](https://docs.coingecko.com/demo/reference/networks-list) `/onchain/networks?page={1…4}` | Find the candidate network ID `elysium` and exact name Elysium in the GeckoTerminal list. Require the expected name and identifier together. | No pool estimate without a confirmed listing. |
| [Pool metadata](https://docs.coingecko.com/demo/reference/pool-address) `/onchain/networks/elysium/pools/{pool}?include=base_token,quote_token` | Match the requested pool and token relationships to both contract addresses and coin IDs. Derive the side containing WHYPE. | Reject conflicting, missing or lookalike assets. |
| [Hourly pool candles](https://docs.coingecko.com/demo/reference/pool-ohlcv-contract-address) `/onchain/networks/elysium/pools/{pool}/ohlcv/hour?aggregate=1&limit=169&currency=usd&token={base or quote}` | Require the same token direction and metadata. Map Unix seconds at UTC boundaries to milliseconds and take USD closes. Request one extra candle to discard a forming hour. | A single valid source shows degraded coverage. If neither qualifies, show Stress unavailable. |

Candidate identities for the **read-only Elysium mainnet** context come from the [Ramses V3 USDC/WHYPE pool](https://www.geckoterminal.com/elysium/pools/0xd329b88ba62483918c3f6c9421178345cf9eebc2), [Elysium contract listings](https://www.coingecko.com/en/exchanges/uniswap-v3-elysium), [Kinetiq Wrapped HYPE](https://www.coingecko.com/en/coins/kinetiq-wrapped-hype) and [USDC](https://www.coingecko.com/en/coins/usdc).

| Object | Pinned identifier |
|---|---|
| Pool | `0xd329b88ba62483918c3f6c9421178345cf9eebc2` |
| Kinetiq WHYPE · `kinetiq-wrapped-hype` | `0xba876237b0f021a6c6d852d6c26e107997cc5e81` |
| USDC · `usd-coin` | `0xb47c4c8f73f009cc0c0d3f92b388d13e293f0b65` |

WHYPE is treated as a wrapper proxy for HYPE variation. Divergence or wrapper-specific risk can increase the shock. The only value transferred between markets is a relative move. Neither these identifiers nor absolute mainnet prices identify a testnet asset, set a spot quote or establish executable depth. The current observed overlay is restricted to the matched built-in HYPE benchmarks. External imports need their own reviewed identity mapping.

## Reproducible rule

The version is `mirage.stress.v1`. In the seven days before cutoff, keep only complete UTC hours, take the latest sample per bucket and skip returns across gaps. Reject conflicting duplicate timestamps, invalid units and nonpositive prices. Require 48 adjacent returns and the newest completed timestamp within two hours of cutoff. Compute `ceil(abs(next − previous) × 10000 / previous)` exactly with aligned decimal integers. In ascending order take zero-based index `ceil(95 × count / 100) − 1`. Reject a selected shock of 10,000 bps or more. The 95th percentile describes this sample only.

Use the higher valid estimate, reporting both where available. A missing series is never treated as zero. Replace each copied exit bid with `floor(price × (10000 − shock) / 10000)` in ticks. Reject sub-tick results. Merge adjacent equal prices and rerun the same fixed-lot engine, including fees. The operator's policy requires `5 × closed ≥ 4 × N`, positive stressed net and no unknown depth or open inventory. Starting at one, count consecutive passes until the first failure or the declared maximum. Evaluate the selected size independently. This decision has no contract or trading authority.

## Data use and privacy

[Powered by CoinGecko API](https://www.coingecko.com/en/api) applies to actual provider context only. The static demo runs without access. Keep provider data outside the public receipt, history downloads, share links, analytics, logs and repository. The ordinary replay remains independently checkable. Without a separately permitted observation archive, a third party can reproduce the scenario arithmetic from a supplied parameter but cannot confirm the provider's historical estimate. Data revisions and a new cutoff can change it.

The [client](../packages/sponsor/provider.ts) permits fixed paths on one host, blocks redirects and caps each body at 256 KiB. Each upstream request has a four-second timeout within a sixteen-second total deadline. A refresh uses at most seven calls. Concurrent requests coalesce and an in-memory derived response is reused for at most 60 seconds, never past an hourly boundary. A process permits 24 calls. Each new process has its own budget. Check monthly limits separately. Access errors and rate limits stop additional attempts and trigger a cooldown. Server failures permit the alternate source. Response contents and keys stay out of errors.

The [relay](../packages/sponsor/server.ts) listens on 127.0.0.1 only. It receives a fixed context request from the permitted local origins. No receipt, identifier, email or wallet is sent. CoinGecko receives the operator's IP, Demo authentication and fixed endpoint parameters. No persistent data storage is required. This loopback service is for a trusted workstation. Keep it off the public internet.

### Hosting notice

The demo models hypothetical execution only. Prices can change or be wrong. No decision here is financial advice. Users must follow the [CoinGecko terms](https://www.coingecko.com/en/api_terms), respect quotas and avoid copying or redistributing the service or restricted data. The API belongs to CoinGecko. The operator assumes responsibility for offering its application and for user disclosures. CoinGecko accepts no responsibility for application decisions, losses or financial outcomes.

Before offering provider access to others, obtain the appropriate rights for display, processing, retention and publication. Put a binding user agreement and privacy policy in place covering the API owner's protections, the application's accountable operator and contact, data collection, transfers, retention and deletion. Also review the host's IP logging and applicable jurisdiction. This engineering notice alone does not establish those agreements. Free hosting of the synthetic-only build requires no provider data.
