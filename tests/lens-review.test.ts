import { describe, expect, it } from 'vitest'
import { assess, empty, valid, valuesOf, type Reading } from '../apps/web/src/lens/review'

const card: Reading = { strategy: 'Flash', total: 100, filled: 20, net: '+2.00', raw: 'unchanged' }
describe('Lens comparison', () => {
  it('checks signs and preserves a model answer after a correction', () => {
    const values = valuesOf(card)
    const first = assess(values, card, 'local')
    expect(first.report?.verdict).toBe('Figures differ')
    expect(first.flags?.[0]).toContain('Opposite signs')
    const fixed = assess({ ...values, net: '−$2' }, card, 'local')
    expect(fixed.report?.verdict).toBe('Both figures match')
    expect(fixed.report?.rows[2]).toMatchObject({
      original: '+$2.00',
      reviewed: '−$2.00',
      status: 'Match',
    })
    expect(fixed.report?.raw).toBe('unchanged')
  })
  it('keeps unknown amounts unknown, and rejects unsigned values', () => {
    expect(assess({ ...valuesOf(card), net: '' }, empty, 'manual').report?.verdict).toBe(
      'Incomplete reading',
    )
    for (const net of ['2.00', '1e10', '$2.00', '+.50', '++2.00', '+5.321']) {
      expect(assess({ ...valuesOf(card), net }, card, 'example').error).toBeTruthy()
    }
  })
  it('flags impossible fills and keeps low quality warnings in the export', () => {
    const result = assess(
      { ...valuesOf(card), filled: '101' },
      { ...card, quality: ['edge'] },
      'local',
    )
    expect(result.report?.warnings.join(' ')).toMatch(/cut off.*More fills/)
    expect(result.report?.verdict).toBe('Figures differ')
  })
  it('does not permit malformed local reader results', () => {
    expect(valid(card)).toBe(true)
    for (const item of [
      { quality: ['unknown'] },
      { total: 0 },
      { strategy: 'Other' },
      { net: '42.00' },
      { raw: 42 },
    ]) {
      expect(valid({ ...card, ...item })).toBe(false)
    }
  })
})
