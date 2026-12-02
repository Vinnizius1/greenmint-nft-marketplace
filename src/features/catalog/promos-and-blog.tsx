import { useState } from 'react'
import { ArrowRight, BookOpen } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import type { CatalogSearch } from '@/shared/contracts'

interface PromosAndBlogProps {
  onApplyPreset: (patch: Partial<CatalogSearch>) => void
}

interface EditorialArticle {
  id: string
  date: string
  readTime: string
  title: string
  excerpt: string
  image: string
  summary: string
}

const EDITORIAL_POSTS: readonly EditorialArticle[] = [
  {
    id: 'post-1',
    date: '14 Jul 2026',
    readTime: '4 min de leitura',
    title: 'Como avaliar raridade e proveniência em edições 1/1 e 1/50',
    excerpt: 'Entenda a diferença de escassez on-chain e royalties para criadores independentes.',
    image: '/assets/nfts/nft-04.svg',
    summary:
      'Edições 1/1 carregam exclusividade absoluta, enquanto séries 1/10 e 1/50 permitem acesso mais amplo mantendo verificação de contrato e metadados imutáveis.',
  },
  {
    id: 'post-2',
    date: '19 Jul 2026',
    readTime: '5 min de leitura',
    title: 'Boas práticas de segurança para assinaturas de carteira Web3',
    excerpt: 'Confira endereço de contrato, rede ativa e permissões antes de aprovar qualquer compra.',
    image: '/assets/nfts/nft-07.svg',
    summary:
      'Sempre valide se a rede selecionada no checkout corresponde ao ativo desejado e nunca assine solicitações fora de fluxo de compra confirmado.',
  },
  {
    id: 'post-3',
    date: '23 Jul 2026',
    readTime: '3 min de leitura',
    title: 'Arte generativa em 2026: estética algorítmica e colecionismo',
    excerpt: 'Estúdios independentes combinam código determinístico e curadoria visual.',
    image: '/assets/nfts/nft-11.svg',
    summary:
      'O movimento generativo une matemática e direção de arte para gerar peças únicas verificáveis no momento da cunhagem.',
  },
  {
    id: 'post-4',
    date: '28 Jul 2026',
    readTime: '4 min de leitura',
    title: 'Taxas de rede na Ethereum, Polygon e Solana explicadas',
    excerpt: 'Saiba como a escolha da rede impacta o custo estimado do pedido em ETH.',
    image: '/assets/nfts/nft-15.svg',
    summary:
      'Cada rede possui perfil distinto de liquidação e taxa estimada. No checkout Kurio, a cotação recalcula a taxa dinamicamente antes da confirmação.',
  },
] as const

export function PromosAndBlog({ onApplyPreset }: PromosAndBlogProps) {
  const [selectedArticle, setSelectedArticle] = useState<EditorialArticle | null>(null)

  const jumpToCatalog = (patch: Partial<CatalogSearch>) => {
    onApplyPreset(patch)
    const el = document.getElementById('catalogo')
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
  }

  return (
    <div className="space-y-16 pb-4">
      {/* Promos Row */}
      <section aria-label="Coleções em destaque" className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="flex flex-col justify-between gap-6 rounded-xl border border-border bg-card p-6 sm:flex-row sm:items-center lg:min-h-[240px] lg:p-8">
          <div className="space-y-3">
            <p className="text-xs font-bold tracking-[0.12em] text-accent-text uppercase">
              Curadoria Gênesis
            </p>
            <h2 className="max-w-[290px] text-[22px] leading-snug font-bold text-foreground">
              Lançamentos gênesis de edição limitada
            </h2>
            <Button
              type="button"
              variant="link"
              onClick={() => jumpToCatalog({ tab: 'new', categories: [], page: 1 })}
              className="h-auto p-0 text-[15px] font-bold text-accent-text"
            >
              Explorar
              <ArrowRight className="size-4" aria-hidden="true" />
            </Button>
          </div>
          <img
            src="/assets/nfts/nft-01.svg"
            alt="Lançamentos gênesis"
            width={170}
            height={170}
            loading="lazy"
            decoding="async"
            className="size-[160px] shrink-0 self-center rounded-[16px] object-cover"
          />
        </div>

        <div className="flex flex-col justify-between gap-6 rounded-xl border border-border bg-card p-6 sm:flex-row sm:items-center lg:min-h-[240px] lg:p-8">
          <div className="space-y-3">
            <p className="text-xs font-bold tracking-[0.12em] text-accent-text uppercase">
              Seleção Kurio
            </p>
            <h2 className="max-w-[290px] text-[22px] leading-snug font-bold text-foreground">
              Arte digital selecionada e muito mais
            </h2>
            <Button
              type="button"
              variant="link"
              onClick={() => jumpToCatalog({ categories: ['digital-art'], tab: 'all', page: 1 })}
              className="h-auto p-0 text-[15px] font-bold text-accent-text"
            >
              Explorar
              <ArrowRight className="size-4" aria-hidden="true" />
            </Button>
          </div>
          <img
            src="/assets/nfts/nft-02.svg"
            alt="Arte digital selecionada"
            width={170}
            height={170}
            loading="lazy"
            decoding="async"
            className="size-[160px] shrink-0 self-center rounded-[16px] object-cover"
          />
        </div>
      </section>

      {/* Blog Row (#diario-da-cunhagem) */}
      <section id="diario-da-cunhagem" aria-labelledby="blog-heading" className="space-y-8">
        <div className="flex items-end justify-between border-b border-primary/30 pb-4">
          <div>
            <p className="text-xs font-bold tracking-[0.14em] text-accent-text uppercase">
              Aprenda
            </p>
            <h2 id="blog-heading" className="mt-1 text-[28px] font-bold text-foreground">
              Diário da Cunhagem
            </h2>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {EDITORIAL_POSTS.map((post) => (
            <article
              key={post.id}
              className="flex flex-col justify-between rounded-xl border border-border bg-card p-4 transition-colors hover:border-primary/50"
            >
              <div className="space-y-3">
                <img
                  src={post.image}
                  alt={post.title}
                  width={268}
                  height={160}
                  loading="lazy"
                  decoding="async"
                  className="h-[160px] w-full rounded-[10px] object-cover"
                />
                <p className="text-[12px] text-text-muted">
                  {post.date} · {post.readTime}
                </p>
                <h3 className="text-[15px] leading-snug font-bold text-foreground">{post.title}</h3>
                <p className="text-[13px] leading-relaxed text-text-secondary">{post.excerpt}</p>
              </div>

              <button
                type="button"
                onClick={() => setSelectedArticle(post)}
                className="mt-4 inline-flex cursor-pointer items-center gap-1.5 text-[14px] font-bold text-accent-text hover:underline"
              >
                Ler mais
                <ArrowRight className="size-3.5" aria-hidden="true" />
              </button>
            </article>
          ))}
        </div>
      </section>

      <Dialog
        open={Boolean(selectedArticle)}
        onOpenChange={(open) => {
          if (!open) setSelectedArticle(null)
        }}
      >
        <DialogContent>
          <DialogHeader>
            <div className="flex items-center gap-2 text-xs font-bold text-accent-text uppercase">
              <BookOpen className="size-4" aria-hidden="true" />
              <span>Prévia editorial · Fora do escopo completo</span>
            </div>
            <DialogTitle>{selectedArticle?.title}</DialogTitle>
            <DialogDescription>
              {selectedArticle?.date} · {selectedArticle?.readTime}
            </DialogDescription>
          </DialogHeader>
          <p className="text-sm leading-relaxed text-foreground">{selectedArticle?.summary}</p>
          <p className="rounded-lg border border-border bg-secondary/70 p-3 text-xs text-text-secondary">
            Artigos editoriais completos ficam fora do escopo desta entrega, mantendo foco nos fluxos
            principais do marketplace.
          </p>
          <DialogFooter>
            <Button type="button" onClick={() => setSelectedArticle(null)}>
              Fechar leitura
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
