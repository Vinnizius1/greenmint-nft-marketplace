import { useQuery } from '@tanstack/react-query'
import { createFileRoute } from '@tanstack/react-router'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { httpClient } from '@/shared/api/http-client'

interface HealthResponse {
  status: string
  mocked: boolean
  timestamp: string
}

export const Route = createFileRoute('/')({
  component: FoundationHomePage,
})

function FoundationHomePage() {
  const healthQuery = useQuery({
    queryKey: ['health'],
    queryFn: async ({ signal }) => {
      const response = await httpClient.get<HealthResponse>('/health', { signal })
      return response.data
    },
  })

  return (
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col justify-center gap-6 px-6 py-12">
      <div className="space-y-2">
        <p className="text-xs font-medium tracking-wider text-primary uppercase">
          Fatia 0 — Fundação Ativa
        </p>
        <h1 className="text-3xl font-bold tracking-tight">Jungle Gaming NFT Marketplace</h1>
        <p className="text-sm text-muted-foreground">
          Esqueleto base validado com TanStack Router, TanStack Query, Axios, Tailwind v4, shadcn/ui
          e MSW v2 + Socket.IO.
        </p>
      </div>

      <section className="rounded-xl border border-border bg-card p-6">
        <h2 className="text-sm font-semibold">Status da Camada MSW (/api/v1/health)</h2>
        {healthQuery.isPending ? (
          <div className="mt-3 space-y-2">
            <Skeleton className="h-5 w-48" />
            <Skeleton className="h-4 w-64" />
          </div>
        ) : healthQuery.isError ? (
          <p className="mt-3 text-sm text-destructive">
            Erro ao consultar endpoint mockado.
          </p>
        ) : (
          <div className="mt-3 space-y-1 text-sm">
            <p>
              Estado: <span className="font-semibold text-primary">{healthQuery.data.status}</span>
            </p>
            <p className="text-muted-foreground">
              Interceptado por MSW: {healthQuery.data.mocked ? 'Sim' : 'Não'}
            </p>
          </div>
        )}
        <div className="mt-4">
          <Button type="button" onClick={() => void healthQuery.refetch()} size="sm">
            Revalidar Saúde MSW
          </Button>
        </div>
      </section>
    </main>
  )
}
