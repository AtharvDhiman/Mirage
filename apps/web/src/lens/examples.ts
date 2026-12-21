import flash from '../../../../tools/vision/examples/flash.png'
import harbor from '../../../../tools/vision/examples/harbor.png'
import covered from '../../../../tools/vision/examples/covered.png'
import reversed from '../../../../tools/vision/examples/reversed.png'
import ticket from '../../../../tools/vision/examples/ticket.png'
import blurred from '../../../../tools/vision/examples/blurred.png'
import clipped from '../../../../tools/vision/examples/clipped.png'
import baseline from '../../../../tools/vision/results.json'
import extra from '../../../../tools/vision/challenge-results.json'
import { valid } from './review'

const cards = [
  ['flash', 'Flash · 100 followers', flash],
  ['harbor', 'Harbor · 100 followers', harbor],
  ['covered', 'Hidden net · 12 followers', covered],
  ['reversed', 'Flipped sign · 100 followers', reversed],
  ['ticket', 'Compact layout · 37 followers', ticket],
  ['blurred', 'Blurred receipt · 100 followers', blurred],
  ['clipped', 'Cropped amount · 37 followers', clipped],
] as const

const readings: Record<string, unknown> = { ...baseline, ...extra }
export const examples = cards.map(([id, title, image]) => {
  const reading = readings[id]
  if (!valid(reading)) throw Error('Invalid recorded example ' + id)
  return { title, image, reading }
})
