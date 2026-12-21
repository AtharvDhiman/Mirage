# Mirage Arena · Same signal. Different result.

**Two players copy one signal. Only one can buy the last cheap unit. Race for it, then prove who got there first.**

[Watch the 77-second game demo](https://atharvdhiman.github.io/Mirage/blitz/) · [Play Arena](https://atharvdhiman.github.io/Mirage/arena/) · [Compare signed rounds](https://atharvdhiman.github.io/Mirage/arena/#/arena/proof) · [Source](https://github.com/AtharvDhiman/Mirage/tree/magicblock-arena) · [Technical guide](../../docs/arena/README.md) · [Test matrix](VERIFICATION.md) · [Owner checklist](OWNER.md)

![The last unit in the Mirage Arena queue](screens/home.png)

## Project description

A screenshot can show a profitable signal without saying how many people could have taken it. Mirage Arena lets players find that limit together. You see two finite queues, a price cap and sixty seconds. Sign once to copy Flash or Harbor. Your order changes what the next player can buy.

In the ninth-follower challenge, seven simulated buyers have already joined Flash. The next buyer pays $100. The one behind pays $101. Both sell at $100.50. The same strategy, exit price and fees produce opposite results. Scrub back through the queue to find the last cheap unit. Switch just your decision in a hypothetical replay and see how much Harbor would have paid.

A MagicBlock Ephemeral Rollup orders the signed decisions against a single delegated Solana account. The program assigns fills and closes the room. Spectators can replay the returned Solana state, check both transaction histories and inspect the winner's Metaplex Core collectible. The game uses fictional dollars. The collectible exists on Devnet and has no monetary value.

**Solana Blitz V11 · Play the Market** · The ranked race uses Ephemeral Rollups. The random scenario uses MagicBlock VRF. Hidden picks run on a private rollup. The [77-second pitch](https://atharvdhiman.github.io/Mirage/blitz/) opens with gameplay and includes English and Hinglish captions. The [full Mirage film](https://atharvdhiman.github.io/Mirage/media/mirage-demo-v1.mp4) also covers Lens and the original simulator.

## A judge can start without a wallet

1. On [Practice](https://atharvdhiman.github.io/Mirage/arena/#/arena/practice), choose **Copy Flash**. At rank 9 the loss is $0.50. Choose **What if I chose Harbor?** to see the hypothetical $0.20 gain. Rematch to take the earlier slot. Compare your order with Pace using either score tile. A gain can still leave you behind, as the [Harbor replay](https://atharvdhiman.github.io/Mirage/arena/#/arena/replay/ninth-Harbor-early) shows.
2. Open [Devnet proof](https://atharvdhiman.github.io/Mirage/arena/#/arena/proof). Read the two wallet addresses in each round. The buyer at rank 8 changes when arrival order reverses. Choose **Verify on chain** for a fresh history check. Verify one at a time if the public endpoint is busy.
3. Choose **Watch replay**. Compare ranks, order costs, wallet totals and the scripted cohort. Inspect the Core owner and download the performance card. The receipt is the independently checkable record. A card is a summary.
4. Open [Hidden picks](https://atharvdhiman.github.io/Mirage/arena/#/arena/sealed) → **Replay Devnet match** → **Verify on Devnet**. Compare the published pair with the timeout case. The pre-reveal access table records what three authenticated sessions saw during the test.
5. Optional multiplayer test with two Devnet accounts. [Create a room](https://atharvdhiman.github.io/Mirage/arena/#/arena/create), choose **The ninth follower**, reconnect, delegate and share the invite. Both players ready their seats and sign Flash. Settle, return to Solana, wait for finality and have the winner claim. [Detailed instructions](../../docs/arena/NETWORK.md) include recovery.

## Proof of work

| Result | Solana and MagicBlock evidence |
| --- | --- |
| Main program | [6knQKvwJRaijHe7P8PTa9pwSVyzVphtgk7Gmzx1KFEPa](https://explorer.solana.com/address/6knQKvwJRaijHe7P8PTa9pwSVyzVphtgk7Gmzx1KFEPa?cluster=devnet) · [Initial deployment](https://explorer.solana.com/tx/5taXY4eGDDkpm3phhDp8v8nDYuBAbAB3qzuTtKPBY2wEWwaPLTqUhm8ieKZpUJAXnxXFkkxNuhksKr5LVPQzCd4e?cluster=devnet) · [Current upgrade](https://explorer.solana.com/tx/3Xk8hgYTjCeGtYt6ABh29eNDYZHgEyQJrkm5VTtSYJWvMBdroeUCCTmQWMy7CGZem7SKxeNyCmU52Bzh1BgndwPi?cluster=devnet) |
| [Forward](https://atharvdhiman.github.io/Mirage/arena/#/arena/watch/2fKBZiJQXAA4XxveVL67hAi87fqoQhjNNMWBSpx1QzwL) | [Delegate room to MagicBlock](https://explorer.solana.com/tx/55JXST8r7eBboRX52ncurBSGfdZsFL62GCKdnnQuuz7ipVLKzQLHyPAiixTVigo2xjgEQNbbutzFKs3LzGK79XWU?cluster=devnet) · Host takes rank 8, +$0.50 · [Collectible](https://explorer.solana.com/address/9SnEzEGPkhGXBfB1mvWKCegVXNfZeSQG7h8yx9ZVHw5r?cluster=devnet) |
| [Reverse](https://atharvdhiman.github.io/Mirage/arena/#/arena/watch/FGcJijgNCuWxFaRXn2TZqCE6sPZxN583dtgxmJcJdXJe) | Second wallet takes rank 8, +$0.50 · [Collectible](https://explorer.solana.com/address/74zsCj8MYDuMdkkyLYPB2MCeZZw9AaUwDpDq47NmE3Kw?cluster=devnet) |
| [Browser race](https://atharvdhiman.github.io/Mirage/arena/#/arena/watch/CijnPTHmephmNZ2sqPxJ1WEwJeFYkf4x2F9vmqUBoNpR) | Two test wallet profiles sent concurrent orders · [11 verified transaction references](../../evidence/arena/rechecks/CijnPTHmephmNZ2sqPxJ1WEwJeFYkf4x2F9vmqUBoNpR.json) · [Collectible](https://explorer.solana.com/address/DD1hTofiv9UhGxfmHJYWD45Ht5vmPkfervgp1kdabduo?cluster=devnet) |
| [Flash vs Harbor](https://atharvdhiman.github.io/Mirage/arena/#/arena/watch/BcYdzGsiSNheak1XMvWKiqzLK2cZ7LtBCRqWoaj24o8r) | Two browser players, Flash #8 +$0.50 and Harbor #1 +$0.20 · [11 verified transaction references](../../evidence/arena/rechecks/BcYdzGsiSNheak1XMvWKiqzLK2cZ7LtBCRqWoaj24o8r.json) · [Collectible](https://explorer.solana.com/address/3x8GW69zqXC1A1MQxkpG5vfJ1HXvnpHYty6iEH56Dw55?cluster=devnet) |
| [Classic](https://atharvdhiman.github.io/Mirage/arena/#/arena/watch/7MeM3hNQCXv8pMib3h4rkCFWvd6gJHQBvE4DdTnD95WX) | Session binding, revocation, reauthorization and signed copy |
| [Timed market](https://atharvdhiman.github.io/Mirage/arena/#/arena/watch/Dt8PW59G9uQY4PryP71MiHJjDiqSZAKVkpveMgSjWb4n) | MagicBlock SOL/USD samples and two manual sales in reverse order |
| [Random challenge](https://atharvdhiman.github.io/Mirage/arena/#/arena/watch/7KCPeSau22cDpLBTCF1EUjifE2NXt5jMLGYnsE1ge5GC) | One verified MagicBlock VRF callback, byte 204 selects book 1 |
| [Private program](https://explorer.solana.com/address/DsTrEQR8TANCSVnfyg3aiwKPXaa4wgrbcnFonoeZf7CS?cluster=devnet) | [Protected choices](../../evidence/arena/private.json) · [Expired match](../../evidence/arena/private-timeout.json) |

The public receipts distinguish Devnet transactions and rollup-only signatures. The [verifier](../../tools/arena/network/verify.ts) reads each from its own provider. Two disposable test keys were controlled by one test operator. These runs establish separate signatures and state changes. They provide no evidence of public adoption or real trading.

## What changed during Blitz

[Earlier Mirage](https://github.com/AtharvDhiman/Mirage/tree/18195b2170c0acf40d3040209a577ce510d7ec02) already had a deterministic simulator, a finite crossing fixture, screenshot analysis and a 3D story. Arena added the shared race, signed Solana and ER lifecycle, settlement, Core rewards, oracle exits, VRF, private extension, standings, strategy classifier, history challenge and replay verifier. The original engine remains an independent check of the on-chain fills. [Review the diff](https://github.com/AtharvDhiman/Mirage/compare/18195b2170c0acf40d3040209a577ce510d7ec02...magicblock-arena).

[Compare rounds](screens/proof.png) · [Signed-out spectator](screens/spectator.png) · [Mobile replay](screens/mobile-replay.png) · [Private reveal](screens/private-replay.png)
