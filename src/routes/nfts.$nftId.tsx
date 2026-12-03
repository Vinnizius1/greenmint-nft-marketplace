import { useEffect, useState } from 'react'
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router'
import {
  AlertCircle,
  Heart,
  Minus,
  Plus,
  RefreshCw,
  Share2,
  ShoppingBag,
  Star,
  ZoomIn,
} from 'lucide-react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Separator } from '@/components/ui/separator'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useUpsertCartItemMutation } from '@/features/cart/use-cart'
import { NftCard } from '@/features/catalog/nft-card'
import { useFavoritesQuery, useToggleFavoriteMutation } from '@/features/favorites/use-favorites'
import { useNftDetailQuery } from '@/features/nft-detail/use-nft-detail'
import { realtimeSocket } from '@/shared/api/socket-client'
import {
  NETWORK_LABELS,
  NFT_CATEGORY_LABELS,
  parseApiError,
  type NftEdition,
} from '@/shared/contracts'
import { multiplyEthByQuantity } from '@/shared/lib/eth-math'
import { cn } from '@/shared/lib/utils'

export const Route = createFileRoute('/nfts/$nftId')({
  component: NftDetailPage,
})

function pickDefaultEdition(editions: NftEdition[]): NftEdition | undefined {
  return (
    editions.find((e) => e.label === '1/50' && e.availableSupply > 0) ??
    editions.find((e) => e.availableSupply > 0) ??
    editions[0]
  )
}

function NftDetailPage() {
  const { nftId } = Route.useParams()
  const navigate = useNavigate()

  const detailQuery = useNftDetailQuery(nftId)
  const favoritesQuery = useFavoritesQuery()
  const toggleFavoriteMutation = useToggleFavoriteMutation()
  const upsertCartMutation = useUpsertCartItemMutation()

  const nft = detailQuery.data?.nft
  const related = detailQuery.data?.related ?? []

  const [selectedImage, setSelectedImage] = useState<string>('')
  const [selectedEditionId, setSelectedEditionId] = useState<string>('')
  const [quantity, setQuantity] = useState<number>(1)
  const [zoomOpen, setZoomOpen] = useState<boolean>(false)
  const [liveUpdateNotice, setLiveUpdateNotice] = useState<string | null>(null)

  useEffect(() => {
    if (!nft) return
    setSelectedImage(nft.imageUrl)
    const defaultEdition = pickDefaultEdition(nft.editions)
    setSelectedEditionId(defaultEdition?.id ?? '')
    setQuantity(1)
    setLiveUpdateNotice(null)
  }, [nft?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  const selectedEdition =
    nft?.editions.find((e) => e.id === selectedEditionId) ??
    (nft ? pickDefaultEdition(nft.editions) : undefined)

  // Listen for real-time nft.updated events to clamp quantity & inform user accessibly
  useEffect(() => {
    if (!nft) return
    return realtimeSocket.onNftUpdated((event) => {
      if (event.payload.nftId !== nft.id) return
      const matchingEdition = event.payload.editions.find((e) => e.id === selectedEdition?.id)
      if (!matchingEdition) {
        setLiveUpdateNotice(
          `Mercado atualizado ao vivo: novo preço base ${event.payload.primaryPriceEth} ETH.`,
        )
        return
      }
      if (matchingEdition.availableSupply === 0) {
        setQuantity(1)
        setLiveUpdateNotice(
          `A edição ${matchingEdition.label} acabou de esgotar em tempo real.`,
        )
      } else {
        setQuantity((prev) => Math.max(1, Math.min(prev, matchingEdition.availableSupply)))
        setLiveUpdateNotice(
          `Atualização em tempo real: edição ${matchingEdition.label} agora custa ${matchingEdition.priceEth} ETH (${matchingEdition.availableSupply} disponíveis).`,
        )
      }
    })
  }, [nft, selectedEdition?.id])

  if (detailQuery.isPending) {
    return (
      <section className="mx-auto max-w-[1440px] px-4 py-8 sm:px-6 lg:px-[120px] lg:py-12">
        <div className="mx-auto max-w-[1200px] space-y-14">
          <Skeleton className="h-5 w-64" />
          <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
            <Skeleton className="h-[444px] rounded-xl lg:col-span-6" />
            <div className="space-y-4 lg:col-span-6">
              <Skeleton className="h-9 w-3/4" />
              <Skeleton className="h-7 w-40" />
              <Skeleton className="h-24 w-full" />
              <Skeleton className="h-20 w-full" />
              <Skeleton className="h-16 w-full" />
              <Skeleton className="h-11 w-full" />
              <Skeleton className="h-32 w-full" />
            </div>
          </div>
          <Skeleton className="h-[240px] w-full rounded-xl" />
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-5">
            {Array.from({ length: 5 }).map((_, idx) => (
              <Skeleton key={idx} className="h-[340px] rounded-xl" />
            ))}
          </div>
        </div>
      </section>
    )
  }

  if (detailQuery.isError) {
    const parsedError = parseApiError(detailQuery.error)
    const isNotFound = parsedError.status === 404

    return (
      <section className="mx-auto flex min-h-[55vh] max-w-xl flex-col items-center justify-center px-4 py-16 text-center">
        <AlertCircle
          className={cn('size-12', isNotFound ? 'text-accent-text' : 'text-destructive')}
          aria-hidden="true"
        />
        <h1 className="mt-4 text-2xl font-bold text-foreground">
          {isNotFound ? 'NFT não encontrado' : 'Erro ao carregar detalhes do NFT'}
        </h1>
        <p className="mt-2 text-sm text-text-secondary">
          {isNotFound
            ? `O item "${nftId}" não existe ou foi removido do catálogo.`
            : parsedError.message}
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          {!isNotFound ? (
            <Button type="button" onClick={() => void detailQuery.refetch()}>
              <RefreshCw className="size-4" aria-hidden="true" />
              Tentar novamente
            </Button>
          ) : null}
          <Button asChild variant={isNotFound ? 'default' : 'outline'}>
            <Link to="/">Voltar ao catálogo</Link>
          </Button>
        </div>
      </section>
    )
  }

  if (!nft || !selectedEdition) {
    return null
  }

  const favoriteIds = favoritesQuery.data?.favoriteIds ?? []
  const isFavorite = favoriteIds.includes(nft.id)
  const isSoldOut = selectedEdition.availableSupply <= 0
  const maxQty = Math.max(1, selectedEdition.availableSupply)
  const effectiveQty = isSoldOut ? 0 : Math.min(quantity, maxQty)
  const totalPreviewEth = isSoldOut
    ? '0.00'
    : multiplyEthByQuantity(selectedEdition.priceEth, effectiveQty)

  const handleSelectEdition = (edition: NftEdition) => {
    setSelectedEditionId(edition.id)
    setQuantity((prev) =>
      edition.availableSupply > 0 ? Math.max(1, Math.min(prev, edition.availableSupply)) : 1,
    )
  }

  const handleAddToCart = async (redirectToCart: boolean) => {
    if (isSoldOut) return
    try {
      await upsertCartMutation.mutateAsync({
        nftId: nft.id,
        editionId: selectedEdition.id,
        quantity: effectiveQty,
        mode: 'increment',
      })
      if (redirectToCart) {
        void navigate({ to: '/cart' })
      } else {
        toast.success(`${nft.title} (${selectedEdition.label}) adicionado ao carrinho.`)
      }
    } catch (error) {
      toast.error(parseApiError(error).message)
    }
  }

  const handleShare = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href)
      toast.success('Link do NFT copiado para compartilhar.')
    } catch {
      toast.error('Não foi possível copiar o link.')
    }
  }

  const activeImage = selectedImage || nft.imageUrl

  return (
    <section className="mx-auto max-w-[1440px] px-4 py-8 sm:px-6 lg:px-[120px] lg:py-12">
      <div className="mx-auto max-w-[1200px] space-y-14">
        {/* Breadcrumb */}
        <nav aria-label="Breadcrumb" className="text-[14px] text-text-secondary">
          <ol className="flex flex-wrap items-center gap-2">
            <li>
              <Link to="/" className="hover:text-accent-text">
                Início
              </Link>
            </li>
            <li aria-hidden="true">/</li>
            <li>
              <Link to="/" hash="catalogo" className="hover:text-accent-text">
                Mercado
              </Link>
            </li>
            <li aria-hidden="true">/</li>
            <li aria-current="page" className="font-medium text-accent-text">
              {nft.title}
            </li>
          </ol>
        </nav>

        {/* Live socket status banner */}
        {liveUpdateNotice ? (
          <div
            role="status"
            aria-live="polite"
            className="rounded-lg border border-primary/60 bg-secondary px-4 py-3 text-sm text-foreground"
          >
            {liveUpdateNotice}
          </div>
        ) : null}

        {/* Main 2-column Showcase */}
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
          {/* Left Gallery */}
          <div className="flex flex-col-reverse gap-4 sm:flex-row lg:col-span-6">
            <div
              aria-label="Miniaturas da galeria"
              className="flex flex-row gap-3 sm:flex-col"
            >
              {nft.gallery.map((imgUrl, idx) => {
                const active = activeImage === imgUrl
                return (
                  <button
                    key={`${imgUrl}-${idx}`}
                    type="button"
                    aria-label={`Visualizar imagem ${idx + 1} de ${nft.title}`}
                    aria-pressed={active}
                    onClick={() => setSelectedImage(imgUrl)}
                    className={cn(
                      'size-[76px] cursor-pointer overflow-hidden rounded-[12px] border bg-card p-1.5 transition-colors sm:size-[100px]',
                      active ? 'border-primary' : 'border-border hover:border-primary/60',
                    )}
                  >
                    <img
                      src={imgUrl}
                      alt={`${nft.title} — vista ${idx + 1}`}
                      width={88}
                      height={88}
                      className="size-full rounded-[8px] object-cover"
                    />
                  </button>
                )
              })}
            </div>

            <div className="relative flex flex-1 items-center justify-center rounded-xl border border-border bg-card p-5 sm:min-h-[444px]">
              <img
                src={activeImage}
                alt={nft.title}
                width={404}
                height={404}
                fetchPriority="high"
                decoding="async"
                className="aspect-square w-full max-w-[404px] rounded-[24px] object-cover"
              />
              <Button
                type="button"
                variant="secondary"
                size="icon"
                aria-label="Ampliar arte do NFT"
                onClick={() => setZoomOpen(true)}
                className="absolute right-4 bottom-4 border border-border-soft"
              >
                <ZoomIn className="size-4 text-accent-text" aria-hidden="true" />
              </Button>
            </div>
          </div>

          {/* Right Purchase & Metadata */}
          <div className="space-y-6 lg:col-span-6">
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="secondary">{NETWORK_LABELS[nft.network]}</Badge>
                <Badge variant="outline">{NFT_CATEGORY_LABELS[nft.category]}</Badge>
                {nft.isNewRelease ? <Badge variant="default">Lançamento</Badge> : null}
              </div>

              <h1 className="text-[28px] leading-tight font-bold text-foreground">{nft.title}</h1>

              <div className="flex flex-wrap items-center gap-4">
                <span
                  data-testid="detail-edition-price"
                  className="text-[22px] font-bold text-accent-text"
                >
                  {selectedEdition.priceEth} ETH
                </span>
                {selectedEdition.compareAtPriceEth ? (
                  <span className="text-base text-text-muted line-through">
                    {selectedEdition.compareAtPriceEth} ETH
                  </span>
                ) : null}
                <div className="flex items-center gap-1.5 text-sm text-text-secondary">
                  <span className="flex items-center text-accent-text" aria-hidden="true">
                    {Array.from({ length: 5 }).map((_, idx) => (
                      <Star
                        key={idx}
                        className={cn(
                          'size-4',
                          idx < Math.round(nft.rating) ? 'fill-current' : 'opacity-30',
                        )}
                      />
                    ))}
                  </span>
                  <span>
                    {nft.rating.toFixed(1)} ({nft.reviewCount} avaliações de colecionadores)
                  </span>
                </div>
              </div>
            </div>

            <Separator />

            <div className="space-y-1.5">
              <p className="text-[15px] font-bold text-foreground">Sobre este NFT:</p>
              <p className="text-[14px] leading-relaxed text-text-secondary">{nft.shortBio}</p>
            </div>

            {/* Edition Selector */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between text-[15px]">
                <span className="font-bold text-foreground">Edição:</span>
                <span className="text-xs text-text-muted">
                  {isSoldOut
                    ? 'Sem unidades disponíveis nesta edição'
                    : `${selectedEdition.availableSupply} disponíveis`}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                {nft.editions.map((edition) => {
                  const active = edition.id === selectedEdition.id
                  const soldOut = edition.availableSupply <= 0
                  return (
                    <button
                      key={edition.id}
                      type="button"
                      disabled={soldOut}
                      aria-pressed={active}
                      onClick={() => handleSelectEdition(edition)}
                      className={cn(
                        'flex cursor-pointer flex-col items-start rounded-[8px] border px-3 py-2 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-50',
                        active
                          ? 'border-primary bg-secondary text-accent-text'
                          : 'border-border bg-card text-foreground hover:border-primary/60',
                      )}
                    >
                      <span className="text-sm font-bold">{edition.label}</span>
                      <span className="text-[11px] text-text-secondary">
                        {soldOut ? 'Esgotada' : `${edition.priceEth} ETH`}
                      </span>
                    </button>
                  )
                })}
              </div>
            </div>

            {/* Quantity Stepper & Subtotal */}
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-border bg-card p-4">
              <div className="flex items-center gap-3">
                <span className="text-[15px] font-bold text-foreground">Quantidade:</span>
                <div className="inline-flex items-center gap-2">
                  <button
                    type="button"
                    aria-label="Diminuir quantidade"
                    disabled={isSoldOut || effectiveQty <= 1}
                    onClick={() => setQuantity((prev) => Math.max(1, prev - 1))}
                    className="flex size-8 cursor-pointer items-center justify-center rounded-full bg-primary text-primary-foreground transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <Minus className="size-4" aria-hidden="true" />
                  </button>
                  <span
                    data-testid="detail-quantity-value"
                    className="min-w-[32px] text-center text-[20px] text-foreground"
                  >
                    {effectiveQty}
                  </span>
                  <button
                    type="button"
                    aria-label="Aumentar quantidade"
                    disabled={isSoldOut || effectiveQty >= maxQty}
                    onClick={() => setQuantity((prev) => Math.min(maxQty, prev + 1))}
                    className="flex size-8 cursor-pointer items-center justify-center rounded-full bg-primary text-primary-foreground transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <Plus className="size-4" aria-hidden="true" />
                  </button>
                </div>
              </div>

              <div className="text-right">
                <p className="text-xs text-text-muted">Total estimado da edição</p>
                <p className="text-base font-bold text-accent-text">{totalPreviewEth} ETH</p>
              </div>
            </div>

            {/* Action Buttons */}
            <div className="flex flex-col gap-3 sm:flex-row">
              <Button
                type="button"
                disabled={isSoldOut || upsertCartMutation.isPending}
                onClick={() => void handleAddToCart(true)}
                className="h-11 flex-1 font-bold tracking-[0.04em]"
              >
                {isSoldOut ? 'EDIÇÃO ESGOTADA' : 'COMPRAR'}
              </Button>

              <Button
                type="button"
                variant="secondary"
                disabled={isSoldOut || upsertCartMutation.isPending}
                onClick={() => void handleAddToCart(false)}
                className="h-11 border border-border-soft"
              >
                <ShoppingBag className="size-4" aria-hidden="true" />
                Adicionar ao carrinho
              </Button>

              <Button
                type="button"
                variant="outline"
                aria-pressed={isFavorite}
                onClick={() => toggleFavoriteMutation.mutate({ nft, nextIsFavorite: !isFavorite })}
                className={cn(
                  'h-11 border-primary/70',
                  isFavorite ? 'bg-primary/15 text-accent-text' : 'text-accent-text',
                )}
              >
                <Heart className={cn('size-4', isFavorite && 'fill-current')} aria-hidden="true" />
                {isFavorite ? 'Favoritado' : 'Favoritar'}
              </Button>
            </div>

            {/* Metadata */}
            <div className="space-y-2.5 rounded-xl border border-border bg-card p-4 text-[14px]">
              <div className="flex justify-between gap-4">
                <span className="text-text-muted">ID do token</span>
                <span className="font-bold text-foreground">{nft.tokenId}</span>
              </div>
              <div className="flex justify-between gap-4">
                <span className="text-text-muted">Coleção</span>
                <Link
                  to="/"
                  search={{ q: nft.collectionName, page: 1 }}
                  className="font-medium text-accent-text hover:underline"
                >
                  {nft.collectionName}
                </Link>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-text-muted">Atributos</span>
                <div className="flex flex-wrap gap-1.5">
                  {nft.attributes.map((attr) => (
                    <Badge key={attr} variant="outline" className="text-[11px]">
                      {attr}
                    </Badge>
                  ))}
                </div>
              </div>
              <div className="flex items-center justify-between border-t border-border pt-2.5">
                <span className="text-text-muted">Compartilhar este NFT</span>
                <Button type="button" variant="ghost" size="sm" onClick={() => void handleShare()}>
                  <Share2 className="size-4" aria-hidden="true" />
                  Copiar link
                </Button>
              </div>
            </div>
          </div>
        </div>

        {/* Lower Details & Reviews Tabs */}
        <Tabs defaultValue="details">
          <TabsList>
            <TabsTrigger value="details">Detalhes do NFT</TabsTrigger>
            <TabsTrigger value="reviews">
              Avaliações de colecionadores ({nft.reviewCount})
            </TabsTrigger>
          </TabsList>

          <TabsContent value="details" className="rounded-xl border border-border bg-card p-6">
            <div className="grid grid-cols-1 gap-8 lg:grid-cols-3">
              <div className="space-y-3 lg:col-span-2">
                <h2 className="text-lg font-bold text-foreground">Descrição &amp; Procedência</h2>
                <p className="text-sm leading-relaxed whitespace-pre-line text-text-secondary">
                  {nft.description}
                </p>
              </div>
              <dl className="space-y-3 rounded-lg border border-border bg-secondary/60 p-4 text-sm">
                <div className="flex justify-between">
                  <dt className="text-text-muted">Rede</dt>
                  <dd className="font-bold text-foreground">{NETWORK_LABELS[nft.network]}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-text-muted">Contrato</dt>
                  <dd className="font-bold text-accent-text">{nft.contractAddress}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-text-muted">Direitos autorais</dt>
                  <dd className="font-bold text-foreground">
                    {(nft.royaltyBps / 100).toFixed(1)}% ({nft.creatorName})
                  </dd>
                </div>
              </dl>
            </div>
          </TabsContent>

          <TabsContent value="reviews" className="rounded-xl border border-border bg-card p-6">
            <div className="space-y-4">
              <p className="text-sm text-text-secondary">
                Média de <strong className="text-accent-text">{nft.rating.toFixed(1)} / 5.0</strong>{' '}
                baseada em {nft.reviewCount} avaliações verificadas da coleção{' '}
                <strong>{nft.collectionName}</strong>.
              </p>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="rounded-lg border border-border bg-secondary/50 p-4">
                  <p className="text-xs font-bold text-accent-text">alex.eth · Colecionador</p>
                  <p className="mt-1.5 text-sm text-foreground">
                    &ldquo;Acabamento visual impecável e metadados verificados instantaneamente na
                    carteira.&rdquo;
                  </p>
                </div>
                <div className="rounded-lg border border-border bg-secondary/50 p-4">
                  <p className="text-xs font-bold text-accent-text">maya.eth · Curadora</p>
                  <p className="mt-1.5 text-sm text-foreground">
                    &ldquo;Uma das séries mais consistentes da Kurio em termos de identidade de
                    coleção.&rdquo;
                  </p>
                </div>
              </div>
            </div>
          </TabsContent>
        </Tabs>

        {/* Related NFTs */}
        {related.length > 0 ? (
          <section aria-labelledby="related-heading" className="space-y-6">
            <h2 id="related-heading" className="text-[22px] font-bold text-foreground">
              Mais desta coleção
            </h2>
            <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-5">
              {related.map((item) => (
                <NftCard
                  key={item.id}
                  nft={item}
                  isFavorite={favoriteIds.includes(item.id)}
                />
              ))}
            </div>
          </section>
        ) : null}
      </div>

      {/* Image Zoom Dialog */}
      <Dialog open={zoomOpen} onOpenChange={setZoomOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{nft.title}</DialogTitle>
            <DialogDescription>
              {nft.collectionName} · {nft.tokenId} · {NETWORK_LABELS[nft.network]}
            </DialogDescription>
          </DialogHeader>
          <div className="flex items-center justify-center rounded-xl bg-secondary/60 p-4">
            <img
              src={activeImage}
              alt={`${nft.title} ampliado`}
              width={520}
              height={520}
              className="aspect-square w-full max-w-[520px] rounded-[18px] object-cover"
            />
          </div>
        </DialogContent>
      </Dialog>
    </section>
  )
}
