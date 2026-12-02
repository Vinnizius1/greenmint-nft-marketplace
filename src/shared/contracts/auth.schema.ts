import { z } from 'zod'

export const UserProfileSchema = z.object({
  id: z.string(),
  email: z.string().email(),
  displayName: z.string(),
  username: z.string(),
  profileBio: z.string(),
  ensName: z.string(),
  referralCode: z.string(),
  avatarUrl: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
})

export type UserProfile = z.infer<typeof UserProfileSchema>

export const SessionResponseSchema = z.object({
  user: UserProfileSchema,
  accessToken: z.string(),
  expiresAt: z.string(),
})

export type SessionResponse = z.infer<typeof SessionResponseSchema>

export const LoginRequestSchema = z.object({
  email: z.string().trim().email('Informe um e-mail válido.'),
  password: z.string().min(6, 'A senha deve ter ao menos 6 caracteres.'),
})

export type LoginRequest = z.infer<typeof LoginRequestSchema>

export const RegisterRequestSchema = z.object({
  displayName: z
    .string()
    .trim()
    .min(2, 'Nome de exibição deve ter ao menos 2 caracteres.')
    .max(60, 'Nome de exibição muito longo.'),
  username: z
    .string()
    .trim()
    .min(3, 'Nome de usuário deve ter ao menos 3 caracteres.')
    .max(30, 'Nome de usuário muito longo.')
    .regex(/^[a-zA-Z0-9_.-]+$/, 'Use apenas letras, números, ponto, traço ou sublinhado.'),
  email: z.string().trim().email('Informe um e-mail válido.'),
  password: z.string().min(6, 'A senha deve ter ao menos 6 caracteres.'),
  ensName: z.string().trim().optional(),
})

export type RegisterRequest = z.infer<typeof RegisterRequestSchema>
