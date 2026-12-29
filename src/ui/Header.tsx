import { Braces, Search } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { CompanyReport } from '../pipeline'
import { plural } from '../pipeline/format'
import { ExportDialog } from './ExportDialog'
import { searchRows } from './Register'

const NAV = [['story', 'Story'], ['figures', 'Figures'], ['checks', 'Needs checking'], ['timeline', 'Timeline'], ['people', 'People and capital'], ['register', 'Filing register']] as const

/** The section currently under the header. */
function useCurrentSection(): string {
  const [current, setCurrent] = useState<string>(NAV[0][0])
  useEffect(() => {
    const update = () => {
      const atEnd = innerHeight + scrollY >= document.documentElement.scrollHeight - 2
      const passed = NAV.filter(([id]) => (document.getElementById(id)?.getBoundingClientRect().top ?? Infinity) < 200)
      setCurrent(atEnd ? NAV.at(-1)![0] : (passed.at(-1) ?? NAV[0])[0])
    }
    addEventListener('scroll', update, { passive: true })
    return () => removeEventListener('scroll', update)
  }, [])
  return current
}

export function Header({ report, serious, query, onQuery }: { report: CompanyReport; serious: number; query: string; onQuery: (q: string) => void }) {
  const [exporting, setExporting] = useState(false)
  const current = useCurrentSection()
  const matches = searchRows(report, query).length
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-paper">
      <div className="page flex flex-wrap items-center justify-between gap-x-8 gap-y-2 py-2.5 lg:h-16 lg:flex-nowrap lg:py-0">
        <p className="flex items-baseline gap-3">
          <span className="font-serif text-item">FileSure</span>
          <span className="hidden text-note text-muted lg:inline">Company filing story</span>
        </p>
        <form role="search" className="relative order-last w-full lg:order-none lg:ml-auto lg:max-w-sm"
          onSubmit={(e) => { e.preventDefault(); document.getElementById('register')?.scrollIntoView() }}>
          <label htmlFor="search" className="sr-only">Search the filing register</label>
          <Search size={16} aria-hidden className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted" />
          <input id="search" type="search" value={query} onChange={(e) => onQuery(e.target.value)} placeholder="Search by ID, form, year or name"
            className="h-9 w-full rounded-sm border border-control bg-sheet pr-3 pl-9 text-data placeholder:text-muted" />
          {query.trim() && (
            <button type="submit" aria-live="polite" className="absolute inset-x-0 top-full mt-1 rounded-sm border border-line bg-sheet px-3 py-2.5 text-left text-data shadow-lg hover:bg-wash">
              {matches ? `Show ${plural(matches, 'matching row')} in the register` : 'No matching rows'}
            </button>
          )}
        </form>
        <button type="button" onClick={() => setExporting(true)} className="button"><Braces size={15} aria-hidden />Export JSON</button>
      </div>
      <nav aria-label="Sections">
        <ul className="page flex gap-6 overflow-x-auto [scrollbar-width:none] lg:gap-8">
          {NAV.map(([id, label]) => (
            <li key={id}>
              <a href={`#${id}`} aria-current={current === id ? 'true' : undefined}
                className={`inline-flex h-10 items-center gap-1.5 border-b-2 text-data whitespace-nowrap ${current === id ? 'border-ink font-medium text-ink' : 'border-transparent text-muted hover:text-ink'}`}>
                {label}
                {id === 'checks' && serious > 0 && <span className="font-semibold text-doubt tabular-nums">{serious}<span className="sr-only"> serious</span></span>}
              </a>
            </li>
          ))}
        </ul>
      </nav>
      <ExportDialog report={report} open={exporting} onClose={() => setExporting(false)} />
    </header>
  )
}
