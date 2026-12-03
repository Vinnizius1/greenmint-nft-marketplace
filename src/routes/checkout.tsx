import { createFileRoute } from '@tanstack/react-router'
import { requireAuthenticatedSession } from '@/features/auth/require-auth'

export const Route = createFileRoute('/checkout')({
  beforeLoad: ({ location }) => requireAuthenticatedSession(location.href),
  component: CheckoutPlaceholderPage,
})

function CheckoutPlaceholderPage() {
  return (
    <section className="mx-auto max-w-[1440px] px-4 py-8 sm:px-6 lg:px-[120px] lg:py-12">
      <div className="mx-auto max-w-[1200px]">
        <h1 className="text-2xl font-bold">Pagamento</h1>
      </div>
    </section>
  )
}
