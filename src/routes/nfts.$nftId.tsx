import { createFileRoute, Link } from '@tanstack/react-router'
import { Button } from '@/components/ui/button'

export const Route = createFileRoute('/nfts/$nftId')({
  component: NftDetailPlaceholder,
})

function NftDetailPlaceholder() {
  const { nftId } = Route.useParams()

  return (
    <section className="mx-auto max-w-[1200px] px-4 py-16">
      <p className="text-xs font-bold text-accent-text uppercase">Detalhes do NFT</p>
      <h1 className="mt-2 text-2xl font-bold">{nftId}</h1>
      <Button asChild className="mt-6">
        <Link to="/">Voltar ao catálogo</Link>
      </Button>
    </section>
  )
}
