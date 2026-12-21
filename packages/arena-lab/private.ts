import '../arena-client/runtime.ts'
import {
  getAuthToken,
  permissionPdaFromAccount,
  PERMISSION_PROGRAM_ID,
  verifyTeeRpcIntegrity,
} from '@magicblock-labs/ephemeral-rollups-sdk'
import { PublicKey } from '@solana/web3.js'

const endpoint = 'https://devnet-tee.magicblock.app'
class TEEError extends Error {}
export const teeValidator = new PublicKey('MTEWGuqxUpYZGFJQcp8tLN7x5v9BSeoFHYWQQ3n3xzo')
export const privateProgram = new PublicKey('DsTrEQR8TANCSVnfyg3aiwKPXaa4wgrbcnFonoeZf7CS')
export function exactAccess(expected: string, allowed?: string[]) {
  if (allowed?.length !== 1 || allowed[0] !== expected)
    throw Error('Expected exactly the seated owner')
}
// EphemeralPermission::from_bytes in Rust SDK 0.16.2. The first 35 bytes
// identify the card and privacy mode. Each Member adds a flag byte and key.
export function checkGrant(b: Uint8Array, account: PublicKey, owner: PublicKey) {
  if (b.length !== 101 || b[34] !== 1 || !new PublicKey(b.slice(2, 34)).equals(account))
    throw Error('Unexpected access record')
  const members = [35, 68].map((o) => ({ flags: b[o], key: new PublicKey(b.slice(o + 1, o + 33)) }))
  if (b[0] !== 1 || !members.some((m) => m.flags === 0 && m.key.equals(privateProgram)))
    throw Error('Unexpected access record')
  exactAccess(
    owner.toBase58(),
    members.filter((m) => !m.key.equals(privateProgram)).map((m) => m.key.toBase58()),
  )
  if (!members.some((m) => m.key.equals(owner) && m.flags === 2))
    throw Error('Invalid access grant')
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
    if (payload?.error) {
      const code = Number.isInteger(payload.error.code) ? payload.error.code : 0
      const custom =
        payload.error.data?.err?.InstructionError?.[1]?.Custom ??
        Number(
          /(?:custom program error: |Custom\()([0-9a-fx]+)/i.exec(
            JSON.stringify(payload.error),
          )?.[1],
        )
      const reason =
        /permission|not authorized|unauthorized|not allowed|private|access denied/i.test(
          payload.error.message ?? '',
        )
          ? 'denied'
          : 'failed'
      throw new TEEError(
        'TEE ' +
          method +
          ' ' +
          reason +
          ' (' +
          code +
          (Number.isInteger(custom) ? ', program ' + custom : '') +
          ')',
      )
    }
    if (!response.ok || payload?.error || payload?.id !== 1 || !('result' in payload)) throw Error()
    return payload.result
  } catch (error) {
    if (error instanceof TEEError) throw error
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
      const acl = (
        await rpc(current(), 'getAccountInfo', [
          permissionPdaFromAccount(account).toBase58(),
          { encoding: 'base64' },
        ])
      )?.value
      if (
        !acl ||
        acl.owner !== PERMISSION_PROGRAM_ID.toBase58() ||
        acl.executable ||
        acl.data?.[1] !== 'base64'
      )
        throw Error('Missing access control')
      const b = Uint8Array.from(atob(acl.data[0]), (v) => v.charCodeAt(0))
      checkGrant(b, account, owner)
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
    } catch (e) {
      if (
        e instanceof Error &&
        /^(Missing access control|Unexpected access record|Expected exactly the seated owner|Invalid access grant)$/.test(
          e.message,
        )
      )
        throw e
      throw Error('Private account unavailable or access policy rejected')
    }
  }
  return {
    async traceVisibility(signature: string) {
      try {
        const data = await rpc(current(), 'getTransaction', [
          signature,
          { encoding: 'json', maxSupportedTransactionVersion: 0 },
        ])
        if (data === null) return 'hidden'
        if (!data?.transaction) throw Error('Unknown trace visibility')
        const ix = data.transaction.message?.instructions
        if (ix?.some((v: { data?: string }) => !!v.data) || data.meta?.logMessages?.length)
          return 'readable'
        return 'redacted'
      } catch (error) {
        if (error instanceof TEEError && error.message.includes('denied')) return 'denied'
        throw error
      }
    },
    async visibility(account: PublicKey) {
      try {
        const data = await rpc(current(), 'getAccountInfo', [
          account.toBase58(),
          { encoding: 'base64' },
        ])
        if (!data || !('value' in data)) throw Error('Unknown account visibility')
        return data.value === null ? 'hidden' : data.value?.data?.[0] ? 'readable' : 'redacted'
      } catch (error) {
        if (error instanceof TEEError && error.message.includes('denied')) return 'denied'
        throw error
      }
    },
    async status(signature: string) {
      const data = await rpc(current(), 'getSignatureStatuses', [[signature]])
      return data?.value?.[0] as { err: unknown; slot: number } | null
    },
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
