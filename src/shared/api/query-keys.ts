import type { CatalogSearch } from '@/shared/contracts'

export type CatalogQueryParams = Omit<CatalogSearch, 'clean'>

export const queryKeys = {
  nfts: {
    all: ['nfts'] as const,
    list: (params: CatalogQueryParams) => ['nfts', params] as const,
    detail: (idOrSlug: string) => ['nft-detail', idOrSlug] as const,
  },
  cart: {
    byOwner: (ownerScope: string) => ['cart', ownerScope] as const,
    quote: (ownerScope: string, network: string, couponCode: string | null) =>
      ['cart-quote', ownerScope, network, couponCode] as const,
  },
  favorites: {
    byUser: (userId: string) => ['favorites', userId] as const,
  },
  profile: {
    byUser: (userId: string) => ['profile', userId] as const,
  },
  wallets: {
    byUser: (userId: string) => ['wallets', userId] as const,
  },
  orders: {
    list: (userId: string) => ['orders', userId] as const,
    detail: (userId: string, orderId: string) => ['orders', userId, orderId] as const,
  },
  session: {
    current: ['session'] as const,
  },
  scenario: {
    current: ['mock-scenario'] as const,
  },
} as const
