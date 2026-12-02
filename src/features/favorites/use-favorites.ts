import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useLocation, useNavigate } from '@tanstack/react-router'
import { toast } from 'sonner'
import { z } from 'zod'
import { useCurrentUser } from '@/features/auth/session-store'
import { httpClient } from '@/shared/api/http-client'
import { queryKeys } from '@/shared/api/query-keys'
import { NftItemSchema, parseApiError, type NftItem } from '@/shared/contracts'

export const FavoritesResponseSchema = z.object({
  favoriteIds: z.array(z.string()),
  items: z.array(NftItemSchema),
})

export type FavoritesResponse = z.infer<typeof FavoritesResponseSchema>

export function useFavoritesQuery() {
  const user = useCurrentUser()
  const userId = user?.id

  return useQuery({
    queryKey: userId ? queryKeys.favorites.byUser(userId) : ['favorites', 'anonymous'],
    enabled: Boolean(userId),
    queryFn: async ({ signal }) => {
      const response = await httpClient.get<FavoritesResponse>('/favorites', { signal })
      return FavoritesResponseSchema.parse(response.data)
    },
  })
}

export function useToggleFavoriteMutation() {
  const queryClient = useQueryClient()
  const user = useCurrentUser()
  const navigate = useNavigate()
  const location = useLocation()

  return useMutation({
    mutationFn: async (params: { nft: NftItem; nextIsFavorite: boolean }) => {
      if (!user) {
        throw new Error('AUTH_REQUIRED')
      }
      if (params.nextIsFavorite) {
        const response = await httpClient.post<{ favoriteIds: string[]; isFavorite: boolean }>(
          `/favorites/${encodeURIComponent(params.nft.id)}`,
        )
        return response.data
      }
      const response = await httpClient.delete<{ favoriteIds: string[]; isFavorite: boolean }>(
        `/favorites/${encodeURIComponent(params.nft.id)}`,
      )
      return response.data
    },
    onMutate: async ({ nft, nextIsFavorite }) => {
      if (!user) {
        toast.info('Faça login para salvar NFTs nos seus favoritos.')
        void navigate({
          to: '/login',
          search: {
            redirect: location.href,
            reason: undefined,
          },
        })
        return { previous: undefined as FavoritesResponse | undefined }
      }

      const key = queryKeys.favorites.byUser(user.id)
      await queryClient.cancelQueries({ queryKey: key })
      const previous = queryClient.getQueryData<FavoritesResponse>(key)

      queryClient.setQueryData<FavoritesResponse>(key, (current) => {
        const base: FavoritesResponse = current ?? { favoriteIds: [], items: [] }
        if (nextIsFavorite) {
          if (base.favoriteIds.includes(nft.id)) {
            return base
          }
          return {
            favoriteIds: [...base.favoriteIds, nft.id],
            items: [nft, ...base.items],
          }
        }
        return {
          favoriteIds: base.favoriteIds.filter((id) => id !== nft.id),
          items: base.items.filter((item) => item.id !== nft.id),
        }
      })

      return { previous }
    },
    onError: (error, { nft }, context) => {
      if (error instanceof Error && error.message === 'AUTH_REQUIRED') {
        return
      }
      if (user && context?.previous !== undefined) {
        queryClient.setQueryData(queryKeys.favorites.byUser(user.id), context.previous)
      } else if (user) {
        void queryClient.invalidateQueries({ queryKey: queryKeys.favorites.byUser(user.id) })
      }
      const parsed = parseApiError(error)
      toast.error(
        `Não foi possível atualizar favorito de ${nft.title}: ${parsed.message}`,
      )
    },
    onSuccess: (_data, { nft, nextIsFavorite }) => {
      toast.success(
        nextIsFavorite
          ? `${nft.title} adicionado à sua lista de interesse.`
          : `${nft.title} removido da sua lista de interesse.`,
      )
    },
    onSettled: () => {
      if (user) {
        void queryClient.invalidateQueries({ queryKey: queryKeys.favorites.byUser(user.id) })
      }
    },
  })
}
