import { useState } from 'react'
import type { CompanyReport, Finding, Kind, TimelineEvent } from '../pipeline'
import { filedOn } from '../pipeline/format'
import { groupBy } from '../pipeline/reconcile'
import { PointLink, Sources } from './common'

const FILTERS: { label: string; kinds: Kind[] | null }[] = [
  { label: 'All', kinds: null },
  { label: 'Accounts and returns', kinds: ['accounts', 'annual-return'] },
  { label: 'Capital and loans', kinds: ['incorporation', 'allotment', 'loan-registered', 'loan-repaid'] },
  { label: 'Directors', kinds: ['incorporation', 'director-left', 'director-joined'] },
]
/** Settled by the rules. Any other flag is still an open question, so its marker is hollow. */
const SETTLED = new Set(['Revised filing', 'Duplicate filing', 'Date format'])

export function Timeline({ report }: { report: CompanyReport }) {
  const [filter, setFilter] = useState(FILTERS[0]!)
  const pick = (kinds: Kind[] | null) => report.timeline.filter((e) => !kinds || kinds.includes(e.filing.kind))
  const shown = pick(filter.kinds)
  const years = [...groupBy(shown, (e) => e.filing.filed.iso?.slice(0, 4) ?? 'Undated')]
  return (
    <>
      <div role="group" aria-label="Filter the timeline" className="mb-6 flex flex-wrap gap-x-6 gap-y-1">
        {FILTERS.map((f) => (
          <button key={f.label} type="button" aria-pressed={f === filter} onClick={() => setFilter(f)}
            className={`min-h-9 border-b-2 text-data ${f === filter ? 'border-ink font-medium' : 'border-transparent text-muted hover:text-ink'}`}>
            {f.label} ({pick(f.kinds).length})
          </button>
        ))}
      </div>
      {shown.length === 0 && <p className="text-muted">{report.timeline.length ? 'No filings of this type.' : 'There are no filings in this dataset.'}</p>}
      <ol className="divide-y divide-line border-t border-line">
        {years.map(([year, events]) => (
          <li key={year} className="grid gap-x-8 py-5 md:grid-cols-[6rem_minmax(0,1fr)]">
            <h3 className="font-serif text-second tabular-nums max-md:mb-3 md:pt-0.5"><span className="sr-only">{year === 'Undated' ? '' : 'Filed in '}</span>{year}</h3>
            <ol className="relative flex flex-col gap-5 before:absolute before:inset-y-2 before:left-[4px] before:w-px before:bg-control/60 sm:before:left-[calc(9rem+4px)]">
              {events.map((e) => <Event key={e.filing.row} event={e} report={report} />)}
            </ol>
          </li>
        ))}
      </ol>
    </>
  )
}

function Event({ event: e, report }: { event: TimelineEvent; report: CompanyReport }) {
  const flags = e.findingKeys.map((k) => report.findings.find((f) => f.key === k)).filter((f): f is Finding => !!f)
  const unsettled = flags.some((f) => !SETTLED.has(f.rule))
  return (
    <li className="relative grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 margin:grid-cols-[minmax(0,1fr)_18.5rem] margin:gap-x-12 pl-7 sm:pl-[calc(9rem+1.75rem)]">
      <span aria-hidden className={`absolute top-[7px] left-0 size-[9px] rounded-full ring-3 ring-paper sm:left-36 ${unsettled ? 'border-2 border-doubt bg-paper' : 'bg-ink'}`} />
      <div>
        <p className="text-data text-muted tabular-nums sm:absolute sm:left-0 sm:w-36 whitespace-nowrap sm:pt-[3px]">{filedOn(e.filing.filed.iso)}</p>
        <h4 className="text-body font-semibold">{e.title}{e.filing.status === 'superseded' && ' (superseded)'}{e.filing.status === 'conflict' && ' (conflicting)'}</h4>
        <p className="text-data text-balance text-muted">{e.detail}</p>
        {flags.length > 0 && <p className="flex flex-wrap gap-x-5">{flags.map((f) => <PointLink key={f.key} finding={f} />)}</p>}
      </div>
      <div className="-mt-1.5 sm:-mt-0.5"><Sources ids={[e.filing.id]} /></div>
    </li>
  )
}
