import { useQuery } from '@tanstack/react-query'
import { httpClient } from '@/shared/api/http-client'
import { queryKeys } from '@/shared/api/query-keys'
import { realtimeSocket } from '@/shared/api/socket-client'
import { NftDetailResponseSchema, type NftDetailResponse } from '@/shared/contracts'

export function useNftDetailQuery(idOrSlug: string) {
  return useQuery({
    queryKey: queryKeys.nfts.detail(idOrSlug),
    enabled: Boolean(idOrSlug),
    queryFn: async ({ signal }) => {
      const response = await httpClient.get<NftDetailResponse>(
        `/nfts/${encodeURIComponent(idOrSlug)}`,
        { signal },
      )
      const validated = NftDetailResponseSchema.parse(response.data)
      realtimeSocket.seedKnownEntityVersion(`nft:${validated.nft.id}`, validated.nft.version)
      for (const rel of validated.related) {
        realtimeSocket.seedKnownEntityVersion(`nft:${rel.id}`, rel.version)
      }
      return validated
    },
  })
}
