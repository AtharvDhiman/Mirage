import { expect, test } from 'vitest'
import { nextPhase, result, round } from '../apps/web/src/pulse/game'

test('every supported order book has exactly one strict crossover by follower 20', () => {
  for (let cheap = 5; cheap <= 12; cheap++) {
    const game = round(cheap)
    expect(game.first).toBe(Math.floor((cheap * 10) / 7) + 1)
    for (let i = 0; i <= 20; i++) {
      expect(game.flash[i]).toBe(Math.min(i, cheap) * 0.5 - Math.max(0, i - cheap) * 0.5)
      expect(game.harbor[i]).toBe(i / 5)
      expect(game.harbor[i] > game.flash[i]).toBe(i >= game.first)
    }
  }
  expect(round(8).first).toBe(12)
  expect(() => round(4)).toThrow()
  expect(() => round(13)).toThrow()
})
test('the rate changes elapsed beat phase, scoring uses only the chosen arrival', () => {
  expect(nextPhase(0, 60, 100)).toBe(0.1)
  expect(nextPhase(0, 120, 100)).toBe(0.2)
  expect(nextPhase(0, 200, 5000)).toBe(0.5)
  expect(nextPhase(0.5, 10, 100)).toBe(0.56)
  expect(result(12, 11)).toBe('1 arrival early')
  expect(result(12, 12)).toBe('Right on the flip')
  expect(result(12, 15)).toBe('3 arrivals late')
  expect(result(12, null)).toBe('Time’s up')
})
