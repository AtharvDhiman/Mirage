import { sample } from '../data/index.ts'
import { assess } from './index.ts'
import { operatorProvider } from './operator.ts'

const result = await operatorProvider()()
console.log('CoinGecko context · ' + result.cutoff + ' · ' + result.status)
if (result.status !== 'observed') {
  console.error(result.details.join('\n'))
  process.exitCode = 2
} else {
  console.log('Powered by CoinGecko API · https://www.coingecko.com/en/api')
  console.log(result.coverage + ' · ' + result.source + ' · ' + result.bps + ' bps')
  console.log(result.details.join('\n'))
  const decision = assess(sample(), 1, result)
  console.log('Synthetic Flash · ' + decision.basis + ' · net cents ' + decision.baseline +
    ' → ' + decision.stressed + ' · ' + (decision.pass ? 'Pass' : 'Fail'))
}
