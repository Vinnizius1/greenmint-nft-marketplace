import { http, HttpResponse } from 'msw'
import {
  ChangePasswordRequestSchema,
  UpdateProfileRequestSchema,
  UpsertWalletRequestSchema,
} from '@/shared/contracts'
import { getMockDb, jsonError, resolveAuthenticatedUser, saveMockDb } from '../db'
import { applyNetworkScenario } from '../scenarios'
import { hashMockPassword } from '../seed'

export const accountHandlers = [
  http.get('*/api/v1/profile', async ({ request }) => {
    const { errorResponse } = await applyNetworkScenario(request, { requireAuth: true })
    if (errorResponse) return errorResponse

    const auth = resolveAuthenticatedUser(request)
    if (!auth) {
      return jsonError(401, 'UNAUTHORIZED', 'Sessão necessária para acessar o perfil.')
    }

    return HttpResponse.json(auth.user)
  }),

  http.patch('*/api/v1/profile', async ({ request }) => {
    const { errorResponse } = await applyNetworkScenario(request, { requireAuth: true })
    if (errorResponse) return errorResponse

    const auth = resolveAuthenticatedUser(request)
    if (!auth) {
      return jsonError(401, 'UNAUTHORIZED', 'Sessão necessária para editar o perfil.')
    }

    const body = await request.json().catch(() => null)
    const parsed = UpdateProfileRequestSchema.safeParse(body)
    if (!parsed.success) {
      return jsonError(422, 'VALIDATION_ERROR', 'Dados de perfil inválidos.', {
        fieldErrors: parsed.error.flatten().fieldErrors,
      })
    }

    const db = getMockDb()
    const normalizedEmail = parsed.data.email.toLowerCase()
    const normalizedUsername = parsed.data.username.toLowerCase()

    const emailConflict = db.users.some(
      (u) => u.profile.id !== auth.user.id && u.profile.email.toLowerCase() === normalizedEmail,
    )
    if (emailConflict) {
      return jsonError(409, 'CONFLICT', 'Este e-mail já pertence a outro colecionador.', {
        fieldErrors: { email: ['E-mail já utilizado.'] },
      })
    }

    const usernameConflict = db.users.some(
      (u) =>
        u.profile.id !== auth.user.id && u.profile.username.toLowerCase() === normalizedUsername,
    )
    if (usernameConflict) {
      return jsonError(409, 'CONFLICT', 'Nome de usuário já está em uso.', {
        fieldErrors: { username: ['Nome de usuário indisponível.'] },
      })
    }

    const userRecord = db.users.find((u) => u.profile.id === auth.user.id)
    if (!userRecord) {
      return jsonError(404, 'NOT_FOUND', 'Usuário não encontrado.')
    }

    userRecord.profile = {
      ...userRecord.profile,
      displayName: parsed.data.displayName,
      username: parsed.data.username,
      email: normalizedEmail,
      profileBio: parsed.data.profileBio,
      ensName: parsed.data.ensName,
      avatarUrl: parsed.data.avatarUrl,
      updatedAt: new Date().toISOString(),
    }

    saveMockDb(db)
    return HttpResponse.json(userRecord.profile)
  }),

  http.post('*/api/v1/profile/password', async ({ request }) => {
    const { errorResponse } = await applyNetworkScenario(request, { requireAuth: true })
    if (errorResponse) return errorResponse

    const auth = resolveAuthenticatedUser(request)
    if (!auth) {
      return jsonError(401, 'UNAUTHORIZED', 'Sessão necessária para alterar a senha.')
    }

    const body = await request.json().catch(() => null)
    const parsed = ChangePasswordRequestSchema.safeParse(body)
    if (!parsed.success) {
      return jsonError(422, 'VALIDATION_ERROR', 'Dados de alteração de senha inválidos.', {
        fieldErrors: parsed.error.flatten().fieldErrors,
      })
    }

    const db = getMockDb()
    const userRecord = db.users.find((u) => u.profile.id === auth.user.id)
    if (!userRecord) {
      return jsonError(404, 'NOT_FOUND', 'Usuário não encontrado.')
    }

    if (userRecord.passwordHash !== hashMockPassword(parsed.data.currentPassword)) {
      return jsonError(422, 'VALIDATION_ERROR', 'A senha atual informada está incorreta.', {
        fieldErrors: { currentPassword: ['Senha atual incorreta.'] },
      })
    }

    userRecord.passwordHash = hashMockPassword(parsed.data.newPassword)
    userRecord.profile.updatedAt = new Date().toISOString()
    saveMockDb(db)

    return HttpResponse.json({ updated: true })
  }),

  http.get('*/api/v1/wallets', async ({ request }) => {
    const { errorResponse } = await applyNetworkScenario(request, { requireAuth: true })
    if (errorResponse) return errorResponse

    const auth = resolveAuthenticatedUser(request)
    if (!auth) {
      return jsonError(401, 'UNAUTHORIZED', 'Sessão necessária para listar carteiras.')
    }

    const db = getMockDb()
    const wallets = db.wallets.filter((w) => w.userId === auth.user.id)
    return HttpResponse.json({ wallets })
  }),

  http.post('*/api/v1/wallets', async ({ request }) => {
    const { errorResponse } = await applyNetworkScenario(request, { requireAuth: true })
    if (errorResponse) return errorResponse

    const auth = resolveAuthenticatedUser(request)
    if (!auth) {
      return jsonError(401, 'UNAUTHORIZED', 'Sessão necessária para cadastrar carteira.')
    }

    const body = await request.json().catch(() => null)
    const parsed = UpsertWalletRequestSchema.safeParse(body)
    if (!parsed.success) {
      return jsonError(422, 'VALIDATION_ERROR', 'Dados da carteira inválidos.', {
        fieldErrors: parsed.error.flatten().fieldErrors,
      })
    }

    const db = getMockDb()
    const now = new Date().toISOString()
    const userWallets = db.wallets.filter((w) => w.userId === auth.user.id)

    if (
      userWallets.some((w) => w.address.toLowerCase() === parsed.data.address.toLowerCase())
    ) {
      return jsonError(409, 'CONFLICT', 'Este endereço 0x já está cadastrado na sua conta.', {
        fieldErrors: { address: ['Endereço já vinculado.'] },
      })
    }

    const makePrimary = parsed.data.isPrimary || userWallets.length === 0
    if (makePrimary) {
      for (const w of db.wallets) {
        if (w.userId === auth.user.id) {
          w.isPrimary = false
        }
      }
    }

    const createdWallet = {
      id: `wallet-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      userId: auth.user.id,
      label: parsed.data.label,
      provider: parsed.data.provider,
      network: parsed.data.network,
      address: parsed.data.address,
      ensName: parsed.data.ensName || undefined,
      isPrimary: makePrimary,
      isConnected: true,
      updatedAt: now,
    }

    db.wallets.push(createdWallet)
    saveMockDb(db)

    return HttpResponse.json(createdWallet, { status: 201 })
  }),

  http.patch('*/api/v1/wallets/:walletId', async ({ request, params }) => {
    const { errorResponse } = await applyNetworkScenario(request, { requireAuth: true })
    if (errorResponse) return errorResponse

    const auth = resolveAuthenticatedUser(request)
    if (!auth) {
      return jsonError(401, 'UNAUTHORIZED', 'Sessão necessária para editar carteira.')
    }

    const walletId = String(params['walletId'] ?? '')
    const body = await request.json().catch(() => null)
    const parsed = UpsertWalletRequestSchema.safeParse(body)
    if (!parsed.success) {
      return jsonError(422, 'VALIDATION_ERROR', 'Dados da carteira inválidos.', {
        fieldErrors: parsed.error.flatten().fieldErrors,
      })
    }

    const db = getMockDb()
    const wallet = db.wallets.find((w) => w.id === walletId)
    if (!wallet) {
      return jsonError(404, 'NOT_FOUND', 'Carteira não encontrada.')
    }
    if (wallet.userId !== auth.user.id) {
      return jsonError(403, 'FORBIDDEN', 'Acesso negado a esta carteira.')
    }

    const duplicateAddress = db.wallets.some(
      (w) =>
        w.userId === auth.user.id &&
        w.id !== walletId &&
        w.address.toLowerCase() === parsed.data.address.toLowerCase(),
    )
    if (duplicateAddress) {
      return jsonError(409, 'CONFLICT', 'Este endereço já está em outra carteira sua.', {
        fieldErrors: { address: ['Endereço duplicado.'] },
      })
    }

    if (parsed.data.isPrimary) {
      for (const w of db.wallets) {
        if (w.userId === auth.user.id) {
          w.isPrimary = false
        }
      }
    }

    wallet.label = parsed.data.label
    wallet.provider = parsed.data.provider
    wallet.network = parsed.data.network
    wallet.address = parsed.data.address
    wallet.ensName = parsed.data.ensName || undefined
    wallet.isPrimary = parsed.data.isPrimary
    wallet.updatedAt = new Date().toISOString()

    saveMockDb(db)
    return HttpResponse.json(wallet)
  }),

  http.delete('*/api/v1/wallets/:walletId', async ({ request, params }) => {
    const { errorResponse } = await applyNetworkScenario(request, { requireAuth: true })
    if (errorResponse) return errorResponse

    const auth = resolveAuthenticatedUser(request)
    if (!auth) {
      return jsonError(401, 'UNAUTHORIZED', 'Sessão necessária para remover carteira.')
    }

    const walletId = String(params['walletId'] ?? '')
    const db = getMockDb()
    const wallet = db.wallets.find((w) => w.id === walletId)
    if (!wallet) {
      return jsonError(404, 'NOT_FOUND', 'Carteira não encontrada.')
    }
    if (wallet.userId !== auth.user.id) {
      return jsonError(403, 'FORBIDDEN', 'Acesso negado a esta carteira.')
    }

    const remainingUserWallets = db.wallets.filter(
      (w) => w.userId === auth.user.id && w.id !== walletId,
    )
    if (remainingUserWallets.length === 0) {
      return jsonError(409, 'CONFLICT', 'Você precisa manter ao menos uma carteira cadastrada.')
    }

    db.wallets = db.wallets.filter((w) => w.id !== walletId)
    if (wallet.isPrimary && remainingUserWallets[0]) {
      remainingUserWallets[0].isPrimary = true
    }

    saveMockDb(db)
    return HttpResponse.json({ deleted: true })
  }),
]
