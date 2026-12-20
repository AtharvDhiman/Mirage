import flash from '../../../../tools/vision/examples/flash.png'
import harbor from '../../../../tools/vision/examples/harbor.png'
import covered from '../../../../tools/vision/examples/covered.png'
import readings from '../../../../tools/vision/results.json'

const cards = [
  ['flash', 'Flash · 100 followers', flash],
  ['harbor', 'Harbor · 100 followers', harbor],
  ['covered', 'Hidden net · 12 followers', covered],
] as const

export const examples = cards.map(([id, title, image]) => {
  const reading = readings[id]
  const strategy: 'Flash' | 'Harbor' | null =
    reading.strategy === 'Flash' || reading.strategy === 'Harbor' ? reading.strategy : null
  return { title, image, reading: { ...reading, strategy } }
})
