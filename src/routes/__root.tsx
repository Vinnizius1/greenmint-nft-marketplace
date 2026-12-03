import { lazy, Suspense } from 'react'
import type { QueryClient } from '@tanstack/react-query'
import { createRootRouteWithContext, Link, Outlet, useLocation } from '@tanstack/react-router'
import { Toaster } from 'sonner'
import { SiteFooter } from '@/components/layout/site-footer'
import { SiteHeader } from '@/components/layout/site-header'
import { Button } from '@/components/ui/button'

const LazyEvaluatorScenarioPanel = lazy(async () => {
  const mod = await import('@/features/scenario/evaluator-panel')
  return { default: mod.EvaluatorScenarioPanel }
})

const LazyDevTools = import.meta.env.DEV
  ? lazy(async () => {
      const [{ ReactQueryDevtools }, { TanStackRouterDevtools }] = await Promise.all([
        import('@tanstack/react-query-devtools'),
        import('@tanstack/router-devtools'),
      ])
      return {
        default: () => (
          <>
            <ReactQueryDevtools buttonPosition="bottom-left" />
            <TanStackRouterDevtools position="bottom-right" />
          </>
        ),
      }
    })
  : null

export interface RouterContext {
  queryClient: QueryClient
}

export const Route = createRootRouteWithContext<RouterContext>()({
  component: RootLayout,
  notFoundComponent: RootNotFound,
})

function RootLayout() {
  const location = useLocation()
  const isCleanMode = new URLSearchParams(location.searchStr).get('clean') === '1'

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <SiteHeader />

      <main id="main-content" className="flex-1">
        <Outlet />
      </main>

      <SiteFooter />
      {!isCleanMode ? (
        <Suspense fallback={null}>
          <LazyEvaluatorScenarioPanel />
        </Suspense>
      ) : null}

      <Toaster
        position="bottom-right"
        toastOptions={{
          style: {
            background: '#241612',
            border: '1px solid #55321f',
            color: '#f5f1eb',
          },
        }}
      />

      {LazyDevTools && !isCleanMode ? (
        <Suspense fallback={null}>
          <LazyDevTools />
        </Suspense>
      ) : null}
    </div>
  )
}

function RootNotFound() {
  return (
    <section className="mx-auto flex min-h-[60vh] max-w-xl flex-col items-center justify-center px-4 py-16 text-center">
      <p className="text-xs font-bold tracking-[0.14em] text-accent-text uppercase">Erro 404</p>
      <h1 className="mt-2 text-2xl font-bold text-foreground sm:text-3xl">
        Página não encontrada
      </h1>
      <p className="mt-3 text-sm leading-relaxed text-text-secondary">
        O endereço acessado não existe neste marketplace. Volte para o catálogo principal para
        explorar os NFTs disponíveis.
      </p>
      <Button asChild className="mt-6">
        <Link to="/">Voltar ao início</Link>
      </Button>
    </section>
  )
}
