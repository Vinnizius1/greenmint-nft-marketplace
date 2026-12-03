import { Skeleton } from '@/components/ui/skeleton'

export function CartSkeleton() {
  return (
    <div className="grid grid-cols-1 gap-8 lg:grid-cols-12" aria-busy="true" aria-label="Carregando carrinho">
      <div className="space-y-4 lg:col-span-8">
        <div className="rounded-xl border border-border bg-card p-5 space-y-4">
          <div className="hidden grid-cols-12 gap-4 border-b border-border pb-3 md:grid">
            <Skeleton className="col-span-5 h-4 w-24" />
            <Skeleton className="col-span-2 h-4 w-16" />
            <Skeleton className="col-span-2 h-4 w-20" />
            <Skeleton className="col-span-2 h-4 w-16" />
            <Skeleton className="col-span-1 h-4 w-10" />
          </div>
          {[0, 1, 2].map((idx) => (
            <div
              key={idx}
              className="flex flex-col gap-4 border-b border-border/60 py-4 last:border-b-0 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="flex items-center gap-4">
                <Skeleton className="size-[72px] shrink-0 rounded-[12px]" />
                <div className="space-y-2">
                  <Skeleton className="h-5 w-44" />
                  <Skeleton className="h-4 w-28" />
                </div>
              </div>
              <div className="flex items-center gap-4">
                <Skeleton className="h-9 w-28 rounded-[6px]" />
                <Skeleton className="h-5 w-20" />
                <Skeleton className="size-8 rounded-[6px]" />
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="lg:col-span-4">
        <div className="rounded-xl border border-border bg-card p-6 space-y-5">
          <Skeleton className="h-6 w-44" />
          <div className="space-y-2">
            <Skeleton className="h-4 w-36" />
            <Skeleton className="h-10 w-full rounded-[6px]" />
          </div>
          <div className="space-y-3 border-t border-border pt-4">
            <div className="flex justify-between">
              <Skeleton className="h-4 w-20" />
              <Skeleton className="h-4 w-24" />
            </div>
            <div className="flex justify-between">
              <Skeleton className="h-4 w-28" />
              <Skeleton className="h-4 w-20" />
            </div>
            <div className="flex justify-between">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-4 w-20" />
            </div>
            <div className="flex justify-between border-t border-border pt-3">
              <Skeleton className="h-6 w-16" />
              <Skeleton className="h-6 w-28" />
            </div>
          </div>
          <Skeleton className="h-10 w-full rounded-[6px]" />
          <Skeleton className="h-10 w-full rounded-[6px]" />
        </div>
      </div>
    </div>
  )
}
