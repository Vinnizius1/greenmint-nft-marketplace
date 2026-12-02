import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Link, useLocation, useNavigate } from '@tanstack/react-router'
import {
  Heart,
  LogIn,
  LogOut,
  Menu,
  Package,
  Search,
  ShoppingBag,
  User,
  Wallet,
} from 'lucide-react'
import { toast } from 'sonner'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet'
import { performLogout } from '@/features/auth/auth-service'
import { useCurrentUser } from '@/features/auth/session-store'
import { useCartQuery } from '@/features/cart/use-cart'
import { cn } from '@/shared/lib/utils'
import { OutOfScopeDialog } from './out-of-scope-dialog'

export function SiteHeader() {
  const location = useLocation()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const user = useCurrentUser()
  const { totalQuantity } = useCartQuery()

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [scopeFeature, setScopeFeature] = useState<string | null>(null)

  const pathname = location.pathname
  const isHomeActive = pathname === '/'
  const isMarketActive =
    pathname.startsWith('/nfts') ||
    pathname.startsWith('/cart') ||
    pathname.startsWith('/checkout') ||
    pathname.startsWith('/orders')

  const handleSearchTrigger = () => {
    setMobileMenuOpen(false)
    if (pathname === '/') {
      const searchEl = document.getElementById('catalog-search-input')
      if (searchEl instanceof HTMLInputElement) {
        searchEl.scrollIntoView({ behavior: 'smooth', block: 'center' })
        searchEl.focus()
        return
      }
    }
    void navigate({ to: '/', hash: 'catalogo' })
  }

  const handleLearnClick = () => {
    setMobileMenuOpen(false)
    if (pathname === '/') {
      const blogEl = document.getElementById('diario-da-cunhagem')
      if (blogEl) {
        blogEl.scrollIntoView({ behavior: 'smooth', block: 'start' })
        return
      }
    }
    void navigate({ to: '/', hash: 'diario-da-cunhagem' })
  }

  const handleLogout = async () => {
    setMobileMenuOpen(false)
    await performLogout(queryClient)
    toast.success('Sessão encerrada com segurança.')
    if (
      pathname.startsWith('/profile') ||
      pathname.startsWith('/wallets') ||
      pathname.startsWith('/checkout') ||
      pathname.startsWith('/orders')
    ) {
      void navigate({ to: '/' })
    }
  }

  const initials = user?.displayName
    .split(' ')
    .map((part) => part[0] ?? '')
    .join('')
    .slice(0, 2)
    .toUpperCase()

  return (
    <header className="w-full bg-background">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[60] focus:rounded-[6px] focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:font-bold focus:text-primary-foreground"
      >
        Pular para o conteúdo principal
      </a>

      <div className="mx-auto max-w-[1440px] px-4 pt-5 sm:px-6 lg:px-[120px] lg:pt-6">
        <div className="mx-auto flex max-w-[1200px] items-center justify-between border-b border-primary/30 pb-5">
          {/* Brand Wordmark */}
          <Link
            to="/"
            className="inline-flex h-[34px] items-center text-[14px] font-bold tracking-[0.14em] text-foreground transition-colors hover:text-accent-text"
          >
            KURIO
          </Link>

          {/* Desktop Center Navigation */}
          <nav aria-label="Navegação principal" className="hidden items-center gap-10 md:flex">
            <Link
              to="/"
              className={cn(
                'relative py-1 text-[16px] transition-colors hover:text-accent-text',
                isHomeActive ? 'font-bold text-accent-text' : 'font-normal text-foreground',
              )}
            >
              Início
              {isHomeActive ? (
                <span
                  aria-hidden="true"
                  className="absolute inset-x-0 -bottom-[21px] h-[3px] rounded-full bg-primary"
                />
              ) : null}
            </Link>

            <Link
              to="/"
              hash="catalogo"
              className={cn(
                'relative py-1 text-[16px] transition-colors hover:text-accent-text',
                isMarketActive ? 'font-bold text-accent-text' : 'font-normal text-foreground',
              )}
            >
              Mercado
              {isMarketActive ? (
                <span
                  aria-hidden="true"
                  className="absolute inset-x-0 -bottom-[21px] h-[3px] rounded-full bg-primary"
                />
              ) : null}
            </Link>

            <button
              type="button"
              onClick={() => setScopeFeature('Estúdio de Criadores')}
              className="cursor-pointer py-1 text-[16px] font-normal text-foreground transition-colors hover:text-accent-text"
            >
              Criadores
            </button>

            <button
              type="button"
              onClick={handleLearnClick}
              className="cursor-pointer py-1 text-[16px] font-normal text-foreground transition-colors hover:text-accent-text"
            >
              Aprenda
            </button>
          </nav>

          {/* Right Actions */}
          <div className="flex items-center gap-4 sm:gap-7">
            <button
              type="button"
              onClick={handleSearchTrigger}
              aria-label="Buscar no catálogo"
              className="inline-flex size-9 cursor-pointer items-center justify-center rounded-[6px] text-foreground transition-colors hover:bg-card hover:text-accent-text"
            >
              <Search className="size-5" aria-hidden="true" />
            </button>

            <Link
              to="/cart"
              aria-label={`Carrinho de NFTs com ${totalQuantity} ${totalQuantity === 1 ? 'item' : 'itens'}`}
              className="relative inline-flex size-9 items-center justify-center rounded-[6px] text-foreground transition-colors hover:bg-card hover:text-accent-text"
            >
              <ShoppingBag className="size-5" aria-hidden="true" />
              <span
                data-testid="header-cart-badge"
                className="absolute -top-0.5 -right-0.5 flex size-4 items-center justify-center rounded-full bg-primary text-[10px] font-bold text-primary-foreground ring-2 ring-background"
              >
                {totalQuantity}
              </span>
            </Link>

            {/* Desktop Auth CTA or User Dropdown */}
            <div className="hidden md:block">
              {user ? (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button
                      type="button"
                      data-testid="header-user-menu-trigger"
                      className="flex cursor-pointer items-center gap-2.5 rounded-[6px] border border-border bg-card px-2.5 py-1.5 text-sm font-medium text-foreground transition-colors hover:border-primary/60 hover:text-accent-text"
                    >
                      <Avatar className="size-7">
                        <AvatarImage src={user.avatarUrl} alt={user.displayName} />
                        <AvatarFallback>{initials || 'KR'}</AvatarFallback>
                      </Avatar>
                      <span className="max-w-[130px] truncate">{user.displayName}</span>
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuLabel>
                      <p className="truncate font-bold text-foreground">{user.displayName}</p>
                      <p className="truncate text-[11px] font-normal text-text-muted">
                        @{user.username}
                      </p>
                    </DropdownMenuLabel>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem asChild>
                      <Link to="/profile" search={{ section: 'account' }}>
                        <User className="size-4" aria-hidden="true" />
                        Perfil do colecionador
                      </Link>
                    </DropdownMenuItem>
                    <DropdownMenuItem asChild>
                      <Link to="/wallets">
                        <Wallet className="size-4" aria-hidden="true" />
                        Carteiras
                      </Link>
                    </DropdownMenuItem>
                    <DropdownMenuItem asChild>
                      <Link to="/profile" search={{ section: 'favorites' }}>
                        <Heart className="size-4" aria-hidden="true" />
                        Lista de interesse
                      </Link>
                    </DropdownMenuItem>
                    <DropdownMenuItem asChild>
                      <Link to="/profile" search={{ section: 'orders' }}>
                        <Package className="size-4" aria-hidden="true" />
                        Meus pedidos
                      </Link>
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      onSelect={() => {
                        void handleLogout()
                      }}
                      className="text-destructive focus:text-destructive"
                    >
                      <LogOut className="size-4" aria-hidden="true" />
                      Sair
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              ) : (
                <Button asChild className="h-[35px] min-w-[100px] rounded-[6px] px-4 text-[16px]">
                  <Link to="/login" search={{ redirect: undefined, reason: undefined }}>
                    <LogIn className="size-4" aria-hidden="true" />
                    Entrar
                  </Link>
                </Button>
              )}
            </div>

            {/* Mobile Menu Sheet (< md) */}
            <Sheet open={mobileMenuOpen} onOpenChange={setMobileMenuOpen}>
              <SheetTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  aria-label="Abrir menu de navegação"
                  className="size-9 md:hidden"
                >
                  <Menu className="size-5" aria-hidden="true" />
                </Button>
              </SheetTrigger>
              <SheetContent side="right">
                <SheetHeader>
                  <SheetTitle className="tracking-[0.12em]">KURIO</SheetTitle>
                  <SheetDescription>Navegação e conta do colecionador</SheetDescription>
                </SheetHeader>

                <nav aria-label="Menu móvel" className="mt-4 flex flex-col gap-2">
                  <Link
                    to="/"
                    onClick={() => setMobileMenuOpen(false)}
                    className={cn(
                      'rounded-[6px] px-3 py-2.5 text-base transition-colors hover:bg-secondary',
                      isHomeActive ? 'bg-secondary font-bold text-accent-text' : 'text-foreground',
                    )}
                  >
                    Início
                  </Link>
                  <Link
                    to="/"
                    hash="catalogo"
                    onClick={() => setMobileMenuOpen(false)}
                    className={cn(
                      'rounded-[6px] px-3 py-2.5 text-base transition-colors hover:bg-secondary',
                      isMarketActive ? 'bg-secondary font-bold text-accent-text' : 'text-foreground',
                    )}
                  >
                    Mercado
                  </Link>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false)
                      setScopeFeature('Estúdio de Criadores')
                    }}
                    className="cursor-pointer rounded-[6px] px-3 py-2.5 text-left text-base text-foreground transition-colors hover:bg-secondary"
                  >
                    Criadores
                  </button>
                  <button
                    type="button"
                    onClick={handleLearnClick}
                    className="cursor-pointer rounded-[6px] px-3 py-2.5 text-left text-base text-foreground transition-colors hover:bg-secondary"
                  >
                    Aprenda
                  </button>
                </nav>

                <div className="mt-auto border-t border-border pt-4">
                  {user ? (
                    <div className="space-y-3">
                      <div className="flex items-center gap-3">
                        <Avatar className="size-10">
                          <AvatarImage src={user.avatarUrl} alt={user.displayName} />
                          <AvatarFallback>{initials || 'KR'}</AvatarFallback>
                        </Avatar>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-bold text-foreground">
                            {user.displayName}
                          </p>
                          <p className="truncate text-xs text-text-muted">{user.email}</p>
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <Button
                          asChild
                          variant="outline"
                          size="sm"
                          onClick={() => setMobileMenuOpen(false)}
                        >
                          <Link to="/profile" search={{ section: 'account' }}>
                            Perfil
                          </Link>
                        </Button>
                        <Button
                          asChild
                          variant="outline"
                          size="sm"
                          onClick={() => setMobileMenuOpen(false)}
                        >
                          <Link to="/wallets">Carteiras</Link>
                        </Button>
                      </div>
                      <Button
                        type="button"
                        variant="destructive"
                        className="w-full"
                        onClick={() => void handleLogout()}
                      >
                        <LogOut className="size-4" aria-hidden="true" />
                        Sair da conta
                      </Button>
                    </div>
                  ) : (
                    <div className="flex flex-col gap-2">
                      <Button asChild onClick={() => setMobileMenuOpen(false)}>
                        <Link to="/login" search={{ redirect: undefined, reason: undefined }}>
                          <LogIn className="size-4" aria-hidden="true" />
                          Entrar
                        </Link>
                      </Button>
                      <Button
                        asChild
                        variant="outline"
                        onClick={() => setMobileMenuOpen(false)}
                      >
                        <Link to="/register" search={{ redirect: undefined }}>
                          Criar conta
                        </Link>
                      </Button>
                    </div>
                  )}
                </div>
              </SheetContent>
            </Sheet>
          </div>
        </div>
      </div>

      <OutOfScopeDialog
        open={Boolean(scopeFeature)}
        onOpenChange={(open) => {
          if (!open) setScopeFeature(null)
        }}
        featureTitle={scopeFeature ?? 'Recurso informativo'}
      />
    </header>
  )
}
