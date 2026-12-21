import { sample } from '../data/samples.ts'
import { replay, type Strategy } from '../engine/index.ts'
import data from './ecb.json' with { type: 'json' }
import weights from './tree.json' with { type: 'json' }

export type Choice = Strategy | 'Wait'
export const config = Object.freeze({
  depths: [8, 4, 12, 16] as const,
  version: 'mirage.variant.v1',
})
export const history = data
export const model = weights.model

export function forecast(strategy: Strategy, before: number, depth: number = 8) {
  if (
    !Number.isInteger(before) ||
    before < 0 ||
    before > 80 ||
    ![4, 8, 12, 16].includes(depth) ||
    !['Flash', 'Harbor'].includes(strategy)
  )
    throw Error('Outside allowed order book')
  const signal = sample(strategy)
  if (strategy === 'Flash' && depth !== 8) {
    signal.fixture = null
    signal.entry.asks[0].size = String(depth)
    signal.entry.asks[1].size = String(20 - depth)
  }
  return replay(signal, before + 1).ranks[before]
}

export function historicalMove(
  from: number,
  to: number,
  strategy: Strategy,
  observations = data.records,
) {
  if (
    !Number.isInteger(from) ||
    !Number.isInteger(to) ||
    from < 0 ||
    to <= from ||
    to > 4 ||
    observations.length !== 5
  )
    throw Error('Incomplete dated window')
  const prices = observations.map(({ day, usd }, i) => {
    if (day !== '2024-06-0' + (i + 3) || !/^1\.\d{4}$/.test(usd))
      throw Error('Missing observation or invalid USD unit')
    return BigInt(usd.replace('.', ''))
  })
  const fill = forecast(strategy, strategy === 'Flash' ? 8 : 0)
  if (!fill.entry || !fill.exit) throw Error('Unfilled model')
  const exit = (fill.exit.gross * prices[to]) / prices[from]
  return {
    entry: fill.entry.gross,
    exit,
    net: exit - fill.entry.gross,
    rank: fill.rank,
    from: observations[from],
    to: observations[to],
  }
}

export type Features = { flashLeft: number; harborLeft: number }
export function infer(features: Features, tree: unknown = weights.tree) {
  const { flashLeft, harborLeft } = features
  if (
    ![flashLeft, harborLeft].every(Number.isInteger) ||
    flashLeft < 0 ||
    flashLeft > 20 ||
    harborLeft < 0 ||
    harborLeft > 80 ||
    Object.keys(features).sort().join(',') !== 'flashLeft,harborLeft'
  )
    throw Error('Expected only pre-copy depth')
  const reasons: string[] = []
  for (let depth = 0; depth < 8; depth++) {
    if (!tree || typeof tree !== 'object') break
    if ('label' in tree) {
      const label = tree.label
      if (label !== 'Flash' && label !== 'Harbor' && label !== 'Wait') break
      return {
        model,
        cutoff: 100 - flashLeft - harborLeft,
        inputs: { flashLeft, harborLeft },
        choice: label as Choice,
        reasons,
      }
    }
    if (!('axis' in tree && 'threshold' in tree && 'yes' in tree && 'no' in tree)) break
    const { axis, threshold } = tree
    if (
      (axis !== 0 && axis !== 1) ||
      typeof threshold !== 'number' ||
      !Number.isSafeInteger(threshold)
    )
      break
    const value = axis === 0 ? flashLeft : harborLeft
    const yes = value <= threshold
    reasons.push(
      (axis === 0 ? 'Flash' : 'Harbor') +
        ' has ' +
        value +
        ' units left (' +
        (yes ? '≤' : '>') +
        ' ' +
        threshold +
        ').',
    )
    tree = yes ? tree.yes : tree.no
  }
  throw Error('Unsupported classifier output')
}

export type Decision = ReturnType<typeof infer>
export function scoreDecision(decision: Decision) {
  const expected = infer(decision.inputs)
  if (JSON.stringify(decision) !== JSON.stringify(expected)) throw Error('Stored decision changed')
  const { choice, inputs } = expected
  return choice === 'Wait'
    ? null
    : forecast(choice, choice === 'Flash' ? 20 - inputs.flashLeft : 80 - inputs.harborLeft)
}

// A browser draw is always unranked. Only an authenticated on-chain callback
// can select a verified scenario. Keep the byte mapping identical in both paths.
export function scenario(randomness: Uint8Array) {
  if (randomness.length !== 32) throw Error('Invalid draw')
  const index = randomness[0] % 4
  return { id: index + 1, depth: config.depths[index] }
}

export function verifyDraw(receipt: {
  roomId: string
  roundId: string
  drawAt: number
  callbackAt: number
  bytes: Uint8Array
  id: number
}) {
  const { roomId, roundId, drawAt, callbackAt, bytes, id } = receipt
  if (
    roomId !== roundId ||
    !Number.isSafeInteger(drawAt) ||
    drawAt <= 0 ||
    !Number.isSafeInteger(callbackAt) ||
    callbackAt < drawAt ||
    callbackAt >= drawAt + 60 ||
    scenario(bytes).id !== id
  )
    throw Error('Mismatched or expired draw')
  return scenario(bytes)
}
