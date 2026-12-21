import { getQuote, source } from '../../../packages/arena-lab/market.ts'
const observation = await getQuote()
console.log(
  JSON.stringify(
    { source, observation, utc: new Date(observation.observed * 1000).toISOString() },
    (_k, v) => (typeof v === 'bigint' ? v.toString() : v),
    2,
  ),
)
