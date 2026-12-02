import * as React from 'react'
import { cn } from '@/shared/lib/utils'

export function Skeleton({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>): React.JSX.Element {
  return (
    <div
      aria-hidden="true"
      className={cn('shimmer-skeleton rounded-md', className)}
      {...props}
    />
  )
}
