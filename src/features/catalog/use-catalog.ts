import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { httpClient } from '@/shared/api/http-client'
import { queryKeys, type CatalogQueryParams } from '@/shared/api/query-keys'
import { realtimeSocket } from '@/shared/api/socket-client'
import {
  CatalogResponseSchema,
  type CatalogResponse,
  type CatalogSearch,
} from '@/shared/contracts'

export function normalizeCatalogQueryParams(search: CatalogSearch): CatalogQueryParams {
  return {
    q: search.q.trim(),
    categories: [...search.categories].sort(),
    networks: [...search.networks].sort(),
    tab: search.tab,
    minPrice: search.minPrice?.trim() || undefined,
    maxPrice: search.maxPrice?.trim() || undefined,
    sort: search.sort,
    page: search.page,
  }
}

export async function fetchCatalogNfts(
  params: CatalogQueryParams,
  signal?: AbortSignal,
): Promise<CatalogResponse> {
  const response = await httpClient.get<CatalogResponse>('/nfts', {
    signal,
    params: {
      q: params.q || undefined,
      categories: params.categories.length > 0 ? params.categories.join(',') : undefined,
      networks: params.networks.length > 0 ? params.networks.join(',') : undefined,
      tab: params.tab !== 'all' ? params.tab : undefined,
      minPrice: params.minPrice || undefined,
      maxPrice: params.maxPrice || undefined,
      sort: params.sort !== 'recent' ? params.sort : undefined,
      page: params.page > 1 ? params.page : undefined,
    },
  })

  const validated = CatalogResponseSchema.parse(response.data)
  for (const item of validated.items) {
    realtimeSocket.seedKnownEntityVersion(`nft:${item.id}`, item.version)
  }
  return validated
}

export function useCatalogQuery(search: CatalogSearch) {
  const normalized = normalizeCatalogQueryParams(search)

  return useQuery({
    queryKey: queryKeys.nfts.list(normalized),
    queryFn: ({ signal }) => fetchCatalogNfts(normalized, signal),
    placeholderData: keepPreviousData,
  })
}
