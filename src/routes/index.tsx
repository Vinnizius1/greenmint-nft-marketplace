import { useEffect, useState } from 'react'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet'
import { CatalogFilters } from '@/features/catalog/catalog-filters'
import { HeroSection } from '@/features/catalog/hero-section'
import { NftCard } from '@/features/catalog/nft-card'
import { NftCardSkeleton } from '@/features/catalog/nft-card-skeleton'
import { PromosAndBlog } from '@/features/catalog/promos-and-blog'
import { useCatalogQuery } from '@/features/catalog/use-catalog'
import { useFavoritesQuery } from '@/features/favorites/use-favorites'
import {
  CatalogSearchSchema,
  NETWORK_LABELS,
  NFT_CATEGORY_LABELS,
  parseApiError,
  type CatalogSearch,
  type CatalogSearchInput,
  type NftSort,
  type NftTab,
} from '@/shared/contracts'
import { cn } from '@/shared/lib/utils'

export const Route = createFileRoute('/')({
  validateSearch: {
    types: {} as { input: CatalogSearchInput; output: CatalogSearch },
    parse: (search: unknown): CatalogSearch => CatalogSearchSchema.parse(search),
  },
  component: HomePage,
})

const TAB_OPTIONS: readonly { value: NftTab; label: string }[] = [
  { value: 'all', label: 'Todos os NFTs' },
  { value: 'new', label: 'Novos lançamentos' },
  { value: 'trending', label: 'Em alta' },
]

const SORT_OPTIONS: readonly { value: NftSort; label: string }[] = [
  { value: 'recent', label: 'Listados recentemente' },
  { value: 'price_asc', label: 'Menor preço' },
  { value: 'price_desc', label: 'Maior preço' },
  { value: 'popular', label: 'Mais avaliados' },
]

function HomePage() {
  const search = Route.useSearch()
  const navigate = useNavigate({ from: '/' })

  const [queryInput, setQueryInput] = useState(search.q)
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false)

  const catalogQuery = useCatalogQuery(search)
  const favoritesQuery = useFavoritesQuery()
  const favoriteSet = new Set(favoritesQuery.data?.favoriteIds ?? [])

  useEffect(() => {
    setQueryInput(search.q)
  }, [search.q])

  const updateSearch = (patch: Partial<CatalogSearch>) => {
    void navigate({
      search: (prev) => ({
        ...prev,
        ...patch,
      }),
      replace: false,
    })
  }

  // Debounced search synced to URL state (resets pagination to page 1)
  useEffect(() => {
    const trimmedInput = queryInput.trim()
    if (trimmedInput === search.q.trim()) {
      return
    }
    const timer = setTimeout(() => {
      void navigate({
        search: (prev) => ({
          ...prev,
          q: trimmedInput,
          page: 1,
        }),
      })
    }, 250)
    return () => clearTimeout(timer)
  }, [queryInput, search.q, navigate])

  const clearAllFilters = () => {
    setQueryInput('')
    void navigate({
      search: (prev) => ({
        q: '',
        categories: [],
        networks: [],
        tab: 'all',
        minPrice: undefined,
        maxPrice: undefined,
        sort: 'recent',
        page: 1,
        clean: prev.clean,
      }),
    })
  }

  const hasActiveFilters =
    Boolean(search.q) ||
    search.categories.length > 0 ||
    search.networks.length > 0 ||
    search.tab !== 'all' ||
    Boolean(search.minPrice) ||
    Boolean(search.maxPrice)

  const data = catalogQuery.data
  const items = data?.items ?? []
  const totalPages = data?.totalPages ?? 1
  const currentPage = data?.page ?? search.page

  return (
    <div>
      <HeroSection />

      <section
        id="catalogo"
        aria-label="Catálogo de NFTs"
        className="mx-auto max-w-[1440px] px-4 py-8 sm:px-6 lg:px-[120px] lg:py-12"
      >
        <div className="mx-auto max-w-[1200px] space-y-16">
          <div className="flex flex-col gap-8 lg:flex-row lg:items-start">
            {/* Desktop Left Sidebar (310px) */}
            <div className="hidden w-[310px] shrink-0 lg:block">
              <CatalogFilters
                search={search}
                facets={data?.facets}
                onUpdateSearch={updateSearch}
              />
            </div>

            {/* Right Catalog Area */}
            <div className="min-w-0 flex-1 space-y-6">
              {/* Search & Mobile Filter Trigger */}
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                <div className="relative flex-1">
                  <Search
                    className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-text-muted"
                    aria-hidden="true"
                  />
                  <label htmlFor="catalog-search-input" className="sr-only">
                    Buscar NFTs por nome, coleção, criador ou token
                  </label>
                  <Input
                    id="catalog-search-input"
                    type="search"
                    value={queryInput}
                    onChange={(e) => setQueryInput(e.target.value)}
                    placeholder="Buscar por nome, coleção, criador ou #token..."
                    className="h-11 pr-9 pl-10"
                  />
                  {queryInput ? (
                    <button
                      type="button"
                      aria-label="Limpar busca"
                      onClick={() => {
                        setQueryInput('')
                        updateSearch({ q: '', page: 1 })
                      }}
                      className="absolute top-1/2 right-2.5 -translate-y-1/2 cursor-pointer rounded p-1 text-text-muted hover:text-foreground"
                    >
                      <X className="size-4" aria-hidden="true" />
                    </button>
                  ) : null}
                </div>

                {/* Tablet / Mobile Filter Drawer */}
                <Sheet open={mobileFiltersOpen} onOpenChange={setMobileFiltersOpen}>
                  <SheetTrigger asChild>
                    <Button type="button" variant="outline" className="h-11 lg:hidden">
                      <SlidersHorizontal className="size-4 text-accent-text" aria-hidden="true" />
                      Filtros
                    </Button>
                  </SheetTrigger>
                  <SheetContent side="left">
                    <SheetHeader>
                      <SheetTitle>Filtros do catálogo</SheetTitle>
                      <SheetDescription>
                        Combine coleções, faixa de preço e redes blockchain.
                      </SheetDescription>
                    </SheetHeader>
                    <div className="mt-2">
                      <CatalogFilters
                        search={search}
                        facets={data?.facets}
                        onUpdateSearch={(patch) => {
                          updateSearch(patch)
                        }}
                      />
                    </div>
                  </SheetContent>
                </Sheet>
              </div>

              {/* Active Filter Chips */}
              {hasActiveFilters ? (
                <div
                  aria-label="Filtros ativos"
                  className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-card/60 px-3.5 py-2.5"
                >
                  {search.q ? (
                    <Badge variant="secondary" className="gap-1.5">
                      Busca: &ldquo;{search.q}&rdquo;
                      <button
                        type="button"
                        aria-label="Remover filtro de busca"
                        onClick={() => {
                          setQueryInput('')
                          updateSearch({ q: '', page: 1 })
                        }}
                        className="cursor-pointer hover:text-foreground"
                      >
                        <X className="size-3" aria-hidden="true" />
                      </button>
                    </Badge>
                  ) : null}

                  {search.categories.map((cat) => (
                    <Badge key={cat} variant="secondary" className="gap-1.5">
                      {NFT_CATEGORY_LABELS[cat]}
                      <button
                        type="button"
                        aria-label={`Remover categoria ${NFT_CATEGORY_LABELS[cat]}`}
                        onClick={() =>
                          updateSearch({
                            categories: search.categories.filter((c) => c !== cat),
                            page: 1,
                          })
                        }
                        className="cursor-pointer hover:text-foreground"
                      >
                        <X className="size-3" aria-hidden="true" />
                      </button>
                    </Badge>
                  ))}

                  {search.networks.map((net) => (
                    <Badge key={net} variant="secondary" className="gap-1.5">
                      {NETWORK_LABELS[net]}
                      <button
                        type="button"
                        aria-label={`Remover rede ${NETWORK_LABELS[net]}`}
                        onClick={() =>
                          updateSearch({
                            networks: search.networks.filter((n) => n !== net),
                            page: 1,
                          })
                        }
                        className="cursor-pointer hover:text-foreground"
                      >
                        <X className="size-3" aria-hidden="true" />
                      </button>
                    </Badge>
                  ))}

                  {(search.minPrice || search.maxPrice) ? (
                    <Badge variant="secondary" className="gap-1.5">
                      Preço: {search.minPrice ?? '0'} - {search.maxPrice ?? '∞'} ETH
                      <button
                        type="button"
                        aria-label="Remover filtro de preço"
                        onClick={() =>
                          updateSearch({ minPrice: undefined, maxPrice: undefined, page: 1 })
                        }
                        className="cursor-pointer hover:text-foreground"
                      >
                        <X className="size-3" aria-hidden="true" />
                      </button>
                    </Badge>
                  ) : null}

                  <Button
                    type="button"
                    variant="link"
                    size="sm"
                    onClick={clearAllFilters}
                    className="ml-auto h-auto px-1 text-xs font-bold text-accent-text"
                  >
                    Limpar filtros
                  </Button>
                </div>
              ) : null}

              {/* Toolbar: Tabs + Background Indicator + Sort */}
              <div className="flex flex-col justify-between gap-4 border-b border-primary/30 pb-3 sm:flex-row sm:items-center">
                <div role="tablist" aria-label="Abas do catálogo" className="flex flex-wrap gap-6">
                  {TAB_OPTIONS.map((tab) => {
                    const active = search.tab === tab.value
                    return (
                      <button
                        key={tab.value}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => updateSearch({ tab: tab.value, page: 1 })}
                        className={cn(
                          'relative -mb-[13px] cursor-pointer border-b-2 pb-3 text-[15px] transition-colors',
                          active
                            ? 'border-primary font-bold text-accent-text'
                            : 'border-transparent text-text-secondary hover:text-foreground',
                        )}
                      >
                        {tab.label}
                      </button>
                    )
                  })}
                </div>

                <div className="flex items-center gap-3">
                  {catalogQuery.isFetching && !catalogQuery.isPending ? (
                    <span
                      role="status"
                      aria-live="polite"
                      className="text-xs text-accent-text"
                    >
                      Atualizando...
                    </span>
                  ) : null}

                  <label htmlFor="catalog-sort-select" className="text-[14px] text-text-secondary">
                    Ordenar por:
                  </label>
                  <Select
                    value={search.sort}
                    onValueChange={(value) =>
                      updateSearch({ sort: value as NftSort, page: 1 })
                    }
                  >
                    <SelectTrigger id="catalog-sort-select" className="w-[210px]">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {SORT_OPTIONS.map((option) => (
                        <SelectItem key={option.value} value={option.value}>
                          {option.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {/* Results Status Summary */}
              {data ? (
                <p className="text-xs text-text-muted">
                  Exibindo {items.length} de {data.total}{' '}
                  {data.total === 1 ? 'NFT encontrado' : 'NFTs encontrados'}
                </p>
              ) : null}

              {/* Catalog Grid / Skeleton / Error / Empty */}
              {catalogQuery.isPending ? (
                <div
                  aria-label="Carregando catálogo de NFTs"
                  className="grid grid-cols-1 gap-6 sm:grid-cols-2 xl:grid-cols-3"
                >
                  {Array.from({ length: 9 }).map((_, idx) => (
                    <NftCardSkeleton key={idx} />
                  ))}
                </div>
              ) : catalogQuery.isError ? (
                <div
                  role="alert"
                  className="flex flex-col items-center justify-center gap-4 rounded-xl border border-destructive/60 bg-card px-6 py-12 text-center"
                >
                  <AlertCircle className="size-10 text-destructive" aria-hidden="true" />
                  <div className="space-y-1">
                    <h2 className="text-lg font-bold text-foreground">
                      Falha ao carregar o catálogo
                    </h2>
                    <p className="text-sm text-text-secondary">
                      {parseApiError(catalogQuery.error).message}
                    </p>
                  </div>
                  <Button type="button" onClick={() => void catalogQuery.refetch()}>
                    <RefreshCw className="size-4" aria-hidden="true" />
                    Tentar novamente
                  </Button>
                </div>
              ) : items.length === 0 ? (
                <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-border bg-card px-6 py-14 text-center">
                  <Search className="size-10 text-text-muted" aria-hidden="true" />
                  <h2 className="text-lg font-bold text-foreground">
                    Nenhum NFT encontrado com esses filtros
                  </h2>
                  <p className="max-w-md text-sm text-text-secondary">
                    Tente ajustar sua busca, remover categorias combinadas ou ampliar a faixa de
                    preço em ETH.
                  </p>
                  <Button type="button" onClick={clearAllFilters} className="mt-2">
                    Limpar filtros
                  </Button>
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 xl:grid-cols-3">
                    {items.map((nft) => (
                      <NftCard
                        key={nft.id}
                        nft={nft}
                        isFavorite={favoriteSet.has(nft.id)}
                      />
                    ))}
                  </div>

                  {/* Pagination */}
                  {totalPages > 1 ? (
                    <nav
                      aria-label="Paginação do catálogo"
                      className="flex flex-wrap items-center justify-center gap-2 pt-4"
                    >
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        disabled={currentPage <= 1}
                        aria-label="Página anterior"
                        onClick={() => updateSearch({ page: Math.max(1, currentPage - 1) })}
                        className="size-[35px] rounded-[4px]"
                      >
                        <ChevronLeft className="size-4" aria-hidden="true" />
                      </Button>

                      {Array.from({ length: totalPages }).map((_, idx) => {
                        const pageNumber = idx + 1
                        const active = pageNumber === currentPage
                        return (
                          <button
                            key={pageNumber}
                            type="button"
                            aria-current={active ? 'page' : undefined}
                            aria-label={`Página ${pageNumber}`}
                            onClick={() => updateSearch({ page: pageNumber })}
                            className={cn(
                              'flex size-[35px] cursor-pointer items-center justify-center rounded-[4px] text-sm transition-colors',
                              active
                                ? 'bg-primary font-bold text-primary-foreground'
                                : 'border border-border bg-card text-text-secondary hover:border-primary hover:text-accent-text',
                            )}
                          >
                            {pageNumber}
                          </button>
                        )
                      })}

                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        disabled={currentPage >= totalPages}
                        aria-label="Próxima página"
                        onClick={() =>
                          updateSearch({ page: Math.min(totalPages, currentPage + 1) })
                        }
                        className="size-[35px] rounded-[4px]"
                      >
                        <ChevronRight className="size-4" aria-hidden="true" />
                      </Button>
                    </nav>
                  ) : null}
                </>
              )}
            </div>
          </div>

          <PromosAndBlog onApplyPreset={updateSearch} />
        </div>
      </section>
    </div>
  )
}
