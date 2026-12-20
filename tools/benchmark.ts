import { mkdirSync, writeFileSync } from 'node:fs'
import { cpus } from 'node:os'
import { sample } from '../packages/data/samples.ts'
import { replay } from '../packages/engine/index.ts'

function measure(scenario: 'crossing' | 'steady') {
  const signal = sample('Flash', scenario)
  const repetitions = 9
  const buildMs: number[] = []
  const scanMs: number[] = []
  const round = (time: number) => Number(time.toFixed(3))
  for (let i = -2; i < repetitions; i++) {
    const start = performance.now()
    const run = replay(signal)
    const matched = performance.now()
    let available = 0
    for (let n = 1; n <= 10_000; n++) available += Number(run.at(n).rankable)
    const end = performance.now()
    if (available !== 10_000 || run.at(10_000).filled !== (scenario === 'steady' ? 10_000 : 20))
      throw new Error('Unexpected benchmark result.')
    if (i >= 0) {
      buildMs.push(round(matched - start))
      scanMs.push(round(end - matched))
    }
  }
  const median = (values: number[]) => [...values].sort((a,b) => a - b)[Math.floor(values.length / 2)]
  return {scenario, medianBuildMs: median(buildMs), medianScanMs: median(scanMs), buildMs, scanMs}
}

const benchmark = {
  utc: new Date().toISOString(),
  environment: {node: process.version, platform: process.platform, arch: process.arch, logicalCores: cpus().length},
  description: 'One 10,000-person Flash replay, then all prefix queries. Node wall time, two warm-ups. No render time.',
  samples: [measure('crossing'), measure('steady')]
}
mkdirSync('evidence', {recursive: true})
writeFileSync('evidence/benchmark.json', JSON.stringify(benchmark, null, 2) + '\n')
console.log(JSON.stringify(benchmark, null, 2))
