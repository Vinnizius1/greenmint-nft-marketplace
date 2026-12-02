import { http, HttpResponse } from 'msw'
import { getMockDb, jsonError, resolveAuthenticatedUser, saveMockDb } from '../db'
import { applyNetworkScenario } from '../scenarios'

export const favoritesHandlers = [
  http.get('*/api/v1/favorites', async ({ request }) => {
    const { errorResponse } = await applyNetworkScenario(request, { requireAuth: true })
    if (errorResponse) return errorResponse

    const auth = resolveAuthenticatedUser(request)
    if (!auth) {
      return jsonError(401, 'UNAUTHORIZED', 'Faça login para visualizar seus favoritos.')
    }

    const db = getMockDb()
    const favoriteIds = db.favoritesByUser[auth.user.id] ?? []
    const items = db.nfts.filter((nft) => favoriteIds.includes(nft.id))
    return HttpResponse.json({ favoriteIds, items })
  }),

  http.post('*/api/v1/favorites/:nftId', async ({ request, params }) => {
    const { errorResponse } = await applyNetworkScenario(request, { requireAuth: true })
    if (errorResponse) return errorResponse

    const auth = resolveAuthenticatedUser(request)
    if (!auth) {
      return jsonError(401, 'UNAUTHORIZED', 'Faça login para favoritar NFTs.')
    }

    const nftId = String(params['nftId'] ?? '')
    const db = getMockDb()
    if (!db.nfts.some((n) => n.id === nftId)) {
      return jsonError(404, 'NOT_FOUND', 'NFT não encontrado.')
    }

    const current = db.favoritesByUser[auth.user.id] ?? []
    if (!current.includes(nftId)) {
      db.favoritesByUser[auth.user.id] = [...current, nftId]
      saveMockDb(db)
    }

    return HttpResponse.json({
      favoriteIds: db.favoritesByUser[auth.user.id] ?? [],
      isFavorite: true,
    })
  }),

  http.delete('*/api/v1/favorites/:nftId', async ({ request, params }) => {
    const { errorResponse } = await applyNetworkScenario(request, { requireAuth: true })
    if (errorResponse) return errorResponse

    const auth = resolveAuthenticatedUser(request)
    if (!auth) {
      return jsonError(401, 'UNAUTHORIZED', 'Faça login para remover favoritos.')
    }

    const nftId = String(params['nftId'] ?? '')
    const db = getMockDb()
    const current = db.favoritesByUser[auth.user.id] ?? []
    db.favoritesByUser[auth.user.id] = current.filter((id) => id !== nftId)
    saveMockDb(db)

    return HttpResponse.json({
      favoriteIds: db.favoritesByUser[auth.user.id] ?? [],
      isFavorite: false,
    })
  }),
]
