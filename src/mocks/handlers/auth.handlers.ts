import { http, HttpResponse } from 'msw'
import { LoginRequestSchema, RegisterRequestSchema } from '@/shared/contracts'
import { getMockDb, jsonError, resolveAuthenticatedUser, saveMockDb } from '../db'
import { applyNetworkScenario } from '../scenarios'
import { hashMockPassword } from '../seed'

function createAccessToken(userId: string): string {
  const random = Math.random().toString(36).slice(2, 10)
  return `kurio_${userId}_${Date.now()}_${random}`
}

export const authHandlers = [
  http.post('*/api/v1/auth/register', async ({ request }) => {
    const { errorResponse } = await applyNetworkScenario(request)
    if (errorResponse) return errorResponse

    const body = await request.json().catch(() => null)
    const parsed = RegisterRequestSchema.safeParse(body)
    if (!parsed.success) {
      return jsonError(422, 'VALIDATION_ERROR', 'Dados de cadastro inválidos.', {
        fieldErrors: parsed.error.flatten().fieldErrors,
      })
    }

    const db = getMockDb()
    const normalizedEmail = parsed.data.email.toLowerCase()
    const normalizedUsername = parsed.data.username.toLowerCase()

    if (db.users.some((u) => u.profile.email.toLowerCase() === normalizedEmail)) {
      return jsonError(409, 'CONFLICT', 'Este e-mail já está cadastrado.', {
        fieldErrors: { email: ['E-mail já utilizado por outra conta.'] },
      })
    }

    if (db.users.some((u) => u.profile.username.toLowerCase() === normalizedUsername)) {
      return jsonError(409, 'CONFLICT', 'Este nome de usuário já está em uso.', {
        fieldErrors: { username: ['Nome de usuário indisponível.'] },
      })
    }

    const now = new Date().toISOString()
    const userId = `user-${Date.now()}`
    const newProfile = {
      id: userId,
      email: normalizedEmail,
      displayName: parsed.data.displayName,
      username: parsed.data.username,
      profileBio: 'Novo colecionador na Kurio.',
      ensName: parsed.data.ensName?.trim() || `${normalizedUsername}.eth`,
      referralCode: `KURIO-${normalizedUsername.slice(0, 6).toUpperCase()}`,
      avatarUrl: '/assets/avatars/avatar-cyber.svg',
      createdAt: now,
      updatedAt: now,
    }

    db.users.push({
      profile: newProfile,
      passwordHash: hashMockPassword(parsed.data.password),
    })

    // Seed one default secondary wallet for smooth onboarding, editable in /wallets
    db.wallets.push({
      id: `wallet-${Date.now()}`,
      userId,
      label: 'MetaMask Inicial',
      provider: 'metamask',
      network: 'ethereum',
      address: `0x${Date.now().toString(16).padStart(40, 'a').slice(0, 40)}`,
      ensName: newProfile.ensName,
      isPrimary: true,
      isConnected: true,
      updatedAt: now,
    })

    const accessToken = createAccessToken(userId)
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString()
    db.sessions[accessToken] = { token: accessToken, userId, expiresAt }
    db.favoritesByUser[userId] = []
    saveMockDb(db)

    return HttpResponse.json({ user: newProfile, accessToken, expiresAt }, { status: 201 })
  }),

  http.post('*/api/v1/auth/login', async ({ request }) => {
    const { errorResponse } = await applyNetworkScenario(request)
    if (errorResponse) return errorResponse

    const body = await request.json().catch(() => null)
    const parsed = LoginRequestSchema.safeParse(body)
    if (!parsed.success) {
      return jsonError(422, 'VALIDATION_ERROR', 'Credenciais inválidas.', {
        fieldErrors: parsed.error.flatten().fieldErrors,
      })
    }

    const db = getMockDb()
    const normalizedEmail = parsed.data.email.toLowerCase()
    const userRecord = db.users.find((u) => u.profile.email.toLowerCase() === normalizedEmail)
    const candidateHash = hashMockPassword(parsed.data.password)

    if (!userRecord || userRecord.passwordHash !== candidateHash) {
      return jsonError(401, 'UNAUTHORIZED', 'E-mail ou senha incorretos.')
    }

    const accessToken = createAccessToken(userRecord.profile.id)
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString()
    db.sessions[accessToken] = {
      token: accessToken,
      userId: userRecord.profile.id,
      expiresAt,
    }
    saveMockDb(db)

    return HttpResponse.json({
      user: userRecord.profile,
      accessToken,
      expiresAt,
    })
  }),

  http.get('*/api/v1/auth/session', async ({ request }) => {
    const { errorResponse } = await applyNetworkScenario(request, { requireAuth: true })
    if (errorResponse) return errorResponse

    const auth = resolveAuthenticatedUser(request)
    if (!auth) {
      return jsonError(401, 'UNAUTHORIZED', 'Sessão ausente ou expirada.')
    }

    const db = getMockDb()
    const session = db.sessions[auth.token]
    return HttpResponse.json({
      user: auth.user,
      accessToken: auth.token,
      expiresAt: session?.expiresAt ?? new Date(Date.now() + 3_600_000).toISOString(),
    })
  }),

  http.post('*/api/v1/auth/logout', async ({ request }) => {
    const { errorResponse } = await applyNetworkScenario(request)
    if (errorResponse) return errorResponse

    const auth = resolveAuthenticatedUser(request)
    if (auth) {
      const db = getMockDb()
      delete db.sessions[auth.token]
      saveMockDb(db)
    }

    return HttpResponse.json({ loggedOut: true })
  }),
]
