import { empty, type Reading } from './review'

function count(value: unknown, min: number) {
  if (typeof value !== 'string' && typeof value !== 'number') return null
  if (!/^(?:\d{1,5}|\d{1,2},\d{3})$/.test(String(value))) return null
  const n = Number(String(value).replace(',', ''))
  return n >= min && n <= 10000 ? n : null
}

function amount(value: unknown) {
  if (typeof value !== 'string') return null
  const parts = /^([+−-])\s*\$?\s*(\d{1,10}|\d{1,3}(?:,\d{3}){1,3})(\.\d{2})$/.exec(value.trim())
  if (!parts || parts[2].replaceAll(',', '').length > 10) return null
  return parts[1].replace('−', '-') + parts[2].replaceAll(',', '') + parts[3]
}

function strategy(name: unknown) {
  if (typeof name !== 'string') return null
  if (/^flash$/i.test(name)) return 'Flash'
  if (/^harbor$/i.test(name)) return 'Harbor'
  return null
}

// Only attach a value to an explicit label. A partial crop, unsigned amount or
// two conflicting answers must never be filled from the simulation.
export function parseText(raw: string): Reading {
  const lines = raw
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean)
  const seen = new Map<string, Set<string>>()
  for (const [i, line] of lines.entries()) {
    const match =
      /^(strategy|(?:total\s+)?followers?|group\s+net(?:\s*\(USD\))?|filled(?:\s+orders)?)(?=$|[\s:|=])[\s:|=]*(.*)$/i.exec(
        line,
      )
    if (!match) continue
    const label = match[1].toLowerCase()
    const key = label.includes('follow')
      ? 'total'
      : label.startsWith('group')
        ? 'net'
        : label.startsWith('filled')
          ? 'filled'
          : 'strategy'
    const answers = seen.get(key) ?? new Set<string>()
    answers.add(match[2] || lines[i + 1] || '')
    seen.set(key, answers)
  }
  const get = (key: string) => {
    const values = seen.get(key)
    return values?.size === 1 ? [...values][0] : undefined
  }
  return {
    raw,
    strategy: strategy(get('strategy')),
    net: amount(get('net')),
    total: count(get('total'), 1),
    filled: count(get('filled'), 0),
  }
}

export function parseVision(raw: string): Reading {
  try {
    const body = raw.trim().replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/i, '$1')
    const record = JSON.parse(body)
    if (!record || typeof record !== 'object' || Array.isArray(record)) throw Error()
    const total = count(record.total, 1)
    const filled = count(record.filled, 0)
    const conflict = total !== null && filled !== null && filled > total
    return {
      raw,
      strategy: strategy(record.strategy),
      net: amount(record.net),
      total: conflict ? null : total,
      filled: conflict ? null : filled,
    }
  } catch {
    return { ...empty, raw }
  }
}

// Keep each figure next to its source line. Never add amounts across unrelated
// rows, infer a missing sign, or turn a generic screenshot into a scorecard.
export function highlights(raw: string) {
  const lines = raw
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean)
  const currency = /(?:[$€£₹]\s*\d|\b(?:USD|INR|EUR|GBP)\s*\d|\d\s*(?:USD|INR|EUR|GBP)\b)/i
  const percent = /\d\s*%/
  const figures = lines.filter((s) => currency.test(s) || percent.test(s) || /[+−-]\d/.test(s))
  const labels = lines.filter(
    (s) =>
      /\b(?:total|balance|subtotal|profit|loss|fees?|filled|volume|price|quantity|rate|followers?|amount)\b/i.test(
        s,
      ) && /\d/.test(s),
  )
  return {
    lines,
    details: [...new Set([...labels, ...figures])].slice(0, 5),
    amounts: lines.filter((s) => currency.test(s)).length,
    rates: lines.filter((s) => percent.test(s)).length,
  }
}
