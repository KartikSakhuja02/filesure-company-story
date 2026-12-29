import { useState } from 'react'
import type { CompanyReport, Finding, Kind } from '../pipeline'
import { filedOn } from '../pipeline/format'
import { Sources } from './common'

const FILTERS: { label: string; kinds: Kind[] | null }[] = [
  { label: 'All', kinds: null },
  { label: 'Accounts and returns', kinds: ['accounts', 'annual-return'] },
  { label: 'Capital and loans', kinds: ['incorporation', 'allotment', 'loan-registered', 'loan-repaid'] },
  { label: 'Directors', kinds: ['incorporation', 'director-left', 'director-joined'] },
]
const DOT: Partial<Record<Kind, string>> = {
  'incorporation': 'bg-primary', 'director-left': 'bg-primary', 'director-joined': 'bg-primary',
  'allotment': 'bg-secondary', 'loan-registered': 'bg-secondary', 'loan-repaid': 'bg-secondary',
}
/** Settled by the rules, so shown in amber. Other flags are still open questions, in red. */
const SETTLED = new Set(['Revised filing', 'Duplicate filing', 'Date format'])

export function Timeline({ report }: { report: CompanyReport }) {
  const [filter, setFilter] = useState(FILTERS[0]!)
  const pick = (kinds: Kind[] | null) => report.timeline.filter((e) => !kinds || kinds.includes(e.filing.kind))
  const shown = pick(filter.kinds)
  return (
    <div className="flex flex-col gap-6">
      <div role="group" aria-label="Filter the timeline" className="flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <button key={f.label} type="button" aria-pressed={f === filter} onClick={() => setFilter(f)}
            className={`rounded-full border px-3.5 py-1.5 text-label-md transition-colors ${f === filter ? 'border-primary bg-primary text-on-primary' : 'border-outline-variant bg-surface-container-lowest text-on-surface-variant hover:text-on-surface'}`}>
            {f.label} ({pick(f.kinds).length})
          </button>
        ))}
      </div>
      {shown.length === 0 && <p className="text-on-surface-variant">{report.timeline.length ? 'No filings of this type.' : 'There are no filings in this dataset.'}</p>}
      <ol className="ml-1.5 flex flex-col gap-5 border-l border-outline-variant pl-6 lg:ml-3">
        {shown.map((e) => {
          const flags = e.findingKeys.map((k) => report.findings.find((f) => f.key === k)).filter((f): f is Finding => !!f)
          const dot = flags.some((f) => !SETTLED.has(f.rule)) ? 'bg-error' : flags.length ? 'bg-tertiary' : DOT[e.filing.kind] ?? 'bg-outline'
          return (
            <li key={e.filing.row} className="relative">
              <span aria-hidden className={`absolute top-1.5 -left-[29.5px] size-2.5 rounded-full ${dot}`} />
              <p className="text-body-sm text-on-surface-variant tabular-nums">{filedOn(e.filing.filed.iso)}</p>
              <p className="text-title-md">{e.title}{e.filing.status === 'superseded' && ' (superseded)'}{e.filing.status === 'conflict' && ' (conflicting)'}</p>
              <p className="text-on-surface-variant">{e.detail}</p>
              <div className="mt-1.5 flex flex-wrap items-center gap-2">
                <Sources ids={[e.filing.id]} />
                {flags.map((f) => (
                  <a key={f.key} href={`#finding-${f.key}`} className={`chip hover:underline ${SETTLED.has(f.rule) ? 'bg-tertiary-container text-on-tertiary-container' : 'bg-error-container text-on-error-container'}`}>{f.rule}</a>
                ))}
              </div>
            </li>
          )
        })}
      </ol>
    </div>
  )
}
