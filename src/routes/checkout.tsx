import { useEffect, useMemo, useRef, useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router'
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Lock,
  Radio,
  RefreshCw,
  ShieldCheck,
  ShoppingBag,
  Unplug,
  Wallet as WalletIcon,
} from 'lucide-react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { z } from 'zod'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Separator } from '@/components/ui/separator'
import { Skeleton } from '@/components/ui/skeleton'
import { Textarea } from '@/components/ui/textarea'
import { requireAuthenticatedSession } from '@/features/auth/require-auth'
import { useCurrentUser } from '@/features/auth/session-store'
import { cartPreferencesStore, useCartPreferences } from '@/features/cart/cart-preferences-store'
import { useCartQuery, useCartQuoteQuery } from '@/features/cart/use-cart'
import {
  buildOrderFingerprint,
  clearActivePendingOrderId,
  clearAllCheckoutStorageForUser,
  getOrCreateIdempotencyKey,
  loadActivePendingOrderId,
  loadCheckoutDraft,
  resetIdempotencyKey,
  saveActivePendingOrderId,
  saveCheckoutDraft,
} from '@/features/checkout/checkout-storage'
import {
  useCreateOrderMutation,
  useOrderDetailQuery,
  useOrdersListQuery,
} from '@/features/checkout/use-orders'
import { httpClient } from '@/shared/api/http-client'
import { queryKeys } from '@/shared/api/query-keys'
import {
  realtimeSocket,
  type RealtimeConnectionStatus,
} from '@/shared/api/socket-client'
import {
  BlockchainNetworkSchema,
  NETWORK_LABELS,
  UserProfileSchema,
  WALLET_PROVIDER_LABELS,
  WalletProviderSchema,
  WalletSchema,
  WalletSimulationOutcomeSchema,
  parseApiError,
  type BlockchainNetwork,
  type CreateOrderRequest,
  type OrderReceipt,
  type UserProfile,
  type Wallet,
  type WalletProvider,
  type WalletSimulationOutcome,
} from '@/shared/contracts'
import { cn } from '@/shared/lib/utils'

export const Route = createFileRoute('/checkout')({
  beforeLoad: ({ location }) => requireAuthenticatedSession(location.href),
  component: CheckoutPage,
})

const CheckoutFormSchema = z.object({
  collectorDisplayName: z.string().trim().min(2, 'Informe o nome de exibição.'),
  collectorUsername: z.string().trim().min(2, 'Informe o nome de usuário.'),
  network: BlockchainNetworkSchema,
  profileTitle: z.string().trim().max(80),
  walletId: z.string().min(1, 'Selecione uma carteira cadastrada.'),
  secondaryEnsOrWallet: z.string().trim().max(80),
  referralCode: z.string().trim().max(40),
  collectorEmail: z.string().trim().email('Informe um e-mail válido.'),
  collectorEnsName: z.string().trim().max(80),
  useOtherWallet: z.boolean(),
  collectorNote: z.string().trim().max(300, 'Máximo de 300 caracteres.'),
  walletSimulation: WalletSimulationOutcomeSchema,
})

type CheckoutFormValues = z.infer<typeof CheckoutFormSchema>

interface AcknowledgedQuote {
  quoteHash: string
  totalEth: string
}

interface TimeoutRecoveryState {
  idempotencyKey: string
  message: string
}

const SIMULATION_OPTIONS: Array<{
  value: WalletSimulationOutcome
  label: string
  hint: string
}> = [
  {
    value: 'approve',
    label: 'Aprovar assinatura',
    hint: 'Simula assinatura confirmada na carteira',
  },
  {
    value: 'reject',
    label: 'Simular recusa',
    hint: 'Carteira recusa assinatura (preserva carrinho)',
  },
  {
    value: 'disconnect',
    label: 'Simular desconexão',
    hint: 'Carteira desconecta antes do envio',
  },
]

function shortenAddress(address: string): string {
  if (address.length <= 12) return address
  return `${address.slice(0, 6)}...${address.slice(-4)}`
}

function CheckoutPage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const currentUser = useCurrentUser()
  const userId = currentUser?.id ?? ''
  const prefs = useCartPreferences()

  const profileQuery = useQuery({
    queryKey: queryKeys.profile.byUser(userId),
    enabled: Boolean(userId),
    queryFn: async ({ signal }) => {
      const response = await httpClient.get<UserProfile>('/profile', { signal })
      return UserProfileSchema.parse(response.data)
    },
  })

  const walletsQuery = useQuery({
    queryKey: queryKeys.wallets.byUser(userId),
    enabled: Boolean(userId),
    queryFn: async ({ signal }) => {
      const response = await httpClient.get<{ wallets: Wallet[] }>('/wallets', { signal })
      return z.array(WalletSchema).parse(response.data.wallets)
    },
  })

  const cartQuery = useCartQuery()
  const cartItems = useMemo(() => cartQuery.data?.items ?? [], [cartQuery.data?.items])
  const hasCartItems = cartItems.length > 0

  const quoteQuery = useCartQuoteQuery({
    network: prefs.network,
    couponCode: prefs.couponCode,
    enabled: hasCartItems,
  })

  const ordersListQuery = useOrdersListQuery(Boolean(userId))
  const createOrderMutation = useCreateOrderMutation()

  const [activePendingOrderId, setActivePendingOrderId] = useState<string | null>(() =>
    userId ? loadActivePendingOrderId(userId) : null,
  )
  const pendingOrderQuery = useOrderDetailQuery(activePendingOrderId, {
    pollWhilePending: true,
  })

  const [wsStatus, setWsStatus] = useState<RealtimeConnectionStatus>(() =>
    realtimeSocket.getStatus(),
  )
  const [acknowledgedQuote, setAcknowledgedQuote] = useState<AcknowledgedQuote | null>(null)
  const [quoteInvalidatedReason, setQuoteInvalidatedReason] = useState<string | null>(null)
  const [checkoutError, setCheckoutError] = useState<{
    code: string
    message: string
  } | null>(null)
  const [timeoutRecovery, setTimeoutRecovery] = useState<TimeoutRecoveryState | null>(null)
  const [walletConnected, setWalletConnected] = useState(true)
  const [providerNotice, setProviderNotice] = useState<string | null>(null)

  const hydratedRef = useRef(false)
  const isUserQuoteChangeRef = useRef(false)
  const submitLockRef = useRef(false)
  const cartNftIdsRef = useRef<Set<string>>(new Set())

  useEffect(() => {
    cartNftIdsRef.current = new Set(cartItems.map((i) => i.nftId))
  }, [cartItems])

  useEffect(() => {
    return realtimeSocket.onStatusChange(setWsStatus)
  }, [])

  const wallets = useMemo(() => walletsQuery.data ?? [], [walletsQuery.data])
  const primaryWallet = useMemo(
    () => wallets.find((w) => w.isPrimary) ?? wallets[0],
    [wallets],
  )

  const form = useForm<CheckoutFormValues>({
    resolver: zodResolver(CheckoutFormSchema),
    defaultValues: {
      collectorDisplayName: currentUser?.displayName ?? '',
      collectorUsername: currentUser?.username ?? '',
      network: prefs.network,
      profileTitle: currentUser?.profileBio ? currentUser.profileBio.slice(0, 60) : '',
      walletId: primaryWallet?.id ?? '',
      secondaryEnsOrWallet: '',
      referralCode: currentUser?.referralCode ?? '',
      collectorEmail: currentUser?.email ?? '',
      collectorEnsName: currentUser?.ensName ?? '',
      useOtherWallet: false,
      collectorNote: '',
      walletSimulation: 'approve',
    },
  })

  // Reset hydration when user changes
  useEffect(() => {
    hydratedRef.current = false
    setAcknowledgedQuote(null)
    setQuoteInvalidatedReason(null)
    setCheckoutError(null)
    setTimeoutRecovery(null)
    setActivePendingOrderId(userId ? loadActivePendingOrderId(userId) : null)
  }, [userId])

  // Hydrate form from saved draft or profile + primary wallet
  useEffect(() => {
    if (!userId || hydratedRef.current) return
    const profile = profileQuery.data ?? currentUser
    if (!profile || walletsQuery.isPending) return

    const draft = loadCheckoutDraft(userId)
    const fallbackWalletId = primaryWallet?.id ?? ''
    const walletStillExists = draft?.walletId
      ? wallets.some((w) => w.id === draft.walletId)
      : false

    const nextValues: CheckoutFormValues = draft
      ? {
          ...draft,
          walletId: walletStillExists ? draft.walletId : fallbackWalletId,
        }
      : {
          collectorDisplayName: profile.displayName,
          collectorUsername: profile.username,
          network: prefs.network,
          profileTitle: profile.profileBio ? profile.profileBio.slice(0, 60) : '',
          walletId: fallbackWalletId,
          secondaryEnsOrWallet: '',
          referralCode: profile.referralCode ?? '',
          collectorEmail: profile.email,
          collectorEnsName: profile.ensName ?? '',
          useOtherWallet: false,
          collectorNote: '',
          walletSimulation: 'approve',
        }

    form.reset(nextValues)
    if (draft?.network && draft.network !== prefs.network) {
      isUserQuoteChangeRef.current = true
      cartPreferencesStore.setNetwork(draft.network)
    }
    setWalletConnected(nextValues.walletSimulation !== 'disconnect')
    hydratedRef.current = true
  }, [userId, profileQuery.data, currentUser, walletsQuery.isPending, wallets, primaryWallet, prefs.network, form])

  // Persist draft edits for 401 session-expiry recovery
  useEffect(() => {
    if (!userId) return
    const subscription = form.watch((values) => {
      if (!hydratedRef.current) return
      saveCheckoutDraft(userId, {
        collectorDisplayName: values.collectorDisplayName ?? '',
        collectorUsername: values.collectorUsername ?? '',
        network: (values.network ?? prefs.network) as BlockchainNetwork,
        profileTitle: values.profileTitle ?? '',
        walletId: values.walletId ?? '',
        secondaryEnsOrWallet: values.secondaryEnsOrWallet ?? '',
        referralCode: values.referralCode ?? '',
        collectorEmail: values.collectorEmail ?? '',
        collectorEnsName: values.collectorEnsName ?? '',
        useOtherWallet: Boolean(values.useOtherWallet),
        collectorNote: values.collectorNote ?? '',
        walletSimulation: (values.walletSimulation ?? 'approve') as WalletSimulationOutcome,
      })
    })
    return () => subscription.unsubscribe()
  }, [form, userId, prefs.network])

  // Restore pending order if user refreshed while settlement was in flight
  useEffect(() => {
    if (!userId || activePendingOrderId) return
    const pendingFromServer = ordersListQuery.data?.find((o) => o.status === 'pending')
    if (pendingFromServer) {
      saveActivePendingOrderId(userId, pendingFromServer.id)
      setActivePendingOrderId(pendingFromServer.id)
    }
  }, [userId, activePendingOrderId, ordersListQuery.data])

  // Live quote acknowledgment & invalidation guard
  const quote = quoteQuery.data
  useEffect(() => {
    if (!quote) return
    if (!acknowledgedQuote || isUserQuoteChangeRef.current) {
      setAcknowledgedQuote({ quoteHash: quote.quoteHash, totalEth: quote.totalEth })
      setQuoteInvalidatedReason(null)
      isUserQuoteChangeRef.current = false
    }
  }, [quote, acknowledgedQuote])

  // Listen to live nft.updated events while checkout is open
  useEffect(() => {
    return realtimeSocket.onNftUpdated((event) => {
      if (!cartNftIdsRef.current.has(event.payload.nftId)) return
      setQuoteInvalidatedReason(
        'O preço ou disponibilidade de um NFT no seu pedido mudou ao vivo. Revise e aceite a nova cotação antes de confirmar.',
      )
    })
  }, [])

  const handleOrderSettledTransition = useRef<(order: OrderReceipt) => void>(() => undefined)
  handleOrderSettledTransition.current = (order: OrderReceipt) => {
    if (order.status === 'confirmed') {
      if (userId) {
        clearAllCheckoutStorageForUser(userId)
      }
      cartPreferencesStore.clear()
      void queryClient.invalidateQueries({ queryKey: ['cart'] })
      void queryClient.invalidateQueries({ queryKey: ['cart-quote'] })
      void queryClient.invalidateQueries({ queryKey: ['nfts'] })
      void queryClient.invalidateQueries({ queryKey: ['nft-detail'] })
      void queryClient.invalidateQueries({ queryKey: queryKeys.orders.list(order.userId) })
      setActivePendingOrderId(null)
      toast.success('Pagamento confirmado na rede! Recibo emitido.')
      void navigate({ to: '/orders/$orderId', params: { orderId: order.id } })
    } else if (order.status === 'rejected') {
      if (userId) {
        clearActivePendingOrderId(userId)
        resetIdempotencyKey(userId)
      }
      setActivePendingOrderId(null)
      setCheckoutError({
        code: 'WALLET_REJECTED',
        message:
          order.failureReason ??
          'A transação foi recusada na rede simulada. Os itens do carrinho foram preservados.',
      })
    }
  }

  const pendingOrderDataRef = useRef(pendingOrderQuery.data)
  pendingOrderDataRef.current = pendingOrderQuery.data
  const pendingOrderRefetchRef = useRef(pendingOrderQuery.refetch)
  pendingOrderRefetchRef.current = pendingOrderQuery.refetch

  // Listen for Socket.IO order.updated on active pending order
  useEffect(() => {
    if (!activePendingOrderId) return
    return realtimeSocket.onOrderUpdated((event) => {
      if (event.payload.orderId !== activePendingOrderId) return
      const updated = pendingOrderDataRef.current
      if (updated && event.payload.status !== 'pending') {
        handleOrderSettledTransition.current({
          ...updated,
          status: event.payload.status,
          txHash: event.payload.txHash,
          explorerUrl: event.payload.explorerUrl,
          failureReason: event.payload.failureReason,
          version: event.version,
          updatedAt: event.payload.updatedAt,
        })
      } else {
        void pendingOrderRefetchRef.current()
      }
    })
  }, [activePendingOrderId])

  // Also handle REST polling/reconciliation resolution for pending order
  useEffect(() => {
    const order = pendingOrderQuery.data
    if (!activePendingOrderId || !order || order.id !== activePendingOrderId) return
    if (order.status === 'confirmed' || order.status === 'rejected') {
      handleOrderSettledTransition.current(order)
    }
  }, [activePendingOrderId, pendingOrderQuery.data])

  const selectedWalletId = form.watch('walletId')
  const selectedWallet = useMemo(
    () => wallets.find((w) => w.id === selectedWalletId) ?? primaryWallet,
    [wallets, selectedWalletId, primaryWallet],
  )
  const useOtherWallet = form.watch('useOtherWallet')
  const walletSimulation = form.watch('walletSimulation')
  const selectedNetwork = form.watch('network')

  const isQuoteStale = Boolean(
    quote &&
      acknowledgedQuote &&
      (quote.quoteHash !== acknowledgedQuote.quoteHash || Boolean(quoteInvalidatedReason)),
  )

  const handleSelectNetwork = (nextNetwork: BlockchainNetwork) => {
    isUserQuoteChangeRef.current = true
    form.setValue('network', nextNetwork, { shouldValidate: true })
    cartPreferencesStore.setNetwork(nextNetwork)
    setTimeoutRecovery(null)
    if (userId) resetIdempotencyKey(userId)
  }

  const handleSelectProvider = (provider: WalletProvider) => {
    setProviderNotice(null)
    const match =
      wallets.find((w) => w.provider === provider && w.network === selectedNetwork) ??
      wallets.find((w) => w.provider === provider)
    if (match) {
      form.setValue('walletId', match.id, { shouldValidate: true })
      setTimeoutRecovery(null)
      return
    }
    setProviderNotice(
      `Você ainda não cadastrou uma carteira ${WALLET_PROVIDER_LABELS[provider]}. Cadastre em Carteiras ou mantenha a carteira selecionada.`,
    )
  }

  const handleAcceptUpdatedQuote = () => {
    if (!quote) return
    setAcknowledgedQuote({ quoteHash: quote.quoteHash, totalEth: quote.totalEth })
    setQuoteInvalidatedReason(null)
    setCheckoutError(null)
    setTimeoutRecovery(null)
    if (userId) {
      resetIdempotencyKey(userId)
    }
    toast.success(`Nova cotação de ${quote.totalEth} ETH aceita.`)
  }

  const submitOrder = async (values: CheckoutFormValues, explicitIdempotencyKey?: string) => {
    if (!userId || !quote || submitLockRef.current || createOrderMutation.isPending) {
      return
    }
    if (quote.hasStockConflict || isQuoteStale) {
      return
    }

    const purchasedItems = quote.items.map((item) => ({
      nftId: item.nftId,
      editionId: item.editionId,
      quantity: item.quantity,
    }))

    const fingerprint = buildOrderFingerprint({
      userId,
      walletId: values.walletId,
      network: values.network,
      couponCode: quote.couponCode,
      purchasedItems,
    })

    const idempotencyKey =
      explicitIdempotencyKey ?? getOrCreateIdempotencyKey(userId, fingerprint)

    const payload: CreateOrderRequest = {
      quoteId: quote.quoteId,
      quoteHash: quote.quoteHash,
      expectedTotalEth: quote.totalEth,
      walletId: values.walletId,
      network: values.network,
      walletSimulation: values.walletSimulation,
      collectorDisplayName: values.collectorDisplayName,
      collectorUsername: values.collectorUsername,
      collectorEmail: values.collectorEmail,
      collectorEnsName: values.collectorEnsName || undefined,
      collectorNote: values.collectorNote || undefined,
      couponCode: quote.couponCode,
      purchasedItems,
    }

    submitLockRef.current = true
    setCheckoutError(null)

    try {
      const order = await createOrderMutation.mutateAsync({ payload, idempotencyKey })
      setTimeoutRecovery(null)

      if (order.status === 'confirmed') {
        toast.success('Compra confirmada! Emitindo seu recibo imutável.')
        void navigate({ to: '/orders/$orderId', params: { orderId: order.id } })
        return
      }

      if (order.status === 'pending') {
        saveActivePendingOrderId(userId, order.id)
        setActivePendingOrderId(order.id)
        toast.info('Pedido enviado e aguardando confirmação da rede via Socket.IO.')
        return
      }

      resetIdempotencyKey(userId)
      setCheckoutError({
        code: 'WALLET_REJECTED',
        message:
          order.failureReason ??
          'Pagamento recusado na simulação. Seus itens permanecem no carrinho.',
      })
    } catch (error) {
      const parsed = parseApiError(error)

      if (
        parsed.status === 503 ||
        parsed.code === 'SERVICE_UNAVAILABLE' ||
        parsed.code === 'NETWORK_ERROR'
      ) {
        // Preserve exact same Idempotency-Key so retry recovers the same order safely
        setTimeoutRecovery({
          idempotencyKey,
          message: parsed.message,
        })
        return
      }

      if (parsed.code === 'QUOTE_STALE' || parsed.code === 'OUT_OF_STOCK') {
        setQuoteInvalidatedReason(parsed.message)
        void quoteQuery.refetch()
        return
      }

      if (parsed.code === 'WALLET_DISCONNECTED') {
        setWalletConnected(false)
        setCheckoutError({ code: parsed.code, message: parsed.message })
        return
      }

      if (parsed.code === 'WALLET_REJECTED') {
        setCheckoutError({ code: parsed.code, message: parsed.message })
        return
      }

      setCheckoutError({ code: parsed.code, message: parsed.message })
    } finally {
      submitLockRef.current = false
    }
  }

  const isLoading =
    profileQuery.isPending ||
    walletsQuery.isPending ||
    cartQuery.isPending ||
    (hasCartItems && quoteQuery.isPending)

  if (activePendingOrderId) {
    const trackedOrder = pendingOrderQuery.data
    return (
      <section className="mx-auto max-w-[1440px] px-4 py-10 sm:px-6 lg:px-[120px] lg:py-16">
        <div className="mx-auto max-w-[640px]">
          <Card className="border-primary/60 shadow-2xl" data-testid="pending-order-tracker">
            <CardHeader className="space-y-3 text-center">
              <div className="mx-auto flex size-14 items-center justify-center rounded-full border border-primary/50 bg-secondary">
                <Clock className="size-7 text-accent-text" aria-hidden="true" />
              </div>
              <div className="flex items-center justify-center gap-2">
                <Badge variant="secondary">Pedido Pendente</Badge>
                <Badge variant={wsStatus === 'connected' ? 'default' : 'outline'}>
                  <Radio className="mr-1 size-3" aria-hidden="true" />
                  {wsStatus === 'connected' ? 'Socket.IO Ativo' : 'Reconectando...'}
                </Badge>
              </div>
              <CardTitle className="text-2xl">Aguardando confirmação na rede</CardTitle>
              <CardDescription>
                Pedido <strong className="text-foreground">{activePendingOrderId}</strong> está
                em liquidação. Mesmo se você atualizar a página (<kbd>F5</kbd>) ou oscilar a
                conexão, o estado será recuperado sem duplicar a compra.
              </CardDescription>
            </CardHeader>

            <CardContent className="space-y-5">
              {trackedOrder ? (
                <div className="space-y-2 rounded-lg border border-border bg-secondary/60 p-4 text-sm">
                  <div className="flex justify-between">
                    <span className="text-text-secondary">Rede</span>
                    <span className="font-bold text-foreground">
                      {NETWORK_LABELS[trackedOrder.network]}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-text-secondary">Carteira</span>
                    <span className="font-medium text-foreground">
                      {trackedOrder.walletSnapshot.label} (
                      {shortenAddress(trackedOrder.walletSnapshot.address)})
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-text-secondary">Total reservado</span>
                    <span className="font-bold text-accent-text">{trackedOrder.totalEth} ETH</span>
                  </div>
                </div>
              ) : null}

              <div className="flex flex-wrap justify-center gap-3">
                <Button
                  type="button"
                  variant="outline"
                  disabled={pendingOrderQuery.isFetching}
                  onClick={() => void pendingOrderQuery.refetch()}
                >
                  <RefreshCw
                    className={cn('size-4', pendingOrderQuery.isFetching && 'animate-spin')}
                    aria-hidden="true"
                  />
                  Verificar status agora
                </Button>
                <Button asChild>
                  <Link to="/orders/$orderId" params={{ orderId: activePendingOrderId }}>
                    Abrir página do pedido
                  </Link>
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      </section>
    )
  }

  return (
    <section className="mx-auto max-w-[1440px] px-4 py-8 sm:px-6 lg:px-[120px] lg:py-12">
      <div className="mx-auto max-w-[1200px] space-y-8">
        {/* Header & Breadcrumb */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-primary/30 pb-5">
          <div>
            <nav
              aria-label="Breadcrumb"
              className="text-xs font-bold tracking-[0.14em] text-accent-text uppercase"
            >
              <ol className="flex flex-wrap items-center gap-2">
                <li>
                  <Link to="/" className="hover:underline">
                    Início
                  </Link>
                </li>
                <li aria-hidden="true">/</li>
                <li>
                  <Link to="/cart" className="hover:underline">
                    Mercado
                  </Link>
                </li>
                <li aria-hidden="true">/</li>
                <li aria-current="page">Pagamento</li>
              </ol>
            </nav>
            <h1 className="mt-1.5 text-2xl font-bold text-foreground sm:text-[28px]">
              Pagamento &amp; Assinatura
            </h1>
          </div>

          <Button asChild variant="outline">
            <Link to="/cart">
              <ArrowLeft className="size-4" aria-hidden="true" />
              Voltar ao carrinho
            </Link>
          </Button>
        </div>

        {isLoading ? (
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-12" aria-busy="true">
            <Skeleton className="h-[560px] rounded-xl lg:col-span-7" />
            <Skeleton className="h-[520px] rounded-xl lg:col-span-5" />
          </div>
        ) : !hasCartItems || !quote ? (
          <Card>
            <CardContent className="flex flex-col items-center justify-center gap-3 py-14 text-center">
              <ShoppingBag className="size-10 text-text-muted" aria-hidden="true" />
              <h2 className="text-lg font-bold">Seu carrinho está vazio</h2>
              <p className="max-w-md text-sm text-text-secondary">
                Adicione NFTs ao carrinho antes de prosseguir para o pagamento.
              </p>
              <div className="mt-2 flex flex-wrap gap-3">
                <Button asChild>
                  <Link to="/">Explorar catálogo</Link>
                </Button>
                <Button asChild variant="outline">
                  <Link to="/profile" search={{ section: 'orders' }}>
                    Meus pedidos
                  </Link>
                </Button>
              </div>
            </CardContent>
          </Card>
        ) : wallets.length === 0 ? (
          <Card>
            <CardContent className="flex flex-col items-center justify-center gap-3 py-14 text-center">
              <WalletIcon className="size-10 text-accent-text" aria-hidden="true" />
              <h2 className="text-lg font-bold">Nenhuma carteira cadastrada</h2>
              <p className="max-w-md text-sm text-text-secondary">
                Cadastre ao menos uma carteira EVM para assinar e concluir compras na Kurio.
              </p>
              <Button asChild className="mt-2 font-bold">
                <Link to="/wallets">Cadastrar carteira</Link>
              </Button>
            </CardContent>
          </Card>
        ) : (
          <form
            onSubmit={(e) => {
              void form.handleSubmit((values) => submitOrder(values))(e)
            }}
            noValidate
            className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12"
          >
            {/* Left Column: Collector Profile & Wallet Selection */}
            <div className="space-y-6 lg:col-span-7">
              <Card>
                <CardHeader>
                  <CardTitle>Perfil do colecionador</CardTitle>
                  <CardDescription>
                    Revise seus dados de procedência e escolha a rede e carteira para assinatura.
                  </CardDescription>
                </CardHeader>

                <CardContent className="space-y-5">
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="chk-display-name">Nome de exibição</Label>
                      <Input
                        id="chk-display-name"
                        aria-invalid={Boolean(form.formState.errors.collectorDisplayName)}
                        {...form.register('collectorDisplayName')}
                      />
                      {form.formState.errors.collectorDisplayName ? (
                        <p className="text-xs text-destructive">
                          {form.formState.errors.collectorDisplayName.message}
                        </p>
                      ) : null}
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="chk-username">Nome de usuário</Label>
                      <Input
                        id="chk-username"
                        aria-invalid={Boolean(form.formState.errors.collectorUsername)}
                        {...form.register('collectorUsername')}
                      />
                      {form.formState.errors.collectorUsername ? (
                        <p className="text-xs text-destructive">
                          {form.formState.errors.collectorUsername.message}
                        </p>
                      ) : null}
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="chk-network">Rede</Label>
                      <Select
                        value={selectedNetwork}
                        onValueChange={(value) => handleSelectNetwork(value as BlockchainNetwork)}
                      >
                        <SelectTrigger id="chk-network" data-testid="checkout-network-select">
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

                    <div className="space-y-1.5">
                      <Label htmlFor="chk-profile-title">Nome do perfil</Label>
                      <Input
                        id="chk-profile-title"
                        placeholder="Colecionador Web3"
                        {...form.register('profileTitle')}
                      />
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="chk-wallet-address">Endereço da carteira</Label>
                      <Input
                        id="chk-wallet-address"
                        readOnly
                        value={selectedWallet?.address ?? ''}
                        aria-readonly="true"
                        className="bg-secondary/80 text-xs text-text-secondary"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="chk-secondary-ens">
                        ENS ou carteira secundária (opcional)
                      </Label>
                      <Input
                        id="chk-secondary-ens"
                        placeholder="vault.colecionador.eth"
                        {...form.register('secondaryEnsOrWallet')}
                      />
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="chk-wallet-type">Tipo de carteira</Label>
                      <Input
                        id="chk-wallet-type"
                        readOnly
                        value={
                          selectedWallet
                            ? `${WALLET_PROVIDER_LABELS[selectedWallet.provider]} (${selectedWallet.label})`
                            : ''
                        }
                        aria-readonly="true"
                        className="bg-secondary/80 text-text-secondary"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="chk-referral">Código de indicação</Label>
                      <Input
                        id="chk-referral"
                        placeholder="KURIO-2026"
                        {...form.register('referralCode')}
                      />
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="chk-email">E-mail</Label>
                      <Input
                        id="chk-email"
                        type="email"
                        aria-invalid={Boolean(form.formState.errors.collectorEmail)}
                        {...form.register('collectorEmail')}
                      />
                      {form.formState.errors.collectorEmail ? (
                        <p className="text-xs text-destructive">
                          {form.formState.errors.collectorEmail.message}
                        </p>
                      ) : null}
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="chk-ens">Nome ENS .eth</Label>
                      <Input
                        id="chk-ens"
                        placeholder="colecionador.eth"
                        {...form.register('collectorEnsName')}
                      />
                    </div>
                  </div>

                  {/* Use Other Registered Wallet Checkbox */}
                  <div className="space-y-3 rounded-lg border border-border bg-secondary/50 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="flex cursor-pointer items-center gap-2.5 text-sm font-medium text-foreground">
                        <input
                          type="checkbox"
                          className="size-4 accent-[#d28a4c]"
                          checked={useOtherWallet}
                          onChange={(e) => form.setValue('useOtherWallet', e.target.checked)}
                        />
                        <span>Usar outra carteira?</span>
                      </label>
                      <Link
                        to="/wallets"
                        className="text-xs font-bold text-accent-text hover:underline"
                      >
                        Gerenciar carteiras
                      </Link>
                    </div>

                    {useOtherWallet ? (
                      <div className="grid grid-cols-1 gap-2.5 pt-1 sm:grid-cols-2">
                        {wallets.map((wallet) => {
                          const active = wallet.id === selectedWallet?.id
                          return (
                            <button
                              key={wallet.id}
                              type="button"
                              onClick={() => {
                                form.setValue('walletId', wallet.id, { shouldValidate: true })
                                setTimeoutRecovery(null)
                              }}
                              className={cn(
                                'cursor-pointer rounded-lg border p-3 text-left transition-colors',
                                active
                                  ? 'border-primary bg-card'
                                  : 'border-border bg-background/50 hover:border-primary/50',
                              )}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-bold text-foreground">
                                  {wallet.label}
                                </span>
                                <Badge variant={wallet.isPrimary ? 'default' : 'secondary'} className="text-[10px]">
                                  {WALLET_PROVIDER_LABELS[wallet.provider]}
                                </Badge>
                              </div>
                              <p className="mt-1 truncate text-[11px] text-text-muted">
                                {wallet.address}
                              </p>
                            </button>
                          )
                        })}
                      </div>
                    ) : null}
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="chk-note">Observação do colecionador (opcional)</Label>
                    <Textarea
                      id="chk-note"
                      placeholder="Notas para registro do colecionador (máx. 300 caracteres)"
                      aria-invalid={Boolean(form.formState.errors.collectorNote)}
                      {...form.register('collectorNote')}
                    />
                    {form.formState.errors.collectorNote ? (
                      <p className="text-xs text-destructive">
                        {form.formState.errors.collectorNote.message}
                      </p>
                    ) : null}
                  </div>
                </CardContent>
              </Card>

              {/* Wallet Connection & Signature Simulation Controls */}
              <Card>
                <CardHeader className="pb-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <CardTitle className="text-base">Simulação de Carteira Web3</CardTitle>
                      <CardDescription>
                        Avalie aprovação, recusa de assinatura ou desconexão mantendo o carrinho
                        seguro.
                      </CardDescription>
                    </div>
                    <Badge variant={walletConnected ? 'default' : 'destructive'}>
                      {walletConnected ? (
                        <ShieldCheck className="mr-1 size-3" aria-hidden="true" />
                      ) : (
                        <Unplug className="mr-1 size-3" aria-hidden="true" />
                      )}
                      {walletConnected ? 'Carteira Conectada' : 'Carteira Desconectada'}
                    </Badge>
                  </div>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                    {SIMULATION_OPTIONS.map((option) => {
                      const active = walletSimulation === option.value
                      return (
                        <button
                          key={option.value}
                          type="button"
                          data-testid={`wallet-sim-${option.value}`}
                          onClick={() => {
                            form.setValue('walletSimulation', option.value)
                            setWalletConnected(option.value !== 'disconnect')
                            setCheckoutError(null)
                          }}
                          className={cn(
                            'cursor-pointer rounded-lg border p-3 text-left transition-colors',
                            active
                              ? 'border-primary bg-secondary'
                              : 'border-border bg-background/40 hover:border-primary/50',
                          )}
                        >
                          <p className="text-xs font-bold text-foreground">{option.label}</p>
                          <p className="mt-1 text-[11px] text-text-secondary">{option.hint}</p>
                        </button>
                      )
                    })}
                  </div>

                  {!walletConnected ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        form.setValue('walletSimulation', 'approve')
                        setWalletConnected(true)
                        setCheckoutError(null)
                        toast.success('Carteira reconectada e pronta para assinar.')
                      }}
                    >
                      <RefreshCw className="size-3.5" aria-hidden="true" />
                      Reconectar carteira
                    </Button>
                  ) : null}
                </CardContent>
              </Card>
            </div>

            {/* Right Column: Order Summary, Quote Guard & Idempotent Submit */}
            <aside aria-label="Resumo do pedido" className="space-y-5 lg:sticky lg:top-6 lg:col-span-5">
              <Card className="border-border-soft">
                <CardHeader className="pb-4">
                  <CardTitle>Seus NFTs</CardTitle>
                </CardHeader>

                <CardContent className="space-y-5">
                  {/* Items Snapshot Preview */}
                  <ul className="divide-y divide-border/70">
                    {quote.items.map((item) => (
                      <li
                        key={`${item.nftId}:${item.editionId}`}
                        className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <img
                            src={item.imageUrl}
                            alt={item.title}
                            width={48}
                            height={48}
                            className="size-12 shrink-0 rounded-[8px] border border-border object-cover"
                          />
                          <div className="min-w-0">
                            <p className="truncate text-sm font-bold text-foreground">
                              {item.title}
                            </p>
                            <p className="text-xs text-text-muted">
                              Ed. {item.editionLabel} × {item.quantity}
                            </p>
                          </div>
                        </div>
                        <span className="shrink-0 text-sm font-bold text-foreground">
                          {item.lineTotalEth} ETH
                        </span>
                      </li>
                    ))}
                  </ul>

                  <Separator />

                  {/* Quote Totals */}
                  <dl className="space-y-2.5 text-sm">
                    <div className="flex justify-between">
                      <dt className="text-text-secondary">Subtotal</dt>
                      <dd className="font-medium text-foreground">{quote.subtotalEth} ETH</dd>
                    </div>

                    <div className="flex justify-between">
                      <dt className="text-text-secondary">
                        Desconto {quote.couponCode ? `(${quote.couponCode})` : 'do lançamento'}
                      </dt>
                      <dd
                        className={
                          quote.discountEth !== '0.00'
                            ? 'font-bold text-accent-text'
                            : 'text-text-muted'
                        }
                      >
                        -{quote.discountEth} ETH
                      </dd>
                    </div>

                    <div className="flex justify-between">
                      <dt className="text-text-secondary">
                        Taxa de rede ({NETWORK_LABELS[quote.network]})
                      </dt>
                      <dd className="font-medium text-foreground">{quote.networkFeeEth} ETH</dd>
                    </div>

                    <Separator />

                    <div className="flex items-baseline justify-between pt-1">
                      <dt className="text-base font-bold text-foreground">Total</dt>
                      <dd
                        data-testid="checkout-total-eth"
                        className="text-xl font-bold text-accent-text"
                      >
                        {quote.totalEth} ETH
                      </dd>
                    </div>
                  </dl>

                  <Separator />

                  {/* Provider Selection */}
                  <fieldset className="space-y-2.5">
                    <legend className="text-sm font-bold text-foreground">Carteira e rede</legend>
                    <div className="space-y-2">
                      {WalletProviderSchema.options.map((provider) => {
                        const checked = selectedWallet?.provider === provider
                        return (
                          <button
                            key={provider}
                            type="button"
                            onClick={() => handleSelectProvider(provider)}
                            aria-pressed={checked}
                            className={cn(
                              'flex w-full cursor-pointer items-center justify-between rounded-lg border px-3.5 py-2.5 text-left text-sm transition-colors',
                              checked
                                ? 'border-primary bg-secondary text-foreground'
                                : 'border-border bg-background/40 text-text-secondary hover:border-primary/60',
                            )}
                          >
                            <span className="flex items-center gap-2.5">
                              <span
                                aria-hidden="true"
                                className={cn(
                                  'size-4 rounded-full border-2',
                                  checked
                                    ? 'border-primary bg-primary ring-2 ring-background ring-inset'
                                    : 'border-text-muted',
                                )}
                              />
                              <span className="font-medium">{WALLET_PROVIDER_LABELS[provider]}</span>
                            </span>
                            {checked && selectedWallet ? (
                              <span className="text-xs text-accent-text">
                                {shortenAddress(selectedWallet.address)}
                              </span>
                            ) : null}
                          </button>
                        )
                      })}
                    </div>

                    {providerNotice ? (
                      <p className="text-xs text-accent-text">{providerNotice}</p>
                    ) : null}
                  </fieldset>

                  {/* Live Quote Guard Alert */}
                  {isQuoteStale ? (
                    <div
                      role="alert"
                      data-testid="stale-quote-banner"
                      className="space-y-3 rounded-xl border border-primary bg-secondary p-4 text-sm"
                    >
                      <div className="flex items-start gap-2.5">
                        <AlertTriangle
                          className="mt-0.5 size-4 shrink-0 text-accent-text"
                          aria-hidden="true"
                        />
                        <div className="space-y-1">
                          <p className="font-bold text-foreground">
                            Cotação atualizada antes da confirmação
                          </p>
                          <p className="text-xs text-text-secondary">
                            {quoteInvalidatedReason ??
                              'Os valores ou disponibilidade foram atualizados no catálogo.'}
                          </p>
                          {acknowledgedQuote ? (
                            <p className="text-xs text-foreground">
                              Anterior: <span className="line-through">{acknowledgedQuote.totalEth} ETH</span>{' '}
                              → Atual: <strong className="text-accent-text">{quote.totalEth} ETH</strong>
                            </p>
                          ) : null}
                        </div>
                      </div>

                      {quote.hasStockConflict ? (
                        <Button asChild variant="destructive" size="sm" className="w-full">
                          <Link to="/cart">Voltar ao carrinho para ajustar estoque</Link>
                        </Button>
                      ) : (
                        <Button
                          type="button"
                          size="sm"
                          data-testid="accept-updated-quote"
                          onClick={handleAcceptUpdatedQuote}
                          className="w-full font-bold"
                        >
                          <CheckCircle2 className="size-4" aria-hidden="true" />
                          Aceitar nova cotação ({quote.totalEth} ETH)
                        </Button>
                      )}
                    </div>
                  ) : null}

                  {/* Stock Conflict Guard */}
                  {quote.hasStockConflict && !isQuoteStale ? (
                    <div
                      role="alert"
                      className="space-y-2 rounded-xl border border-destructive bg-destructive/15 p-3.5 text-xs"
                    >
                      <p className="font-bold text-foreground">
                        Estoque insuficiente para um ou mais itens.
                      </p>
                      <Button asChild size="sm" variant="outline">
                        <Link to="/cart">Revisar quantidades no carrinho</Link>
                      </Button>
                    </div>
                  ) : null}

                  {/* Timeout Recovery Banner (Idempotency-Key Preserved) */}
                  {timeoutRecovery ? (
                    <div
                      role="alert"
                      data-testid="timeout-recovery-banner"
                      className="space-y-3 rounded-xl border border-primary bg-secondary p-4 text-xs"
                    >
                      <div className="flex items-start gap-2">
                        <AlertCircle
                          className="mt-0.5 size-4 shrink-0 text-accent-text"
                          aria-hidden="true"
                        />
                        <div className="space-y-1">
                          <p className="font-bold text-foreground">
                            Timeout de rede após envio — Idempotência protegida
                          </p>
                          <p className="text-text-secondary">{timeoutRecovery.message}</p>
                          <p className="text-[11px] text-text-muted">
                            Chave: <code>{timeoutRecovery.idempotencyKey}</code>
                          </p>
                        </div>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        data-testid="retry-idempotent-order"
                        disabled={createOrderMutation.isPending}
                        onClick={() => {
                          void form.handleSubmit((values) =>
                            submitOrder(values, timeoutRecovery.idempotencyKey),
                          )()
                        }}
                        className="w-full font-bold"
                      >
                        <RefreshCw className="size-3.5" aria-hidden="true" />
                        Reenviar com segurança
                      </Button>
                    </div>
                  ) : null}

                  {/* Wallet Rejection / Disconnection / Generic Error */}
                  {checkoutError ? (
                    <div
                      role="alert"
                      data-testid="checkout-error-alert"
                      className="space-y-2.5 rounded-xl border border-destructive bg-destructive/15 p-4 text-xs"
                    >
                      <div className="flex items-start gap-2">
                        <AlertCircle
                          className="mt-0.5 size-4 shrink-0 text-destructive"
                          aria-hidden="true"
                        />
                        <span>{checkoutError.message}</span>
                      </div>
                      {checkoutError.code === 'WALLET_DISCONNECTED' ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            form.setValue('walletSimulation', 'approve')
                            setWalletConnected(true)
                            setCheckoutError(null)
                          }}
                        >
                          Reconectar carteira
                        </Button>
                      ) : null}
                    </div>
                  ) : null}

                  <Button
                    type="submit"
                    data-testid="checkout-submit-button"
                    disabled={
                      createOrderMutation.isPending ||
                      isQuoteStale ||
                      quote.hasStockConflict ||
                      Boolean(timeoutRecovery)
                    }
                    className="h-11 w-full font-bold"
                  >
                    <Lock className="size-4" aria-hidden="true" />
                    {createOrderMutation.isPending
                      ? 'Confirmando assinatura...'
                      : `Confirmar compra (${quote.totalEth} ETH)`}
                  </Button>

                  <p className="text-center text-[11px] text-text-muted">
                    Envio protegido por <code>Idempotency-Key</code> e revalidação de cotação no
                    servidor.
                  </p>
                </CardContent>
              </Card>
            </aside>
          </form>
        )}
      </div>
    </section>
  )
}
