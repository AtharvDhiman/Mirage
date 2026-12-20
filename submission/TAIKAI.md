# Mirage · Was the profit real for everyone?

**Incomplete draft.** Local rehearsal only. The December implementation predates the judging window. Complete the unresolved fields and replace rehearsal claims with actual evidence before submission.

**Intended entry** — Elysium main track and Coingecko — Best DeFi Protocol Powered by the Coingecko API. One project, one submission.

## Summary · 50 words

Mirage helps AI trading competition organizers see how many followers could copy a signal. Two hypothetical strategies trade against separate finite books. As the crowd grows, the winner changes. Inspect a losing rank, test exit pressure and replay a downloadable receipt to understand where advertised performance stops holding for followers.

## Narrative

A leaderboard can tell you which bot did best on paper. An organizer deciding whom to feature needs to know what happens when a hundred people try the same idea.

In Mirage, start with one follower. Flash gains fifty cents and Harbor gains twenty. Choose **Try 100 followers**. Harbor now leads by ten dollars. Flash's ninth follower pays a dollar more than its first and loses fifty cents. The twenty-first cannot buy within the limit. Everyone shares the remaining volume in their strategy's book, first to buy and later to sell.

An organizer can inspect the queue, publish a receipt and invite others to repeat the calculation. In the local contract rehearsal, a prospective registry fixes the rules before the observation window. On the same synthetic book, moving the cap from $100 to $101 changes proven capacity from eight to twenty. A live version needs a reviewed Elysium testnet precompile and authentic recorded captures.

The CoinGecko integration is designed to turn hourly price variation into a separate exit stress test. With one Flash follower, synthetic calibrations change a gain of $0.39 into a loss of $0.11. The badge changes with it. Authentic API observations remain outstanding.

The viewer and example leaderboard can accompany every new round. A future hosted service could manage evidence and recurring checks for organizers. Results remain hypothetical. Cancellations, partial fills and market reactions can change real outcomes.

## One action to try

Open Compare, choose **Try 100 followers**, expand **Why did the winner change?** and inspect Flash rank 9. The queue shows the $101 purchase and $100.50 sale. Open the Flash receipt, export JSON, then use **Import and replay** in Evidence. A matching result confirms the arithmetic. For a signer-free local demonstration, follow [setup instructions](../docs/DEPLOY.md).

## Engineering evidence

- [Reproducible paper result](../evidence/mirage-flash-100.json) and [accounting rules](../docs/METHOD.md). One shared entry pool and one shared exit pool per strategy.
- [Registry](../contracts/MirageRegistry.sol) and [local capture events](../evidence/chain-local.json). The bounded capacity calculation runs on a local EVM. The [testnet probe](../evidence/chain-probe.json) lacks a confirmed native market read. No Elysium deployment or transaction is available.
- [CoinGecko endpoint map and demo steps](../docs/COINGECKO.md). Market chart provides hourly global variation. Network discovery and pool metadata validate asset identity and direction. Hourly pool candles provide a second candidate shock. The SDK applies the larger valid shock to copied exit bids. No authentic API response has been demonstrated.
- [Adoption plan](../docs/PRODUCT.md) and [judge questions](QA.md). No user study, commercial adoption or eligibility claim.

## Prior work and build-window changes

The two-strategy synthetic example came from the original brief. The local engine, static app, isolated contract rehearsal, API client, synthetic calibrations, documentation and test tooling were built before 21 January 2027. The [build log](../docs/BUILD_LOG.md) records the initial state. There are no build-window commits to report yet.

## Unresolved owner fields · keep separate from the submission

- [ ] Team name, lead name, actual TAIKAI profile link, each contributor's name, role and work. Disclose reused work, coding assistance and library licenses accurately.
- [ ] Confirm registration, team lead form, individual eligibility, publication permissions and final sponsor scope.
- [ ] Source repository URL, baseline revision, build-window commit links, substantive changes and private reviewer access if needed.
- [ ] Signed-out demo URL and real video URL, at most three minutes. Replace the local rehearsal with a recording showing the actual deployment and sponsor input.
- [ ] Elysium Testnet 99801 deployment, verified adapter and registry identity, example transaction links, native source timing, changed decision and independently checked captures.
- [ ] Permitted CoinGecko observation, asset mapping, cutoff, decision, source attribution and evidence of Elysium data where available.
- [ ] Freeze the final revision and recheck every link and access permission before the [deadline](../docs/RULES.md).
