import { Skeleton } from '@/components/ui/skeleton'

export function NftCardSkeleton() {
  return (
    <div aria-hidden="true" className="flex flex-col gap-3">
      <Skeleton className="h-[300px] w-full rounded-[12px]" />
      <div className="space-y-2 px-0.5">
        <Skeleton className="h-3.5 w-28" />
        <Skeleton className="h-5 w-48" />
        <Skeleton className="h-5 w-24" />
      </div>
    </div>
  )
}
