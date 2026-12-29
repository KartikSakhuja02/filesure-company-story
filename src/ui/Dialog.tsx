import { X } from 'lucide-react'
import { useEffect, useRef, type ReactNode } from 'react'

export function Dialog({ open, title, subtitle, onClose, footer, wide, children }: {
  open: boolean; title: string; subtitle?: string; onClose: () => void; footer?: ReactNode; wide?: boolean; children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    if (open && !ref.current?.open) ref.current?.showModal()
    if (!open && ref.current?.open) ref.current.close()
  }, [open])
  return (
    <dialog ref={ref} onClose={onClose} onClick={(e) => e.target === ref.current && onClose()} aria-label={title}
      className={`m-auto max-h-[85dvh] w-[calc(100%-2rem)] flex-col overflow-hidden rounded-lg border border-outline-variant bg-surface-container-lowest text-on-surface backdrop:bg-primary/40 open:flex ${wide ? 'max-w-2xl' : 'max-w-xl'}`}>
      <header className="flex items-start justify-between gap-4 border-b border-outline-variant px-4 py-4 lg:px-6">
        <div>
          <h2 className="text-headline-md">{title}</h2>
          {subtitle && <p className="text-body-sm text-on-surface-variant">{subtitle}</p>}
        </div>
        <button type="button" onClick={onClose} aria-label="Close" className="inline-flex size-8 shrink-0 items-center justify-center rounded-sm text-on-surface-variant hover:bg-surface-container"><X size={18} aria-hidden /></button>
      </header>
      <div className="min-h-0 overflow-y-auto px-4 py-5 lg:px-6">{children}</div>
      <footer className="flex flex-wrap items-center justify-end gap-3 border-t border-outline-variant bg-surface-container-low px-4 py-3 lg:px-6">
        {footer}
        <button type="button" onClick={onClose} className="rounded-sm bg-primary px-4 py-2 text-label-lg text-on-primary hover:bg-primary/90">Close</button>
      </footer>
    </dialog>
  )
}

export const Code = ({ children }: { children: string }) => (
  <pre className="overflow-x-auto rounded-card border border-outline-variant bg-surface-container-low p-4 font-mono text-mono-sm">{children}</pre>
)
