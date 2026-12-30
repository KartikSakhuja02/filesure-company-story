import { useEffect, useState, type CSSProperties } from 'react'
import { flushSync } from 'react-dom'
import type { CompanyReport, Finding, Kind, TimelineEvent } from '../pipeline'
import { filedOn, plural } from '../pipeline/format'
import { groupBy } from '../pipeline/reconcile'
import { eventClaim } from './claims'
import { Chevron, PointLink, Prose, Sources } from './common'
import { filedId, SETTLED } from './filings'
import { fragmentId } from './fragment'
import { useDrawOnce } from './motion'
import { relationTo } from './years'
import { yearSummary } from './yearSummary'
import { useYear, YearStatus, YearTag } from './YearSelection'

const FILTERS: { label: string; kinds: Kind[] | null }[] = [
  { label: 'All', kinds: null },
  { label: 'Accounts and returns', kinds: ['accounts', 'annual-return'] },
  { label: 'Capital and loans', kinds: ['incorporation', 'allotment', 'loan-registered', 'loan-repaid'] },
  { label: 'Directors', kinds: ['incorporation', 'director-left', 'director-joined'] },
]

export function Timeline({ report }: { report: CompanyReport }) {
  const [filter, setFilter] = useState(FILTERS[0]!)
  // Filtering brings groups back. They have been drawn already, so they return finished.
  const [filtered, setFiltered] = useState(false)
  /** The calendar years whose records are showing. */
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set())
  const pick = (kinds: Kind[] | null) => report.timeline.filter((e) => !kinds || kinds.includes(e.filing.kind))
  const shown = pick(filter.kinds)
  const years = [...groupBy(shown, (e) => e.filing.filed.iso?.slice(0, 4) ?? 'Undated')]
  const allOpen = years.length > 0 && years.every(([y]) => open.has(y))
  const toggle = (year: string) => setOpen((was) => { const next = new Set(was); if (!next.delete(year)) next.add(year); return next })

  // A link to a year shows it first, even if the filter is hiding it, and moves the reader's place there. The marked financial year is not touched.
  useEffect(() => {
    const reveal = () => {
      const id = fragmentId(location.hash)
      const year = report.timeline.map((e) => e.filing.filed.iso?.slice(0, 4) ?? 'Undated').find((y) => filedId(y) === id)
      if (!year) return
      flushSync(() => {
        if (!document.getElementById(id)) { setFilter(FILTERS[0]!); setFiltered(true) }
        setOpen((was) => new Set(was).add(year))
      })
      setTimeout(() => {
        const row = document.getElementById(id)
        row?.scrollIntoView()
        row?.querySelector<HTMLElement>('h3 button')?.focus({ preventScroll: true })
      }, 50)
    }
    const onClick = (e: MouseEvent) => { if ((e.target as Element).closest?.('a[href^="#filed-"]')) setTimeout(reveal) }
    reveal()
    addEventListener('click', onClick)
    addEventListener('popstate', reveal)
    return () => { removeEventListener('click', onClick); removeEventListener('popstate', reveal) }
  }, [report])

  return (
    <>
      <div role="group" aria-label="Filter the timeline" className="mb-2 flex flex-wrap gap-x-6 gap-y-1">
        {FILTERS.map((f) => (
          <button key={f.label} type="button" aria-pressed={f === filter} onClick={() => { setFilter(f); setFiltered(true) }}
            className={`touch min-h-9 border-b-2 text-data ${f === filter ? 'border-ink font-medium' : 'border-transparent text-muted hover:text-ink'}`}>
            {f.label} ({pick(f.kinds).length})
          </button>
        ))}
      </div>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-x-8">
        <YearStatus filings={shown.map((e) => e.filing)} partial={filter.kinds ? 'in this view' : undefined} />
        {years.length > 0 && <button type="button" data-all-records aria-pressed={allOpen} onClick={() => setOpen(allOpen ? new Set() : new Set(years.map(([y]) => y)))} className="touch min-h-9 text-data font-medium underline decoration-control underline-offset-4 hover:decoration-ink">{allOpen ? 'Hide records' : 'Show every record'}</button>}
      </div>
      {shown.length === 0 && <p className="text-muted">{report.timeline.length ? 'No filings of this type.' : 'There are no filings in this dataset.'}</p>}
      <ol className="divide-y divide-line border-t border-line">
        {years.map(([year, events]) => <Year key={year} year={year} events={events} report={report} still={filtered} open={open.has(year)} onToggle={() => toggle(year)} />)}
      </ol>
    </>
  )
}

/**
 * Everything filed in one calendar year: what it adds, in a line, then the records themselves once opened. Where they are open
 * as they come into view, the line is drawn down and each entry settles as the line reaches it.
 */
function Year({ year, events, report, still, open, onToggle }: { year: string; events: TimelineEvent[]; report: CompanyReport; still: boolean; open: boolean; onToggle: () => void }) {
  const { ref, draw } = useDrawOnce<HTMLLIElement>(1200, { rootMargin: '0px 0px -12% 0px' }, still)
  const { fy } = useYear()
  const marked = events.filter((e) => relationTo(e.filing, fy)).length
  const check = events.filter((e) => e.findingKeys.some((k) => !SETTLED.has(report.findings.find((f) => f.key === k)?.rule ?? ''))).length
  const id = `records-${filedId(year)}`
  return (
    <li ref={ref} id={filedId(year)} data-spine={draw}>
      <h3>
        <button type="button" data-folds data-year-row-button aria-expanded={open} aria-controls={id} onClick={onToggle} className="group grid w-full grid-cols-[4rem_minmax(0,1fr)_1.25rem] items-baseline gap-x-3 py-3.5 text-left hover:bg-wash md:grid-cols-[6rem_minmax(0,1fr)_1.25rem] md:gap-x-8">
          <span className="font-serif text-second tabular-nums max-md:text-item"><span className="sr-only">{year === 'Undated' ? '' : 'Filed in '}</span>{year}</span>
          <span className="min-w-0 wrap-anywhere">
            <span data-summary className="text-pretty"><Prose text={yearSummary(report, events)} /></span>
            <span className="mt-0.5 flex flex-wrap gap-x-4 text-note text-muted">
              <span>{plural(events.length, 'filing')}</span>
              {check > 0 && <span className="inline-flex items-center gap-1.5 font-medium text-doubt"><Marker open />{check} to check</span>}
              {marked > 0 && <span className="font-semibold text-ink">{marked} marked for FY {fy}</span>}
            </span>
          </span>
          <Chevron open={open} />
        </button>
      </h3>
      <ol id={id} hidden={!open} data-line className="relative mt-2 mb-6 flex flex-col gap-5 md:ml-32 before:absolute before:inset-y-2 before:left-[4px] before:w-px before:bg-control/60 sm:before:left-[calc(9rem+4px)]">
        {events.map((e, i) => <Event key={e.filing.row} event={e} report={report} index={i} />)}
      </ol>
    </li>
  )
}

/** Solid when nothing about the filing is open. Hollow when a point about it still needs checking. */
const Marker = ({ open, className = '' }: { open?: boolean; className?: string }) => (
  <span aria-hidden data-marker-kind={open ? 'hollow' : 'solid'} className={`size-[9px] shrink-0 rounded-full ring-3 ring-paper ${open ? 'border-2 border-doubt bg-paper' : 'bg-ink'} ${className}`} />
)

function Event({ event: e, report, index }: { event: TimelineEvent; report: CompanyReport; index: number }) {
  const flags = e.findingKeys.map((k) => report.findings.find((f) => f.key === k)).filter((f): f is Finding => !!f)
  const unsettled = flags.some((f) => !SETTLED.has(f.rule))
  return (
    <li data-claim-area style={{ '--i': Math.min(index, 8) } as CSSProperties} className="beside relative margin:grid margin:grid-cols-[minmax(0,1fr)_18.5rem] margin:gap-x-12 pl-7 sm:pl-[calc(9rem+1.75rem)]">
      <div>
        <Marker open={unsettled} className="absolute top-[7px] left-0 sm:left-36" />
        <p className="text-data text-muted tabular-nums sm:absolute sm:left-0 sm:w-36 whitespace-nowrap sm:pt-[3px]">{filedOn(e.filing.filed.iso)}</p>
        <h4 className="text-body font-semibold"><span data-claim>{e.title}</span>{e.filing.status === 'superseded' && ' (superseded)'}{e.filing.status === 'conflict' && ' (conflicting)'} <YearTag filing={e.filing} /></h4>
        <p className="text-data text-balance text-muted" data-claim>{e.detail}</p>
        {flags.length > 0 && <p className="flex flex-wrap gap-x-5">{flags.map((f) => <PointLink key={f.key} finding={f} />)}</p>}
      </div>
      <div className="-mt-1.5 sm:-mt-0.5"><Sources claim={eventClaim(report, e)} /></div>
    </li>
  )
}
