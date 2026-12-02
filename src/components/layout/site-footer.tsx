import { useState, type FormEvent } from 'react'
import { Link } from '@tanstack/react-router'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { OutOfScopeDialog } from './out-of-scope-dialog'

const SOCIAL_LINKS = [
  { id: 'x', label: 'X / Twitter' },
  { id: 'dc', label: 'Discord' },
  { id: 'ig', label: 'Instagram' },
  { id: 'yt', label: 'YouTube' },
  { id: 'gh', label: 'GitHub' },
] as const

export function SiteFooter() {
  const [newsletterEmail, setNewsletterEmail] = useState('')
  const [scopeTopic, setScopeTopic] = useState<string | null>(null)

  const handleNewsletterSubmit = (event: FormEvent) => {
    event.preventDefault()
    const trimmed = newsletterEmail.trim()
    if (!trimmed || !trimmed.includes('@')) {
      toast.error('Informe um e-mail válido para conferir a demonstração.')
      return
    }
    setScopeTopic('Alertas por Newsletter')
  }

  return (
    <footer className="mt-20 w-full bg-background">
      <div className="mx-auto max-w-[1440px] px-4 pb-8 sm:px-6 lg:px-[120px]">
        <div className="mx-auto max-w-[1200px] overflow-hidden rounded-xl border border-border">
          {/* Top 4-column Feature & Newsletter Strip */}
          <div className="grid grid-cols-1 gap-8 bg-card p-6 sm:grid-cols-2 lg:grid-cols-4 lg:gap-0 lg:divide-x lg:divide-primary/30 lg:p-8">
            <div className="flex flex-col items-start gap-4 lg:pr-6">
              <div
                aria-hidden="true"
                className="flex size-[64px] items-center justify-center rounded-full bg-primary text-[24px] font-bold text-primary-foreground"
              >
                W
              </div>
              <div className="space-y-2">
                <h2 className="text-[16px] font-bold text-foreground">Segurança da carteira</h2>
                <p className="text-[13px] leading-relaxed text-text-secondary">
                  Proteja sua carteira e colecione arte digital verificada com confiança.
                </p>
              </div>
            </div>

            <div className="flex flex-col items-start gap-4 lg:px-6">
              <div
                aria-hidden="true"
                className="flex size-[64px] items-center justify-center rounded-full bg-primary text-[24px] font-bold text-primary-foreground"
              >
                C
              </div>
              <div className="space-y-2">
                <h2 className="text-[16px] font-bold text-foreground">Criadores em destaque</h2>
                <p className="text-[13px] leading-relaxed text-text-secondary">
                  Conheça artistas, estúdios e comunidades que moldam a cultura digital na rede.
                </p>
              </div>
            </div>

            <div className="flex flex-col items-start gap-4 lg:px-6">
              <div
                aria-hidden="true"
                className="flex size-[64px] items-center justify-center rounded-full bg-primary text-[24px] font-bold text-primary-foreground"
              >
                D
              </div>
              <div className="space-y-2">
                <h2 className="text-[16px] font-bold text-foreground">Alertas de lançamentos</h2>
                <p className="text-[13px] leading-relaxed text-text-secondary">
                  Receba calendários de cunhagem, novidades de listas de acesso e análises do
                  mercado.
                </p>
              </div>
            </div>

            <div className="flex flex-col justify-between gap-4 lg:pl-6">
              <div className="space-y-3">
                <h2 className="text-[16px] font-bold text-foreground">
                  Antecipe-se ao próximo lançamento
                </h2>
                <form onSubmit={handleNewsletterSubmit} className="flex w-full">
                  <label htmlFor="footer-newsletter-email" className="sr-only">
                    E-mail para novidades
                  </label>
                  <Input
                    id="footer-newsletter-email"
                    type="email"
                    value={newsletterEmail}
                    onChange={(e) => setNewsletterEmail(e.target.value)}
                    placeholder="digite seu e-mail..."
                    className="h-10 rounded-r-none border-r-0 text-[12px]"
                  />
                  <Button
                    type="submit"
                    className="h-10 shrink-0 rounded-l-none px-4 text-[14px] font-bold"
                  >
                    Enviar
                  </Button>
                </form>
              </div>
              <p className="text-[12px] leading-relaxed text-text-muted">
                Receba lançamentos selecionados, histórias de criadores e novidades do mercado.
              </p>
            </div>
          </div>

          {/* Contact Strip */}
          <div className="grid min-h-[88px] grid-cols-1 gap-4 border-y border-border bg-secondary px-6 py-6 sm:grid-cols-2 lg:grid-cols-4 lg:items-center lg:px-8">
            <span className="text-[16px] font-bold tracking-[0.14em] text-foreground">KURIO</span>
            <p className="text-[13px] text-text-secondary">
              Feito para colecionadores, criadores e cultura
            </p>
            <a
              href="mailto:contato@email.com"
              className="text-[14px] text-accent-text hover:underline"
            >
              contato@email.com
            </a>
            <span className="text-[14px] text-foreground lg:text-right">+55 11 4002 8922</span>
          </div>

          {/* Links Matrix */}
          <div className="grid grid-cols-1 gap-8 bg-card p-6 sm:grid-cols-2 lg:grid-cols-4 lg:p-8">
            <div className="space-y-3">
              <h3 className="text-[15px] font-bold text-foreground">Meu perfil</h3>
              <ul className="space-y-2 text-[14px] text-text-secondary">
                <li>
                  <Link
                    to="/profile"
                    search={{ section: 'account' }}
                    className="hover:text-accent-text"
                  >
                    Meu perfil
                  </Link>
                </li>
                <li>
                  <Link
                    to="/profile"
                    search={{ section: 'orders' }}
                    className="hover:text-accent-text"
                  >
                    Minha coleção
                  </Link>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => setScopeTopic('Histórico de Atividade On-Chain')}
                    className="cursor-pointer hover:text-accent-text"
                  >
                    Atividade
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => setScopeTopic('Estúdio do Criador')}
                    className="cursor-pointer hover:text-accent-text"
                  >
                    Estúdio do criador
                  </button>
                </li>
                <li>
                  <Link
                    to="/profile"
                    search={{ section: 'favorites' }}
                    className="hover:text-accent-text"
                  >
                    Lista de interesse
                  </Link>
                </li>
              </ul>
            </div>

            <div className="space-y-3">
              <h3 className="text-[15px] font-bold text-foreground">Central de ajuda</h3>
              <ul className="space-y-2 text-[14px] text-text-secondary">
                <li>
                  <button
                    type="button"
                    onClick={() => setScopeTopic('Central de Ajuda')}
                    className="cursor-pointer hover:text-accent-text"
                  >
                    Central de ajuda
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => setScopeTopic('Guia: Como comprar NFTs')}
                    className="cursor-pointer hover:text-accent-text"
                  >
                    Como comprar NFTs
                  </button>
                </li>
                <li>
                  <Link to="/wallets" className="hover:text-accent-text">
                    Carteira e segurança
                  </Link>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => setScopeTopic('Política do Mercado')}
                    className="cursor-pointer hover:text-accent-text"
                  >
                    Política do mercado
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => setScopeTopic('Canal de Denúncia')}
                    className="cursor-pointer hover:text-accent-text"
                  >
                    Denunciar item
                  </button>
                </li>
              </ul>
            </div>

            <div className="space-y-3">
              <h3 className="text-[15px] font-bold text-foreground">Coleções</h3>
              <ul className="space-y-2 text-[14px] text-text-secondary">
                <li>
                  <Link
                    to="/"
                    search={{ categories: ['digital-art'], page: 1 }}
                    className="hover:text-accent-text"
                  >
                    Arte digital
                  </Link>
                </li>
                <li>
                  <Link
                    to="/"
                    search={{ categories: ['photography'], page: 1 }}
                    className="hover:text-accent-text"
                  >
                    Fotografia
                  </Link>
                </li>
                <li>
                  <Link
                    to="/"
                    search={{ categories: ['music'], page: 1 }}
                    className="hover:text-accent-text"
                  >
                    Música
                  </Link>
                </li>
                <li>
                  <Link
                    to="/"
                    search={{ categories: ['3d-art'], page: 1 }}
                    className="hover:text-accent-text"
                  >
                    Arte 3D
                  </Link>
                </li>
                <li>
                  <Link
                    to="/"
                    search={{ categories: ['utility'], page: 1 }}
                    className="hover:text-accent-text"
                  >
                    Utilidade
                  </Link>
                </li>
              </ul>
            </div>

            <div className="space-y-4">
              <h3 className="text-[15px] font-bold text-foreground">Redes sociais</h3>
              <div className="flex flex-wrap gap-2">
                {SOCIAL_LINKS.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    aria-label={item.label}
                    onClick={() => setScopeTopic(`Canal externo: ${item.label}`)}
                    className="flex size-[30px] cursor-pointer items-center justify-center rounded-[4px] border border-primary/70 text-[10px] font-bold uppercase text-accent-text transition-colors hover:bg-primary hover:text-primary-foreground"
                  >
                    {item.id}
                  </button>
                ))}
              </div>
              <div className="space-y-1.5">
                <p className="text-[12px] text-text-muted">Carteiras compatíveis</p>
                <div className="inline-flex rounded-[6px] border border-border-soft bg-secondary px-3 py-1.5 text-[9px] font-bold tracking-[0.08em] text-accent-text">
                  METAMASK &nbsp;•&nbsp; WALLETCONNECT &nbsp;•&nbsp; COINBASE
                </div>
              </div>
            </div>
          </div>

          {/* Copyright Bottom Strip */}
          <div className="border-t border-border bg-background/80 px-6 py-4 text-center text-[12px] text-text-muted">
            © 2026 Kurio. Propriedade digital para todos.
          </div>
        </div>
      </div>

      <OutOfScopeDialog
        open={Boolean(scopeTopic)}
        onOpenChange={(open) => {
          if (!open) setScopeTopic(null)
        }}
        featureTitle={scopeTopic ?? 'Recurso informativo'}
        description={
          scopeTopic === 'Alertas por Newsletter'
            ? 'O envio de newsletter está desabilitado nesta entrega de simulação para não simular cadastro real sem backend de mensageria.'
            : undefined
        }
      />
    </footer>
  )
}
