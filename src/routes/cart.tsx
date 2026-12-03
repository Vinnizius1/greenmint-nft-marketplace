import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router'
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Minus,
  Plus,
  RefreshCw,
  ShoppingBag,
  Tag,
  Trash2,
  X,
} from 'lucide-react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Separator } from '@/components/ui/separator'
import { useCurrentUser } from '@/features/auth/session-store'
import { cartPreferencesStore, useCartPreferences } from '@/features/cart/cart-preferences-store'
import { CartSkeleton } from '@/features/cart/cart-skeleton'
import {
  useApplyCouponMutation,
  useCartQuery,
  useCartQuoteQuery,
  useRemoveCartItemMutation,
  useUpsertCartItemMutation,
} from '@/features/cart/use-cart'
import { NftCard } from '@/features/catalog/nft-card'
import { useCatalogQuery } from '@/features/catalog/use-catalog'
import { useFavoritesQuery } from '@/features/favorites/use-favorites'
import { realtimeSocket } from '@/shared/api/socket-client'
import { NETWORK_LABELS, parseApiError, type QuoteLineItem } from '@/shared/contracts'

export const Route = createFileRoute('/cart')({
  component: CartPage,
})

interface LiveCartAlert {
  kind: 'info' | 'warning'
  message: string
}

function CartPage() {
  const navigate = useNavigate()
  const user = useCurrentUser()
  const prefs = useCartPreferences()

  const cartQuery = useCartQuery()
  const items = useMemo(() => cartQuery.data?.items ?? [], [cartQuery.data?.items])
  const hasItems = items.length > 0

  const quoteQuery = useCartQuoteQuery({
    network: prefs.network,
    couponCode: prefs.couponCode,
    enabled: hasItems,
  })

  const upsertMutation = useUpsertCartItemMutation()
  const removeMutation = useRemoveCartItemMutation()
  const applyCouponMutation = useApplyCouponMutation()

  const favoritesQuery = useFavoritesQuery()
  const recommendationsQuery = useCatalogQuery({
    q: '',
    categories: [],
    networks: [],
    tab: 'all',
    sort: 'popular',
    page: 1,
  })

  const [couponInput, setCouponInput] = useState(prefs.couponCode ?? '')
  const [couponError, setCouponError] = useState<string | null>(null)
  const [liveAlert, setLiveAlert] = useState<LiveCartAlert | null>(null)

  const itemsRef = useRef(items)
  itemsRef.current = items

  useEffect(() => {
    setCouponInput(prefs.couponCode ?? '')
  }, [prefs.couponCode])

  // Clear stale stored coupon automatically if quote reports invalid/expired on load
  useEffect(() => {
    if (!quoteQuery.isError || !prefs.couponCode) return
    const parsed = parseApiError(quoteQuery.error)
    if (parsed.code === 'COUPON_INVALID' || parsed.code === 'COUPON_EXPIRED') {
      cartPreferencesStore.setCouponCode(null)
      setCouponError(parsed.message)
    }
  }, [quoteQuery.isError, quoteQuery.error, prefs.couponCode])

  // Subscribe to real-time nft.updated events for items currently in the cart
  useEffect(() => {
    return realtimeSocket.onNftUpdated((event) => {
      const matchedItems = itemsRef.current.filter((item) => item.nftId === event.payload.nftId)
      if (matchedItems.length === 0) return

      const affectedEditions = matchedItems
        .map((cartItem) => {
          const updatedEd = event.payload.editions.find((e) => e.id === cartItem.editionId)
          if (!updatedEd) return null
          return { cartItem, updatedEd }
        })
        .filter((entry): entry is NonNullable<typeof entry> => entry !== null)

      const hasStockIssue = affectedEditions.some(
        ({ cartItem, updatedEd }) => updatedEd.availableSupply < cartItem.quantity,
      )

      const summaryParts = affectedEditions.map(({ cartItem, updatedEd }) => {
        if (updatedEd.availableSupply === 0) {
          return `edição ${updatedEd.label} esgotada`
        }
        if (updatedEd.availableSupply < cartItem.quantity) {
          return `edição ${updatedEd.label} agora tem ${updatedEd.availableSupply} disponível(is) e preço ${updatedEd.priceEth} ETH`
        }
        return `edição ${updatedEd.label} atualizada para ${updatedEd.priceEth} ETH (${updatedEd.availableSupply} disponíveis)`
      })

      setLiveAlert({
        kind: hasStockIssue ? 'warning' : 'info',
        message:
          summaryParts.length > 0
            ? `Atualização em tempo real no carrinho: ${summaryParts.join('; ')}.`
            : `Atualização em tempo real: item do seu carrinho teve preço atualizado para ${event.payload.primaryPriceEth} ETH.`,
      })
    })
  }, [])

  const recommendedNfts = useMemo(() => {
    const cartNftIds = new Set(items.map((item) => item.nftId))
    return (recommendationsQuery.data?.items ?? [])
      .filter((nft) => !cartNftIds.has(nft.id))
      .slice(0, 5)
  }, [recommendationsQuery.data?.items, items])

  const favoriteIds = favoritesQuery.data?.favoriteIds ?? []
  const quote = quoteQuery.data
  const quoteItems = quote?.items ?? []

  const handleApplyCoupon = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const normalized = couponInput.trim().toUpperCase()
    if (!normalized) {
      setCouponError('Informe um código promocional (ex.: KURIO10 ou GENESIS20).')
      return
    }
    setCouponError(null)
    try {
      const updatedQuote = await applyCouponMutation.mutateAsync({
        couponCode: normalized,
        network: prefs.network,
      })
      toast.success(`Cupom ${updatedQuote.couponCode ?? normalized} aplicado com sucesso.`)
    } catch (error) {
      const parsed = parseApiError(error)
      setCouponError(parsed.message)
    }
  }

  const handleRemoveCoupon = () => {
    setCouponError(null)
    setCouponInput('')
    cartPreferencesStore.setCouponCode(null)
    toast.success('Cupom removido do resumo.')
  }

  const handleUpdateQuantity = (item: QuoteLineItem, nextQty: number) => {
    if (nextQty < 1 || nextQty > item.availableSupply) return
    upsertMutation.mutate(
      {
        nftId: item.nftId,
        editionId: item.editionId,
        quantity: nextQty,
        mode: 'set',
      },
      {
        onError: (error) => {
          toast.error(parseApiError(error).message)
        },
      },
    )
  }

  const handleRemoveItem = (nftId: string, editionId: string, title: string) => {
    removeMutation.mutate(
      { nftId, editionId },
      {
        onSuccess: () => {
          toast.success(`${title} removido do carrinho.`)
        },
        onError: (error) => {
          toast.error(parseApiError(error).message)
        },
      },
    )
  }

  const handleProceedToCheckout = () => {
    if (!quote || quote.hasStockConflict || quote.items.length === 0) return
    if (user) {
      void navigate({ to: '/checkout' })
      return
    }
    void navigate({
      to: '/login',
      search: {
        redirect: '/checkout',
        reason: undefined,
      },
    })
  }

  const isLoading = cartQuery.isPending || (hasItems && quoteQuery.isPending)
  const isMutationBusy = upsertMutation.isPending || removeMutation.isPending

  return (
    <section className="mx-auto max-w-[1440px] px-4 py-8 sm:px-6 lg:px-[120px] lg:py-12">
      <div className="mx-auto max-w-[1200px] space-y-10">
        {/* Header & Breadcrumb */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-primary/30 pb-5">
          <div>
            <nav aria-label="Breadcrumb" className="text-xs font-bold tracking-[0.14em] text-accent-text uppercase">
              <ol className="flex flex-wrap items-center gap-2">
                <li>
                  <Link to="/" className="hover:underline">
                    Início
                  </Link>
                </li>
                <li aria-hidden="true">/</li>
                <li>
                  <Link to="/" hash="catalogo" className="hover:underline">
                    Mercado
                  </Link>
                </li>
                <li aria-hidden="true">/</li>
                <li aria-current="page">Carrinho</li>
              </ol>
            </nav>
            <h1 className="mt-1.5 text-2xl font-bold text-foreground sm:text-[28px]">
              Carrinho de NFTs
            </h1>
          </div>

          <Button asChild variant="outline">
            <Link to="/">
              <ArrowLeft className="size-4" aria-hidden="true" />
              Continuar explorando
            </Link>
          </Button>
        </div>

        {/* Accessible Real-Time nft.updated Alert */}
        {liveAlert ? (
          <div
            role={liveAlert.kind === 'warning' ? 'alert' : 'status'}
            aria-live={liveAlert.kind === 'warning' ? 'assertive' : 'polite'}
            data-testid="cart-live-update-banner"
            className={
              liveAlert.kind === 'warning'
                ? 'flex items-start justify-between gap-3 rounded-xl border border-destructive bg-destructive/15 px-4 py-3 text-sm text-foreground'
                : 'flex items-start justify-between gap-3 rounded-xl border border-primary/60 bg-secondary px-4 py-3 text-sm text-foreground'
            }
          >
            <div className="flex items-start gap-2.5">
              {liveAlert.kind === 'warning' ? (
                <AlertTriangle className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden="true" />
              ) : (
                <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-accent-text" aria-hidden="true" />
              )}
              <span>{liveAlert.message}</span>
            </div>
            <button
              type="button"
              onClick={() => setLiveAlert(null)}
              aria-label="Fechar aviso de atualização ao vivo"
              className="shrink-0 cursor-pointer rounded p-1 text-text-muted hover:text-foreground"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          </div>
        ) : null}

        {/* Main Content */}
        {isLoading ? (
          <CartSkeleton />
        ) : cartQuery.isError || (hasItems && quoteQuery.isError) ? (
          <Card>
            <CardContent className="flex flex-col items-start gap-4 py-10">
              <div className="flex items-center gap-2 text-destructive">
                <AlertCircle className="size-5" aria-hidden="true" />
                <p className="font-bold">Não foi possível carregar seu carrinho e cotação.</p>
              </div>
              <p className="text-sm text-text-secondary">
                {parseApiError(cartQuery.error ?? quoteQuery.error).message}
              </p>
              <Button
                type="button"
                onClick={() => {
                  void cartQuery.refetch()
                  if (hasItems) void quoteQuery.refetch()
                }}
              >
                <RefreshCw className="size-4" aria-hidden="true" />
                Tentar novamente
              </Button>
            </CardContent>
          </Card>
        ) : !hasItems || !quote ? (
          <Card>
            <CardContent className="flex flex-col items-center justify-center gap-3 py-14 text-center">
              <ShoppingBag className="size-11 text-text-muted" aria-hidden="true" />
              <h2 className="text-lg font-bold text-foreground">Seu carrinho está vazio</h2>
              <p className="max-w-md text-sm text-text-secondary">
                Explore as coleções verificadas da Kurio para adicionar edições digitais ao seu
                carrinho.
              </p>
              <Button asChild className="mt-2 font-bold">
                <Link to="/">Explorar catálogo</Link>
              </Button>
            </CardContent>
          </Card>
        ) : (
          <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
            {/* Left Column: Items Table (Desktop) & Cards (Mobile) */}
            <div className="space-y-4 lg:col-span-8">
              {/* Desktop Table */}
              <div className="hidden overflow-x-auto rounded-xl border border-border bg-card md:block">
                <table className="w-full border-collapse text-left">
                  <thead>
                    <tr className="border-b border-border text-[13px] font-medium text-text-secondary">
                      <th scope="col" className="px-5 py-4">
                        NFTs
                      </th>
                      <th scope="col" className="px-4 py-4">
                        Preço
                      </th>
                      <th scope="col" className="px-4 py-4">
                        Edições
                      </th>
                      <th scope="col" className="px-4 py-4">
                        Total
                      </th>
                      <th scope="col" className="px-5 py-4 text-right">
                        Remover
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/70">
                    {quoteItems.map((item) => (
                      <tr
                        key={`${item.nftId}:${item.editionId}`}
                        data-testid={`cart-row-${item.nftId}`}
                        className="align-middle"
                      >
                        <td className="px-5 py-4">
                          <div className="flex items-center gap-4">
                            <Link
                              to="/nfts/$nftId"
                              params={{ nftId: item.slug }}
                              className="shrink-0 overflow-hidden rounded-[12px] border border-border bg-secondary"
                            >
                              <img
                                src={item.imageUrl}
                                alt={item.title}
                                width={72}
                                height={72}
                                className="size-[72px] object-cover"
                              />
                            </Link>
                            <div className="min-w-0 space-y-1">
                              <Link
                                to="/nfts/$nftId"
                                params={{ nftId: item.slug }}
                                className="block truncate text-[15px] font-bold text-foreground hover:text-accent-text"
                              >
                                {item.title}
                              </Link>
                              <div className="flex flex-wrap items-center gap-2 text-xs text-text-muted">
                                <span>{item.tokenId}</span>
                                <Badge variant="secondary" className="text-[10px]">
                                  Ed. {item.editionLabel}
                                </Badge>
                              </div>
                              {item.insufficientStock ? (
                                <div className="flex flex-wrap items-center gap-2 pt-1">
                                  <Badge variant="destructive" className="gap-1 text-[10px]">
                                    <AlertTriangle className="size-3" aria-hidden="true" />
                                    {item.availableSupply === 0
                                      ? 'Edição esgotada'
                                      : `Apenas ${item.availableSupply} disponível`}
                                  </Badge>
                                  {item.availableSupply > 0 ? (
                                    <Button
                                      type="button"
                                      variant="outline"
                                      size="sm"
                                      className="h-6 px-2 text-[11px]"
                                      disabled={isMutationBusy}
                                      onClick={() => handleUpdateQuantity(item, item.availableSupply)}
                                    >
                                      Ajustar para {item.availableSupply}
                                    </Button>
                                  ) : null}
                                </div>
                              ) : null}
                            </div>
                          </div>
                        </td>

                        <td className="px-4 py-4 whitespace-nowrap">
                          <div className="space-y-1">
                            <p className="text-[15px] font-bold text-accent-text">
                              {item.unitPriceEth} ETH
                            </p>
                            {item.priceChanged ? (
                              <div className="space-y-1">
                                <p className="text-xs text-text-muted line-through">
                                  {item.addedUnitPriceEth} ETH
                                </p>
                                <Badge variant="outline" className="gap-1 border-primary/60 text-[10px] text-accent-text">
                                  <RefreshCw className="size-2.5" aria-hidden="true" />
                                  Preço atualizado
                                </Badge>
                              </div>
                            ) : null}
                          </div>
                        </td>

                        <td className="px-4 py-4">
                          <div className="space-y-1">
                            <div className="inline-flex items-center rounded-[6px] border border-border bg-secondary">
                              <button
                                type="button"
                                aria-label={`Diminuir quantidade de ${item.title}`}
                                disabled={item.quantity <= 1 || isMutationBusy}
                                onClick={() => handleUpdateQuantity(item, item.quantity - 1)}
                                className="flex size-8 cursor-pointer items-center justify-center text-foreground transition-colors hover:bg-primary hover:text-primary-foreground disabled:cursor-not-allowed disabled:opacity-40"
                              >
                                <Minus className="size-3.5" aria-hidden="true" />
                              </button>
                              <span
                                data-testid={`cart-qty-${item.nftId}`}
                                className="min-w-[32px] text-center text-sm font-bold text-foreground"
                              >
                                {item.quantity}
                              </span>
                              <button
                                type="button"
                                aria-label={`Aumentar quantidade de ${item.title}`}
                                disabled={item.quantity >= item.availableSupply || isMutationBusy}
                                onClick={() => handleUpdateQuantity(item, item.quantity + 1)}
                                className="flex size-8 cursor-pointer items-center justify-center text-foreground transition-colors hover:bg-primary hover:text-primary-foreground disabled:cursor-not-allowed disabled:opacity-40"
                              >
                                <Plus className="size-3.5" aria-hidden="true" />
                              </button>
                            </div>
                            <p className="text-[11px] text-text-muted">
                              {item.availableSupply} disponíveis
                            </p>
                          </div>
                        </td>

                        <td className="px-4 py-4 whitespace-nowrap text-[15px] font-bold text-foreground">
                          {item.lineTotalEth} ETH
                        </td>

                        <td className="px-5 py-4 text-right">
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            aria-label={`Remover ${item.title} (${item.editionLabel}) do carrinho`}
                            disabled={isMutationBusy}
                            onClick={() => handleRemoveItem(item.nftId, item.editionId, item.title)}
                            className="text-text-muted hover:bg-destructive/15 hover:text-destructive"
                          >
                            <Trash2 className="size-4" aria-hidden="true" />
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Mobile Stacked Cards (< md) */}
              <div className="space-y-4 md:hidden">
                {quoteItems.map((item) => (
                  <Card
                    key={`${item.nftId}:${item.editionId}`}
                    data-testid={`cart-card-mobile-${item.nftId}`}
                  >
                    <CardContent className="space-y-4 p-4">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <Link
                            to="/nfts/$nftId"
                            params={{ nftId: item.slug }}
                            className="shrink-0 overflow-hidden rounded-[10px] border border-border bg-secondary"
                          >
                            <img
                              src={item.imageUrl}
                              alt={item.title}
                              width={64}
                              height={64}
                              className="size-16 object-cover"
                            />
                          </Link>
                          <div className="min-w-0 space-y-1">
                            <Link
                              to="/nfts/$nftId"
                              params={{ nftId: item.slug }}
                              className="block truncate text-sm font-bold text-foreground hover:text-accent-text"
                            >
                              {item.title}
                            </Link>
                            <p className="text-xs text-text-muted">
                              {item.tokenId} · Ed. {item.editionLabel}
                            </p>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-sm font-bold text-accent-text">
                                {item.unitPriceEth} ETH
                              </span>
                              {item.priceChanged ? (
                                <span className="text-xs text-text-muted line-through">
                                  {item.addedUnitPriceEth} ETH
                                </span>
                              ) : null}
                            </div>
                          </div>
                        </div>

                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={`Remover ${item.title} do carrinho`}
                          disabled={isMutationBusy}
                          onClick={() => handleRemoveItem(item.nftId, item.editionId, item.title)}
                          className="shrink-0 text-text-muted hover:text-destructive"
                        >
                          <Trash2 className="size-4" aria-hidden="true" />
                        </Button>
                      </div>

                      {item.priceChanged ? (
                        <Badge variant="outline" className="gap-1 border-primary/60 text-[10px] text-accent-text">
                          <RefreshCw className="size-2.5" aria-hidden="true" />
                          Preço atualizado ao vivo
                        </Badge>
                      ) : null}

                      {item.insufficientStock ? (
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-destructive/60 bg-destructive/15 px-3 py-2 text-xs">
                          <span className="flex items-center gap-1.5 font-medium text-foreground">
                            <AlertTriangle className="size-3.5 text-destructive" aria-hidden="true" />
                            {item.availableSupply === 0
                              ? 'Edição esgotada'
                              : `Apenas ${item.availableSupply} disponível`}
                          </span>
                          {item.availableSupply > 0 ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="h-7 px-2.5 text-xs"
                              disabled={isMutationBusy}
                              onClick={() => handleUpdateQuantity(item, item.availableSupply)}
                            >
                              Ajustar para {item.availableSupply}
                            </Button>
                          ) : null}
                        </div>
                      ) : null}

                      <div className="flex items-center justify-between border-t border-border pt-3">
                        <div className="inline-flex items-center rounded-[6px] border border-border bg-secondary">
                          <button
                            type="button"
                            aria-label={`Diminuir quantidade de ${item.title}`}
                            disabled={item.quantity <= 1 || isMutationBusy}
                            onClick={() => handleUpdateQuantity(item, item.quantity - 1)}
                            className="flex size-8 cursor-pointer items-center justify-center text-foreground disabled:opacity-40"
                          >
                            <Minus className="size-3.5" aria-hidden="true" />
                          </button>
                          <span className="min-w-[30px] text-center text-sm font-bold">
                            {item.quantity}
                          </span>
                          <button
                            type="button"
                            aria-label={`Aumentar quantidade de ${item.title}`}
                            disabled={item.quantity >= item.availableSupply || isMutationBusy}
                            onClick={() => handleUpdateQuantity(item, item.quantity + 1)}
                            className="flex size-8 cursor-pointer items-center justify-center text-foreground disabled:opacity-40"
                          >
                            <Plus className="size-3.5" aria-hidden="true" />
                          </button>
                        </div>

                        <div className="text-right">
                          <p className="text-[11px] text-text-muted">Total do item</p>
                          <p className="text-sm font-bold text-foreground">{item.lineTotalEth} ETH</p>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            </div>

            {/* Right Column: Wallet Summary & Coupon */}
            <aside aria-label="Resumo da carteira" className="lg:sticky lg:top-6 lg:col-span-4">
              <Card className="border-border-soft">
                <CardHeader className="pb-4">
                  <CardTitle className="text-lg">Resumo da carteira</CardTitle>
                </CardHeader>

                <CardContent className="space-y-5">
                  {/* Coupon Form */}
                  <form onSubmit={(e) => void handleApplyCoupon(e)} className="space-y-2.5">
                    <Label htmlFor="cart-coupon-input" className="text-xs font-medium text-text-secondary">
                      Código promocional
                    </Label>
                    <div className="flex gap-2">
                      <Input
                        id="cart-coupon-input"
                        value={couponInput}
                        onChange={(e) => {
                          setCouponInput(e.target.value)
                          if (couponError) setCouponError(null)
                        }}
                        placeholder="Digite o código promocional..."
                        aria-invalid={Boolean(couponError)}
                        aria-describedby={couponError ? 'cart-coupon-error' : 'cart-coupon-hint'}
                        className="h-10 uppercase"
                      />
                      <Button
                        type="submit"
                        variant="secondary"
                        disabled={applyCouponMutation.isPending}
                        className="h-10 shrink-0 font-bold"
                      >
                        {applyCouponMutation.isPending ? '...' : 'Aplicar'}
                      </Button>
                    </div>

                    <p id="cart-coupon-hint" className="text-[11px] text-text-muted">
                      Cupons demo: <code className="text-accent-text">KURIO10</code> (10%) ·{' '}
                      <code className="text-accent-text">GENESIS20</code> (20%) ·{' '}
                      <code>EXPIRED50</code>
                    </p>

                    {couponError ? (
                      <p
                        id="cart-coupon-error"
                        role="alert"
                        data-testid="cart-coupon-error"
                        className="flex items-start gap-1.5 text-xs text-destructive"
                      >
                        <AlertCircle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                        <span>{couponError}</span>
                      </p>
                    ) : null}

                    {quote.couponCode ? (
                      <div
                        data-testid="active-coupon-chip"
                        className="flex items-center justify-between gap-2 rounded-[6px] border border-primary/50 bg-secondary px-3 py-2 text-xs"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <Tag className="size-3.5 shrink-0 text-accent-text" aria-hidden="true" />
                          <div className="min-w-0">
                            <p className="font-bold text-accent-text">{quote.couponCode}</p>
                            {quote.couponDescription ? (
                              <p className="truncate text-[11px] text-text-secondary">
                                {quote.couponDescription}
                              </p>
                            ) : null}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={handleRemoveCoupon}
                          aria-label={`Remover cupom ${quote.couponCode}`}
                          className="shrink-0 cursor-pointer rounded p-1 text-text-muted hover:text-foreground"
                        >
                          <X className="size-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    ) : null}
                  </form>

                  <Separator />

                  {/* BigInt Quote Breakdown */}
                  <dl className="space-y-3 text-sm">
                    <div className="flex items-center justify-between">
                      <dt className="text-text-secondary">Subtotal</dt>
                      <dd data-testid="cart-subtotal-eth" className="font-medium text-foreground">
                        {quote.subtotalEth} ETH
                      </dd>
                    </div>

                    <div className="flex items-center justify-between">
                      <dt className="text-text-secondary">Desconto do lançamento</dt>
                      <dd
                        data-testid="cart-discount-eth"
                        className={
                          quote.discountEth !== '0.00'
                            ? 'font-bold text-accent-text'
                            : 'text-text-muted'
                        }
                      >
                        -{quote.discountEth} ETH
                      </dd>
                    </div>

                    <div className="flex items-center justify-between">
                      <dt className="text-text-secondary">
                        Taxa de rede ({NETWORK_LABELS[quote.network]} · estimada)
                      </dt>
                      <dd data-testid="cart-fee-eth" className="font-medium text-foreground">
                        {quote.networkFeeEth} ETH
                      </dd>
                    </div>

                    <Separator />

                    <div className="flex items-baseline justify-between pt-1">
                      <dt className="text-base font-bold text-foreground">Total</dt>
                      <dd
                        data-testid="cart-total-eth"
                        className="text-xl font-bold text-accent-text"
                      >
                        {quote.totalEth} ETH
                      </dd>
                    </div>
                  </dl>

                  {quote.hasStockConflict ? (
                    <div
                      role="alert"
                      className="flex items-start gap-2 rounded-lg border border-destructive bg-destructive/15 p-3 text-xs text-foreground"
                    >
                      <AlertTriangle className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden="true" />
                      <span>
                        Ajuste ou remova os itens sem estoque suficiente antes de seguir para o
                        pagamento.
                      </span>
                    </div>
                  ) : null}

                  <div className="space-y-2.5 pt-1">
                    <Button
                      type="button"
                      data-testid="cart-checkout-cta"
                      disabled={quote.hasStockConflict || isMutationBusy}
                      onClick={handleProceedToCheckout}
                      className="h-11 w-full font-bold"
                    >
                      <span>Conectar e finalizar</span>
                      <ArrowRight className="size-4" aria-hidden="true" />
                    </Button>

                    <Button asChild variant="outline" className="h-10 w-full">
                      <Link to="/">Continuar explorando</Link>
                    </Button>
                  </div>

                  <p className="text-[11px] leading-relaxed text-text-muted">
                    {user
                      ? `Sessão ativa como ${user.displayName}. A cotação será revalidada antes da assinatura.`
                      : 'Visitante: seus itens e cupom serão preservados e mesclados ao entrar na conta.'}
                  </p>
                </CardContent>
              </Card>
            </aside>
          </div>
        )}

        {/* Recommendations */}
        {recommendedNfts.length > 0 ? (
          <section aria-labelledby="cart-recommendations-heading" className="space-y-6 pt-4">
            <h2 id="cart-recommendations-heading" className="text-[22px] font-bold text-foreground">
              Colecionadores também viram
            </h2>
            <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-5">
              {recommendedNfts.map((nft) => (
                <NftCard
                  key={nft.id}
                  nft={nft}
                  isFavorite={favoriteIds.includes(nft.id)}
                />
              ))}
            </div>
          </section>
        ) : null}
      </div>
    </section>
  )
}
