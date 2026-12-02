import { z } from 'zod'
import { isValidEthDecimal } from '@/shared/lib/eth-math'

export const EthDecimalSchema = z
  .string()
  .refine((val) => isValidEthDecimal(val), { message: 'Valor em ETH inválido.' })

export const NftCategorySchema = z.enum([
  'digital-art',
  'photography',
  'music',
  '3d-art',
  'collectibles',
  'generative',
  'gaming',
  'memberships',
  'utility',
])

export type NftCategory = z.infer<typeof NftCategorySchema>

export const NFT_CATEGORY_LABELS: Record<NftCategory, string> = {
  'digital-art': 'Arte digital',
  photography: 'Fotografia',
  music: 'Música',
  '3d-art': 'Arte 3D',
  collectibles: 'Colecionáveis',
  generative: 'Generativa',
  gaming: 'Jogos',
  memberships: 'Assinaturas',
  utility: 'Utilidade',
}

export const BlockchainNetworkSchema = z.enum(['ethereum', 'polygon', 'solana'])

export type BlockchainNetwork = z.infer<typeof BlockchainNetworkSchema>

export const NETWORK_LABELS: Record<BlockchainNetwork, string> = {
  ethereum: 'Ethereum',
  polygon: 'Polygon',
  solana: 'Solana',
}

export const NETWORK_FEE_ETH: Record<BlockchainNetwork, string> = {
  ethereum: '0.016',
  polygon: '0.002',
  solana: '0.001',
}

export const NftTabSchema = z.enum(['all', 'new', 'trending'])
export type NftTab = z.infer<typeof NftTabSchema>

export const NftSortSchema = z.enum(['recent', 'price_asc', 'price_desc', 'popular'])
export type NftSort = z.infer<typeof NftSortSchema>

export const NftEditionLabelSchema = z.enum(['1/1', '1/10', '1/50', 'ABERTA'])
export type NftEditionLabel = z.infer<typeof NftEditionLabelSchema>

export const NftEditionSchema = z.object({
  id: z.string(),
  label: NftEditionLabelSchema,
  priceEth: EthDecimalSchema,
  compareAtPriceEth: EthDecimalSchema.optional(),
  totalSupply: z.number().int().positive().nullable(),
  availableSupply: z.number().int().min(0),
})

export type NftEdition = z.infer<typeof NftEditionSchema>

export const NftItemSchema = z.object({
  id: z.string(),
  slug: z.string(),
  tokenId: z.string(),
  title: z.string(),
  collectionName: z.string(),
  creatorName: z.string(),
  royaltyBps: z.number().int().min(0).max(2500),
  contractAddress: z.string(),
  category: NftCategorySchema,
  network: BlockchainNetworkSchema,
  isNewRelease: z.boolean(),
  isTrending: z.boolean(),
  isFeatured: z.boolean(),
  rating: z.number().min(0).max(5),
  reviewCount: z.number().int().min(0),
  shortBio: z.string(),
  description: z.string(),
  attributes: z.array(z.string()),
  imageUrl: z.string(),
  gallery: z.array(z.string()).min(1),
  editions: z.array(NftEditionSchema).min(1),
  primaryPriceEth: EthDecimalSchema,
  compareAtPriceEth: EthDecimalSchema.optional(),
  version: z.number().int().min(1),
  createdAt: z.string(),
  updatedAt: z.string(),
})

export type NftItem = z.infer<typeof NftItemSchema>

function parseMultiEnumParam<T extends string>(
  raw: unknown,
  allowedValues: readonly T[],
): T[] {
  const allowedSet = new Set<string>(allowedValues)
  const tokens = Array.isArray(raw)
    ? raw.flatMap((entry) => (typeof entry === 'string' ? entry.split(',') : []))
    : typeof raw === 'string'
      ? raw.split(',')
      : []

  const unique = new Set<T>()
  for (const token of tokens) {
    const trimmed = token.trim()
    if (allowedSet.has(trimmed)) {
      unique.add(trimmed as T)
    }
  }
  return Array.from(unique)
}

export const CatalogSearchSchema = z.object({
  q: z.string().catch(''),
  categories: z
    .preprocess((val) => parseMultiEnumParam(val, NftCategorySchema.options), z.array(NftCategorySchema))
    .catch([]),
  networks: z
    .preprocess(
      (val) => parseMultiEnumParam(val, BlockchainNetworkSchema.options),
      z.array(BlockchainNetworkSchema),
    )
    .catch([]),
  tab: NftTabSchema.catch('all'),
  minPrice: z.string().optional().catch(undefined),
  maxPrice: z.string().optional().catch(undefined),
  sort: NftSortSchema.catch('recent'),
  page: z.coerce.number().int().min(1).catch(1),
  clean: z.coerce.number().optional().catch(undefined),
})

export type CatalogSearch = z.infer<typeof CatalogSearchSchema>

export interface CatalogSearchInput {
  q?: string
  categories?: NftCategory[] | string
  networks?: BlockchainNetwork[] | string
  tab?: NftTab
  minPrice?: string
  maxPrice?: string
  sort?: NftSort
  page?: number
  clean?: number
}

export const CatalogFacetsSchema = z.object({
  categories: z.record(NftCategorySchema, z.number().int().min(0)),
  networks: z.record(BlockchainNetworkSchema, z.number().int().min(0)),
  minPriceEth: EthDecimalSchema,
  maxPriceEth: EthDecimalSchema,
})

export type CatalogFacets = z.infer<typeof CatalogFacetsSchema>

export const CatalogResponseSchema = z.object({
  items: z.array(NftItemSchema),
  total: z.number().int().min(0),
  page: z.number().int().min(1),
  pageSize: z.number().int().min(1),
  totalPages: z.number().int().min(1),
  facets: CatalogFacetsSchema,
})

export type CatalogResponse = z.infer<typeof CatalogResponseSchema>

export const NftDetailResponseSchema = z.object({
  nft: NftItemSchema,
  related: z.array(NftItemSchema),
})

export type NftDetailResponse = z.infer<typeof NftDetailResponseSchema>
