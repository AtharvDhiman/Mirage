import { replay } from '../../../../packages/engine/index'
import { sample } from '../../../../packages/data/index'
import { link, start } from '../state'
import { money } from '../shared'

// Every displayed prefix comes from the same deterministic replay as Compare.
export const flash = replay(sample('Flash', 'crossing'))
export const harbor = replay(sample('Harbor', 'crossing'))
export const crossing = Array.from({ length: 100 }, (_, i) => i + 1).find(
  (n) => flash.at(n).net < harbor.at(n).net,
)!
export const firstLoss = flash.ranks.find((rank) => rank.outcome === 'loss')!
export const atHundred = flash.at(100)
export const report = (n: number) => link({ ...start, n })
export const returns = Array.from({ length: 100 }, (_, i) => {
  const n = i + 1
  return {
    flash: money(flash.at(n).net, true),
    harbor: money(harbor.at(n).net, true),
    url: report(n),
  }
})
const ease = (p: number) => {
  const x = Math.max(0, Math.min(1, p))
  return x * x * (3 - 2 * x)
}
export function followerCount(paths: number[]) {
  if (paths[3] > 0.14) return Math.round(20 + 80 * ease((paths[3] - 0.14) / 0.46))
  if (paths[2] > 0)
    return Math.round(9 + 3 * ease(paths[2] / 0.28) + 8 * ease((paths[2] - 0.4) / 0.29))
  return Math.round(1 + 8 * ease((paths[1] - 0.15) / 0.45))
}
