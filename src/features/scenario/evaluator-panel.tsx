import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useLocation } from '@tanstack/react-router'
import { Radio, RefreshCw, RotateCcw, SlidersHorizontal, Zap } from 'lucide-react'
import { toast } from 'sonner'
import { z } from 'zod'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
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
import { useCurrentUser } from '@/features/auth/session-store'
import { httpClient } from '@/shared/api/http-client'
import { queryKeys } from '@/shared/api/query-keys'
import {
  realtimeSocket,
  type RealtimeConnectionStatus,
} from '@/shared/api/socket-client'
import {
  MockScenarioStateSchema,
  OrderReceiptSchema,
  type MockScenarioState,
  type OrderReceipt,
  type OrderSettlementMode,
} from '@/shared/contracts'

const STATUS_LABELS: Record<RealtimeConnectionStatus, string> = {
  connected: 'Socket Conectado',
  connecting: 'Conectando...',
  reconnecting: 'Reconectando...',
  disconnected: 'Desconectado',
}

export function EvaluatorScenarioPanel() {
  const location = useLocation()
  const queryClient = useQueryClient()
  const currentUser = useCurrentUser()
  const [open, setOpen] = useState(false)
  const [wsStatus, setWsStatus] = useState<RealtimeConnectionStatus>(() =>
    realtimeSocket.getStatus(),
  )
  const [targetNftId, setTargetNftId] = useState('nft-01')
  const [targetPriceEth, setTargetPriceEth] = useState('1.45')
  const [targetSupply, setTargetSupply] = useState('2')

  const isCleanMode = new URLSearchParams(location.searchStr).get('clean') === '1'

  useEffect(() => {
    return realtimeSocket.onStatusChange(setWsStatus)
  }, [])

  const scenarioQuery = useQuery({
    queryKey: queryKeys.scenario.current,
    enabled: !isCleanMode && open,
    queryFn: async ({ signal }) => {
      const response = await httpClient.get<MockScenarioState>('/__mock/scenario', {
        baseURL: '/',
        signal,
      })
      return MockScenarioStateSchema.parse(response.data)
    },
  })

  const updateScenarioMutation = useMutation({
    mutationFn: async (patch: Partial<MockScenarioState>) => {
      const response = await httpClient.post<MockScenarioState>('/__mock/scenario', patch, {
        baseURL: '/',
      })
      return MockScenarioStateSchema.parse(response.data)
    },
    onSuccess: (updated) => {
      queryClient.setQueryData(queryKeys.scenario.current, updated)
      toast.success('Cenário de rede MSW atualizado.')
    },
  })

  const mutateNftMutation = useMutation({
    mutationFn: async () => {
      const parsedSupply = Number.parseInt(targetSupply, 10)
      await httpClient.post(
        '/__mock/mutate-nft',
        {
          nftId: targetNftId,
          priceEth: targetPriceEth.trim() || undefined,
          availableSupply: Number.isNaN(parsedSupply) ? undefined : Math.max(0, parsedSupply),
        },
        { baseURL: '/' },
      )
    },
    onSuccess: () => {
      toast.success(`Evento Socket.IO nft.updated emitido para ${targetNftId}.`)
    },
    onError: () => {
      toast.error('Falha ao emitir atualização de NFT no MSW.')
    },
  })

  const resetMockMutation = useMutation({
    mutationFn: async () => {
      await httpClient.post('/__mock/reset', {}, { baseURL: '/' })
    },
    onSuccess: () => {
      void queryClient.invalidateQueries()
      toast.success('Banco simulado restaurado para o seed inicial.')
    },
  })

  const ordersQuery = useQuery({
    queryKey: queryKeys.orders.list(currentUser?.id ?? ''),
    enabled: !isCleanMode && open && Boolean(currentUser?.id),
    queryFn: async ({ signal }) => {
      const response = await httpClient.get<{ orders: OrderReceipt[] }>('/orders', { signal })
      return z.array(OrderReceiptSchema).parse(response.data.orders)
    },
  })

  const settleOrderMutation = useMutation({
    mutationFn: async (params: { orderId: string; status: 'confirmed' | 'rejected' }) => {
      await httpClient.post('/__mock/settle-order', params, { baseURL: '/' })
    },
    onSuccess: (_data, variables) => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.orders.list(currentUser?.id ?? '') })
      toast.success(
        `Evento order.updated (${variables.status}) emitido para ${variables.orderId}.`,
      )
    },
  })

  const handleSimulateReconnect = () => {
    const socket = realtimeSocket.getSocket()
    if (!socket) {
      toast.error('Nenhuma conexão Socket.IO ativa.')
      return
    }
    socket.disconnect()
    setTimeout(() => {
      socket.connect()
    }, 400)
    toast.info('Desconexão breve simulada — reconectando Socket.IO e reconciliando via REST.')
  }

  const pendingOrders = (ordersQuery.data ?? []).filter((o) => o.status === 'pending')

  if (isCleanMode) {
    return null
  }

  const scenario = scenarioQuery.data

  return (
    <div className="fixed bottom-4 left-4 z-40">
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogTrigger asChild>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            data-testid="evaluator-panel-trigger"
            className="border border-border-soft bg-popover/95 shadow-lg backdrop-blur-xs hover:border-primary"
          >
            <SlidersHorizontal className="size-3.5 text-accent-text" aria-hidden="true" />
            <span>Cenários MSW</span>
            <span
              className="size-2 rounded-full bg-primary"
              aria-label={STATUS_LABELS[wsStatus]}
              title={STATUS_LABELS[wsStatus]}
            />
          </Button>
        </DialogTrigger>

        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <div className="flex items-center justify-between gap-3 pr-6">
              <DialogTitle>Painel de Cenários MSW & Socket.IO</DialogTitle>
              <Badge variant={wsStatus === 'connected' ? 'default' : 'secondary'}>
                <Radio className="mr-1.5 size-3" aria-hidden="true" />
                {STATUS_LABELS[wsStatus]}
              </Badge>
            </div>
            <DialogDescription>
              Configure condições reais de rede na camada MSW ou emita eventos Socket.IO sem
              atalhos na UI. Adicione <code className="text-accent-text">?clean=1</code> na URL
              para ocultar este painel.
            </DialogDescription>
          </DialogHeader>

          {scenario ? (
            <div className="space-y-5">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="scenario-latency">Latência simulada (ms)</Label>
                  <Select
                    value={String(scenario.latencyMs)}
                    onValueChange={(value) =>
                      updateScenarioMutation.mutate({ latencyMs: Number(value) })
                    }
                  >
                    <SelectTrigger id="scenario-latency">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="0">0 ms (instantâneo)</SelectItem>
                      <SelectItem value="600">600 ms (skeletons suaves)</SelectItem>
                      <SelectItem value="1800">1800 ms (rede lenta)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="scenario-next-error">Próxima requisição HTTP</Label>
                  <Select
                    value={scenario.forceNextErrorStatus ? String(scenario.forceNextErrorStatus) : 'none'}
                    onValueChange={(value) =>
                      updateScenarioMutation.mutate({
                        forceNextErrorStatus:
                          value === '500' ? 500 : value === '503' ? 503 : null,
                        forceNextErrorCount: value === '503' ? 3 : 1,
                      })
                    }
                  >
                    <SelectTrigger id="scenario-next-error">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Normal (200 OK)</SelectItem>
                      <SelectItem value="500">Forçar HTTP 500</SelectItem>
                      <SelectItem value="503">Forçar HTTP 503</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="scenario-settlement">Modo de liquidação de pedido</Label>
                  <Select
                    value={scenario.orderSettlementMode}
                    onValueChange={(value) =>
                      updateScenarioMutation.mutate({
                        orderSettlementMode: value as OrderSettlementMode,
                      })
                    }
                  >
                    <SelectTrigger id="scenario-settlement">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="instant_confirm">Confirmação instantânea</SelectItem>
                      <SelectItem value="delayed_confirm">Pendente → Confirmado (WS)</SelectItem>
                      <SelectItem value="delayed_reject">Pendente → Recusado (WS)</SelectItem>
                      <SelectItem value="timeout_after_create">Timeout após criação (Idempotência)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="flex flex-col justify-end gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      updateScenarioMutation.mutate({
                        expireNextAuthRequest: !scenario.expireNextAuthRequest,
                      })
                    }
                  >
                    {scenario.expireNextAuthRequest
                      ? 'Expiração 401 armada (clique p/ cancelar)'
                      : 'Armar expiração 401 no próximo auth'}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      updateScenarioMutation.mutate({
                        outOfOrderSearch: !scenario.outOfOrderSearch,
                      })
                    }
                  >
                    {scenario.outOfOrderSearch
                      ? 'Respostas fora de ordem: ATIVO'
                      : 'Ativar busca fora de ordem'}
                  </Button>
                </div>
              </div>

              <div className="space-y-3 rounded-lg border border-border bg-secondary/70 p-4">
                <div className="flex items-center gap-2 text-sm font-bold text-accent-text">
                  <Zap className="size-4" aria-hidden="true" />
                  <span>Emitir evento nft.updated (Socket.IO)</span>
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div className="space-y-1">
                    <Label htmlFor="ws-nft-id" className="text-xs">
                      NFT
                    </Label>
                    <Select value={targetNftId} onValueChange={setTargetNftId}>
                      <SelectTrigger id="ws-nft-id">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="nft-01">Emerald Ape #042</SelectItem>
                        <SelectItem value="nft-02">Sage Nomad #009</SelectItem>
                        <SelectItem value="nft-03">Neon Vessel #552</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="ws-nft-price" className="text-xs">
                      Novo preço (ETH)
                    </Label>
                    <Input
                      id="ws-nft-price"
                      value={targetPriceEth}
                      onChange={(e) => setTargetPriceEth(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="ws-nft-supply" className="text-xs">
                      Estoque (ed. 1/50)
                    </Label>
                    <Input
                      id="ws-nft-supply"
                      type="number"
                      min={0}
                      value={targetSupply}
                      onChange={(e) => setTargetSupply(e.target.value)}
                    />
                  </div>
                </div>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => mutateNftMutation.mutate()}
                  disabled={mutateNftMutation.isPending}
                >
                  Emitir nft.updated ao vivo
                </Button>
              </div>

              <div className="space-y-3 rounded-lg border border-border bg-secondary/70 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-accent-text uppercase">
                    Socket.IO &amp; Liquidação de Pedidos
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleSimulateReconnect}
                  >
                    <RefreshCw className="size-3.5" aria-hidden="true" />
                    Simular Reconexão WS
                  </Button>
                </div>

                {pendingOrders.length > 0 ? (
                  <div className="space-y-2 border-t border-border pt-2">
                    <p className="text-xs text-text-secondary">
                      Pedidos pendentes encontrados ({pendingOrders.length}):
                    </p>
                    {pendingOrders.map((order) => (
                      <div
                        key={order.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded border border-border bg-card px-3 py-2 text-xs"
                      >
                        <span className="font-bold text-foreground">{order.id}</span>
                        <div className="flex gap-2">
                          <Button
                            type="button"
                            size="sm"
                            disabled={settleOrderMutation.isPending}
                            onClick={() =>
                              settleOrderMutation.mutate({
                                orderId: order.id,
                                status: 'confirmed',
                              })
                            }
                          >
                            Confirmar pedido
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="destructive"
                            disabled={settleOrderMutation.isPending}
                            onClick={() =>
                              settleOrderMutation.mutate({
                                orderId: order.id,
                                status: 'rejected',
                              })
                            }
                          >
                            Recusar pedido
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-text-muted">
                    {currentUser
                      ? 'Nenhum pedido pendente no momento.'
                      : 'Entre em uma conta para liquidar pedidos pendentes manualmente.'}
                  </p>
                )}
              </div>

              <div className="flex items-center justify-between border-t border-border pt-3">
                <span className="text-xs text-text-muted">
                  Restaura catálogo, usuários, carteiras e carrinhos.
                </span>
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  onClick={() => resetMockMutation.mutate()}
                  disabled={resetMockMutation.isPending}
                >
                  <RotateCcw className="size-3.5" aria-hidden="true" />
                  Resetar Seed MSW
                </Button>
              </div>
            </div>
          ) : (
            <p className="text-sm text-text-secondary">Carregando configuração MSW...</p>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}
