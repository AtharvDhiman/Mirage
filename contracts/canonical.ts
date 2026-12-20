import {
  decodeAbiParameters, decodeEventLog, encodeAbiParameters, keccak256,
  parseAbi, parseAbiParameters, stringToHex, type Address, type Hex
} from 'viem'

export const bookAbi = parseAbiParameters([
  'struct Level { uint64 price; uint64 size; }',
  'struct Book { bytes32 market; uint16 adapterVersion; uint8 priceDecimals; uint8 sizeDecimals; uint64 sourceBlock; uint32 stamp; bool asksComplete; bool bidsComplete; Level[] asks; Level[] bids; }',
  'Book'
])
const policy = 'struct Policy { uint64 nonce; bytes32 strategy; bytes32 market; uint64 referencePrice; uint64 lot; uint64 cap; uint32 entryAt; uint32 exitAt; uint32 window; uint32 maxAge; uint16 feeBps; uint16 maxN; }'
const idAbi = parseAbiParameters([policy,'string, uint256, address, address, bytes32, bytes32, Policy'])
const events = parseAbi([
  policy,
  'struct Decision { uint80 units; uint16 accepted; bool complete; uint8 reason; }',
  'struct Capture { bytes32 digest; uint64 sourceBlock; uint32 stamp; uint32 observedAt; uint32 lag; Decision result; }',
  'event Registered(bytes32 indexed id, address indexed issuer, bytes32 config, Policy policy)',
  'event Captured(bytes32 indexed id, uint8 indexed phase, bytes canonicalBook, Capture observation, uint16 closedLowerBound)'
])
export const registered = (log:RawLog) => decodeEventLog({abi:events,eventName:'Registered',...log,strict:true}).args
export const captured = (log:RawLog) => decodeEventLog({abi:events,eventName:'Captured',...log,strict:true}).args
export type RawLog = {topics:[Hex,Hex,Hex];data:Hex}
export type Policy = ReturnType<typeof registered>['policy']
export const decodeBook = (data:Hex) => decodeAbiParameters(bookAbi,data)[0]
export type Book = ReturnType<typeof decodeBook>
export const encodeBook = (book:Book) => encodeAbiParameters(bookAbi,[book])
export const tag = (value:string) => keccak256(stringToHex(value))
export const localMarket = tag('mirage.local.spot.v1')
export const reasons = ['RequestedMet','CapExceeded','Exhausted','UnknownDepth']

export function configId(chain:number, adapter:Address, book:Book) {
  return keccak256(encodeAbiParameters(
    parseAbiParameters('string,uint256,address,bytes32,uint8,uint8,uint16'),
    ['mirage.source.v1',BigInt(chain),adapter,book.market,book.priceDecimals,book.sizeDecimals,book.adapterVersion]))
}
export function signalId(chain:number, registry:Address, issuer:Address, config:Hex, p:Policy) {
  return keccak256(encodeAbiParameters(idAbi,['mirage.signal.v1',BigInt(chain),registry,issuer,tag('mirage.queue.v1'),config,p]))
}
export function captureId(chain:number, registry:Address, config:Hex, id:Hex, phase:number, book:Book) {
  return keccak256(encodeAbiParameters(
    parseAbiParameters('string,uint256,address,bytes32,bytes32,uint8,bytes'),
    ['mirage.capture.v1',BigInt(chain),registry,config,id,phase,encodeBook(book)]))
}

// Recompute on the published book, independently of Solidity and the UI.
export function capacity(levels:Book['asks'], complete:boolean, cap:bigint | null, lot:bigint, n:number) {
  const eligible = levels.filter(l=>cap === null || l.price <= cap)
  const units = eligible.reduce((total,l)=>total + l.size, 0n)
  const accepted = units / lot >= BigInt(n) ? n : Number(units / lot)
  const reason = accepted === n ? 0 : eligible.length < levels.length ? 1 : complete ? 2 : 3
  return {units,accepted,complete:reason !== 3,reason}
}
