import { execFileSync, spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { asImport, parseSignal, receipt, sample, summary, verifyReceipt } from './index.ts'
import type { Receipt } from './index.ts'
import { MAX_FILE } from '../engine/index.ts'

const original = receipt(sample(),100)

it('round trips on repeated import, protects exact fixture labels and emits readable text', () => {
  expect(original.schema).toBe('mirage.receipt.v1')
  expect(original.digest).toBe('0x628d913276e16bd970222516920af7e4212e5f4bd22e336942d2d28a3ba7da91')
  for (const record of [original, receipt(sample('Harbor'),11), receipt(sample('Flash','sweep'),10),
    receipt(sample('Flash','crossing',{feeBps:30}),1,'abcdef1234'), receipt(sample('Flash','thin'),100)]) {
    const first = verifyReceipt(JSON.stringify(record))
    const second = verifyReceipt(JSON.stringify(first.receipt,null,2))
    expect(first.fixtureMatch).toBe(true)
    expect(second.receipt).toEqual(record)
    expect(second.replay.at(record.n).net.toString()).toBe(record.aggregate.net)
    expect(summary(record)).toContain(record.digest)
  }
})

it('rejects edits and all chain coordinates on offline evidence', () => {
  const altered: ((record:Receipt) => void)[] = [
    r => {r.signal.entry.asks[0].size = '7'},
    r => {r.signal.id = 'replaced'},
    r => {r.signal.market.source = 'import'},
    r => {r.signal.fixture = null},
    r => {r.signal.policy.feeBps = 100},
    r => {r.signal.entry.sourceBlock = '12'; r.signal.exit.sourceBlock = '11'},
    r => {r.signal.exit.localBlock = '9'},
    r => {r.signal.entry.timestamp -= 300},
    r => {r.aggregate.net = '1'},
    r => {r.revision = '1234567'},
    r => {r.n--},
    r => {r.digest = '0x' + '0'.repeat(64)},
    r => Object.assign(r.signal,{model:'mirage.queue.v2'}),
    r => Object.assign(r.signal.market,{source:'testnet'}),
    r => Object.assign(r.signal,{registry:'0x'+'2'.repeat(40)}),
    r => Object.assign(r,{transactionHash:'0x'+'3'.repeat(64)}),
    r => Object.assign(r,{chain:{address:'0x'+'4'.repeat(40)}}),
    r => Object.assign(r,{schema:'mirage.receipt.v2'}),
    r => Object.assign(r.aggregate,{trusted:true})
  ]
  for (const mutate of altered) {
    const copy = structuredClone(original)
    mutate(copy)
    expect(() => verifyReceipt(JSON.stringify(copy))).toThrow()
  }
  expect(() => verifyReceipt(JSON.stringify(original).replace('"n":100','"n":100.0000000000000001'))).toThrow()
})

it('requires explicit untrusted provenance for edited signal files', () => {
  const signal = sample()
  signal.entry.asks[0].size = '17'
  expect(() => receipt(signal,5)).toThrow(/mismatch/)
  expect(() => parseSignal(JSON.stringify(signal))).toThrow(/mismatch/)
  const imported = parseSignal(JSON.stringify(asImport(signal)))
  const record = receipt(imported,5)
  expect(verifyReceipt(JSON.stringify(record)).fixtureMatch).toBe(false)
  expect(summary(record)).toContain('Unverified paper import')
  imported.entry.asks[0].size = '1'
  expect(record.signal.entry.asks[0].size).toBe('17')
  const equalPrices = structuredClone(record)
  equalPrices.signal.entry.asks[0].size = '16'
  equalPrices.signal.entry.asks.unshift({price:'10000',size:'1'})
  expect(() => verifyReceipt(JSON.stringify(equalPrices))).toThrow(/mismatch/)
})

it('rejects overlarge, malformed, unsafe and unsupported data before replay', () => {
  for (const text of ['{','[]','null', '<script>alert()</script>', ' '.repeat(MAX_FILE+1), '€'.repeat(MAX_FILE/2)]) {
    expect(() => parseSignal(text)).toThrow()
    expect(() => verifyReceipt(text)).toThrow()
  }
  const imported = asImport(sample())
  imported.entry.asks = Array.from({length:17},() => ({price:'10000', size:'1'}))
  expect(() => parseSignal(JSON.stringify(imported))).toThrow()
  imported.entry.asks = [{price:'1'.repeat(100),size:'1'}]
  expect(() => parseSignal(JSON.stringify(imported))).toThrow()
  imported.entry.asks = []
  imported.name = '<img rel="icon">'
  expect(() => parseSignal(JSON.stringify(imported))).toThrow()
  expect(() => parseSignal('{"__proto__":{"source":"testnet"}}')).toThrow()
})

it('verifies the example through the same CLI as external users and rejects a wrong document', () => {
  const command = ['--import','tsx','tools/receipt.ts']
  const path = 'evidence/mirage-flash-100.json'
  const expected = verifyReceipt(readFileSync(path,'utf-8')).receipt
  const output = execFileSync(process.execPath,[...command,path],{encoding:'utf-8'})
  expect(output).toContain('Local replay matched.')
  expect(output).toContain(expected.digest)
  const sampleText = execFileSync(process.execPath,[...command,'--sample','Flash','100'],{encoding:'utf-8'})
  expect(JSON.parse(sampleText)).toEqual(original)
  const paper = execFileSync(process.execPath,[...command,'--signal','evidence/mirage-agent.json','9'],{encoding:'utf-8'})
  expect(verifyReceipt(paper).fixtureMatch).toBe(false)
  const negative = spawnSync(process.execPath,[...command,'evidence/mirage-agent.json'],{encoding:'utf-8'})
  expect(negative.status).toBe(1)
  expect(negative.stderr).toContain('Verification failed.')
},60_000)
