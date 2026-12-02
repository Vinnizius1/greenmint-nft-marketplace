import { z } from 'zod'

export const UpdateProfileRequestSchema = z.object({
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
  profileBio: z.string().trim().max(240, 'Bio deve ter no máximo 240 caracteres.'),
  ensName: z
    .string()
    .trim()
    .max(48, 'ENS muito longo.')
    .refine((val) => val === '' || val.endsWith('.eth'), {
      message: 'Informe um domínio .eth válido ou deixe em branco.',
    }),
  avatarUrl: z.string().trim().min(1, 'Selecione um avatar.'),
})

export type UpdateProfileRequest = z.infer<typeof UpdateProfileRequestSchema>

export const ChangePasswordRequestSchema = z
  .object({
    currentPassword: z.string().min(6, 'Informe sua senha atual.'),
    newPassword: z.string().min(8, 'A nova senha deve ter ao menos 8 caracteres.'),
    confirmPassword: z.string().min(8, 'Confirme a nova senha.'),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    path: ['confirmPassword'],
    message: 'As senhas não conferem.',
  })

export type ChangePasswordRequest = z.infer<typeof ChangePasswordRequestSchema>
