import { z } from 'zod'
import { replay, type Strategy, type Rank } from '../engine/index.ts'
import { sample } from '../data/samples.ts'
import fixture from '../data/crossing.json' with { type: 'json' }

export const modes = ['ninth', 'classic'] as const
export type Mode = (typeof modes)[number]
export const strategies: Strategy[] = ['Flash', 'Harbor']
export const rules = 'mirage-crossing-v1/arena.1'
export const balance = 1000000n
export const duration = 60000
export const idSchema = z.string().regex(/^[a-f0-9]{32}$/)
const playerSchema = z.string().regex(/^[a-f0-9]{64}$/)
export const commandSchema = z
  .object({
    scope: z.literal(rules),
    id: idSchema,
    room: idSchema,
    player: playerSchema,
    mode: z.enum(modes),
    action: z.enum(['create', 'join', 'ready', 'Flash', 'Harbor']),
  })
  .strict()
export type Command = z.infer<typeof commandSchema>
export const signedSchema = z
  .object({ command: commandSchema, signature: z.string().regex(/^[a-f0-9]{128}$/) })
  .strict()
export type Signed = z.infer<typeof signedSchema>
export type Entry = Signed & { at: number }
export type Room = { id: string; mode: Mode; entries: Entry[]; now: number }
export type Decision = { player: string; strategy: Strategy; at: number; simulated: boolean }
export type Order = Decision & { seq: number; fill: Rank }
export type Round = {
  seats: string[]
  ready: string[]
  start: number | null
  end: number | null
  status: 'lobby' | 'live' | 'closed' | 'expired'
  decisions: Decision[]
  orders: Order[]
  best: Order | null
}
export const bytes = (command: Command) =>
  new TextEncoder().encode(JSON.stringify(commandSchema.parse(command)))
export const hex = (array: Uint8Array) =>
  Array.from(array, (b) => b.toString(16).padStart(2, '0')).join('')
function unhex(value: string) {
  return new Uint8Array(value.match(/../g)!.map((pair) => parseInt(pair, 16)))
}
export const randomId = () => hex(crypto.getRandomValues(new Uint8Array(16)))
export async function verifySigned(s: Signed) {
  const { command, signature } = signedSchema.parse(s)
  const key = await crypto.subtle.importKey('raw', unhex(command.player), 'Ed25519', false, [
    'verify',
  ])
  if (!(await crypto.subtle.verify('Ed25519', key, unhex(signature), bytes(command))))
    throw Error('Signature does not match this room action.')
}
export function money(n: bigint | null, signed = false) {
  if (n === null) return 'Unresolved'
  const value = n < 0n ? -n : n
  return (
    (n < 0n ? '−' : signed && n > 0n ? '+' : '') +
    '$' +
    (value / 100n).toLocaleString('en-US') +
    '.' +
    String(value % 100n).padStart(2, '0')
  )
}
export const short = (player: string) =>
  player.length > 14 ? player.slice(0, 5) + '…' + player.slice(-4) : player

// Reference tables are bounded by the number of possible orders in one room.
// A strategy cursor is never shared across books or reset between players.
const books = { Flash: replay(sample('Flash'), 64), Harbor: replay(sample('Harbor'), 64) }
export function sequence(decisions: Decision[]): Order[] {
  const counts = { Flash: 0, Harbor: 0 }
  if (decisions.length > 64) throw Error('Room order bound exceeded.')
  return decisions.map((d, i) => ({
    ...d,
    seq: i + 1,
    fill: books[d.strategy].ranks[counts[d.strategy]++],
  }))
}
export function quote(orders: Order[], strategy: Strategy) {
  const used = orders.filter((o) => o.strategy === strategy).length
  const book = books[strategy]
  const levels = book.signal.entry.asks.filter(
    (a) => BigInt(a.price) <= BigInt(book.signal.policy.cap),
  )
  let spent = used
  const depth = levels.map((a) => {
    const units = Number(a.size),
      remaining = Math.max(0, units - spent)
    spent = Math.max(0, spent - units)
    return { price: BigInt(a.price), units, remaining }
  })
  return { used, depth, next: book.ranks[used], available: Math.max(0, book.capacity - used) }
}
export function results(orders: Order[]) {
  const closed = orders.filter((o) => o.fill.net !== null)
  const net = closed.reduce((total, o) => total + o.fill.net!, 0n)
  const fees = orders.reduce(
    (total, o) => total + (o.fill.entry?.fee ?? 0n) + (o.fill.exit?.fee ?? 0n),
    0n,
  )
  const n = BigInt(closed.length)
  return {
    net,
    fees,
    closed: closed.length,
    misses: orders.filter((o) => o.fill.outcome === 'miss').length,
    mean: n ? (net + (net < 0n ? -1n : 1n) * (n / 2n)) / n : null,
  }
}
export function alternate(orders: Order[], seq: number) {
  const item = orders[seq - 1]
  if (!item || item.simulated) return null
  const alternative = item.strategy === 'Flash' ? 'Harbor' : 'Flash'
  return sequence(
    orders.slice(0, seq).map(({ player, strategy, at, simulated }, i) => ({
      player,
      at,
      simulated,
      strategy: i === seq - 1 ? alternative : strategy,
    })),
  ).at(-1)!
}
export function eligible(orders: Order[]) {
  const humans = orders.filter((o) => !o.simulated)
  if (new Set(humans.map((o) => o.player)).size < 2) return null
  return (
    humans
      .filter((o) => (o.fill.net ?? 0n) > 0n)
      .sort(
        (a, b) =>
          Number(b.fill.net! - a.fill.net!) || a.seq - b.seq || a.player.localeCompare(b.player),
      )[0] ?? null
  )
}
export function crowd(mode: Mode, start: number, until: number): Decision[] {
  const queue: Decision[] = []
  function add(strategy: Strategy, at: number) {
    queue.push({ strategy, at, player: 'Crowd ' + (queue.length + 1), simulated: true })
  }
  if (mode === 'ninth') for (let i = 0; i < 7; i++) add('Flash', start)
  else
    for (let tick = 3000; tick < duration && start + tick <= until; tick += 3000) {
      add('Flash', start + tick)
      add('Harbor', start + tick)
    }
  return queue
}

export function state(room: Room): Round {
  const seats: string[] = [],
    ready: string[] = [],
    decisions: Decision[] = []
  const ids = new Set<string>()
  let start: number | null = null,
    end: number | null = null,
    last = 0
  const expires = room.entries[0]?.at + 300000
  for (const { command: c, at } of room.entries) {
    if (
      c.room !== room.id ||
      c.mode !== room.mode ||
      ids.has(c.id) ||
      !Number.isSafeInteger(at) ||
      at < last ||
      at > room.now
    )
      throw Error('Unexpected command order or duplicate.')
    if (end !== null || at >= (start === null ? expires : start + duration))
      throw Error('This round has ended.')
    ids.add(c.id)
    last = at
    if (c.action === 'create' || c.action === 'join') {
      if (
        (c.action === 'create') !== (seats.length === 0) ||
        start !== null ||
        seats.includes(c.player)
      )
        throw Error('This seat cannot be added.')
      if (seats.length >= (room.mode === 'ninth' ? 2 : 8)) throw Error('The room is full.')
      seats.push(c.player)
    } else if (c.action === 'ready') {
      if (!seats.includes(c.player) || ready.includes(c.player) || start !== null)
        throw Error('This seat cannot ready up.')
      ready.push(c.player)
      if (ready.length >= 2 && seats.length === ready.length) start = at
    } else {
      if (
        start === null ||
        !seats.includes(c.player) ||
        decisions.some((d) => d.player === c.player)
      )
        throw Error('One decision per active seat.')
      decisions.push({ player: c.player, strategy: c.action, at, simulated: false })
      if (decisions.length === seats.length) end = at
    }
  }
  if (!seats.length) throw Error('Room has no creator.')
  if (start !== null && room.now >= start + duration) end ??= start + duration
  const status =
    start === null ? (room.now >= expires ? 'expired' : 'lobby') : end === null ? 'live' : 'closed'
  // Stable merge puts any scheduled arrival at the boundary before a player action.
  const events =
    start === null
      ? []
      : [...crowd(room.mode, start, end ?? room.now), ...decisions].sort((a, b) => a.at - b.at)
  const orders = sequence(events)
  return {
    seats,
    ready,
    start,
    end,
    status,
    decisions: events,
    orders,
    best: status === 'closed' ? eligible(orders) : null,
  }
}
export function append(previous: Room | undefined, s: Signed, now: number) {
  const c = s.command
  if (!previous && c.action !== 'create') throw Error('Room not found.')
  const room = previous ?? { id: c.room, mode: c.mode, entries: [], now }
  const found = room.entries.find((e) => e.command.id === c.id)
  if (found) {
    if (found.signature !== s.signature) throw Error('Conflicting action ID.')
    return room
  }
  const next = { ...room, now, entries: [...room.entries, { ...s, at: now }] }
  state(next)
  return next
}

export function practice(strategy: Strategy, position: 'early' | 'late', mode: Mode = 'ninth') {
  const at = mode === 'classic' ? 27000 : 1
  const you: Decision = { player: 'You', strategy, at, simulated: false }
  const rival: Decision = { player: 'Pace', strategy: 'Flash', at, simulated: true }
  return sequence([...crowd(mode, 0, at), ...(position === 'early' ? [you, rival] : [rival, you])])
}
export function facts(orders: Order[]) {
  return orders.map(({ seq, player, simulated, at, strategy, fill: f }) => ({
    seq,
    player,
    simulated,
    at,
    strategy,
    rank: f.rank,
    cost: f.entry?.gross.toString() ?? null,
    proceeds: f.exit?.gross.toString() ?? null,
    entryFee: f.entry?.fee.toString() ?? null,
    exitFee: f.exit?.fee.toString() ?? null,
    net: f.net?.toString() ?? null,
    outcome: f.outcome,
  }))
}
export { fixture }
