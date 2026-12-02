import { Link } from '@tanstack/react-router'
import { Heart } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { useToggleFavoriteMutation } from '@/features/favorites/use-favorites'
import { NETWORK_LABELS, type NftItem } from '@/shared/contracts'
import { cn } from '@/shared/lib/utils'

interface NftCardProps {
  nft: NftItem
  isFavorite: boolean
}

export function NftCard({ nft, isFavorite }: NftCardProps) {
  const toggleFavorite = useToggleFavoriteMutation()

  return (
    <article
      data-testid={`nft-card-${nft.id}`}
      className="group flex flex-col gap-3 rounded-xl transition-transform"
    >
      <div className="relative flex h-[300px] w-full items-center justify-center overflow-hidden rounded-[12px] border border-border bg-card p-4 transition-colors group-hover:border-primary/60">
        <Link
          to="/nfts/$nftId"
          params={{ nftId: nft.slug }}
          className="flex size-full items-center justify-center"
          aria-label={`Ver detalhes de ${nft.title}`}
        >
          <img
            src={nft.imageUrl}
            alt={nft.title}
            width={250}
            height={250}
            loading="lazy"
            decoding="async"
            className="size-[240px] rounded-[15px] object-cover transition-transform duration-300 group-hover:scale-[1.03] sm:size-[250px]"
          />
        </Link>

        <div className="pointer-events-none absolute top-3 left-3 flex gap-1.5">
          <Badge variant="secondary" className="text-[10px]">
            {NETWORK_LABELS[nft.network]}
          </Badge>
          {nft.isNewRelease ? (
            <Badge variant="default" className="text-[10px]">
              Novo
            </Badge>
          ) : null}
        </div>

        <button
          type="button"
          aria-pressed={isFavorite}
          aria-label={
            isFavorite
              ? `Remover ${nft.title} dos favoritos`
              : `Adicionar ${nft.title} aos favoritos`
          }
          onClick={() => toggleFavorite.mutate({ nft, nextIsFavorite: !isFavorite })}
          className={cn(
            'absolute top-3 right-3 flex size-9 cursor-pointer items-center justify-center rounded-full border transition-colors',
            isFavorite
              ? 'border-primary bg-primary text-primary-foreground'
              : 'border-border-soft bg-popover/90 text-text-secondary hover:border-primary hover:text-accent-text',
          )}
        >
          <Heart className={cn('size-4', isFavorite && 'fill-current')} aria-hidden="true" />
        </button>
      </div>

      <div className="space-y-1 px-0.5">
        <div className="flex items-center justify-between gap-2 text-xs text-text-muted">
          <span className="truncate">{nft.collectionName}</span>
          <span>{nft.tokenId}</span>
        </div>

        <Link
          to="/nfts/$nftId"
          params={{ nftId: nft.slug }}
          className="block truncate text-[16px] font-medium text-foreground transition-colors hover:text-accent-text"
        >
          {nft.title}
        </Link>

        <div className="flex items-baseline gap-2.5">
          <span
            data-testid={`nft-price-${nft.id}`}
            className="text-[18px] font-bold text-accent-text"
          >
            {nft.primaryPriceEth} ETH
          </span>
          {nft.compareAtPriceEth ? (
            <span className="text-[13px] text-text-muted line-through">
              {nft.compareAtPriceEth} ETH
            </span>
          ) : null}
        </div>
      </div>
    </article>
  )
}
