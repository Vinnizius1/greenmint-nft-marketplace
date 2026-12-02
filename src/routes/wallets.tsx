import { useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { createFileRoute, Link } from '@tanstack/react-router'
import {
  AlertCircle,
  Check,
  Copy,
  Edit3,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  User,
  Wallet as WalletIcon,
} from 'lucide-react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { z } from 'zod'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { requireAuthenticatedSession } from '@/features/auth/require-auth'
import { useCurrentUser } from '@/features/auth/session-store'
import { httpClient } from '@/shared/api/http-client'
import { queryKeys } from '@/shared/api/query-keys'
import {
  BlockchainNetworkSchema,
  NETWORK_LABELS,
  UpsertWalletRequestSchema,
  WALLET_PROVIDER_LABELS,
  WalletProviderSchema,
  WalletSchema,
  parseApiError,
  type BlockchainNetwork,
  type UpsertWalletRequest,
  type Wallet,
  type WalletProvider,
} from '@/shared/contracts'

export const Route = createFileRoute('/wallets')({
  beforeLoad: ({ location }) => requireAuthenticatedSession(location.href),
  component: WalletsPage,
})

function WalletsPage() {
  const queryClient = useQueryClient()
  const currentUser = useCurrentUser()
  const userId = currentUser?.id ?? ''

  const [dialogOpen, setDialogOpen] = useState(false)
  const [editingWallet, setEditingWallet] = useState<Wallet | null>(null)
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [serverError, setServerError] = useState<string | null>(null)

  const walletsQuery = useQuery({
    queryKey: queryKeys.wallets.byUser(userId),
    enabled: Boolean(userId),
    queryFn: async ({ signal }) => {
      const response = await httpClient.get<{ wallets: Wallet[] }>('/wallets', { signal })
      return z.array(WalletSchema).parse(response.data.wallets)
    },
  })

  const form = useForm<UpsertWalletRequest>({
    resolver: zodResolver(UpsertWalletRequestSchema),
    defaultValues: {
      label: '',
      provider: 'metamask',
      network: 'ethereum',
      address: '',
      ensName: '',
      isPrimary: false,
    },
  })

  const openCreateDialog = () => {
    setEditingWallet(null)
    setServerError(null)
    form.reset({
      label: '',
      provider: 'metamask',
      network: 'ethereum',
      address: '',
      ensName: '',
      isPrimary: false,
    })
    setDialogOpen(true)
  }

  const openEditDialog = (wallet: Wallet) => {
    setEditingWallet(wallet)
    setServerError(null)
    form.reset({
      label: wallet.label,
      provider: wallet.provider,
      network: wallet.network,
      address: wallet.address,
      ensName: wallet.ensName ?? '',
      isPrimary: wallet.isPrimary,
    })
    setDialogOpen(true)
  }

  const upsertMutation = useMutation({
    mutationFn: async (values: UpsertWalletRequest) => {
      if (editingWallet) {
        const response = await httpClient.patch<Wallet>(`/wallets/${editingWallet.id}`, values)
        return WalletSchema.parse(response.data)
      }
      const response = await httpClient.post<Wallet>('/wallets', values)
      return WalletSchema.parse(response.data)
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.wallets.byUser(userId) })
      toast.success(
        editingWallet ? 'Carteira atualizada com sucesso.' : 'Nova carteira vinculada com sucesso.',
      )
      setDialogOpen(false)
    },
    onError: (error) => {
      const parsed = parseApiError(error)
      setServerError(parsed.message)
      if (parsed.fieldErrors?.['address']?.[0]) {
        form.setError('address', { message: parsed.fieldErrors['address'][0] })
      }
      if (parsed.fieldErrors?.['label']?.[0]) {
        form.setError('label', { message: parsed.fieldErrors['label'][0] })
      }
    },
  })

  const setPrimaryMutation = useMutation({
    mutationFn: async (wallet: Wallet) => {
      const response = await httpClient.patch<Wallet>(`/wallets/${wallet.id}`, {
        label: wallet.label,
        provider: wallet.provider,
        network: wallet.network,
        address: wallet.address,
        ensName: wallet.ensName ?? '',
        isPrimary: true,
      })
      return WalletSchema.parse(response.data)
    },
    onSuccess: (updated) => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.wallets.byUser(userId) })
      toast.success(`${updated.label} definida como carteira principal.`)
    },
    onError: (error) => {
      toast.error(parseApiError(error).message)
    },
  })

  const deleteMutation = useMutation({
    mutationFn: async (walletId: string) => {
      await httpClient.delete(`/wallets/${walletId}`)
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.wallets.byUser(userId) })
      toast.success('Carteira removida.')
    },
    onError: (error) => {
      toast.error(parseApiError(error).message)
    },
  })

  const copyAddress = async (wallet: Wallet) => {
    try {
      await navigator.clipboard.writeText(wallet.address)
      setCopiedId(wallet.id)
      toast.success('Endereço copiado para a área de transferência.')
      setTimeout(() => setCopiedId(null), 1500)
    } catch {
      toast.error('Não foi possível copiar o endereço.')
    }
  }

  const wallets = walletsQuery.data ?? []

  return (
    <section className="mx-auto max-w-[1440px] px-4 py-8 sm:px-6 lg:px-[120px] lg:py-12">
      <div className="mx-auto max-w-[1200px] space-y-8">
        <div className="flex flex-col justify-between gap-4 border-b border-primary/30 pb-6 sm:flex-row sm:items-center">
          <div>
            <p className="text-xs font-bold tracking-[0.14em] text-accent-text uppercase">
              Custódia simulada Web3
            </p>
            <h1 className="mt-1 text-2xl font-bold text-foreground sm:text-[28px]">
              Carteiras Conectadas
            </h1>
            <p className="mt-1 text-sm text-text-secondary">
              Cadastre carteiras principal e secundárias para assinar pedidos no checkout.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Button asChild variant="outline">
              <Link to="/profile" search={{ section: 'account' }}>
                <User className="size-4" aria-hidden="true" />
                Voltar ao perfil
              </Link>
            </Button>
            <Button type="button" onClick={openCreateDialog} className="font-bold">
              <Plus className="size-4" aria-hidden="true" />
              Adicionar carteira
            </Button>
          </div>
        </div>

        {walletsQuery.isPending ? (
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            <Skeleton className="h-[190px] rounded-xl" />
            <Skeleton className="h-[190px] rounded-xl" />
          </div>
        ) : walletsQuery.isError ? (
          <Card>
            <CardContent className="flex flex-col items-start gap-4 py-8">
              <div className="flex items-center gap-2 text-destructive">
                <AlertCircle className="size-5" aria-hidden="true" />
                <p className="font-bold">Falha ao carregar suas carteiras.</p>
              </div>
              <Button type="button" onClick={() => void walletsQuery.refetch()}>
                <RefreshCw className="size-4" aria-hidden="true" />
                Tentar novamente
              </Button>
            </CardContent>
          </Card>
        ) : (
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            {wallets.map((wallet) => (
              <Card
                key={wallet.id}
                className={wallet.isPrimary ? 'border-primary/70' : 'border-border'}
              >
                <CardHeader className="flex flex-row items-start justify-between gap-3 pb-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <WalletIcon className="size-4 text-accent-text" aria-hidden="true" />
                      <CardTitle className="text-base">{wallet.label}</CardTitle>
                      <Badge variant={wallet.isPrimary ? 'default' : 'secondary'}>
                        {wallet.isPrimary ? 'Principal' : 'Secundária'}
                      </Badge>
                    </div>
                    <CardDescription>
                      {WALLET_PROVIDER_LABELS[wallet.provider]} · {NETWORK_LABELS[wallet.network]}
                      {wallet.ensName ? ` · ${wallet.ensName}` : ''}
                    </CardDescription>
                  </div>
                </CardHeader>

                <CardContent className="space-y-4">
                  <div className="flex items-center justify-between gap-2 rounded-[6px] border border-border bg-secondary px-3 py-2">
                    <code className="truncate text-xs text-foreground">{wallet.address}</code>
                    <button
                      type="button"
                      aria-label={`Copiar endereço da carteira ${wallet.label}`}
                      onClick={() => void copyAddress(wallet)}
                      className="shrink-0 cursor-pointer rounded p-1 text-text-muted hover:text-accent-text"
                    >
                      {copiedId === wallet.id ? (
                        <Check className="size-4 text-primary" aria-hidden="true" />
                      ) : (
                        <Copy className="size-4" aria-hidden="true" />
                      )}
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => openEditDialog(wallet)}
                      >
                        <Edit3 className="size-3.5" aria-hidden="true" />
                        Editar
                      </Button>

                      {!wallet.isPrimary ? (
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          disabled={setPrimaryMutation.isPending}
                          onClick={() => setPrimaryMutation.mutate(wallet)}
                        >
                          <ShieldCheck className="size-3.5" aria-hidden="true" />
                          Tornar principal
                        </Button>
                      ) : null}
                    </div>

                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={wallets.length <= 1 || deleteMutation.isPending}
                      title={
                        wallets.length <= 1
                          ? 'Mantenha ao menos uma carteira cadastrada.'
                          : 'Remover carteira'
                      }
                      onClick={() => deleteMutation.mutate(wallet.id)}
                      className="text-destructive hover:bg-destructive/15 hover:text-destructive"
                    >
                      <Trash2 className="size-3.5" aria-hidden="true" />
                      Remover
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}

        <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>
                {editingWallet ? 'Editar carteira' : 'Vincular nova carteira'}
              </DialogTitle>
              <DialogDescription>
                Informe um endereço EVM válido (prefixo 0x + 40 caracteres hexadecimais).
              </DialogDescription>
            </DialogHeader>

            {serverError ? (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-lg border border-destructive bg-destructive/15 p-3 text-sm"
              >
                <AlertCircle className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden="true" />
                <span>{serverError}</span>
              </div>
            ) : null}

            <form
              onSubmit={(e) => {
                void form.handleSubmit((vals) => upsertMutation.mutateAsync(vals))(e)
              }}
              noValidate
              className="space-y-4"
            >
              <div className="space-y-1.5">
                <Label htmlFor="wallet-label">Nome da carteira</Label>
                <Input
                  id="wallet-label"
                  placeholder="Ex.: Ledger Secundária"
                  aria-invalid={Boolean(form.formState.errors.label)}
                  {...form.register('label')}
                />
                {form.formState.errors.label ? (
                  <p className="text-xs text-destructive">{form.formState.errors.label.message}</p>
                ) : null}
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="wallet-provider">Provedor</Label>
                  <Select
                    value={form.watch('provider')}
                    onValueChange={(value) =>
                      form.setValue('provider', value as WalletProvider, { shouldValidate: true })
                    }
                  >
                    <SelectTrigger id="wallet-provider">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {WalletProviderSchema.options.map((provider) => (
                        <SelectItem key={provider} value={provider}>
                          {WALLET_PROVIDER_LABELS[provider]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="wallet-network">Rede padrão</Label>
                  <Select
                    value={form.watch('network')}
                    onValueChange={(value) =>
                      form.setValue('network', value as BlockchainNetwork, { shouldValidate: true })
                    }
                  >
                    <SelectTrigger id="wallet-network">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {BlockchainNetworkSchema.options.map((net) => (
                        <SelectItem key={net} value={net}>
                          {NETWORK_LABELS[net]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="wallet-address">Endereço 0x</Label>
                <Input
                  id="wallet-address"
                  placeholder="0x1122334455667788990011223344556677889900"
                  aria-invalid={Boolean(form.formState.errors.address)}
                  {...form.register('address')}
                />
                {form.formState.errors.address ? (
                  <p className="text-xs text-destructive">
                    {form.formState.errors.address.message}
                  </p>
                ) : null}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="wallet-ens">ENS opcional (.eth)</Label>
                <Input
                  id="wallet-ens"
                  placeholder="vault.colecionador.eth"
                  aria-invalid={Boolean(form.formState.errors.ensName)}
                  {...form.register('ensName')}
                />
                {form.formState.errors.ensName ? (
                  <p className="text-xs text-destructive">
                    {form.formState.errors.ensName.message}
                  </p>
                ) : null}
              </div>

              <label className="flex cursor-pointer items-center gap-2.5 text-sm text-foreground">
                <input
                  type="checkbox"
                  className="size-4 accent-[#d28a4c]"
                  checked={form.watch('isPrimary')}
                  onChange={(e) => form.setValue('isPrimary', e.target.checked)}
                />
                <span>Definir como carteira principal</span>
              </label>

              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>
                  Cancelar
                </Button>
                <Button type="submit" disabled={upsertMutation.isPending} className="font-bold">
                  {upsertMutation.isPending ? 'Salvando...' : 'Salvar carteira'}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      </div>
    </section>
  )
}
