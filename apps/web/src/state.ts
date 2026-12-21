import type { Scenario, Strategy } from '../../../packages/engine/index.ts'
import { scenarios } from './shared.tsx'
// Published builds include the isolated game beside the story. The offline
// single-file edition has no game assets or online navigation.
export function arenaPath() {
  if (location.protocol === 'file:') return null
  if (import.meta.env.DEV) return './arena.html'
  return import.meta.env.MODE === 'arena' ? './arena/' : null
}

export const routes = ['Compare', 'Run lab', 'Evidence', 'History', 'Method'] as const
export type Page = (typeof routes)[number]
export type View = {
  page: Page
  n: number
  strategy: Strategy
  scenario: Scenario
  lot: string
  cap: string
  feeBps: number
}
export const start: View = {
  page: 'Compare',
  n: 1,
  strategy: 'Flash',
  scenario: 'crossing',
  lot: '1',
  cap: '10100',
  feeBps: 0,
}
export type Go = (patch: Partial<View>) => void
export function link(v: View) {
  return (
    '#/' +
    v.page.toLowerCase().replace(' ', '-') +
    '?v=1&n=' +
    v.n +
    '&bot=' +
    v.strategy +
    '&case=' +
    v.scenario +
    '&lot=' +
    v.lot +
    '&cap=' +
    v.cap +
    '&fee=' +
    v.feeBps
  )
}
export function readHash(): View | null {
  if (!location.hash) return start
  const [path, q] = location.hash.split('?')
  const page = routes.find((p) => '#/' + p.toLowerCase().replace(' ', '-') === path)
  if (!page) return null
  if (!q) return { ...start, page }
  const params = new URLSearchParams(q)
  const scenario = params.get('case') as Scenario,
    strategy = params.get('bot') as Strategy
  const lot = params.get('lot') ?? '',
    cap = params.get('cap') ?? '',
    fee = params.get('fee') ?? '',
    n = params.get('n') ?? ''
  if (
    params.size !== 7 ||
    params.get('v') !== '1' ||
    !Object.hasOwn(scenarios, scenario) ||
    !['Flash', 'Harbor'].includes(strategy) ||
    !/^[1-9]\d{0,3}$/.test(lot) ||
    !/^[1-9]\d{0,5}$/.test(cap) ||
    !/^\d{1,5}$/.test(fee) ||
    +fee > 10000 ||
    !/^[1-9]\d{0,4}$/.test(n) ||
    +n > 10000
  )
    return null
  return { page, scenario, strategy, n: +n, lot, cap, feeBps: +fee }
}
