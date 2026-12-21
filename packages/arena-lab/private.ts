import '../arena-client/runtime.ts'
import {
  getAuthToken,
  getPermissionStatus,
  verifyTeeRpcIntegrity,
} from '@magicblock-labs/ephemeral-rollups-sdk'
import { PublicKey } from '@solana/web3.js'

const endpoint = 'https://devnet-tee.magicblock.app'
export const teeValidator = new PublicKey('MTEWGuqxUpYZGFJQcp8tLN7x5v9BSeoFHYWQQ3n3xzo')
export const privateProgram = new PublicKey('DsTrEQR8TANCSVnfyg3aiwKPXaa4wgrbcnFonoeZf7CS')
export function exactAccess(expected: string, allowed?: string[]) {
  if (allowed?.length !== 1 || allowed[0] !== expected)
    throw Error('Expected exactly the seated owner')
}

export async function attest() {
  let timeout: ReturnType<typeof setTimeout> | undefined
  try {
    await Promise.race([
      verifyTeeRpcIntegrity(endpoint),
      new Promise<never>((_, reject) => {
        timeout = setTimeout(() => reject(Error('Attestation timed out')), 15000)
      }),
    ])
    const identity = await rpc(endpoint, 'getIdentity')
    if (identity?.identity !== teeValidator.toBase58()) throw Error('Unexpected TEE validator')
    return endpoint
  } finally {
    clearTimeout(timeout)
  }
}

async function rpc(url: string, method: string, params: unknown[] = []) {
  try {
    const response = await fetch(url, {
      method: 'POST',
      credentials: 'omit',
      cache: 'no-store',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
      signal: AbortSignal.timeout(8000),
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', method, params, id: 1 }),
    })
    const payload = await response.json()
    if (!response.ok || payload?.error || payload?.id !== 1 || !('result' in payload)) throw Error()
    return payload.result
  } catch {
    throw Error('TEE request could not be confirmed. Check the account before retrying.')
  }
}

export async function privateAvailable() {
  const base = 'https://api.devnet.solana.com'
  if ((await rpc(base, 'getGenesisHash')) !== 'EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG')
    throw Error('Wrong Solana network.')
  const info = await rpc(base, 'getAccountInfo', [
    privateProgram.toBase58(),
    { encoding: 'base64', commitment: 'finalized', dataSlice: { offset: 0, length: 0 } },
  ])
  return info?.value?.executable === true
}

// The token is kept inside the adapter and expires with the wallet authorization.
// Never put it in a room URL, storage, an exception, or the returned data.
export async function privateChannel(
  owner: PublicKey,
  signMessage: (m: Uint8Array) => Promise<Uint8Array>,
) {
  await attest()
  const { token, expiresAt } = await getAuthToken(endpoint, owner, signMessage).catch(() => {
    throw Error('TEE login unavailable or declined')
  })
  let url = endpoint + '?token=' + encodeURIComponent(token)
  function current() {
    if (!url || !Number.isSafeInteger(expiresAt) || Date.now() >= expiresAt)
      throw Error('Private authorization expired')
    return url
  }
  async function read(account: PublicKey) {
    try {
      const { authorizedUsers } = await getPermissionStatus(current(), account)
      exactAccess(owner.toBase58(), authorizedUsers)
      const value = (
        await rpc(current(), 'getAccountInfo', [account.toBase58(), { encoding: 'base64' }])
      )?.value
      if (
        value?.owner !== privateProgram.toBase58() ||
        value.executable ||
        value.data?.[1] !== 'base64'
      )
        throw Error()
      return Uint8Array.from(atob(value.data[0]), (v) => v.charCodeAt(0))
    } catch {
      throw Error('Private account unavailable or access policy rejected')
    }
  }
  return {
    close() {
      url = ''
    },
    read,
    latest: async () =>
      (await rpc(current(), 'getLatestBlockhash', [{ commitment: 'confirmed' }]))?.value
        ?.blockhash as string,
    send: async (base64: string) =>
      (await rpc(current(), 'sendTransaction', [
        base64,
        { encoding: 'base64', skipPreflight: false, maxRetries: 0 },
      ])) as string,
  }
}
