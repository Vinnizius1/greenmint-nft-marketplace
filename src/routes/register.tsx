import { useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useQueryClient } from '@tanstack/react-query'
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router'
import { AlertCircle, UserPlus } from 'lucide-react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { z } from 'zod'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { performRegister } from '@/features/auth/auth-service'
import { sanitizeRedirectPath } from '@/features/auth/session-store'
import { RegisterRequestSchema, parseApiError, type RegisterRequest } from '@/shared/contracts'

const RegisterSearchSchema = z.object({
  redirect: z.string().optional().catch(undefined),
})

export const Route = createFileRoute('/register')({
  validateSearch: (search) => RegisterSearchSchema.parse(search),
  component: RegisterPage,
})

function RegisterPage() {
  const search = Route.useSearch()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [serverError, setServerError] = useState<string | null>(null)

  const form = useForm<RegisterRequest>({
    resolver: zodResolver(RegisterRequestSchema),
    defaultValues: {
      displayName: '',
      username: '',
      email: '',
      password: '',
      ensName: '',
    },
  })

  const onSubmit = async (values: RegisterRequest) => {
    setServerError(null)
    try {
      const session = await performRegister(values, queryClient)
      toast.success(`Conta criada com sucesso, ${session.user.displayName}!`)
      void navigate({ to: sanitizeRedirectPath(search.redirect) })
    } catch (error) {
      const parsed = parseApiError(error)
      setServerError(parsed.message)
      if (parsed.fieldErrors) {
        const fields: (keyof RegisterRequest)[] = [
          'displayName',
          'username',
          'email',
          'password',
          'ensName',
        ]
        for (const field of fields) {
          const msg = parsed.fieldErrors[field]?.[0]
          if (msg) {
            form.setError(field, { message: msg })
          }
        }
      }
    }
  }

  return (
    <section className="mx-auto max-w-[1440px] px-4 py-10 sm:px-6 lg:px-[120px] lg:py-16">
      <div className="mx-auto max-w-[520px]">
        <Card className="border-border-soft shadow-2xl">
          <CardHeader className="space-y-2 pb-4">
            <p className="text-xs font-bold tracking-[0.14em] text-accent-text uppercase">
              Novo colecionador
            </p>
            <CardTitle className="text-2xl">Criar conta na Kurio</CardTitle>
            <CardDescription>
              Cadastre seu perfil para salvar favoritos, gerenciar carteiras e concluir pedidos.
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-5">
            {serverError ? (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-lg border border-destructive bg-destructive/15 p-3.5 text-sm text-foreground"
              >
                <AlertCircle className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden="true" />
                <span>{serverError}</span>
              </div>
            ) : null}

            <form
              onSubmit={(e) => {
                void form.handleSubmit(onSubmit)(e)
              }}
              noValidate
              className="space-y-4"
            >
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="reg-display-name">Nome de exibição</Label>
                  <Input
                    id="reg-display-name"
                    placeholder="Ex.: Clara Mendes"
                    aria-invalid={Boolean(form.formState.errors.displayName)}
                    aria-describedby={
                      form.formState.errors.displayName ? 'reg-display-name-error' : undefined
                    }
                    {...form.register('displayName')}
                  />
                  {form.formState.errors.displayName ? (
                    <p id="reg-display-name-error" className="text-xs text-destructive">
                      {form.formState.errors.displayName.message}
                    </p>
                  ) : null}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="reg-username">Nome de usuário</Label>
                  <Input
                    id="reg-username"
                    placeholder="claramendes"
                    aria-invalid={Boolean(form.formState.errors.username)}
                    aria-describedby={
                      form.formState.errors.username ? 'reg-username-error' : undefined
                    }
                    {...form.register('username')}
                  />
                  {form.formState.errors.username ? (
                    <p id="reg-username-error" className="text-xs text-destructive">
                      {form.formState.errors.username.message}
                    </p>
                  ) : null}
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="reg-email">E-mail</Label>
                <Input
                  id="reg-email"
                  type="email"
                  autoComplete="email"
                  placeholder="clara@kurio.art"
                  aria-invalid={Boolean(form.formState.errors.email)}
                  aria-describedby={form.formState.errors.email ? 'reg-email-error' : undefined}
                  {...form.register('email')}
                />
                {form.formState.errors.email ? (
                  <p id="reg-email-error" className="text-xs text-destructive">
                    {form.formState.errors.email.message}
                  </p>
                ) : null}
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="reg-password">Senha</Label>
                  <Input
                    id="reg-password"
                    type="password"
                    autoComplete="new-password"
                    placeholder="Mínimo 6 caracteres"
                    aria-invalid={Boolean(form.formState.errors.password)}
                    aria-describedby={
                      form.formState.errors.password ? 'reg-password-error' : undefined
                    }
                    {...form.register('password')}
                  />
                  {form.formState.errors.password ? (
                    <p id="reg-password-error" className="text-xs text-destructive">
                      {form.formState.errors.password.message}
                    </p>
                  ) : null}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="reg-ens">Domínio ENS (opcional)</Label>
                  <Input
                    id="reg-ens"
                    placeholder="clara.eth"
                    aria-invalid={Boolean(form.formState.errors.ensName)}
                    aria-describedby={form.formState.errors.ensName ? 'reg-ens-error' : undefined}
                    {...form.register('ensName')}
                  />
                  {form.formState.errors.ensName ? (
                    <p id="reg-ens-error" className="text-xs text-destructive">
                      {form.formState.errors.ensName.message}
                    </p>
                  ) : null}
                </div>
              </div>

              <Button
                type="submit"
                className="w-full font-bold"
                disabled={form.formState.isSubmitting}
              >
                <UserPlus className="size-4" aria-hidden="true" />
                {form.formState.isSubmitting ? 'Criando conta...' : 'Criar conta'}
              </Button>
            </form>

            <p className="text-center text-sm text-text-secondary">
              Já possui conta?{' '}
              <Link
                to="/login"
                search={{ redirect: search.redirect, reason: undefined }}
                className="font-bold text-accent-text hover:underline"
              >
                Entrar
              </Link>
            </p>
          </CardContent>
        </Card>
      </div>
    </section>
  )
}
