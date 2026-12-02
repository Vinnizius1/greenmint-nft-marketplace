import { useEffect, useState } from 'react'
import { Link } from '@tanstack/react-router'
import { Check } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  BlockchainNetworkSchema,
  NETWORK_LABELS,
  NFT_CATEGORY_LABELS,
  NftCategorySchema,
  type BlockchainNetwork,
  type CatalogFacets,
  type CatalogSearch,
  type NftCategory,
} from '@/shared/contracts'
import { compareEth, isValidEthDecimal } from '@/shared/lib/eth-math'
import { cn } from '@/shared/lib/utils'

interface CatalogFiltersProps {
  search: CatalogSearch
  facets?: CatalogFacets
  onUpdateSearch: (patch: Partial<CatalogSearch>) => void
}

export function CatalogFilters({ search, facets, onUpdateSearch }: CatalogFiltersProps) {
  const [minInput, setMinInput] = useState(search.minPrice ?? '')
  const [maxInput, setMaxInput] = useState(search.maxPrice ?? '')
  const [priceError, setPriceError] = useState<string | null>(null)

  useEffect(() => {
    setMinInput(search.minPrice ?? '')
    setMaxInput(search.maxPrice ?? '')
    setPriceError(null)
  }, [search.minPrice, search.maxPrice])

  const toggleCategory = (category: NftCategory) => {
    const exists = search.categories.includes(category)
    const next = exists
      ? search.categories.filter((c) => c !== category)
      : [...search.categories, category]
    onUpdateSearch({ categories: next, page: 1 })
  }

  const toggleNetwork = (network: BlockchainNetwork) => {
    const exists = search.networks.includes(network)
    const next = exists
      ? search.networks.filter((n) => n !== network)
      : [...search.networks, network]
    onUpdateSearch({ networks: next, page: 1 })
  }

  const applyPriceRange = () => {
    const trimmedMin = minInput.trim()
    const trimmedMax = maxInput.trim()

    if (trimmedMin && !isValidEthDecimal(trimmedMin)) {
      setPriceError('Informe um valor mínimo ETH válido (ex.: 0.25).')
      return
    }
    if (trimmedMax && !isValidEthDecimal(trimmedMax)) {
      setPriceError('Informe um valor máximo ETH válido (ex.: 2.50).')
      return
    }
    if (trimmedMin && trimmedMax && compareEth(trimmedMin, trimmedMax) > 0) {
      setPriceError('O preço mínimo não pode ser maior que o máximo.')
      return
    }

    setPriceError(null)
    onUpdateSearch({
      minPrice: trimmedMin || undefined,
      maxPrice: trimmedMax || undefined,
      page: 1,
    })
  }

  return (
    <aside aria-label="Filtros do catálogo" className="space-y-8">
      {/* Collections */}
      <div className="rounded-xl border border-border bg-card p-5">
        <h2 className="border-b border-primary/30 pb-3 text-[16px] font-bold text-foreground">
          Coleções
        </h2>
        <ul className="mt-4 space-y-2.5">
          {NftCategorySchema.options.map((category) => {
            const active = search.categories.includes(category)
            const count = facets?.categories[category] ?? 0
            return (
              <li key={category}>
                <button
                  type="button"
                  aria-pressed={active}
                  onClick={() => toggleCategory(category)}
                  className={cn(
                    'flex w-full cursor-pointer items-center justify-between rounded-[6px] px-2 py-1.5 text-left text-[15px] transition-colors hover:bg-secondary/70',
                    active ? 'font-bold text-accent-text' : 'text-text-secondary',
                  )}
                >
                  <span className="flex items-center gap-2">
                    <span
                      className={cn(
                        'flex size-4 items-center justify-center rounded-[4px] border',
                        active
                          ? 'border-primary bg-primary text-primary-foreground'
                          : 'border-border-soft bg-secondary',
                      )}
                    >
                      {active ? <Check className="size-3" aria-hidden="true" /> : null}
                    </span>
                    <span>{NFT_CATEGORY_LABELS[category]}</span>
                  </span>
                  <span className="text-xs text-text-muted">({count})</span>
                </button>
              </li>
            )
          })}
        </ul>
      </div>

      {/* Price Range */}
      <div className="rounded-xl border border-border bg-card p-5">
        <h2 className="border-b border-primary/30 pb-3 text-[16px] font-bold text-foreground">
          Faixa de preço
        </h2>
        <div className="mt-4 space-y-3">
          <p className="text-[13px] text-text-secondary">
            Preço:{' '}
            <span className="font-bold text-accent-text">
              {minInput.trim() || facets?.minPriceEth || '0.08'} -{' '}
              {maxInput.trim() || facets?.maxPriceEth || '2.80'} ETH
            </span>
          </p>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="space-y-1">
              <Label htmlFor="filter-min-eth" className="text-xs text-text-muted">
                Mín. ETH
              </Label>
              <Input
                id="filter-min-eth"
                inputMode="decimal"
                placeholder={facets?.minPriceEth ?? '0.08'}
                value={minInput}
                onChange={(e) => setMinInput(e.target.value)}
                aria-invalid={Boolean(priceError)}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="filter-max-eth" className="text-xs text-text-muted">
                Máx. ETH
              </Label>
              <Input
                id="filter-max-eth"
                inputMode="decimal"
                placeholder={facets?.maxPriceEth ?? '2.80'}
                value={maxInput}
                onChange={(e) => setMaxInput(e.target.value)}
                aria-invalid={Boolean(priceError)}
              />
            </div>
          </div>

          {priceError ? (
            <p role="alert" className="text-xs text-destructive">
              {priceError}
            </p>
          ) : null}

          <div className="flex gap-2">
            <Button type="button" size="sm" onClick={applyPriceRange} className="flex-1 font-bold">
              Aplicar
            </Button>
            {(search.minPrice || search.maxPrice) ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  setMinInput('')
                  setMaxInput('')
                  setPriceError(null)
                  onUpdateSearch({ minPrice: undefined, maxPrice: undefined, page: 1 })
                }}
              >
                Limpar
              </Button>
            ) : null}
          </div>
        </div>
      </div>

      {/* Networks */}
      <div className="rounded-xl border border-border bg-card p-5">
        <h2 className="border-b border-primary/30 pb-3 text-[16px] font-bold text-foreground">
          Rede
        </h2>
        <ul className="mt-4 space-y-2.5">
          {BlockchainNetworkSchema.options.map((network) => {
            const active = search.networks.includes(network)
            const count = facets?.networks[network] ?? 0
            return (
              <li key={network}>
                <button
                  type="button"
                  aria-pressed={active}
                  onClick={() => toggleNetwork(network)}
                  className={cn(
                    'flex w-full cursor-pointer items-center justify-between rounded-[6px] px-2 py-1.5 text-left text-[15px] transition-colors hover:bg-secondary/70',
                    active ? 'font-bold text-accent-text' : 'text-text-secondary',
                  )}
                >
                  <span className="flex items-center gap-2">
                    <span
                      className={cn(
                        'flex size-4 items-center justify-center rounded-[4px] border',
                        active
                          ? 'border-primary bg-primary text-primary-foreground'
                          : 'border-border-soft bg-secondary',
                      )}
                    >
                      {active ? <Check className="size-3" aria-hidden="true" /> : null}
                    </span>
                    <span>{NETWORK_LABELS[network]}</span>
                  </span>
                  <span className="text-xs text-text-muted">({count})</span>
                </button>
              </li>
            )
          })}
        </ul>
      </div>

      {/* Featured NFT Banner */}
      <Link
        to="/nfts/$nftId"
        params={{ nftId: 'neon-vessel-552' }}
        className="flex min-h-[430px] flex-col items-center justify-between rounded-xl border border-border-soft bg-gradient-to-b from-primary/15 to-primary/[0.03] p-6 text-center transition-colors hover:border-primary"
      >
        <div className="space-y-1">
          <p className="text-[22px] font-bold tracking-tight text-accent-text">
            NFT EM DESTAQUE
          </p>
          <p className="text-[18px] font-bold text-foreground">OFERTA LIMITADA</p>
        </div>

        <img
          src="/assets/nfts/nft-03.svg"
          alt="Neon Vessel #552 em destaque"
          width={240}
          height={240}
          loading="lazy"
          decoding="async"
          className="size-[220px] rounded-[18px] object-cover shadow-xl"
        />

        <div className="space-y-1">
          <p className="text-sm font-bold text-foreground">Neon Vessel #552</p>
          <p className="text-xs font-bold text-accent-text">Ver edição limitada →</p>
        </div>
      </Link>
    </aside>
  )
}
