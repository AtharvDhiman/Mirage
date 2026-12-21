import { expect, test, type Page } from '@playwright/test'
import type {
  WalletAccount,
  WalletEventsWindow,
  WindowAppReadyEventAPI,
  WalletWithFeatures,
} from '@wallet-standard/base'
import type {
  StandardConnectFeature,
  StandardEventsFeature,
  StandardEventsListeners,
  StandardDisconnectFeature,
} from '@wallet-standard/features'
import type { SolanaSignTransactionFeature } from '@solana/wallet-standard-features'
import bs58 from 'bs58'

test.use({ isMobile: true, hasTouch: true, viewport: { width: 360, height: 760 } })

type Adapter = WalletWithFeatures<
  StandardConnectFeature &
    StandardEventsFeature &
    StandardDisconnectFeature &
    SolanaSignTransactionFeature
>
const keys = [7, 9].map((byte) => {
  const bytes = new Uint8Array(32).fill(byte)
  return { bytes: [...bytes], address: bs58.encode(bytes) }
})

// Public bytes only. Never sign or submit. Mock the RPC reads that precede a wallet request.
async function setup(page: Page, late = false) {
  const context = { slot: 100 }
  const reads: Record<string, unknown> = {
    getGenesisHash: 'EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG',
    getAccountInfo: {
      context,
      value: {
        executable: true,
        lamports: 1,
        data: ['', 'base64'],
        rentEpoch: 0,
        owner: 'BPFLoaderUpgradeab1e11111111111111111111111',
      },
    },
    getLatestBlockhash: {
      context,
      value: {
        blockhash: '11111111111111111111111111111111',
        lastValidBlockHeight: 200,
      },
    },
  }
  await page.route('https://**/*', async (route) => {
    if (new URL(route.request().url()).hostname !== 'api.devnet.solana.com') return route.abort()
    const { id, method } = route.request().postDataJSON()
    expect(Object.hasOwn(reads, method)).toBe(true)
    await route.fulfill({ json: { id, jsonrpc: '2.0', result: reads[method] } })
  })
  await page.addInitScript(
    ({ keys, late }) => {
      if (location.hostname !== '127.0.0.1') return
      const chains = ['solana:devnet', 'solana:mainnet'] as const
      const accounts = keys.map(
        ({ address, bytes }): WalletAccount => ({
          address,
          publicKey: Uint8Array.from(bytes),
          chains,
          features: ['solana:signTransaction'],
        }),
      )
      let account = accounts[0]
      const listeners = new Set<StandardEventsListeners['change']>()
      function switchAccount() {
        account = accounts[1]
        for (const listener of listeners) listener({ accounts: [account] })
      }
      window.addEventListener('test-switch', switchAccount)
      const wallet: Adapter = {
        version: '1.0.0',
        name: 'Test adapter',
        chains,
        icon: 'data:image/svg+xml;base64,PHN2Zy8+',
        get accounts() {
          return [account]
        },
        features: {
          'standard:connect': { version: '1.0.0', connect: async () => ({ accounts: [account] }) },
          'standard:events': {
            version: '1.0.0',
            on: (_, listener) => {
              listeners.add(listener)
              return () => {
                listeners.delete(listener)
              }
            },
          },
          'standard:disconnect': {
            version: '1.0.0',
            disconnect: async () => {
              document.documentElement.dataset.disconnected = 'yes'
            },
          },
          'solana:signTransaction': {
            version: '1.0.0',
            supportedTransactionVersions: ['legacy', 0],
            signTransaction: async (...items) => {
              const request = items[0]
              if (
                items.length !== 1 ||
                request.chain !== 'solana:devnet' ||
                request.account !== account ||
                !(request.transaction instanceof Uint8Array) ||
                request.transaction[0] !== 1 ||
                request.transaction[65] !== 1
              )
                throw Error('Expected a single legacy Devnet request for the selected account.')
              const result = document.documentElement.dataset.reply
              if (!result) throw Error('User rejected the request.')
              if (result === 'switch') switchAccount()
              return [{ signedTransaction: request.transaction }]
            },
          },
        },
      }
      function install(api: WindowAppReadyEventAPI) {
        api.register({ ...wallet, name: 'Mainnet only', chains: ['solana:mainnet'] })
        api.register({
          ...wallet,
          name: 'Versioned only',
          features: {
            ...wallet.features,
            'solana:signTransaction': {
              ...wallet.features['solana:signTransaction'],
              supportedTransactionVersions: [0],
            },
          },
        })
        api.register(wallet)
      }
      if (late)
        window.addEventListener('test-install', () => {
          window.dispatchEvent(
            new CustomEvent('wallet-standard:register-wallet', { detail: install }),
          )
        })
      else
        (window as WalletEventsWindow).addEventListener('wallet-standard:app-ready', (e) =>
          install(e.detail),
        )
    },
    { keys, late },
  )
  await page.goto('/arena.html#/arena/create')
  if (late) {
    await expect(page.getByText(/No compatible wallet detected/)).toBeVisible()
    await page.evaluate(() => window.dispatchEvent(new Event('test-install')))
  }
  const connect = page.getByRole('button', { name: 'Connect Test adapter' })
  const create = page.getByRole('button', { name: 'Create Devnet room' })
  await expect(connect).toBeVisible()
  await expect(page.getByRole('button', { name: /^Connect / })).toHaveCount(1)
  await expect(create).toBeDisabled()
  await connect.tap()
  await expect(page.getByText(keys[0].address)).toBeVisible()
  await expect(create).toBeEnabled()
  return { connect, create }
}

test('late wallet injection, account switch, reconnect and disconnect on touch', async ({
  page,
}) => {
  const { connect, create } = await setup(page, true)
  await page.evaluate(() => window.dispatchEvent(new Event('test-switch')))
  await expect(page.getByRole('alert')).toContainText('Wallet changed')
  await expect(page.getByText(/Connected on Devnet/)).toHaveCount(0)
  await expect(create).toBeDisabled()
  await connect.tap()
  await expect(page.getByText(keys[1].address)).toBeVisible()
  await expect(page.getByText(/Connected on Devnet/)).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0)
  await page.getByRole('button', { name: 'Disconnect' }).tap()
  await expect(page.locator('html')).toHaveAttribute('data-disconnected', 'yes')
  await expect(page.getByText(/Connected on Devnet/)).toHaveCount(0)
  await expect(create).toBeDisabled()
})

test('reject, missing signature and account switch during approval never submit or offer a phantom room', async ({
  page,
}) => {
  const { create } = await setup(page)
  for (const [reply, error] of [
    ['', 'Signature cancelled'],
    ['unsigned', 'omitted a required signature'],
    ['switch', 'Wallet account changed'],
  ]) {
    await page.evaluate((reply) => {
      document.documentElement.dataset.reply = reply
    }, reply)
    await create.tap()
    await expect(page.getByRole('alert')).toContainText(error)
    await expect(page.getByRole('link', { name: /Check last room/ })).toHaveCount(0)
  }
  await expect(create).toBeDisabled()
})
