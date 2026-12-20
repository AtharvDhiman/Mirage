import { readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import type { Abi, Hex } from 'viem'

interface Compiled {
  abi: Abi
  evm: { bytecode: {object:string}; deployedBytecode: {object:string} }
}
interface Output {
  contracts:Record<string, Record<string,Compiled>>
  errors?:{severity:string;formattedMessage:string}[]
}
export interface Artifact { abi:Abi; bytecode:Hex; runtimeBytes:number }

// Use the pinned npm compiler offline. No downloads via Hardhat's compiler tasks.
export function compile() {
  const solc: {version():string;compile(input:string):string} = createRequire(import.meta.url)('solc')
  const version = solc.version()
  if (!version.startsWith('0.8.30+')) throw new Error('Unexpected Solidity compiler')
  const files = ['MirageRegistry.sol','local/Rehearsal.sol']
  const sources = Object.fromEntries(files.map(name => [name, {
    content:readFileSync('contracts/'+name,'utf8').replace(/\r\n/g,'\n')
  }]))
  const settings = {
    optimizer:{enabled:true,runs:200},evmVersion:'cancun',viaIR:true,
    outputSelection:{'*':{'*':['abi','evm.bytecode.object','evm.deployedBytecode.object']}}
  }
  const result:Output = JSON.parse(solc.compile(JSON.stringify({language:'Solidity',sources,settings})))
  const errors = result.errors?.filter(e => e.severity === 'error')
  if (errors?.length) throw new Error(errors.map(e=>e.formattedMessage).join('\n'))
  const artifacts: Record<string, Artifact> = {}
  for (const file of files) {
    for (const [name, {abi,evm}] of Object.entries(result.contracts[file])) {
      artifacts[name] = {abi,bytecode:('0x'+evm.bytecode.object) as Hex,runtimeBytes:evm.deployedBytecode.object.length/2}
    }
  }
  return {artifacts,version}
}

export function emitAbis(artifacts:Record<string,Artifact>) {
  for (const name of ['MirageRegistry','LocalRegistry','ISpotBook']) {
    writeFileSync('contracts/'+name+'.abi.json', JSON.stringify(artifacts[name].abi,null,2)+'\n')
  }
}
