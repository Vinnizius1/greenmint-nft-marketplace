import { ArrowDownRight } from 'lucide-react'
import { Button } from '@/components/ui/button'

export function HeroSection() {
  const handleExploreClick = () => {
    const catalog = document.getElementById('catalogo')
    if (catalog) {
      catalog.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
  }

  return (
    <section
      aria-labelledby="hero-heading"
      className="mx-auto max-w-[1440px] px-4 pt-8 pb-10 sm:px-6 lg:px-[120px] lg:pt-12 lg:pb-14"
    >
      <div className="mx-auto flex max-w-[1200px] flex-col items-center justify-between gap-10 lg:min-h-[450px] lg:flex-row lg:gap-12">
        <div className="max-w-[600px] space-y-5 text-left">
          <p className="text-[14px] font-medium tracking-[0.06em] text-accent-text">
            Bem-vindo à Kurio
          </p>

          <h1
            id="hero-heading"
            className="text-[30px] leading-[1.28] font-bold tracking-tight text-foreground sm:text-[38px] lg:text-[43px] lg:leading-[66px]"
          >
            SEJA DONO DO FUTURO DA ARTE DIGITAL
          </h1>

          <p className="max-w-[540px] text-[14px] leading-[24px] text-text-secondary">
            Descubra colecionáveis digitais verificados, edições limitadas de criadores independentes
            e atualizações de mercado em tempo real na rede.
          </p>

          <div className="pt-2">
            <Button
              type="button"
              onClick={handleExploreClick}
              className="h-10 w-[148px] rounded-[6px] text-[14px] font-bold tracking-[0.06em]"
            >
              EXPLORAR
              <ArrowDownRight className="size-4" aria-hidden="true" />
            </Button>
          </div>
        </div>

        <div className="relative flex w-full max-w-[450px] shrink-0 items-center justify-center rounded-[24px] border border-border bg-card p-3 shadow-2xl">
          <img
            src="/assets/nfts/hero-showcase.svg"
            alt="Arte digital em destaque da coleção Kurio Genesis"
            width={450}
            height={450}
            fetchPriority="high"
            decoding="async"
            className="aspect-square w-full max-w-[450px] rounded-[18px] object-cover"
          />
        </div>
      </div>
    </section>
  )
}
