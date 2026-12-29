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
    <header className="sticky top-0 z-30 border-b border-outline-variant bg-surface-container-lowest">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-2.5 lg:h-16 lg:flex-nowrap lg:px-6 lg:py-0">
        <div className="flex items-center gap-3">
          <span aria-hidden className="flex size-8 items-center justify-center rounded-sm bg-primary text-title-md font-bold text-on-primary">F</span>
          <span className="flex items-baseline gap-2">
            <span className="text-title-md font-bold">FileSure</span>
            <span className="hidden text-body-sm text-on-surface-variant xl:inline">Company filing story</span>
          </span>
        </div>
        <form role="search" className="relative order-last w-full lg:order-none lg:max-w-md lg:flex-1"
          onSubmit={(e) => { e.preventDefault(); document.getElementById('register')?.scrollIntoView() }}>
          <label htmlFor="search" className="sr-only">Search the filing register</label>
          <Search size={17} aria-hidden className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-on-surface-variant" />
          <input id="search" type="search" value={query} onChange={(e) => onQuery(e.target.value)} placeholder="Search by ID, form, year or name"
            className="w-full rounded-sm border border-outline-variant bg-surface-container-low py-1.5 pr-3 pl-9 placeholder:text-on-surface-variant" />
          {query.trim() && (
            <button type="submit" aria-live="polite" className="card absolute inset-x-0 top-full mt-1 px-3 py-2 text-left shadow-md hover:bg-surface-container-low">
              {matches ? `Show ${plural(matches, 'matching row')} in the register` : 'No matching rows'}
            </button>
          )}
        </form>
        <button type="button" onClick={() => setExporting(true)} className="inline-flex items-center gap-2 rounded-sm bg-primary px-3.5 py-2 text-label-lg text-on-primary hover:bg-primary/90">
          <Braces size={16} aria-hidden />Export JSON
        </button>
      </div>
      <nav aria-label="Sections" className="border-t border-outline-variant bg-surface-container-low">
        <ul className="mx-auto flex max-w-7xl gap-6 overflow-x-auto px-4 [scrollbar-width:none] lg:px-6">
          {NAV.map(([id, label]) => (
            <li key={id}>
              <a href={`#${id}`} aria-current={current === id ? 'true' : undefined}
                className={`inline-flex h-10 items-center gap-1.5 border-b-2 text-label-md whitespace-nowrap ${current === id ? 'border-primary text-on-surface' : 'border-transparent text-on-surface-variant hover:text-on-surface'}`}>
                {label}
                {id === 'checks' && serious > 0 && <span className="rounded-xs bg-error-container px-1.5 py-0.5 text-label-sm text-on-error-container">{serious}<span className="sr-only"> serious</span></span>}
              </a>
            </li>
          ))}
        </ul>
      </nav>
      <ExportDialog report={report} open={exporting} onClose={() => setExporting(false)} />
    </header>
  )
}
