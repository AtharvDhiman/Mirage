import { z } from 'zod'
import {
  fixture,
  facts,
  idSchema,
  modes,
  practice,
  rules,
  signedSchema,
  state,
  strategies,
  verifySigned,
  type Room,
} from './index.ts'

const revision = z.string().regex(/^(?:[a-f0-9]{40}|working-tree)$/)
const time = z.number().int().min(0).max(8640000000000000)
export const roomSchema = z
  .object({
    id: idSchema,
    mode: z.enum(modes),
    now: time,
    entries: z
      .array(signedSchema.extend({ at: time }).strict())
      .min(1)
      .max(24),
  })
  .strict()
export const recipe = z
  .object({
    mode: z.enum(modes),
    strategy: z.enum(['Flash', 'Harbor']),
    position: z.enum(['early', 'late']),
  })
  .strict()
export type Recipe = z.infer<typeof recipe>
const base = {
  schema: 'mirage.arena.v1',
  rules,
  cluster: 'local',
  program: null,
  books: fixture,
  award: null,
  transactions: [],
  units: 'USD cents',
  balance: '1000000',
}
const local = z
  .object({
    source: revision,
    schema: z.literal('mirage.arena.v1'),
    cluster: z.literal('local'),
    program: z.null(),
    rules: z.literal(rules),
    books: z.record(z.string(), z.unknown()),
    award: z.null(),
    transactions: z.array(z.never()).max(0),
    units: z.literal('USD cents'),
    balance: z.literal('1000000'),
    play: z.union([recipe, roomSchema]),
    start: time,
    end: time,
    best: z.string().nullable(),
    rows: z.array(z.record(z.string(), z.unknown())).max(64),
  })
  .strict()
export function receipt(play: Recipe | Room, source: string) {
  const isRoom = 'entries' in play
  const round = isRoom ? state(play) : null
  if (round && round.status !== 'closed') throw Error('Only a closed room can issue a receipt.')
  const orders = isRoom ? round!.orders : practice(play.strategy, play.position, play.mode)
  return {
    ...base,
    source,
    play,
    start: round?.start ?? 0,
    end: round?.end ?? orders.at(-1)!.at,
    best: round?.best?.player ?? null,
    rows: facts(orders),
  }
}
export async function verifyReceipt(input: string) {
  if (input.length > 100000) throw Error('Receipt too large.')
  const data = local.safeParse(JSON.parse(input))
  if (!data.success) throw Error('Unsupported or malformed local Arena receipt.')
  const { play, source } = data.data
  if ('entries' in play)
    for (const { command, signature } of play.entries) await verifySigned({ command, signature })
  const rebuilt = receipt(play, source)
  // All dynamic inputs are bounded above. Rebuild every displayed value and original book.
  if (JSON.stringify(local.parse(rebuilt)) !== JSON.stringify(data.data))
    throw Error('The fills, fixture or result differ from the replay.')
  return {
    play,
    source,
    orders:
      'entries' in play ? state(play).orders : practice(play.strategy, play.position, play.mode),
    detail:
      'entries' in play
        ? 'Signatures valid. Local order and timing come from the local server.'
        : 'Practice replay matches.',
    level: 'Local replay only',
    chain: 'Unavailable for local rounds',
  }
}
export function arenaRoute(hash: string) {
  const match = /^#\/arena(?:\/([a-z]+)(?:\/([a-zA-Z0-9-]+))?)?$/.exec(hash)
  if (!match) return null
  const [, name = 'home', id] = match
  if (
    [
      'home',
      'proof',
      'practice',
      'create',
      'join',
      'standings',
      'ai',
      'market',
      'random',
      'sealed',
      'history',
      'verify',
      'local',
    ].includes(name) &&
    !id
  )
    return { name }
  if ((name === 'watch' || name === 'play') && id && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(id))
    return { name, id }
  if ((name === 'room' || name === 'spectate') && idSchema.safeParse(id).success)
    return { name, id }
  if (name === 'create' && id && /^[0-3]-[2-8]$/.test(id)) {
    const [mode, capacity] = id.split('-').map(Number)
    if (mode === 1 && capacity !== 2) return null
    return { name, preset: { mode, capacity } }
  }
  if ((name === 'replay' || name === 'practice') && id) {
    const [mode, strategy, position, ...rest] = id.split('-')
    const p = recipe.safeParse({ mode, strategy, position })
    if (!rest.length && p.success) return { name, play: p.data }
  }
  return null
}
export function practiceUrl(play: Recipe, page: 'practice' | 'replay' = 'replay') {
  if (!strategies.includes(play.strategy)) throw Error('Unknown strategy.')
  return '#/arena/' + page + '/' + [play.mode, play.strategy, play.position].join('-')
}
