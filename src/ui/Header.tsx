import { Braces, ChevronDown, RotateCcw, Search } from 'lucide-react'
import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { flushSync } from 'react-dom'
import type { CompanyReport } from '../pipeline'
import { plural } from '../pipeline/format'
import { ExportDialog } from './ExportDialog'
import { searchRows } from './Register'
import { reveal } from './reveal'

/** The first two are on the page from the start. The rest are parts of the full report, and open when they are chosen. */
const NAV = [['overview', 'Overview'], ['figures', 'Financials'], ['timeline', 'Timeline'], ['checks', 'Findings'], ['story', 'Full account'], ['people', 'People'], ['register', 'Register']] as const

/** The section currently under the header. */
function useCurrentSection(): string {
  const [current, setCurrent] = useState<string>(NAV[0][0])
  useEffect(() => {
    const update = () => {
      const atEnd = innerHeight + scrollY >= document.documentElement.scrollHeight - 2
      // A part of the report that is put away has no place on the page.
      const passed = NAV.filter(([id]) => { const e = document.getElementById(id); return !!e?.checkVisibility() && e.getBoundingClientRect().top < 200 })
      // The last sections are short while closed, so the page can end before one reaches the top. Then it is the one that was asked for, if it is in view.
      const asked = NAV.find(([id]) => `#${id}` === location.hash && !passed.some((p) => p[0] === id) && document.getElementById(id)?.checkVisibility())
      setCurrent((atEnd ? asked ?? passed.at(-1) : passed.at(-1))?.[0] ?? NAV[0][0])
    }
    addEventListener('scroll', update, { passive: true })
    return () => removeEventListener('scroll', update)
  }, [])
  return current
}

/** Goes to the filtered rows and moves focus there, which also puts the match count away. */
function showResults() {
  reveal('register')
  // As a link would. With few matches the page ends before the register reaches the top, and this says where the reader is.
  history.replaceState(null, '', '#register')
  const register = document.getElementById('register')
  // Focus first: the offset for the header is off while the search box has focus.
  register?.querySelector<HTMLElement>('[role="region"]')?.focus({ preventScroll: true })
  register?.scrollIntoView()
}

/** The name, the way to another file, and one menu for everything else: search, each part of the report, and export. */
export function Header({ report, serious, query, origin, onQuery, onUpload, onStartOver }: {
  report: CompanyReport; serious: number; query: string; origin: string; onQuery: (q: string) => void; onUpload: () => void; onStartOver: () => void
}) {
  const [exporting, setExporting] = useState(false)
  const [open, setOpen] = useState(false)
  const opener = useRef<HTMLButtonElement>(null), menu = useRef<HTMLDivElement>(null)
  const current = useCurrentSection()
  const matches = searchRows(report, query).length
  useEffect(() => {
    if (!open) return
    const outside = (e: Event) => { if (!menu.current!.contains(e.target as Node) && !opener.current!.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('focusin', outside)
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('focusin', outside) }
  }, [open])
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== 'Escape' || !open) return
    e.stopPropagation()
    // The first Escape clears the words, as in any search box. The next closes the menu.
    if (query && (e.target as Element).id === 'search') { e.preventDefault(); onQuery(''); return }
    flushSync(() => setOpen(false))
    opener.current?.focus()
  }
  const plain = 'button touch border-transparent bg-transparent px-2.5 sm:px-3.5'
  const item = 'flex min-h-11 w-full items-center gap-2.5 rounded-sm px-3 text-left text-data hover:bg-wash focus-visible:-outline-offset-2'
  return (
    <header onKeyDown={onKey} className="sticky top-0 z-30 border-b border-line bg-paper pt-[env(safe-area-inset-top)]">
      <div className="page relative flex h-(--bar) items-center justify-end gap-1 sm:gap-2">
        <p data-wordmark className="mr-auto text-item">FileSure</p>
        <button type="button" onClick={onUpload} aria-label="Change file" aria-haspopup="dialog" className={plain}>Change file</button>
        <button ref={opener} type="button" onClick={() => setOpen(!open)} aria-expanded={open} aria-controls="report-menu" className={`${plain} -mr-2.5 sm:-mr-3.5`}>
          Report menu{query.trim() && <span className="sr-only">, showing rows that match “{query.trim()}”</span>}<ChevronDown size={16} aria-hidden className={open ? 'rotate-180' : ''} />
        </button>
        <div ref={menu} id="report-menu" hidden={!open} data-menu>
          <form id="search-form" role="search" onSubmit={(e) => { e.preventDefault(); setOpen(false); showResults() }}>
            <label htmlFor="search" className="sr-only">Search the filing register</label>
            <div className="relative">
              <Search size={16} aria-hidden className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted" />
              {/* 16px on touch screens: phones zoom the page in on anything smaller. */}
              <input id="search" type="search" value={query} onChange={(e) => onQuery(e.target.value)} placeholder="ID, form, year or name"
                className="h-11 w-full rounded-sm border border-control bg-sheet pr-2 pl-9 text-data text-ellipsis placeholder:text-muted pointer-coarse:text-body" />
            </div>
            {query.trim() && <button type="submit" aria-live="polite" className={`${item} text-evidence`}>{matches ? `Show ${plural(matches, 'matching row')} in the register` : 'No matching rows'}</button>}
          </form>
          <nav aria-label="Sections">
            <ul>
              {NAV.map(([id, label]) => (
                <li key={id}>
                  <a href={`#${id}`} onClick={() => setOpen(false)} aria-current={current === id ? 'true' : undefined} className={`${item} ${current === id ? 'bg-wash font-medium' : ''}`}>
                    {label}{id === 'checks' && serious > 0 && <span className="font-semibold text-doubt tabular-nums">{serious}<span className="sr-only"> serious</span></span>}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
          <div data-menu-foot>
            <button type="button" onClick={() => { setOpen(false); setExporting(true) }} aria-label="Export JSON" className={item}><Braces size={15} aria-hidden />Export JSON</button>
            <button type="button" onClick={onStartOver} className={item}><RotateCcw size={15} aria-hidden />Start over</button>
            <p role="note" className="px-3 pt-1 pb-2 text-note wrap-anywhere text-muted">{origin}</p>
          </div>
        </div>
      </div>
      <ExportDialog report={report} open={exporting} onClose={() => { setExporting(false); opener.current?.focus() }} />
    </header>
  )
}
