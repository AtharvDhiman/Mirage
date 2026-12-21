import { expect, test } from 'vitest'
import { highlights, parseText, parseVision } from '../apps/web/src/lens/extraction'

test('labels determine the fields, regardless of order, commas or line breaks', () => {
  const raw =
    'Group net (USD) − $1,202.03\nFilled orders: 11\nStrategy\nHARBOR\nTotal followers 2,077'
  expect(parseText(raw)).toEqual({
    raw,
    strategy: 'Harbor',
    net: '-1202.03',
    filled: 11,
    total: 2077,
  })
})

test('conflicts, unsigned, clipped and unlabelled numbers stay unknown', () => {
  const reading = parseText(
    'Flash 40\nStrategy Flash\nStrategy Harbor\nFilled 1.5\nFollowers 10001\nGroup net $32.00',
  )
  expect(reading).toMatchObject({ strategy: null, total: null, filled: null, net: null })
  for (const value of ['+$1.', '$99', '$9.00', '0', '-12.2', '−$2.00 USD 100', '3.10']) {
    expect(parseText('Group net ' + value).net).toBeNull()
  }
})

test('non-scorecards show grounded lines, without treating their figures as simulation inputs', () => {
  const raw = 'Store receipt\nSubtotal $40.00\nTax 5%\nBalance USD 42'
  expect(highlights(raw)).toMatchObject({
    amounts: 2,
    rates: 1,
    details: ['Subtotal $40.00', 'Balance USD 42', 'Tax 5%'],
  })
  expect(parseText(raw)).toMatchObject({ strategy: null, total: null, filled: null, net: null })
})

test('WebGPU validates generated text, including malformed answers and invalid counts', () => {
  const raw = JSON.stringify({ strategy: 'Flash', total: 47, filled: '0', net: '+$19.99' })
  expect(parseVision('```json\n' + raw + '\n```')).toMatchObject({
    strategy: 'Flash',
    total: 47,
    filled: 0,
    net: '+19.99',
  })
  expect(parseVision('{"total":4,"filled":5,"net":12}')).toMatchObject({
    total: null,
    filled: null,
    net: null,
  })
  for (const raw of ['<script>', '[]', 'null', 'false', '{}', '{"net": "+1.0","total":false}'])
    expect(parseVision(raw)).toEqual({ strategy: null, total: null, filled: null, net: null, raw })
})
