import { useEffect, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { createFileRoute, Link } from '@tanstack/react-router'
import {
  AlertCircle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  Radio,
  RefreshCw,
  ShieldCheck,
  XCircle,
} from 'lucide-react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Separator } from '@/components/ui/separator'
import { Skeleton } from '@/components/ui/skeleton'
import { requireAuthenticatedSession } from '@/features/auth/require-auth'
import { cartPreferencesStore } from '@/features/cart/cart-preferences-store'
import { clearAllCheckoutStorageForUser } from '@/features/checkout/checkout-storage'
import { useOrderDetailQuery } from '@/features/checkout/use-orders'
import { queryKeys } from '@/shared/api/query-keys'
import {
  realtimeSocket,
  type RealtimeConnectionStatus,
} from '@/shared/api/socket-client'
import { NETWORK_LABELS, WALLET_PROVIDER_LABELS, parseApiError } from '@/shared/contracts'

export const Route = createFileRoute('/orders/$orderId')({
  beforeLoad: ({ location }) => requireAuthenticatedSession(location.href),
  component: OrderConfirmationPage,
})

function shortenAddress(address: string): string {
  if (address.length <= 12) return address
  return `${address.slice(0, 6)}...${address.slice(-4)}`
}

function OrderConfirmationPage() {
  const { orderId } = Route.useParams()
  const queryClient = useQueryClient()

  const orderQuery = useOrderDetailQuery(orderId, { pollWhilePending: true })
  const [wsStatus, setWsStatus] = useState<RealtimeConnectionStatus>(() =>
    realtimeSocket.getStatus(),
  )
  const [copiedTx, setCopiedTx] = useState(false)
  const [explorerOpen, setExplorerOpen] = useState(false)
  const reconciledConfirmedIdRef = useRef<string | null>(null)
  const refetchOrderRef = useRef(orderQuery.refetch)
  refetchOrderRef.current = orderQuery.refetch

  useEffect(() => {
    return realtimeSocket.onStatusChange(setWsStatus)
  }, [])

  // Subscribe to live order.updated events and reconcile cart/catalog on confirmation
  useEffect(() => {
    return realtimeSocket.onOrderUpdated((event) => {
      if (event.payload.orderId !== orderId) return
      void refetchOrderRef.current()
    })
  }, [orderId])

  const order = orderQuery.data

  useEffect(() => {
    if (!order || order.status !== 'confirmed') return
    if (reconciledConfirmedIdRef.current === order.id) return
    reconciledConfirmedIdRef.current = order.id
    clearAllCheckoutStorageForUser(order.userId)
    cartPreferencesStore.clear()
    void queryClient.invalidateQueries({ queryKey: ['cart'] })
    void queryClient.invalidateQueries({ queryKey: ['cart-quote'] })
    void queryClient.invalidateQueries({ queryKey: queryKeys.orders.list(order.userId) })
  }, [order, queryClient])

  const handleCopyTx = async (txHash: string) => {
    try {
      await navigator.clipboard.writeText(txHash)
      setCopiedTx(true)
      toast.success('Hash da transação copiado.')
      setTimeout(() => setCopiedTx(false), 1500)
    } catch {
      toast.error('Não foi possível copiar o hash da transação.')
    }
  }

  return (
    <section className="mx-auto max-w-[1440px] px-4 py-10 sm:px-6 lg:px-[120px] lg:py-14">
      <div className="mx-auto max-w-[1200px]">
        {orderQuery.isPending ? (
          <div className="mx-auto max-w-[578px]" aria-busy="true">
            <Skeleton className="h-[560px] rounded-xl" />
          </div>
        ) : orderQuery.isError ? (
          <div className="mx-auto max-w-[578px]">
            <Card>
              <CardContent className="flex flex-col items-center gap-4 py-12 text-center">
                <AlertCircle className="size-10 text-destructive" aria-hidden="true" />
                <h1 className="text-xl font-bold text-foreground">
                  {parseApiError(orderQuery.error).status === 404
                    ? 'Pedido não encontrado'
                    : 'Não foi possível carregar o pedido'}
                </h1>
                <p className="text-sm text-text-secondary">
                  {parseApiError(orderQuery.error).message}
                </p>
                <div className="flex flex-wrap justify-center gap-3 pt-2">
                  <Button asChild>
                    <Link to="/profile" search={{ section: 'orders' }}>
                      Meus pedidos
                    </Link>
                  </Button>
                  <Button asChild variant="outline">
                    <Link to="/">Voltar ao catálogo</Link>
                  </Button>
                </div>
              </CardContent>
            </Card>
          </div>
        ) : !order ? null : order.status === 'pending' ? (
          /* Pending State — NEVER renders confirmed receipt before confirmation */
          <div className="mx-auto max-w-[578px]">
            <Card className="border-primary/60 shadow-2xl" data-testid="order-pending-card">
              <CardHeader className="space-y-3 text-center">
                <div className="mx-auto flex size-14 items-center justify-center rounded-full border border-primary/50 bg-secondary">
                  <Clock className="size-7 text-accent-text" aria-hidden="true" />
                </div>
                <div className="flex justify-center gap-2">
                  <Badge variant="secondary">Liquidação Pendente</Badge>
                  <Badge variant={wsStatus === 'connected' ? 'default' : 'outline'}>
                    <Radio className="mr-1 size-3" aria-hidden="true" />
                    {wsStatus === 'connected' ? 'Socket.IO Conectado' : 'Reconectando'}
                  </Badge>
                </div>
                <CardTitle className="text-2xl">Pedido aguardando confirmação</CardTitle>
                <CardDescription>
                  O pedido <strong className="text-foreground">{order.id}</strong> ainda está sendo
                  processado na rede simulada. O recibo definitivo será liberado automaticamente
                  assim que a transação for confirmada.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex justify-between rounded-lg border border-border bg-secondary/60 px-4 py-3 text-sm">
                  <span className="text-text-secondary">Total em processamento</span>
                  <span className="font-bold text-accent-text">{order.totalEth} ETH</span>
                </div>
                <div className="flex flex-wrap justify-center gap-3">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={orderQuery.isFetching}
                    onClick={() => void orderQuery.refetch()}
                  >
                    <RefreshCw
                      className={orderQuery.isFetching ? 'size-4 animate-spin' : 'size-4'}
                      aria-hidden="true"
                    />
                    Atualizar status
                  </Button>
                  <Button asChild>
                    <Link to="/profile" search={{ section: 'orders' }}>
                      Ver meus pedidos
                    </Link>
                  </Button>
                </div>
              </CardContent>
            </Card>
          </div>
        ) : order.status === 'rejected' ? (
          /* Rejected State — Terminal failure notice, cart preserved */
          <div className="mx-auto max-w-[578px]">
            <Card className="border-destructive/70 shadow-2xl" data-testid="order-rejected-card">
              <CardHeader className="space-y-3 text-center">
                <div className="mx-auto flex size-14 items-center justify-center rounded-full border border-destructive/60 bg-destructive/15">
                  <XCircle className="size-7 text-destructive" aria-hidden="true" />
                </div>
                <Badge variant="destructive" className="mx-auto">
                  Pagamento Recusado
                </Badge>
                <CardTitle className="text-2xl">A transação não foi concluída</CardTitle>
                <CardDescription>
                  {order.failureReason ??
                    'A rede simulada recusou a liquidação deste pedido. Nenhuma cobrança foi efetivada e seus itens permanecem no carrinho.'}
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-wrap justify-center gap-3">
                <Button asChild className="font-bold">
                  <Link to="/checkout">Tentar novamente no checkout</Link>
                </Button>
                <Button asChild variant="outline">
                  <Link to="/cart">Ir para o carrinho</Link>
                </Button>
              </CardContent>
            </Card>
          </div>
        ) : (
          /* Confirmed Immutable Receipt — Figma Desktop #11:4385 */
          <article
            data-testid="confirmed-order-receipt"
            className="mx-auto max-w-[578px] overflow-hidden rounded-xl border border-border bg-card shadow-2xl"
          >
            <div className="space-y-7 p-6 sm:p-8">
              {/* Top Confirmation Header */}
              <header className="space-y-3 text-center">
                <div className="mx-auto flex size-14 items-center justify-center rounded-full bg-primary/20 text-accent-text ring-1 ring-primary/50">
                  <CheckCircle2 className="size-8" aria-hidden="true" />
                </div>
                <p className="text-[11px] font-bold tracking-[0.16em] text-accent-text uppercase">
                  Pedido {order.id} · Confirmado
                </p>
                <h1 className="text-2xl font-bold text-foreground sm:text-[26px]">
                  Seus NFTs agora estão na sua carteira
                </h1>
                <p className="text-xs text-text-secondary">
                  Emitido para <strong>{order.collectorSnapshot.displayName}</strong> (@
                  {order.collectorSnapshot.username}) na rede{' '}
                  <strong>{NETWORK_LABELS[order.network]}</strong>.
                </p>
              </header>

              {/* 4-Column Meta Bar */}
              <div className="grid grid-cols-2 gap-4 rounded-lg border border-border bg-secondary/50 p-4 sm:grid-cols-4">
                <div className="space-y-1">
                  <p className="text-[11px] text-text-muted">ID da transação</p>
                  <div className="flex items-center gap-1.5">
                    <code
                      data-testid="receipt-tx-hash"
                      className="truncate text-xs font-bold text-foreground"
                    >
                      {order.txHash ?? '0x0000...0000'}
                    </code>
                    {order.txHash ? (
                      <button
                        type="button"
                        onClick={() => void handleCopyTx(order.txHash!)}
                        aria-label="Copiar hash da transação"
                        className="shrink-0 cursor-pointer rounded p-0.5 text-text-muted hover:text-accent-text"
                      >
                        {copiedTx ? (
                          <Check className="size-3.5 text-primary" aria-hidden="true" />
                        ) : (
                          <Copy className="size-3.5" aria-hidden="true" />
                        )}
                      </button>
                    ) : null}
                  </div>
                </div>

                <div className="space-y-1">
                  <p className="text-[11px] text-text-muted">Data</p>
                  <p className="text-xs font-bold text-foreground">
                    {new Date(order.createdAt).toLocaleDateString('pt-BR')}
                  </p>
                </div>

                <div className="space-y-1">
                  <p className="text-[11px] text-text-muted">Total</p>
                  <p data-testid="receipt-total-eth" className="text-xs font-bold text-accent-text">
                    {order.totalEth} ETH
                  </p>
                </div>

                <div className="space-y-1">
                  <p className="text-[11px] text-text-muted">Carteira</p>
                  <p
                    className="truncate text-xs font-bold text-foreground"
                    title={order.walletSnapshot.address}
                  >
                    {shortenAddress(order.walletSnapshot.address)}
                  </p>
                </div>
              </div>

              {/* Immutable Snapshot Items Table */}
              <div className="space-y-3">
                <h2 className="text-sm font-bold tracking-[0.06em] text-foreground uppercase">
                  Detalhes da transação
                </h2>

                <div className="overflow-hidden rounded-lg border border-border">
                  <table className="w-full border-collapse text-left text-xs sm:text-sm">
                    <thead>
                      <tr className="border-b border-border bg-secondary/70 text-[12px] text-text-secondary">
                        <th scope="col" className="px-4 py-2.5 font-medium">
                          NFTs
                        </th>
                        <th scope="col" className="px-3 py-2.5 font-medium">
                          Edições
                        </th>
                        <th scope="col" className="px-4 py-2.5 text-right font-medium">
                          Subtotal
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/70">
                      {order.itemsSnapshot.map((item) => (
                        <tr
                          key={`${item.nftId}:${item.editionId}`}
                          data-testid={`receipt-item-${item.nftId}`}
                        >
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-3">
                              <img
                                src={item.imageUrl}
                                alt={item.title}
                                width={40}
                                height={40}
                                className="size-10 shrink-0 rounded-[8px] border border-border object-cover"
                              />
                              <div className="min-w-0">
                                <p className="truncate font-bold text-foreground">{item.title}</p>
                                <p className="text-[11px] text-text-muted">
                                  {item.tokenId} · {item.unitPriceEth} ETH/un.
                                </p>
                              </div>
                            </div>
                          </td>
                          <td className="px-3 py-3 whitespace-nowrap text-text-secondary">
                            {item.editionLabel} × {item.quantity}
                          </td>
                          <td className="px-4 py-3 text-right font-bold whitespace-nowrap text-foreground">
                            {item.lineTotalEth} ETH
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Snapshot Totals */}
              <dl className="space-y-2 text-sm">
                <div className="flex justify-between">
                  <dt className="text-text-secondary">Subtotal</dt>
                  <dd className="font-medium text-foreground">{order.subtotalEth} ETH</dd>
                </div>

                {order.discountEth !== '0.00' ? (
                  <div className="flex justify-between">
                    <dt className="text-text-secondary">
                      Desconto {order.couponCode ? `(${order.couponCode})` : ''}
                    </dt>
                    <dd className="font-bold text-accent-text">-{order.discountEth} ETH</dd>
                  </div>
                ) : null}

                <div className="flex justify-between">
                  <dt className="text-text-secondary">
                    Taxa de rede ({NETWORK_LABELS[order.network]})
                  </dt>
                  <dd className="font-medium text-foreground">{order.networkFeeEth} ETH</dd>
                </div>

                <Separator />

                <div className="flex items-baseline justify-between pt-1">
                  <dt className="text-base font-bold text-foreground">Total pago</dt>
                  <dd className="text-xl font-bold text-accent-text">{order.totalEth} ETH</dd>
                </div>
              </dl>

              <p className="rounded-lg border border-border bg-secondary/40 px-3.5 py-2.5 text-[11px] leading-relaxed text-text-muted">
                Snapshot imutável registrado na confirmação. Alterações posteriores de preço no
                catálogo não modificam este recibo. Referências de transação e explorador são
                simuladas.
              </p>

              {/* Receipt Actions */}
              <div className="flex flex-col gap-2.5 sm:flex-row">
                <Button
                  type="button"
                  data-testid="view-etherscan-button"
                  onClick={() => setExplorerOpen(true)}
                  className="flex-1 font-bold"
                >
                  <ExternalLink className="size-4" aria-hidden="true" />
                  Ver no Etherscan
                </Button>
                <Button asChild variant="outline" className="flex-1">
                  <Link to="/">
                    <ArrowLeft className="size-4" aria-hidden="true" />
                    Continuar explorando
                  </Link>
                </Button>
              </div>
            </div>

            {/* Signature Figma 10px Bottom Primary Accent Bar */}
            <div className="h-[10px] w-full bg-primary" aria-hidden="true" />
          </article>
        )}
      </div>

      {/* Honest Simulated Block Explorer Modal */}
      {order && order.status === 'confirmed' ? (
        <Dialog open={explorerOpen} onOpenChange={setExplorerOpen}>
          <DialogContent>
            <DialogHeader>
              <div className="flex items-center gap-2">
                <ShieldCheck className="size-5 text-accent-text" aria-hidden="true" />
                <DialogTitle>Explorador de Transações Simulado</DialogTitle>
              </div>
              <DialogDescription>
                Visualização local do comprovante on-chain simulado (integrações reais com
                blockchain estão fora do escopo do desafio).
              </DialogDescription>
            </DialogHeader>

            <dl className="space-y-3 rounded-lg border border-border bg-secondary/60 p-4 text-xs">
              <div className="flex justify-between gap-4">
                <dt className="text-text-muted">Status</dt>
                <dd className="font-bold text-accent-text">Confirmado (Bloco Simulado)</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-text-muted">Hash</dt>
                <dd className="truncate font-mono text-foreground">{order.txHash}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-text-muted">Referência</dt>
                <dd className="truncate font-mono text-text-secondary">
                  {order.explorerUrl ?? 'Simulada'}
                </dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-text-muted">Rede</dt>
                <dd className="font-medium text-foreground">{NETWORK_LABELS[order.network]}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-text-muted">Carteira</dt>
                <dd className="truncate font-mono text-foreground">
                  {WALLET_PROVIDER_LABELS[order.walletSnapshot.provider]} ·{' '}
                  {order.walletSnapshot.address}
                </dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-text-muted">Timestamp</dt>
                <dd className="text-foreground">
                  {new Date(order.createdAt).toLocaleString('pt-BR')}
                </dd>
              </div>
            </dl>
          </DialogContent>
        </Dialog>
      ) : null}
    </section>
  )
}
