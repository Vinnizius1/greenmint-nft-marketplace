import { useEffect, useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router'
import { AlertCircle, Check, Heart, KeyRound, Package, RefreshCw, Save, Wallet } from 'lucide-react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { z } from 'zod'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'
import { requireAuthenticatedSession } from '@/features/auth/require-auth'
import { sessionStore, useCurrentUser } from '@/features/auth/session-store'
import { useFavoritesQuery, useToggleFavoriteMutation } from '@/features/favorites/use-favorites'
import { httpClient } from '@/shared/api/http-client'
import { queryKeys } from '@/shared/api/query-keys'
import { LOCAL_AVATARS } from '@/shared/config/demo-accounts'
import {
  ChangePasswordRequestSchema,
  OrderReceiptSchema,
  UpdateProfileRequestSchema,
  UserProfileSchema,
  parseApiError,
  type ChangePasswordRequest,
  type OrderReceipt,
  type UpdateProfileRequest,
  type UserProfile,
} from '@/shared/contracts'
import { cn } from '@/shared/lib/utils'

const ProfileSearchSchema = z.object({
  section: z.enum(['account', 'favorites', 'orders']).catch('account'),
})

type ProfileSearch = z.infer<typeof ProfileSearchSchema>
interface ProfileSearchInput {
  section?: 'account' | 'favorites' | 'orders'
}

export const Route = createFileRoute('/profile')({
  validateSearch: {
    types: {} as { input: ProfileSearchInput; output: ProfileSearch },
    parse: (search: unknown): ProfileSearch => ProfileSearchSchema.parse(search),
  },
  beforeLoad: ({ location }) => requireAuthenticatedSession(location.href),
  component: ProfilePage,
})

function ProfilePage() {
  const search = Route.useSearch()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const currentUser = useCurrentUser()
  const userId = currentUser?.id ?? ''

  const [profileServerError, setProfileServerError] = useState<string | null>(null)
  const [passwordServerError, setPasswordServerError] = useState<string | null>(null)

  const profileQuery = useQuery({
    queryKey: queryKeys.profile.byUser(userId),
    enabled: Boolean(userId),
    queryFn: async ({ signal }) => {
      const response = await httpClient.get<UserProfile>('/profile', { signal })
      return UserProfileSchema.parse(response.data)
    },
  })

  const favoritesQuery = useFavoritesQuery()
  const toggleFavoriteMutation = useToggleFavoriteMutation()

  const ordersQuery = useQuery({
    queryKey: queryKeys.orders.list(userId),
    enabled: Boolean(userId),
    queryFn: async ({ signal }) => {
      const response = await httpClient.get<{ orders: OrderReceipt[] }>('/orders', { signal })
      return z.array(OrderReceiptSchema).parse(response.data.orders)
    },
  })

  const profileForm = useForm<UpdateProfileRequest>({
    resolver: zodResolver(UpdateProfileRequestSchema),
    defaultValues: {
      displayName: currentUser?.displayName ?? '',
      username: currentUser?.username ?? '',
      email: currentUser?.email ?? '',
      profileBio: currentUser?.profileBio ?? '',
      ensName: currentUser?.ensName ?? '',
      avatarUrl: currentUser?.avatarUrl ?? LOCAL_AVATARS[0].url,
    },
  })

  const passwordForm = useForm<ChangePasswordRequest>({
    resolver: zodResolver(ChangePasswordRequestSchema),
    defaultValues: {
      currentPassword: '',
      newPassword: '',
      confirmPassword: '',
    },
  })

  useEffect(() => {
    const data = profileQuery.data
    if (data) {
      profileForm.reset({
        displayName: data.displayName,
        username: data.username,
        email: data.email,
        profileBio: data.profileBio,
        ensName: data.ensName,
        avatarUrl: data.avatarUrl,
      })
    }
  }, [profileQuery.data, profileForm])

  const updateProfileMutation = useMutation({
    mutationFn: async (values: UpdateProfileRequest) => {
      const response = await httpClient.patch<UserProfile>('/profile', values)
      return UserProfileSchema.parse(response.data)
    },
    onSuccess: (updated) => {
      setProfileServerError(null)
      queryClient.setQueryData(queryKeys.profile.byUser(updated.id), updated)
      sessionStore.updateUser(updated)
      toast.success('Perfil atualizado com sucesso.')
    },
    onError: (error) => {
      const parsed = parseApiError(error)
      setProfileServerError(parsed.message)
      if (parsed.fieldErrors) {
        const fields: (keyof UpdateProfileRequest)[] = [
          'displayName',
          'username',
          'email',
          'profileBio',
          'ensName',
          'avatarUrl',
        ]
        for (const field of fields) {
          const msg = parsed.fieldErrors[field]?.[0]
          if (msg) profileForm.setError(field, { message: msg })
        }
      }
    },
  })

  const changePasswordMutation = useMutation({
    mutationFn: async (values: ChangePasswordRequest) => {
      await httpClient.post('/profile/password', values)
    },
    onSuccess: () => {
      setPasswordServerError(null)
      passwordForm.reset()
      toast.success('Senha alterada com sucesso.')
    },
    onError: (error) => {
      const parsed = parseApiError(error)
      setPasswordServerError(parsed.message)
      if (parsed.fieldErrors?.['currentPassword']?.[0]) {
        passwordForm.setError('currentPassword', {
          message: parsed.fieldErrors['currentPassword'][0],
        })
      }
      if (parsed.fieldErrors?.['newPassword']?.[0]) {
        passwordForm.setError('newPassword', {
          message: parsed.fieldErrors['newPassword'][0],
        })
      }
    },
  })

  const selectedAvatar = profileForm.watch('avatarUrl')

  return (
    <section className="mx-auto max-w-[1440px] px-4 py-8 sm:px-6 lg:px-[120px] lg:py-12">
      <div className="mx-auto max-w-[1200px] space-y-8">
        <div className="flex flex-col justify-between gap-4 border-b border-primary/30 pb-6 sm:flex-row sm:items-center">
          <div>
            <p className="text-xs font-bold tracking-[0.14em] text-accent-text uppercase">
              Conta do colecionador
            </p>
            <h1 className="mt-1 text-2xl font-bold text-foreground sm:text-[28px]">
              Perfil do Colecionador
            </h1>
            <p className="mt-1 text-sm text-text-secondary">
              Gerencie sua identidade pública, avatar, senha e itens salvos na Kurio.
            </p>
          </div>
          <Button asChild variant="outline">
            <Link to="/wallets">
              <Wallet className="size-4" aria-hidden="true" />
              Gerenciar carteiras
            </Link>
          </Button>
        </div>

        <Tabs
          value={search.section}
          onValueChange={(value) => {
            void navigate({
              to: '/profile',
              search: { section: value as 'account' | 'favorites' | 'orders' },
            })
          }}
        >
          <TabsList>
            <TabsTrigger value="account">Dados &amp; Segurança</TabsTrigger>
            <TabsTrigger value="favorites">
              Lista de Interesse ({favoritesQuery.data?.items.length ?? 0})
            </TabsTrigger>
            <TabsTrigger value="orders">
              Meus Pedidos ({ordersQuery.data?.length ?? 0})
            </TabsTrigger>
          </TabsList>

          {/* Tab 1: Account & Password */}
          <TabsContent value="account">
            {profileQuery.isPending ? (
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
                <Skeleton className="h-[340px] rounded-xl lg:col-span-2" />
                <Skeleton className="h-[340px] rounded-xl" />
              </div>
            ) : profileQuery.isError ? (
              <Card>
                <CardContent className="flex flex-col items-start gap-4 py-8">
                  <div className="flex items-center gap-2 text-destructive">
                    <AlertCircle className="size-5" aria-hidden="true" />
                    <p className="font-bold">Não foi possível carregar os dados do perfil.</p>
                  </div>
                  <Button type="button" onClick={() => void profileQuery.refetch()}>
                    <RefreshCw className="size-4" aria-hidden="true" />
                    Tentar novamente
                  </Button>
                </CardContent>
              </Card>
            ) : (
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
                <Card className="lg:col-span-2">
                  <CardHeader>
                    <CardTitle>Dados do colecionador &amp; Avatar</CardTitle>
                    <CardDescription>
                      As alterações permanecem salvas após atualizar a página e sincronizam com seu
                      perfil no cabeçalho.
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    {profileServerError ? (
                      <div
                        role="alert"
                        className="mb-4 flex items-start gap-2 rounded-lg border border-destructive bg-destructive/15 p-3 text-sm"
                      >
                        <AlertCircle className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden="true" />
                        <span>{profileServerError}</span>
                      </div>
                    ) : null}

                    <form
                      onSubmit={(e) => {
                        void profileForm.handleSubmit((vals) =>
                          updateProfileMutation.mutateAsync(vals),
                        )(e)
                      }}
                      noValidate
                      className="space-y-5"
                    >
                      <fieldset className="space-y-2.5">
                        <legend className="text-[15px] font-medium text-foreground">
                          Escolha seu avatar
                        </legend>
                        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                          {LOCAL_AVATARS.map((avatar) => {
                            const active = selectedAvatar === avatar.url
                            return (
                              <button
                                key={avatar.url}
                                type="button"
                                aria-pressed={active}
                                aria-label={avatar.label}
                                onClick={() =>
                                  profileForm.setValue('avatarUrl', avatar.url, {
                                    shouldValidate: true,
                                  })
                                }
                                className={cn(
                                  'relative flex cursor-pointer flex-col items-center gap-2 rounded-lg border p-3 transition-colors',
                                  active
                                    ? 'border-primary bg-secondary'
                                    : 'border-border bg-background/50 hover:border-primary/60',
                                )}
                              >
                                <img
                                  src={avatar.url}
                                  alt={avatar.label}
                                  width={64}
                                  height={64}
                                  className="size-16 rounded-full"
                                />
                                <span className="text-center text-[11px] text-text-secondary">
                                  {avatar.label.replace('Avatar ', '')}
                                </span>
                                {active ? (
                                  <span className="absolute top-2 right-2 flex size-5 items-center justify-center rounded-full bg-primary text-primary-foreground">
                                    <Check className="size-3" aria-hidden="true" />
                                  </span>
                                ) : null}
                              </button>
                            )
                          })}
                        </div>
                      </fieldset>

                      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <div className="space-y-1.5">
                          <Label htmlFor="prof-display">Nome de exibição</Label>
                          <Input
                            id="prof-display"
                            aria-invalid={Boolean(profileForm.formState.errors.displayName)}
                            {...profileForm.register('displayName')}
                          />
                          {profileForm.formState.errors.displayName ? (
                            <p className="text-xs text-destructive">
                              {profileForm.formState.errors.displayName.message}
                            </p>
                          ) : null}
                        </div>

                        <div className="space-y-1.5">
                          <Label htmlFor="prof-username">Nome de usuário</Label>
                          <Input
                            id="prof-username"
                            aria-invalid={Boolean(profileForm.formState.errors.username)}
                            {...profileForm.register('username')}
                          />
                          {profileForm.formState.errors.username ? (
                            <p className="text-xs text-destructive">
                              {profileForm.formState.errors.username.message}
                            </p>
                          ) : null}
                        </div>

                        <div className="space-y-1.5">
                          <Label htmlFor="prof-email">E-mail</Label>
                          <Input
                            id="prof-email"
                            type="email"
                            aria-invalid={Boolean(profileForm.formState.errors.email)}
                            {...profileForm.register('email')}
                          />
                          {profileForm.formState.errors.email ? (
                            <p className="text-xs text-destructive">
                              {profileForm.formState.errors.email.message}
                            </p>
                          ) : null}
                        </div>

                        <div className="space-y-1.5">
                          <Label htmlFor="prof-ens">Nome ENS (.eth)</Label>
                          <Input
                            id="prof-ens"
                            placeholder="nome.eth"
                            aria-invalid={Boolean(profileForm.formState.errors.ensName)}
                            {...profileForm.register('ensName')}
                          />
                          {profileForm.formState.errors.ensName ? (
                            <p className="text-xs text-destructive">
                              {profileForm.formState.errors.ensName.message}
                            </p>
                          ) : null}
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <Label htmlFor="prof-bio">Bio do colecionador</Label>
                        <Textarea
                          id="prof-bio"
                          aria-invalid={Boolean(profileForm.formState.errors.profileBio)}
                          {...profileForm.register('profileBio')}
                        />
                        {profileForm.formState.errors.profileBio ? (
                          <p className="text-xs text-destructive">
                            {profileForm.formState.errors.profileBio.message}
                          </p>
                        ) : null}
                      </div>

                      <div className="flex justify-end">
                        <Button
                          type="submit"
                          disabled={updateProfileMutation.isPending}
                          className="font-bold"
                        >
                          <Save className="size-4" aria-hidden="true" />
                          {updateProfileMutation.isPending ? 'Salvando...' : 'Salvar alterações'}
                        </Button>
                      </div>
                    </form>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle>Alterar senha</CardTitle>
                    <CardDescription>
                      Valide sua senha atual antes de definir uma nova senha (mín. 8 caracteres).
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    {passwordServerError ? (
                      <div
                        role="alert"
                        className="mb-4 flex items-start gap-2 rounded-lg border border-destructive bg-destructive/15 p-3 text-sm"
                      >
                        <AlertCircle className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden="true" />
                        <span>{passwordServerError}</span>
                      </div>
                    ) : null}

                    <form
                      onSubmit={(e) => {
                        void passwordForm.handleSubmit((vals) =>
                          changePasswordMutation.mutateAsync(vals),
                        )(e)
                      }}
                      noValidate
                      className="space-y-4"
                    >
                      <div className="space-y-1.5">
                        <Label htmlFor="pw-current">Senha atual</Label>
                        <Input
                          id="pw-current"
                          type="password"
                          aria-invalid={Boolean(passwordForm.formState.errors.currentPassword)}
                          {...passwordForm.register('currentPassword')}
                        />
                        {passwordForm.formState.errors.currentPassword ? (
                          <p className="text-xs text-destructive">
                            {passwordForm.formState.errors.currentPassword.message}
                          </p>
                        ) : null}
                      </div>

                      <div className="space-y-1.5">
                        <Label htmlFor="pw-new">Nova senha</Label>
                        <Input
                          id="pw-new"
                          type="password"
                          aria-invalid={Boolean(passwordForm.formState.errors.newPassword)}
                          {...passwordForm.register('newPassword')}
                        />
                        {passwordForm.formState.errors.newPassword ? (
                          <p className="text-xs text-destructive">
                            {passwordForm.formState.errors.newPassword.message}
                          </p>
                        ) : null}
                      </div>

                      <div className="space-y-1.5">
                        <Label htmlFor="pw-confirm">Confirmar nova senha</Label>
                        <Input
                          id="pw-confirm"
                          type="password"
                          aria-invalid={Boolean(passwordForm.formState.errors.confirmPassword)}
                          {...passwordForm.register('confirmPassword')}
                        />
                        {passwordForm.formState.errors.confirmPassword ? (
                          <p className="text-xs text-destructive">
                            {passwordForm.formState.errors.confirmPassword.message}
                          </p>
                        ) : null}
                      </div>

                      <Button
                        type="submit"
                        variant="secondary"
                        className="w-full font-bold"
                        disabled={changePasswordMutation.isPending}
                      >
                        <KeyRound className="size-4" aria-hidden="true" />
                        {changePasswordMutation.isPending ? 'Atualizando...' : 'Atualizar senha'}
                      </Button>
                    </form>
                  </CardContent>
                </Card>
              </div>
            )}
          </TabsContent>

          {/* Tab 2: User Favorites */}
          <TabsContent value="favorites">
            {favoritesQuery.isPending ? (
              <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
                <Skeleton className="h-[340px] rounded-xl" />
                <Skeleton className="h-[340px] rounded-xl" />
              </div>
            ) : favoritesQuery.isError ? (
              <Card>
                <CardContent className="flex flex-col items-start gap-3 py-8">
                  <p className="text-sm text-destructive">Erro ao carregar seus favoritos.</p>
                  <Button type="button" onClick={() => void favoritesQuery.refetch()}>
                    Tentar novamente
                  </Button>
                </CardContent>
              </Card>
            ) : (favoritesQuery.data?.items.length ?? 0) === 0 ? (
              <Card>
                <CardContent className="flex flex-col items-center justify-center gap-3 py-12 text-center">
                  <Heart className="size-10 text-text-muted" aria-hidden="true" />
                  <h2 className="text-lg font-bold">Sua lista de interesse está vazia</h2>
                  <p className="max-w-md text-sm text-text-secondary">
                    Explore o catálogo da Kurio e favorite os NFTs que deseja acompanhar.
                  </p>
                  <Button asChild className="mt-2">
                    <Link to="/">Explorar catálogo</Link>
                  </Button>
                </CardContent>
              </Card>
            ) : (
              <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
                {favoritesQuery.data?.items.map((nft) => (
                  <Card key={nft.id} className="overflow-hidden">
                    <Link to="/nfts/$nftId" params={{ nftId: nft.slug }} className="block p-4 pb-0">
                      <div className="flex h-[240px] items-center justify-center rounded-lg bg-secondary/40 p-3">
                        <img
                          src={nft.imageUrl}
                          alt={nft.title}
                          width={200}
                          height={200}
                          className="size-[200px] rounded-[15px] object-cover"
                        />
                      </div>
                    </Link>
                    <CardContent className="flex items-center justify-between gap-3 pt-4">
                      <div className="min-w-0">
                        <Link
                          to="/nfts/$nftId"
                          params={{ nftId: nft.slug }}
                          className="block truncate text-base font-bold text-foreground hover:text-accent-text"
                        >
                          {nft.title}
                        </Link>
                        <p className="text-sm font-bold text-accent-text">
                          {nft.primaryPriceEth} ETH
                        </p>
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        aria-label={`Remover ${nft.title} dos favoritos`}
                        onClick={() =>
                          toggleFavoriteMutation.mutate({ nft, nextIsFavorite: false })
                        }
                      >
                        <Heart className="size-4 fill-primary text-primary" aria-hidden="true" />
                        Remover
                      </Button>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
          </TabsContent>

          {/* Tab 3: User Orders */}
          <TabsContent value="orders">
            {ordersQuery.isPending ? (
              <Skeleton className="h-[220px] rounded-xl" />
            ) : (ordersQuery.data?.length ?? 0) === 0 ? (
              <Card>
                <CardContent className="flex flex-col items-center justify-center gap-3 py-12 text-center">
                  <Package className="size-10 text-text-muted" aria-hidden="true" />
                  <h2 className="text-lg font-bold">Nenhum pedido registrado ainda</h2>
                  <p className="max-w-md text-sm text-text-secondary">
                    Quando você concluir uma aquisição simulada no checkout, seu recibo imutável
                    aparecerá aqui.
                  </p>
                  <Button asChild className="mt-2">
                    <Link to="/">Descobrir NFTs</Link>
                  </Button>
                </CardContent>
              </Card>
            ) : (
              <div className="space-y-4">
                {ordersQuery.data?.map((order) => (
                  <Card key={order.id}>
                    <CardContent className="flex flex-col justify-between gap-4 py-5 sm:flex-row sm:items-center">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-foreground">Pedido {order.id}</span>
                          <Badge
                            variant={
                              order.status === 'confirmed'
                                ? 'default'
                                : order.status === 'rejected'
                                  ? 'destructive'
                                  : 'secondary'
                            }
                          >
                            {order.status === 'confirmed'
                              ? 'Confirmado'
                              : order.status === 'rejected'
                                ? 'Recusado'
                                : 'Pendente'}
                          </Badge>
                        </div>
                        <p className="text-xs text-text-secondary">
                          {order.itemsSnapshot.length}{' '}
                          {order.itemsSnapshot.length === 1 ? 'item' : 'itens'} · Total{' '}
                          <strong className="text-accent-text">{order.totalEth} ETH</strong>
                        </p>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="text-xs text-text-muted">
                          {new Date(order.createdAt).toLocaleString('pt-BR')}
                        </span>
                        <Button asChild variant="outline" size="sm">
                          <Link to="/orders/$orderId" params={{ orderId: order.id }}>
                            {order.status === 'confirmed' ? 'Ver recibo' : 'Ver detalhes'}
                          </Link>
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
          </TabsContent>
        </Tabs>
      </div>
    </section>
  )
}
