import { writeFile, readFile } from 'node:fs/promises'
import { replay } from '../../../packages/engine/index.ts'
import { sample } from '../../../packages/data/samples.ts'

const flash = replay(sample('Flash'), 21).ranks
const harbor = replay(sample('Harbor'), 81).ranks
const labels = ['Flash', 'Harbor', 'Wait'] as const
type Row = { depth: [number, number]; y: number }
type Tree = { label: string } | { axis: number; threshold: number; yes: Tree; no: Tree }
const rows: Row[] = []
for (const f of flash)
  for (const h of harbor) {
    const a = f.net ?? 0n,
      b = h.net ?? 0n
    rows.push({ depth: [21 - f.rank, 81 - h.rank], y: a <= 0n && b <= 0n ? 2 : a >= b ? 0 : 1 })
  }
function impurity(set: Row[]) {
  return (
    set.length -
    labels.reduce((sum, _, y) => sum + set.filter((r) => r.y === y).length ** 2, 0) / set.length
  )
}
function fit(set: Row[]): Tree {
  if (set.every((row) => row.y === set[0].y)) return { label: labels[set[0].y] }
  let cost = Infinity,
    axis = -1,
    threshold = -1,
    yes: Row[] = [],
    no: Row[] = []
  for (const j of [0, 1])
    for (const t of [...new Set(set.map((row) => row.depth[j]))].sort((a, b) => a - b)) {
      const l = set.filter((row) => row.depth[j] <= t),
        r = set.filter((row) => row.depth[j] > t)
      if (!r.length) continue
      const value = impurity(l) + impurity(r)
      if (value < cost) {
        cost = value
        axis = j
        threshold = t
        yes = l
        no = r
      }
    }
  if (!yes.length || !no.length) throw Error('Conflicting labels')
  return { axis, threshold, yes: fit(yes), no: fit(no) }
}
const json =
  JSON.stringify(
    {
      model: 'Mirage CART 1',
      license: 'CC0-1.0',
      fixture: 'mirage-crossing-v1',
      rows: rows.length,
      tree: fit(rows),
    },
    null,
    2,
  ) + '\n'
const path = 'packages/arena-lab/tree.json'
if (process.argv.includes('--write')) await writeFile(path, json)
else if ((await readFile(path, 'utf8')).replaceAll('\r\n', '\n') !== json)
  throw Error('Model differs')
console.log('Reproduced CART tree on ' + rows.length + ' synthetic labelled positions.')
