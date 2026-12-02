import { createFileRoute, Link } from '@tanstack/react-router'
import { ArrowLeft, ShoppingBag, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { useCurrentUser } from '@/features/auth/session-store'
import { useCartQuery, useRemoveCartItemMutation } from '@/features/cart/use-cart'

export const Route = createFileRoute('/cart')({
  component: CartBridgePage,
})

function CartBridgePage() {
  const user = useCurrentUser()
  const cartQuery = useCartQuery()
  const removeMutation = useRemoveCartItemMutation()
  const items = cartQuery.data?.items ?? []

  return (
    <section className="mx-auto max-w-[1440px] px-4 py-8 sm:px-6 lg:px-[120px] lg:py-12">
      <div className="mx-auto max-w-[1200px] space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-primary/30 pb-5">
          <div>
            <p className="text-xs font-bold tracking-[0.14em] text-accent-text uppercase">
              Início / Mercado / Carrinho
            </p>
            <h1 className="mt-1 text-2xl font-bold sm:text-[28px]">Carrinho de NFTs</h1>
          </div>
          <Button asChild variant="outline">
            <Link to="/">
              <ArrowLeft className="size-4" aria-hidden="true" />
              Continuar explorando
            </Link>
          </Button>
        </div>

        {cartQuery.isPending ? (
          <Skeleton className="h-[220px] rounded-xl" />
        ) : items.length === 0 ? (
          <Card>
            <CardContent className="flex flex-col items-center justify-center gap-3 py-14 text-center">
              <ShoppingBag className="size-10 text-text-muted" aria-hidden="true" />
              <h2 className="text-lg font-bold">Seu carrinho está vazio</h2>
              <p className="max-w-md text-sm text-text-secondary">
                Adicione NFTs no catálogo ou na página de detalhes para prosseguir com sua compra.
              </p>
              <Button asChild className="mt-2">
                <Link to="/">Explorar catálogo</Link>
              </Button>
            </CardContent>
          </Card>
        ) : (
          <Card>
            <CardHeader>
              <CardTitle>
                Itens selecionados ({cartQuery.totalQuantity})
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {items.map((item) => (
                <div
                  key={`${item.nftId}:${item.editionId}`}
                  className="flex flex-col justify-between gap-3 rounded-lg border border-border bg-secondary/60 p-4 sm:flex-row sm:items-center"
                >
                  <div>
                    <Link
                      to="/nfts/$nftId"
                      params={{ nftId: item.nftId }}
                      className="font-bold text-foreground hover:text-accent-text"
                    >
                      NFT {item.nftId} · Edição {item.editionId}
                    </Link>
                    <p className="text-xs text-text-secondary">
                      Quantidade: <strong>{item.quantity}</strong> · Preço unitário:{' '}
                      <strong className="text-accent-text">{item.addedUnitPriceEth} ETH</strong>
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={removeMutation.isPending}
                    onClick={() => {
                      removeMutation.mutate(
                        { nftId: item.nftId, editionId: item.editionId },
                        {
                          onSuccess: () => toast.success('Item removido do carrinho.'),
                        },
                      )
                    }}
                  >
                    <Trash2 className="size-4" aria-hidden="true" />
                    Remover
                  </Button>
                </div>
              ))}

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
                <p className="text-xs text-text-secondary">
                  {user
                    ? `Carrinho vinculado à conta de ${user.displayName}.`
                    : 'Carrinho de visitante preservado — seus itens serão mesclados ao entrar.'}
                </p>
                {!user ? (
                  <Button asChild>
                    <Link to="/login" search={{ redirect: '/cart', reason: undefined }}>
                      Entrar para salvar e continuar
                    </Link>
                  </Button>
                ) : null}
              </div>
            </CardContent>
          </Card>
        )}
      </div>
    </section>
  )
}
