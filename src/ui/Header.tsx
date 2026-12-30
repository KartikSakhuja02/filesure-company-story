import { Braces, FileUp, Search, X } from 'lucide-react'
import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { flushSync } from 'react-dom'
import type { CompanyReport } from '../pipeline'
import { plural } from '../pipeline/format'
import { ExportDialog } from './ExportDialog'
import { searchRows } from './Register'
import { reveal } from './reveal'

/** The first four are the short way through. The rest hold the detail, and open when they are chosen. */
const NAV = [['overview', 'Overview'], ['figures', 'Financials'], ['timeline', 'Timeline'], ['checks', 'Findings'], ['story', 'Full account'], ['people', 'People'], ['register', 'Register']] as const
const MAIN = 4

/** The section currently under the header. */
function useCurrentSection(): string {
  const [current, setCurrent] = useState<string>(NAV[0][0])
  useEffect(() => {
    const update = () => {
      const atEnd = innerHeight + scrollY >= document.documentElement.scrollHeight - 2
      const passed = NAV.filter(([id]) => (document.getElementById(id)?.getBoundingClientRect().top ?? Infinity) < 200)
      // The last sections are short while closed, so the page can end before one reaches the top. Then it is the one that was asked for, if it is in view.
      const asked = NAV.slice(passed.length).find(([id]) => `#${id}` === location.hash)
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

export function Header({ report, serious, query, onQuery, onUpload }: { report: CompanyReport; serious: number; query: string; onQuery: (q: string) => void; onUpload: () => void }) {
  const [exporting, setExporting] = useState(false)
  /** On a phone, search takes the place of the section links while it is in use, so the header keeps its height. Wider screens always show it. */
  const [searching, setSearching] = useState(false)
  const box = useRef<HTMLInputElement>(null)
  const opener = useRef<HTMLButtonElement>(null)
  const toggle = () => {
    flushSync(() => setSearching(!searching))
    if (!searching) box.current?.focus()
  }
  const onKey = (e: KeyboardEvent) => {
    // The first Escape clears the words, as in any search box. The next puts search away.
    if (e.key !== 'Escape' || !searching) return
    e.stopPropagation()
    if (query) { e.preventDefault(); onQuery(''); return }
    flushSync(() => setSearching(false))
    opener.current?.focus()
  }
  const current = useCurrentSection()
  const links = useRef<HTMLUListElement>(null)
  // On a narrow screen the row of links scrolls. When the section changes, its link is brought into view: only the row moves, and only if it must.
  useEffect(() => {
    const row = links.current, link = row?.querySelector<HTMLElement>('[aria-current]')
    if (!row || searching || row.scrollWidth <= row.clientWidth) return
    if (!link) return
    const [r, l] = [row.getBoundingClientRect(), link.getBoundingClientRect()]
    if (l.left < r.left + 16 || l.right > r.right - 16) row.scrollLeft += (l.left + l.right - r.left - r.right) / 2
  }, [current, searching])
  const matches = searchRows(report, query).length
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-sheet pt-[env(safe-area-inset-top)]">
      <div className="xl:wide xl:flex xl:items-center xl:gap-7">
        <div className="max-xl:wide flex h-(--bar) items-center gap-2 sm:gap-4 xl:contents">
          <p className="font-serif text-item max-sm:mr-auto">FileSure</p>
          <button ref={opener} type="button" onClick={toggle} aria-expanded={searching} aria-controls="search-form" aria-label={searching ? 'Close search' : query.trim() ? `Search, now showing “${query.trim()}”` : 'Search'}
            className={`button touch pointer-coarse:min-h-9 max-sm:px-2.5 sm:hidden ${query.trim() && !searching ? 'bg-evidence-wash' : ''}`}>
            {searching ? <X size={16} aria-hidden /> : <Search size={16} aria-hidden />}<span className="max-[22rem]:hidden">{searching ? 'Close' : 'Search'}</span>
          </button>
          <form id="search-form" role="search" onKeyDown={onKey} className={`group min-w-0 flex-1 max-sm:absolute max-sm:inset-x-4 max-sm:top-(--bar) max-sm:h-(--links) ${searching ? '' : 'max-sm:hidden'} sm:relative sm:ml-auto sm:max-w-80 xl:order-2 xl:max-w-72`}
            onSubmit={(e) => { e.preventDefault(); showResults(); setSearching(false) }}>
            <div className="relative">
              <label htmlFor="search" className="sr-only">Search the filing register</label>
              <Search size={16} aria-hidden className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-muted" />
              {/* 16px on touch screens: phones zoom the page in on anything smaller. */}
              <input ref={box} id="search" type="search" value={query} onChange={(e) => onQuery(e.target.value)} placeholder="Search by ID, form, year or name"
                className="h-9 w-full rounded-sm border border-control bg-sheet pr-2 pl-8 text-data text-ellipsis placeholder:text-muted pointer-coarse:h-10 pointer-coarse:text-body" />
            </div>
            {query.trim() && (
              // Shown only while searching, because it would otherwise cover the navigation. Keeping focus in the box on press keeps it open for the click.
              <button type="submit" aria-live="polite" onMouseDown={(e) => e.preventDefault()} className="hidden group-focus-within:block absolute z-10 inset-x-0 top-full mt-1 rounded-sm border border-line bg-sheet px-3 py-2.5 text-left text-data shadow-lg hover:bg-wash">
                {matches ? `Show ${plural(matches, 'matching row')} in the register` : 'No matching rows'}
              </button>
            )}
          </form>
          {/* An icon alone on phones, so the header keeps one row. */}
          <button type="button" onClick={onUpload} aria-label="Change file" aria-haspopup="dialog" className="button touch pointer-coarse:min-h-9 max-sm:px-2.5 xl:order-3 xl:-mr-4"><FileUp size={16} aria-hidden /><span className="max-sm:hidden">Change file</span></button>
          <button type="button" onClick={() => setExporting(true)} aria-label="Export JSON" className="button touch pointer-coarse:min-h-9 max-sm:px-2.5 xl:order-3"><Braces size={15} aria-hidden /><span className="max-[22rem]:hidden">Export<span className="max-sm:hidden xl:hidden"> JSON</span></span></button>
        </div>
        <nav aria-label="Sections" className="max-sm:h-(--links) xl:order-1 xl:mr-auto">
          <ul ref={links} className={`max-xl:wide flex gap-6 overflow-x-auto [scrollbar-width:none] xl:gap-5 ${searching ? 'max-sm:hidden' : ''}`}>
            {NAV.map(([id, label], i) => (
              <li key={id} className={i === MAIN ? 'relative pl-6 before:absolute before:top-1/2 before:left-0 before:h-4 before:w-px before:-translate-y-1/2 before:bg-control xl:pl-5' : ''}>
                <a href={`#${id}`} aria-current={current === id ? 'true' : undefined}
                  className={`relative inline-flex h-(--links) items-center gap-1.5 border-b-2 text-data whitespace-nowrap focus-visible:-outline-offset-2 xl:h-(--bar) ${current === id ? 'border-ink font-medium text-ink' : 'border-transparent text-muted after:absolute after:inset-x-0 after:-bottom-0.5 after:h-0.5 after:origin-left after:scale-x-0 after:bg-control after:transition-transform hover:text-ink hover:after:scale-x-100 focus-visible:text-ink active:text-ink active:after:scale-x-100'}`}>
                  {label}
                  {id === 'checks' && serious > 0 && <span className="font-semibold text-doubt tabular-nums">{serious}<span className="sr-only"> serious</span></span>}
                </a>
              </li>
            ))}
          </ul>
        </nav>
      </div>
      <ExportDialog report={report} open={exporting} onClose={() => setExporting(false)} />
    </header>
  )
}
