// Injected into the loopback QA build only. The browser receives public addresses only.
export function install({ address, pub }) {
  if (location.origin !== 'http://127.0.0.1:4210') return
  const chains = ['solana:devnet']
  const account = {
    address,
    publicKey: Uint8Array.from(pub),
    chains,
    features: ['solana:signTransaction'],
  }
  const wallet = {
    version: '1.0.0',
    name: 'Arena test',
    chains,
    accounts: [account],
    icon: 'data:image/svg+xml,<svg/>',
    features: {
      'standard:connect': { version: '1.0.0', connect: async () => ({ accounts: [account] }) },
      'standard:events': { version: '1.0.0', on: () => () => {} },
      'solana:signTransaction': {
        version: '1.0.0',
        supportedTransactionVersions: ['legacy'],
        signTransaction: async (...items) => {
          if (items.length !== 1 || items[0].chain !== 'solana:devnet')
            throw Error('Only one Devnet instruction.')
          const bridge = window
          return [
            {
              signedTransaction: Uint8Array.from(
                await bridge.approveArenaTest([...items[0].transaction]),
              ),
            },
          ]
        },
      },
    },
  }
  window.addEventListener('wallet-standard:app-ready', (event) => event.detail.register(wallet))
}
