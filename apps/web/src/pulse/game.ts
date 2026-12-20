import { sample } from '../../../../packages/data'
import { replay } from '../../../../packages/engine'

export const LIMIT = 20
// The camera changes the game clock only. Neither scoring nor the synthetic
// strategy results depend on how fast or slow someone's pulse is.
export function round(cheap: number) {
  if (!Number.isInteger(cheap) || cheap < 5 || cheap > 12) throw Error('Unsupported round')
  const f = sample('Flash')
  f.entry.asks[0].size = String(cheap)
  f.entry.asks[1].size = String(LIMIT - cheap)
  const series = (s: typeof f) => {
    const book = replay(s, LIMIT)
    return [0, ...Array.from({ length: LIMIT }, (_, i) => Number(book.at(i + 1).net) / 100)]
  }
  const flash = series(f),
    harbor = series(sample('Harbor'))
  return { flash, harbor, cheap, first: harbor.findIndex((h, i) => h > flash[i]) }
}

export function nextPhase(phase: number, rate: number, elapsed: number) {
  // Never race ahead over missed frames or time spent in another tab.
  return phase + (Math.max(0, Math.min(200, elapsed)) * Math.min(150, Math.max(36, rate))) / 60_000
}

export function result(target: number, guess: number | null) {
  if (guess === null) return 'Time’s up'
  if (guess === target) return 'Right on the flip'
  const gap = Math.abs(guess - target)
  return gap + ' ' + (gap === 1 ? 'arrival' : 'arrivals') + (guess < target ? ' early' : ' late')
}
