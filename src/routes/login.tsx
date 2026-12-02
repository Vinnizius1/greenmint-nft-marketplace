import { useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useQueryClient } from '@tanstack/react-query'
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router'
import { AlertCircle, Eye, EyeOff, LogIn, Sparkles } from 'lucide-react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { z } from 'zod'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { performLogin } from '@/features/auth/auth-service'
import { sanitizeRedirectPath } from '@/features/auth/session-store'
import { DEMO_ACCOUNTS } from '@/shared/config/demo-accounts'
import { LoginRequestSchema, parseApiError, type LoginRequest } from '@/shared/contracts'

const LoginSearchSchema = z.object({
  redirect: z.string().optional().catch(undefined),
  reason: z.enum(['session_expired']).optional().catch(undefined),
})

export const Route = createFileRoute('/login')({
  validateSearch: (search) => LoginSearchSchema.parse(search),
  component: LoginPage,
})

function LoginPage() {
  const search = Route.useSearch()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [showPassword, setShowPassword] = useState(false)
  const [serverError, setServerError] = useState<string | null>(null)

  const form = useForm<LoginRequest>({
    resolver: zodResolver(LoginRequestSchema),
    defaultValues: {
      email: '',
      password: '',
    },
  })

  const onSubmit = async (values: LoginRequest) => {
    setServerError(null)
    try {
      const session = await performLogin(values, queryClient)
      toast.success(`Bem-vindo de volta, ${session.user.displayName}!`)
      const target = sanitizeRedirectPath(search.redirect)
      void navigate({ to: target })
    } catch (error) {
      const parsed = parseApiError(error)
      setServerError(parsed.message)
      if (parsed.fieldErrors) {
        if (parsed.fieldErrors['email']?.[0]) {
          form.setError('email', { message: parsed.fieldErrors['email'][0] })
        }
        if (parsed.fieldErrors['password']?.[0]) {
          form.setError('password', { message: parsed.fieldErrors['password'][0] })
        }
      }
    }
  }

  const fillDemoAccount = (email: string, password: string) => {
    setServerError(null)
    form.setValue('email', email, { shouldValidate: true })
    form.setValue('password', password, { shouldValidate: true })
  }

  return (
    <section className="mx-auto max-w-[1440px] px-4 py-10 sm:px-6 lg:px-[120px] lg:py-16">
      <div className="mx-auto max-w-[480px]">
        <Card className="border-border-soft shadow-2xl">
          <CardHeader className="space-y-2 pb-4">
            <p className="text-xs font-bold tracking-[0.14em] text-accent-text uppercase">
              Acesso do colecionador
            </p>
            <CardTitle className="text-2xl">Entrar na Kurio</CardTitle>
            <CardDescription>
              Acesse seus favoritos, carteiras conectadas, histórico de pedidos e checkout.
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-6">
            {search.reason === 'session_expired' ? (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-lg border border-primary/50 bg-secondary p-3.5 text-sm text-foreground"
              >
                <AlertCircle className="mt-0.5 size-4 shrink-0 text-accent-text" aria-hidden="true" />
                <span>
                  Sua sessão expirou durante a navegação. Entre novamente para retomar de onde
                  parou.
                </span>
              </div>
            ) : null}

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
              <div className="space-y-1.5">
                <Label htmlFor="login-email">E-mail</Label>
                <Input
                  id="login-email"
                  type="email"
                  autoComplete="email"
                  placeholder="colecionador@kurio.art"
                  aria-invalid={Boolean(form.formState.errors.email)}
                  aria-describedby={form.formState.errors.email ? 'login-email-error' : undefined}
                  {...form.register('email')}
                />
                {form.formState.errors.email ? (
                  <p id="login-email-error" className="text-xs text-destructive">
                    {form.formState.errors.email.message}
                  </p>
                ) : null}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="login-password">Senha</Label>
                <div className="relative">
                  <Input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    placeholder="••••••••"
                    className="pr-10"
                    aria-invalid={Boolean(form.formState.errors.password)}
                    aria-describedby={
                      form.formState.errors.password ? 'login-password-error' : undefined
                    }
                    {...form.register('password')}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                    className="absolute top-1/2 right-2.5 -translate-y-1/2 cursor-pointer rounded p-1 text-text-muted hover:text-foreground"
                  >
                    {showPassword ? (
                      <EyeOff className="size-4" aria-hidden="true" />
                    ) : (
                      <Eye className="size-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
                {form.formState.errors.password ? (
                  <p id="login-password-error" className="text-xs text-destructive">
                    {form.formState.errors.password.message}
                  </p>
                ) : null}
              </div>

              <Button
                type="submit"
                className="w-full font-bold"
                disabled={form.formState.isSubmitting}
              >
                <LogIn className="size-4" aria-hidden="true" />
                {form.formState.isSubmitting ? 'Autenticando...' : 'Entrar'}
              </Button>
            </form>

            {/* Quick Demo Credentials */}
            <div className="space-y-2.5 rounded-lg border border-border bg-secondary/70 p-4">
              <div className="flex items-center gap-2 text-xs font-bold text-accent-text uppercase">
                <Sparkles className="size-3.5" aria-hidden="true" />
                <span>Contas fictícias de demonstração</span>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {DEMO_ACCOUNTS.map((account) => (
                  <button
                    key={account.email}
                    type="button"
                    onClick={() => fillDemoAccount(account.email, account.password)}
                    className="cursor-pointer rounded-[6px] border border-border-soft bg-card p-2.5 text-left transition-colors hover:border-primary"
                  >
                    <p className="text-xs font-bold text-foreground">{account.label}</p>
                    <p className="text-[11px] text-text-muted">{account.email}</p>
                    <p className="mt-0.5 text-[10px] text-accent-text">{account.role}</p>
                  </button>
                ))}
              </div>
            </div>

            <p className="text-center text-sm text-text-secondary">
              Ainda não tem conta?{' '}
              <Link
                to="/register"
                search={{ redirect: search.redirect }}
                className="font-bold text-accent-text hover:underline"
              >
                Criar conta
              </Link>
            </p>
          </CardContent>
        </Card>
      </div>
    </section>
  )
}
