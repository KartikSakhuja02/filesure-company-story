import { X } from 'lucide-react'
import { useEffect, useRef, type ReactNode } from 'react'

/** Notes the width of the scrollbar before it goes. Skipped when another window has already hidden it. */
export function holdPage() {
  if (!document.querySelector('dialog[open], [data-film]')) document.documentElement.style.setProperty('--scrollbar', `${innerWidth - document.documentElement.clientWidth}px`)
}

export function Dialog({ open, title, subtitle, onClose, footer, wide, children }: {
  open: boolean; title: string; subtitle?: string; onClose: () => void; footer?: ReactNode; wide?: boolean; children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    if (open && !ref.current?.open) { holdPage(); ref.current?.showModal() }
    if (!open && ref.current?.open) ref.current.close()
  }, [open])
  return (
    <dialog ref={ref} onClose={onClose} onClick={(e) => e.target === ref.current && onClose()} aria-label={title}
      className={`m-auto max-h-[85dvh] w-[calc(100%-2rem)] flex-col overflow-hidden rounded-sm bg-sheet text-ink shadow-2xl backdrop:bg-ink/45 open:flex open:animate-appear backdrop:animate-appear ${wide ? 'max-w-2xl' : 'max-w-xl'}`}>
      <header className="flex items-start justify-between gap-4 border-b border-ink px-4 pt-5 pb-4 sm:px-6">
        <div className="min-w-0">
          <h2 className="font-serif text-item">{title}</h2>
          {subtitle && <p className="mt-0.5 text-note text-muted">{subtitle}</p>}
        </div>
        <button type="button" onClick={onClose} aria-label="Close" className="-mt-1 -mr-2 inline-flex size-9 shrink-0 items-center justify-center rounded-sm text-muted hover:bg-wash hover:text-ink"><X size={18} aria-hidden /></button>
      </header>
      <div className="min-h-0 overflow-y-auto px-4 py-5 sm:px-6">{children}</div>
      <footer className="flex flex-wrap items-center justify-end gap-3 border-t border-line px-4 py-3 sm:px-6">
        {footer}
        <button type="button" onClick={onClose} className="button border-ink bg-ink text-white hover:bg-ink/85">Close</button>
      </footer>
    </dialog>
  )
}

export const Code = ({ children }: { children: string }) => (
  <pre className="overflow-x-auto rounded-xs bg-wash p-4 font-mono text-data">{children}</pre>
)
