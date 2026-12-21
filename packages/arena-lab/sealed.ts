import { hex } from './market.ts'
import type { Strategy } from '../engine/types.ts'

const domain = 'mirage.sealed.v1'
const uid = () => hex(crypto.getRandomValues(new Uint8Array(16)))
const validChoice = (s: unknown): s is Strategy => s === 'Flash' || s === 'Harbor'
type Seat = 'A' | 'B'
export type Commitment = { room: string; seat: Seat; hash: string }
export type Reveal = { room: string; seat: Seat; choice: Strategy; salt: string }
const bytes = (s: string) => new TextEncoder().encode(s)

export function newRound(now: number) {
  return uid() + '-' + String(now + 120)
}
export function expires(room: string) {
  if (!/^[a-f0-9]{32}-[0-9]{10}$/.test(room)) throw Error('Invalid room code')
  return Number(room.slice(33))
}
export function validUntil(room: string, now: number) {
  const end = expires(room)
  if (now >= end || now < end - 120)
    throw Error('The reveal window is closed. Neither seat scores.')
}
async function bind({ room, seat, choice, salt }: Reveal) {
  if (!validChoice(choice) || !['A', 'B'].includes(seat) || !/^[a-f0-9]{64}$/.test(salt))
    throw Error('Invalid reveal')
  return hex(
    new Uint8Array(
      await crypto.subtle.digest('SHA-256', bytes([domain, room, seat, choice, salt].join('|'))),
    ),
  )
}
export async function commit(room: string, seat: Seat, choice: Strategy, now: number) {
  validUntil(room, now)
  const reveal: Reveal = {
    room,
    seat,
    choice,
    salt: hex(crypto.getRandomValues(new Uint8Array(32))),
  }
  const commitment: Commitment = { room, seat, hash: await bind(reveal) }
  return { commitment, reveal }
}
export function lock(first: Commitment, second: Commitment, now: number) {
  if (
    first.room !== second.room ||
    first.seat !== 'A' ||
    second.seat !== 'B' ||
    ![first.hash, second.hash].every((v) => /^[a-f0-9]{64}$/.test(v))
  )
    throw Error('Both commitments must belong to separate seats in this room.')
  validUntil(first.room, now)
  return Object.freeze({ A: Object.freeze({ ...first }), B: Object.freeze({ ...second }) })
}
export async function verifyPicks(
  pair: ReturnType<typeof lock>,
  a: Reveal,
  b: Reveal,
  now: number,
) {
  validUntil(pair.A.room, now)
  if (
    a.seat !== 'A' ||
    b.seat !== 'B' ||
    pair.A.room !== a.room ||
    pair.B.room !== b.room ||
    (await bind(a)) !== pair.A.hash ||
    (await bind(b)) !== pair.B.hash
  )
    throw Error('Reveal does not match both commitments.')
  return { A: a.choice, B: b.choice }
}
