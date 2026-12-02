import { http, HttpResponse } from 'msw'
import {
  BlockchainNetworkSchema,
  CatalogSearchSchema,
  NftCategorySchema,
  type BlockchainNetwork,
  type NftCategory,
} from '@/shared/contracts'
import { compareEth, isValidEthDecimal } from '@/shared/lib/eth-math'
import { getMockDb, jsonError } from '../db'
import { applyNetworkScenario } from '../scenarios'

const PAGE_SIZE = 9

export const nftsHandlers = [
  http.get('*/api/v1/nfts', async ({ request }) => {
    const url = new URL(request.url)
    const rawQuery = url.searchParams.get('q') ?? ''

    const { errorResponse } = await applyNetworkScenario(request, { searchQuery: rawQuery })
    if (errorResponse) return errorResponse

    const rawCategories = url.searchParams
      .getAll('categories')
      .flatMap((v) => v.split(','))
      .filter(Boolean)
    const rawNetworks = url.searchParams
      .getAll('networks')
      .flatMap((v) => v.split(','))
      .filter(Boolean)

    const parsedSearch = CatalogSearchSchema.parse({
      q: rawQuery,
      categories: rawCategories,
      networks: rawNetworks,
      tab: url.searchParams.get('tab') ?? 'all',
      minPrice: url.searchParams.get('minPrice') ?? undefined,
      maxPrice: url.searchParams.get('maxPrice') ?? undefined,
      sort: url.searchParams.get('sort') ?? 'recent',
      page: url.searchParams.get('page') ?? 1,
    })

    const db = getMockDb()

    // Compute full facets over all NFTs for sidebar counters
    const categoryFacets = Object.fromEntries(
      NftCategorySchema.options.map((cat) => [cat, 0]),
    ) as Record<NftCategory, number>
    const networkFacets = Object.fromEntries(
      BlockchainNetworkSchema.options.map((net) => [net, 0]),
    ) as Record<BlockchainNetwork, number>

    let minPriceEth = db.nfts[0]?.primaryPriceEth ?? '0.00'
    let maxPriceEth = db.nfts[0]?.primaryPriceEth ?? '0.00'

    for (const nft of db.nfts) {
      categoryFacets[nft.category] += 1
      networkFacets[nft.network] += 1
      if (compareEth(nft.primaryPriceEth, minPriceEth) < 0) minPriceEth = nft.primaryPriceEth
      if (compareEth(nft.primaryPriceEth, maxPriceEth) > 0) maxPriceEth = nft.primaryPriceEth
    }

    const qLower = parsedSearch.q.trim().toLowerCase()
    const validMin = parsedSearch.minPrice && isValidEthDecimal(parsedSearch.minPrice)
      ? parsedSearch.minPrice
      : null
    const validMax = parsedSearch.maxPrice && isValidEthDecimal(parsedSearch.maxPrice)
      ? parsedSearch.maxPrice
      : null

    const filtered = db.nfts.filter((nft) => {
      if (qLower) {
        const haystack = `${nft.title} ${nft.collectionName} ${nft.creatorName} ${nft.tokenId} ${nft.attributes.join(' ')}`.toLowerCase()
        if (!haystack.includes(qLower)) return false
      }

      if (
        parsedSearch.categories.length > 0 &&
        !parsedSearch.categories.includes(nft.category)
      ) {
        return false
      }

      if (parsedSearch.networks.length > 0 && !parsedSearch.networks.includes(nft.network)) {
        return false
      }

      if (parsedSearch.tab === 'new' && !nft.isNewRelease) return false
      if (parsedSearch.tab === 'trending' && !nft.isTrending) return false

      if (validMin && compareEth(nft.primaryPriceEth, validMin) < 0) return false
      if (validMax && compareEth(nft.primaryPriceEth, validMax) > 0) return false

      return true
    })

    const sorted = [...filtered].sort((a, b) => {
      switch (parsedSearch.sort) {
        case 'price_asc':
          return compareEth(a.primaryPriceEth, b.primaryPriceEth)
        case 'price_desc':
          return compareEth(b.primaryPriceEth, a.primaryPriceEth)
        case 'popular':
          return b.reviewCount - a.reviewCount
        case 'recent':
        default:
          return Date.parse(b.createdAt) - Date.parse(a.createdAt)
      }
    })

    const total = sorted.length
    const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))
    const safePage = Math.min(parsedSearch.page, totalPages)
    const startIdx = (safePage - 1) * PAGE_SIZE
    const items = sorted.slice(startIdx, startIdx + PAGE_SIZE)

    return HttpResponse.json({
      items,
      total,
      page: safePage,
      pageSize: PAGE_SIZE,
      totalPages,
      facets: {
        categories: categoryFacets,
        networks: networkFacets,
        minPriceEth,
        maxPriceEth,
      },
    })
  }),

  http.get('*/api/v1/nfts/:idOrSlug', async ({ request, params }) => {
    const { errorResponse } = await applyNetworkScenario(request)
    if (errorResponse) return errorResponse

    const idOrSlug = String(params['idOrSlug'] ?? '')
    const db = getMockDb()
    const nft = db.nfts.find((item) => item.id === idOrSlug || item.slug === idOrSlug)

    if (!nft) {
      return jsonError(404, 'NOT_FOUND', 'NFT não encontrado no catálogo.')
    }

    const sameCollection = db.nfts.filter(
      (other) => other.id !== nft.id && other.collectionName === nft.collectionName,
    )
    const fallbackRelated = db.nfts.filter(
      (other) => other.id !== nft.id && other.collectionName !== nft.collectionName,
    )
    const related = [...sameCollection, ...fallbackRelated].slice(0, 5)

    return HttpResponse.json({ nft, related })
  }),
]
