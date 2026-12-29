import type { ReactNode } from 'react'
import type { CalculationUse, CompanyReport, Filing, Finding, Status } from '../pipeline'
import { calculationUse } from '../pipeline/derive'
import { filedOn } from '../pipeline/format'
import { useFile } from './SourceDialog'

export function Section({ id, title, note, margin, children }: { id: string; title: string; note: string; margin?: ReactNode; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="border-t border-ink pt-6 lg:pt-8">
      <div className="annotated mb-8 lg:mb-10">
        <div>
          <h2 id={`${id}-title`} className="font-serif text-section lg:text-section-lg">{title}</h2>
          <p className="mt-2 max-w-[62ch] text-pretty text-muted">{note}</p>
        </div>
        {margin && <div className="self-end text-note text-muted">{margin}</div>}
      </div>
      {children}
    </section>
  )
}

function IdButton({ id, children, className = '' }: { id: string; children?: ReactNode; className?: string }) {
  const { open } = useFile()
  return (
    <button type="button" onClick={() => open(id)} aria-label={`Open filing ${id}`} className={`group inline-flex min-h-8 items-center gap-2.5 text-left ${className}`}>
      <span className="rounded-xs bg-evidence-wash px-1.5 py-0.5 font-mono text-id text-evidence transition-colors duration-150 group-hover:bg-evidence group-hover:text-white">{id}</span>
      {children}
    </button>
  )
}

/** Keeps a financial year on one line. */
export const Prose = ({ text }: { text: string }) => text.split(/(FY \d{4}-\d{2})/).map((part, i) => (i % 2 ? <span key={i} className="whitespace-nowrap">{part}</span> : part))

/** Filing IDs that open the filed record. */
export function Sources({ ids }: { ids: string[] }) {
  if (ids.length === 0) return null
  return <span className="inline-flex flex-wrap gap-x-2">{ids.map((id) => <IdButton key={id} id={id} />)}</span>
}

/** The evidence margin: each filing with what it is. Narrow screens show the IDs alone, under the text. */
export function Evidence({ ids, children }: { ids: string[]; children?: ReactNode }) {
  const { report } = useFile()
  const about = (id: string) => {
    const f = report?.filings.find((x) => x.id === id && x.status === 'active') ?? report?.filings.find((x) => x.id === id)
    return f ? `${f.form}, ${f.fyRaw ? `FY ${f.fyRaw}` : filedOn(f.filed.iso).replace('Filed', 'filed')}` : ''
  }
  return (
    <div className="margin:border-l margin:border-line margin:pl-5">
      <ul className="flex flex-wrap gap-x-2 margin:block">
        {ids.map((id) => (
          <li key={id} className="flex">
            <IdButton id={id}><span className="hidden text-note text-muted group-hover:text-ink margin:inline">{about(id)}</span></IdButton>
          </li>
        ))}
      </ul>
      {children}
    </div>
  )
}

/** A link to a point that needs checking. */
export const PointLink = ({ finding, children }: { finding: Finding; children?: ReactNode }) => (
  <a href={`#finding-${finding.key}`} className="inline-flex min-h-8 items-center text-note font-medium text-doubt underline decoration-doubt/40 underline-offset-4 hover:decoration-doubt">{children ?? finding.rule}</a>
)

/** Rows that reconciliation set aside. */
const SET_ASIDE: Record<Exclude<Status, 'active'>, { text: string; look: string }> = {
  duplicate: { text: 'Duplicate, counted once', look: 'text-ink' },
  superseded: { text: 'Superseded by a revision', look: 'text-ink' },
  conflict: { text: 'Conflicting, not used', look: 'text-doubt' },
  unreadable: { text: 'Unreadable, not used', look: 'text-doubt' },
}
/** Accepted rows, by whether their values can feed the figures. */
const ACCEPTED: Record<Exclude<CalculationUse, 'not-selected'>, { text: string; look: string }> = {
  'used': { text: 'Used', look: 'text-muted' },
  'partly-used': { text: 'Partly used, an amount is not usable', look: 'text-doubt' },
  'withheld': { text: 'Shown as filed, left out of growth', look: 'text-doubt' },
  'unusable': { text: 'Amounts not usable, left out of figures', look: 'text-doubt' },
  'shown-only': { text: 'Shown as filed, not used in figures', look: 'text-doubt' },
}

/** How a row was used. Reconciliation and calculation use are decided separately. */
export function statusOf(report: CompanyReport, f: Filing): { text: string; look: string } {
  if (f.status !== 'active') return SET_ASIDE[f.status]
  const use = calculationUse(f, report.years)
  return use === 'not-selected' ? ACCEPTED['shown-only'] : ACCEPTED[use]
}
