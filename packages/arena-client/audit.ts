import { PublicKey } from '@solana/web3.js'
import { sample } from '../data/samples'
import { replay, type Strategy } from '../engine'
import { ZERO, checkAddress, type Snapshot, type Room, type Seat } from './codec'

export function flashDepth(r: Room) {
  return r.mode === 3 ? [8, 8, 4, 12, 16][r.lab.scenario] : 8
}
export function fixture(r: Room, strategy: Strategy) {
  const book = sample(strategy, 'crossing')
  if (r.mode === 3 && strategy === 'Flash') {
    const cheap = flashDepth(r)
    book.entry.asks[0].size = String(cheap)
    book.entry.asks[1].size = String(20 - cheap)
  }
  return book
}
export function quoteAt(r: Room, strategy: Strategy, rank: number) {
  if (rank < 1 || rank > 64) throw Error('Rank outside the bounded Arena replay.')
  return replay(fixture(r, strategy), rank).ranks[rank - 1]
}
export function tickCount(r: Room, at: number) {
  return r.mode === 0 || r.mode === 3
    ? Math.min(19, Math.max(0, Math.floor((at - r.started_at) / 3)))
    : 0
}
export const picks = (r: Room) =>
  r.seats.filter((s) => s.action_id > 0).sort((a, b) => a.seq - b.seq)
export function before(r: Room, seat: Seat, strategy: Strategy) {
  return (
    (r.mode === 1 && strategy === 'Flash' ? 7 : 0) +
    tickCount(r, seat.accepted_at) +
    picks(r).filter((s) => s.seq < seat.seq && s.strategy === (strategy === 'Flash' ? 1 : 2)).length
  )
}
export function hypothetical(r: Room, seat: Seat) {
  if (!seat.action_id || r.mode === 2 || r.phase !== 3) return
  const strategy = seat.strategy === 1 ? 'Harbor' : 'Flash'
  const rank = before(r, seat, strategy) + 1
  return { strategy, result: quoteAt(r, strategy, rank) }
}
function assert(ok: unknown, detail: string): asserts ok {
  if (!ok) throw Error('Replay mismatch · ' + detail + '.')
}
function validPrice(obs: Room['lab']['opening']) {
  return (
    obs.price > 0 &&
    obs.price <= 100_000_000_000_000 &&
    BigInt(obs.confidence) * 100n <= BigInt(obs.price) &&
    obs.published > 0 &&
    obs.observed - obs.published >= -5 &&
    obs.observed - obs.published <= 20
  )
}
function sellPrice(r: Room, s: Seat) {
  const ix = r.seats.indexOf(s)
  const sale = r.lab.sales[ix]
  const open = r.lab.opening
  assert(validPrice(open) && open.observed === r.started_at && validPrice(sale), 'feed')
  assert(
    sale.sequence > s.seq &&
      sale.sequence < r.seq &&
      sale.observed >= s.accepted_at &&
      sale.observed < r.deadline &&
      sale.published >= open.published,
    'sell window',
  )
  const earlier = r.lab.sales
    .map((v, i) => ({ ...v, seat: r.seats[i] }))
    .filter((v) => v.sequence && v.sequence < sale.sequence)
  assert(!earlier.some((v) => v.published > sale.published), 'sale observation order')
  const sold = earlier.filter((v) => v.seat.strategy === s.strategy).length
  const base = s.strategy === 1 ? (sold === 0 ? 10050n : 10000n) : sold < 4 ? 10020n : 9995n
  const diff = ((BigInt(sale.price) - BigInt(open.price)) * 10000n) / BigInt(open.price)
  return (base * (10000n + (diff < -500n ? -500n : diff > 500n ? 500n : diff))) / 10000n
}
export function compareSeats(a: Seat, b: Seat) {
  const d = BigInt(b.net) - BigInt(a.net)
  if (d !== 0n) return d > 0n ? 1 : -1
  return (
    a.seq - b.seq ||
    Buffer.compare(new PublicKey(a.wallet).toBuffer(), new PublicKey(b.wallet).toBuffer())
  )
}
export function audit(s: Snapshot) {
  const r = s.room
  checkAddress(r, new PublicKey(s.address))
  assert(r.phase === 3 && r.capacity === r.count && r.seats.every((v) => v.ready), 'lobby')
  assert(
    (r.mode !== 1 || r.count === 2) &&
      r.started_at >= r.created_at &&
      r.started_at < r.created_at + 300 &&
      r.deadline === r.started_at + 60 &&
      r.settled_at >= r.started_at,
    'clock',
  )
  assert(r.ticks === tickCount(r, r.settled_at), 'crowd pressure')
  const rows = picks(r)
  assert(rows.length === r.count || r.settled_at >= r.deadline, 'early settlement')
  if (r.mode === 3)
    assert(
      r.lab.draw_at >= r.created_at &&
        r.lab.draw_at <= r.started_at &&
        r.lab.scenario === 1 + (r.lab.randomness[0] % 4),
      'VRF mapping',
    )
  else assert(r.lab.draw_at === 0 && r.lab.scenario === 0, 'unexpected draw')
  if (r.mode === 2) assert(validPrice(r.lab.opening), 'opening price')
  else assert(r.lab.opening.price === 0, 'unexpected price')
  const sales = r.lab.sales.filter((v) => v.sequence)
  assert(
    sales.length === (r.mode === 2 ? r.seats.filter((s) => s.status === 3).length : 0),
    'exit count',
  )
  const sequences = [...rows.map((v) => v.seq), ...sales.map((v) => v.sequence)]
  assert(new Set(sequences).size === sequences.length, 'duplicate sequence')
  const totals = [0, r.ticks + (r.mode === 1 ? 7 : 0), r.ticks]
  for (const v of r.seats) {
    assert(v.session === ZERO && v.expires === 0, 'session still bound after settlement')
    if (!v.action_id)
      assert(
        !v.status &&
          !v.rank &&
          !v.seq &&
          !v.strategy &&
          !v.accepted_at &&
          v.entry === '0' &&
          v.exit === '0' &&
          v.net === '0',
        'unplayed seat',
      )
  }
  let lastTime = r.started_at
  for (const v of rows) {
    assert(v.strategy === 1 || v.strategy === 2, 'invalid strategy')
    assert(
      v.seq > 0 &&
        v.seq < r.seq &&
        v.accepted_at >= lastTime &&
        v.accepted_at < r.deadline &&
        v.accepted_at <= r.settled_at,
      'order window',
    )
    lastTime = v.accepted_at
    const name = v.strategy === 1 ? 'Flash' : 'Harbor'
    assert(v.rank === before(r, v, name) + 1, 'rank')
    totals[v.strategy]++
    const rank = quoteAt(r, name, v.rank)
    if (!rank.entry) {
      assert(v.status === 1 && v.net === '0' && v.exit === '0' && v.entry === '0', 'miss')
      continue
    }
    assert(BigInt(v.entry) === rank.entry.gross, 'cost')
    if (r.mode === 2 && v.status === 4) {
      assert(r.settled_at >= r.deadline && v.exit === '0' && v.net === '0', 'unresolved position')
      continue
    }
    const exit = r.mode === 2 ? sellPrice(r, v) : rank.exit?.gross
    assert(
      v.status === 3 &&
        exit !== undefined &&
        BigInt(v.exit) === exit &&
        BigInt(v.net) === exit - rank.entry.gross,
      'realized result',
    )
  }
  assert(r.flash === totals[1] && r.harbor === totals[2], 'book cursors')
  const candidates = rows.filter((v) => v.status === 3 && BigInt(v.net) > 0n).sort(compareSeats)
  const winner =
    rows.length >= 2 && !rows.some((v) => v.status === 4) && candidates.length
      ? candidates[0].wallet
      : ZERO
  assert(r.winner === winner && (r.asset === ZERO || winner !== ZERO), 'award')
  return rows
}
export function aggregates(r: Room) {
  const closed = r.seats.filter((s) => s.status === 3)
  const net = closed.reduce((n, s) => n + BigInt(s.net), 0n)
  const human = { net, count: closed.length, miss: r.seats.filter((v) => v.status === 1).length }
  let total = net
  if (r.mode !== 2 && r.phase === 3) {
    total = 0n
    for (const name of ['Flash', 'Harbor'] as const) {
      const n = name === 'Flash' ? r.flash : r.harbor
      if (n) total += replay(fixture(r, name), n).at(n).net
    }
  }
  return { human, total, simulated: total - net }
}
export type Standing = {
  wallet: string
  profit: bigint
  wins: number
  rooms: string[]
  first: number
}
export function standings(results: Snapshot[], mode: number, month?: string) {
  const players = new Map<string, Standing>(),
    seen = new Set<string>()
  let invalid = 0
  for (const result of results) {
    const r = result.room
    if (result.layer !== 'base' || r.phase !== 3 || r.mode !== mode || seen.has(result.address))
      continue
    if (month !== undefined && new Date(r.settled_at * 1000).toISOString().slice(0, 7) !== month)
      continue
    try {
      audit(result)
    } catch {
      invalid++
      continue
    }
    seen.add(result.address)
    if (picks(r).length < 2 || r.seats.some((v) => v.status === 4)) continue
    for (const v of r.seats) {
      if (v.status !== 3) continue
      const stat = players.get(v.wallet) ?? {
        wallet: v.wallet,
        profit: 0n,
        wins: 0,
        rooms: [],
        first: r.settled_at,
      }
      stat.rooms.push(result.address)
      stat.profit += BigInt(v.net)
      stat.wins += Number(v.wallet === r.winner)
      stat.first = Math.min(stat.first, r.settled_at)
      players.set(v.wallet, stat)
    }
  }
  return {
    invalid,
    rows: [...players.values()].sort((a, b) =>
      a.profit > b.profit
        ? -1
        : a.profit < b.profit
          ? 1
          : b.wins - a.wins || a.first - b.first || (a.wallet < b.wallet ? -1 : 1),
    ),
  }
}
