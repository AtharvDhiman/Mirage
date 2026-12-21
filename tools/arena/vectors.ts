import { replay } from '../../packages/engine/index.ts'
import { sample } from '../../packages/data/samples.ts'

// Deterministic test cases in reference-book order followed by seeded probes.
// Includes the capacity boundaries and the last supported rank of each book.
let seed = 0x4d495247
function next(limit: number) {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
  return Math.floor((seed / 4294967296) * limit)
}
for (const [book, strategy] of (['Flash', 'Harbor'] as const).entries()) {
  const { ranks } = replay(sample(strategy))
  const indices = Array.from({ length: 100 }, (_, i) => i)
  indices.push(9999)
  for (let i = 0; i < 512; i++) indices.push(next(i % 2 ? 120 : 10000))
  for (const index of indices) {
    const rank = ranks[index]
    console.log(
      [book, index, rank.entry?.gross ?? -9999, rank.exit?.gross ?? -9999, rank.net ?? -9999].join(
        ',',
      ),
    )
  }
}
