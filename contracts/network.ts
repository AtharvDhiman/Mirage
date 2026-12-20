export const ELYSIUM = {
  id: 99801,
  name: 'Elysium Testnet',
  nativeCurrency: { name: 'HYPE', symbol: 'HYPE', decimals: 18 },
  rpcUrls: { default: { http: ['https://testnet-rpc.elysium.kinetiq.xyz'] } },
  blockExplorers: { default: { name: 'Elysium', url: 'https://elysium.kinetiq.xyz/testnet-explorer' } },
  testnet: true
} as const

export function guard(id: number) {
  if (id !== ELYSIUM.id) throw new Error('Wrong network. Expected Elysium Testnet 99801.')
}

export const blocked = 'No reviewed EL1Read testnet ABI, spot mapping and source units. Native captures are disabled.'
