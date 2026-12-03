import { useEffect, useRef } from 'react'
import { Info } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'

interface OutOfScopeDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  featureTitle: string
  description?: string
}

export function OutOfScopeDialog({
  open,
  onOpenChange,
  featureTitle,
  description,
}: OutOfScopeDialogProps) {
  const openerRef = useRef<HTMLElement | null>(null)

  useEffect(() => {
    if (open && document.activeElement instanceof HTMLElement) {
      openerRef.current = document.activeElement
    }
  }, [open])

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        onCloseAutoFocus={(event) => {
          const target = openerRef.current
          if (target && document.contains(target)) {
            event.preventDefault()
            target.focus()
          }
        }}
      >
        <DialogHeader>
          <div className="flex items-center gap-2.5 text-accent-text">
            <Info className="size-5 shrink-0" aria-hidden="true" />
            <DialogTitle>{featureTitle}</DialogTitle>
          </div>
          <DialogDescription>
            {description ??
              'Esta seção auxiliar faz parte da navegação visual do layout Kurio, mas está fora do escopo funcional da entrega (páginas editoriais, estúdio de criadores, atividade on-chain e central de suporte).'}
          </DialogDescription>
        </DialogHeader>
        <div className="rounded-lg border border-border bg-secondary/70 p-3 text-xs text-text-secondary">
          Você pode explorar normalmente os fluxos principais de descoberta, detalhes de NFT,
          favoritos, carrinho, conta do colecionador, carteiras e compra simulada.
        </div>
        <DialogFooter>
          <Button type="button" onClick={() => onOpenChange(false)}>
            Entendi
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
