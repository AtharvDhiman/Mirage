import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import {
  createPublicClient, custom, decodeErrorResult, decodeFunctionResult, encodeDeployData, encodeFunctionData,
  keccak256, numberToHex, type Hex
} from 'viem'
import type { Artifact } from '../compile.ts'
import type { Proof } from '../verify.ts'
import type { RawLog } from '../canonical.ts'

type Tx = {from:Hex;to?:Hex;data:Hex;value:'0x0';gas:Hex}
type Receipt = {
  transactionHash:Hex; blockNumber:Hex; blockHash:Hex; gasUsed:Hex
  status:Hex;contractAddress:Hex|null;logs:(RawLog & {address:Hex})[]
}

// In-process simulator only. Never use a configured network or a wallet from the host.
export async function start() {
  process.env.HARDHAT_CONFIG = resolve('contracts/hardhat.config.cjs')
  process.env.HARDHAT_NETWORK = 'hardhat'
  const hre:typeof import('hardhat') = createRequire(import.meta.url)('hardhat')
  assert.equal(hre.network.name,'hardhat')
  const rpc = <T>(method:string,params:unknown[]=[]) => hre.network.provider.request({method,params}) as Promise<T>
  assert.equal(Number(await rpc('eth_chainId')),31337)
  const [issuer,observer] = await rpc<Hex[]>('eth_accounts')
  const latest = async (block:Hex|'latest'='latest') => Number((await rpc<{timestamp:Hex}>('eth_getBlockByNumber',[block,false])).timestamp)
  const codeHash = async (addr:Hex) => keccak256(await rpc<Hex>('eth_getCode',[addr,'latest']))
  // Exact synthetic clock, independent of process scheduling or current time.
  const mine = (at:number) => rpc('evm_mine',[at])
  function tx(data:Hex,to?:Hex,from:Hex=issuer):Tx {
    return {from,...(to ? {to} : {}), data, value:'0x0',gas:numberToHex(12_000_000)}
  }
  async function send(request:Tx,at?:number) {
    await rpc('evm_setNextBlockTimestamp',[at ?? await latest()+1])
    const hash = await rpc<Hex>('eth_sendTransaction',[request])
    const receipt = await rpc<Receipt>('eth_getTransactionReceipt',[hash])
    assert.equal(receipt.status,'0x1')
    assert.equal(receipt.transactionHash,hash)
    const ref:Proof['deployment'] = {
      tx:hash,block:Number(receipt.blockNumber),blockHash:receipt.blockHash,
      time:await latest(receipt.blockNumber),gas:Number(receipt.gasUsed)
    }
    return {receipt,ref}
  }
  function create(a:Artifact,args:unknown[]=[]) {
    return tx(encodeDeployData({abi:a.abi,bytecode:a.bytecode,args}))
  }
  async function deploy(a:Artifact,args:unknown[]=[]) {
    const request = create(a,args)
    await rpc('eth_call',[request,'latest'])
    const {receipt,ref} = await send(request)
    assert(receipt.contractAddress)
    return {address:receipt.contractAddress,ref}
  }
  async function reject(a:Artifact,request:Tx,reason:string) {
    try {
      await rpc('eth_call',[request,'latest'])
    } catch (error) {
      const data = (error as {data:Hex}).data
      assert(data,'Missing revert payload for '+reason)
      assert.equal(decodeErrorResult({abi:a.abi,data}).errorName,reason)
      return
    }
    assert.fail('Expected '+reason)
  }
  function bind(a:Artifact,to:Hex) {
    const intent = (name:string,args:unknown[]=[],from=issuer) =>
      tx(encodeFunctionData({abi:a.abi,functionName:name,args}),to,from)
    async function read<T>(name:string,args:unknown[]=[]) {
      const data = await rpc<Hex>('eth_call',[intent(name,args),'latest'])
      return decodeFunctionResult({abi:a.abi,functionName:name,data}) as T
    }
    async function write(name:string,args:unknown[],from=issuer,at?:number) {
      const {receipt,ref} = await send(intent(name,args,from),at)
      assert.equal(receipt.logs.length,1)
      const {address,data,topics} = receipt.logs[0]
      assert.equal(address.toLowerCase(),to.toLowerCase())
      return {...ref,log:{data,topics}}
    }
    return {intent,read,write}
  }
  const publicClient = createPublicClient({transport:custom(hre.network.provider,{retryCount:0})})
  return {issuer,observer,latest,mine,bind,create,deploy,reject,send,codeHash,publicClient}
}
