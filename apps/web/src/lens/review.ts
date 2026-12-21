import { sample } from '../../../../packages/data'
import { replay, type Strategy } from '../../../../packages/engine'
import { link, start } from '../state'
import { money, num } from '../shared'
import type { LensReport } from './report'

export const qualityNotes = {
  blur: 'Soft edges. Check the sign, decimal point and individual digits.',
  'low-resolution': 'Small image. Zoom in to check the numbers or choose a larger copy.',
  edge: 'Text may be cut off at the edge. Clear any partially visible number.',
  'low-contrast': 'Low contrast. A faint minus sign can change the result.',
}
export type Quality = keyof typeof qualityNotes
export type Reading = {
  strategy: Strategy | null
  total: number | null
  filled: number | null
  net: string | null
  raw: string
  quality?: Quality[]
}
export const empty: Reading = { strategy: null, total: null, net: null, filled: null, raw: '' }
export const fields = {
  strategy: 'Strategy',
  total: 'Followers',
  net: 'Group net (USD)',
  filled: 'Filled orders',
}
export type Field = keyof typeof fields
export type Values = Record<Field, string>
export const keys = Object.keys(fields) as Field[]
const inRange = (n: number, lower: number) => Number.isInteger(n) && n >= lower && n <= 10000
const amount = /^[+-]\d{1,10}(?:\.\d{1,2})?$/
export function valid(input: unknown): input is Reading {
  if (!input || typeof input !== 'object') return false
  const { strategy, net, filled, total, raw, quality } = input as Reading
  return (
    (strategy === null || strategy === 'Flash' || strategy === 'Harbor') &&
    (net === null || (typeof net === 'string' && amount.test(net))) &&
    (total === null || inRange(total, 1)) &&
    (filled === null || inRange(filled, 0)) &&
    typeof raw === 'string' &&
    raw.length < 16000 &&
    (quality === undefined ||
      (Array.isArray(quality) &&
        quality.every((q) => typeof q === 'string' && Object.hasOwn(qualityNotes, q))))
  )
}
export function valuesOf(input: Reading): Values {
  return {
    strategy: input.strategy ?? '',
    total: String(input.total ?? ''),
    filled: String(input.filled ?? ''),
    net: input.net ?? '',
  }
}
function cents(s: string) {
  const [whole, fraction = ''] = s.slice(1).split('.')
  return (s.startsWith('-') ? -1n : 1n) * BigInt(whole + fraction.padEnd(2, '0'))
}

export function assess(v: Values, reading: Reading, source: LensReport['source']) {
  const total = v.total.trim(),
    filled = v.filled.trim()
  const strategy = v.strategy
  const net = v.net
    .trim()
    .replace(/^−/, '-')
    .replace(/^([+-])\s*\$\s*/, '$1')
  if (strategy !== 'Flash' && strategy !== 'Harbor')
    return { error: 'Choose a strategy to run the replay.' } as const
  if (!/^\d{1,5}$/.test(total) || !inRange(Number(total), 1))
    return { error: 'Enter a follower count from 1 to 10,000.' } as const
  if (net && !amount.test(net))
    return {
      error:
        'Include the visible + or − sign and up to two decimals. Leave the field blank if the sign is missing.',
    } as const
  if (filled && (!/^\d{1,5}$/.test(filled) || !inRange(Number(filled), 0)))
    return { error: 'Use a whole number from 0 to 10,000 for filled orders.' } as const
  const n = Number(total)
  const group = replay(sample(strategy, 'crossing'), n).at(n)
  const expected = {
    strategy,
    total: num(n),
    net: money(group.net, true),
    filled: num(group.filled),
  }
  function display(vals: Values) {
    return {
      strategy: vals.strategy,
      total: vals.total ? num(Number(vals.total)) : '',
      net: vals.net ? money(cents(vals.net), true) : '',
      filled: vals.filled ? num(Number(vals.filled)) : '',
    }
  }
  const original = display(valuesOf(reading)),
    edited = display({ strategy, total, filled, net })
  const rows = keys.map((key) => {
    const context = key === 'strategy' || key === 'total'
    const reviewed = edited[key]
    return {
      label: fields[key],
      original: original[key],
      reviewed,
      replay: context ? '' : expected[key],
      status: context
        ? 'Input'
        : !reviewed
          ? 'Missing'
          : reviewed === expected[key]
            ? 'Match'
            : 'Differs',
    }
  })
  const flags: string[] = []
  if (net && cents(net) !== group.net) {
    const flip = cents(net) * group.net < 0n
    flags.push(
      (flip ? 'Opposite signs. ' : 'Group net differs. ') +
        'The reviewed amount is ' +
        edited.net +
        ' and the replay gives ' +
        expected.net +
        '.',
    )
  }
  if (filled && Number(filled) > n)
    flags.push(
      'More fills than followers. This simulation allows at most one filled order per follower.',
    )
  else if (filled && Number(filled) !== group.filled)
    flags.push(
      'Fill count differs by ' +
        num(Math.abs(Number(filled) - group.filled)) +
        '. Check which crowd size the card uses.',
    )
  if (!net || !filled)
    flags.push('Missing values stay blank. An unobscured source is needed to check them.')
  const verdict = rows.some((row) => row.status === 'Differs')
    ? 'Figures differ'
    : rows.some((row) => row.status === 'Missing')
      ? 'Incomplete reading'
      : 'Both figures match'
  const warnings = (reading.quality ?? []).map((q) => qualityNotes[q])
  if (source !== 'manual' && rows.some((row) => row.original !== row.reviewed))
    warnings.push(
      'The comparison uses reviewer changes. See the original model reading alongside them.',
    )
  const report: LensReport = {
    source,
    raw: reading.raw,
    rows,
    warnings: [...warnings, ...flags],
    generatedAt: new Date().toISOString(),
    verdict,
  }
  return {
    report,
    flags,
    href: link({ ...start, strategy, n }),
    context: strategy + ' · ' + num(n) + (n === 1 ? ' follower' : ' followers'),
  }
}

// A small in-memory preview check is also available in manual, offline mode.
// Heuristics are prompts for review, never a confidence score or an OCR answer.
export function checkPreview(img: HTMLImageElement): Quality[] {
  const size = Math.min(1, 960 / Math.max(img.naturalWidth, img.naturalHeight))
  const canvas = document.createElement('canvas')
  const w = (canvas.width = Math.max(1, Math.round(img.naturalWidth * size)))
  const h = (canvas.height = Math.max(1, Math.round(img.naturalHeight * size)))
  const ctx = canvas.getContext('2d')
  if (!ctx) return []
  ctx.fillStyle = '#121214'
  ctx.fillRect(0, 0, w, h)
  ctx.drawImage(img, 0, 0, w, h)
  const rgba = ctx.getImageData(0, 0, w, h).data,
    gray = new Uint8Array(w * h)
  let lo = 255,
    hi = 0,
    detail = 0,
    edge = 0
  for (let i = 0; i < gray.length; i++) {
    const value = (gray[i] = (rgba[4 * i] * 3 + rgba[4 * i + 1] * 6 + rgba[4 * i + 2]) / 10)
    lo = Math.min(lo, value)
    hi = Math.max(hi, value)
  }
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x
      const delta = 4 * gray[i] - gray[i - 1] - gray[i + 1] - gray[i - w] - gray[i + w]
      detail += delta * delta
      if (
        (x === 1 || x === w - 2) &&
        y > 10 &&
        y < h - 11 &&
        Math.abs(gray[i - w] - gray[i + w]) > 40
      )
        edge++
      if (
        (y === 1 || y === h - 2) &&
        x > 10 &&
        x < w - 11 &&
        Math.abs(gray[i - 1] - gray[i + 1]) > 40
      )
        edge++
    }
  const warnings: Quality[] = []
  if (detail / (w * h) < 65) warnings.push('blur')
  if (w < 400 || h < 200) warnings.push('low-resolution')
  if (edge >= 3) warnings.push('edge')
  if (hi - lo < 65) warnings.push('low-contrast')
  return warnings
}
