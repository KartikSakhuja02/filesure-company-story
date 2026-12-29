import type { ReactNode } from 'react'
import type { CalculationUse, CompanyReport, Filing, Status } from '../pipeline'
import { calculationUse } from '../pipeline/derive'
import { useOpenSource } from './SourceDialog'

/** Heading on the left and content on the right; stacked on small screens. */
export function Section({ id, title, note, aside, children }: { id: string; title: string; note: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="grid gap-4 border-b border-outline-variant pb-8 lg:grid-cols-12 lg:gap-8 lg:pb-10">
      <div className="flex flex-col gap-3 lg:col-span-4">
        <h2 id={`${id}-title`} className="text-headline-lg-mobile lg:text-headline-lg">{title}</h2>
        <p className="text-pretty text-on-surface-variant">{note}</p>
        {aside}
      </div>
      <div className="min-w-0 lg:col-span-8">{children}</div>
    </section>
  )
}

/** Filing IDs that open the filed record. Used beside every figure. */
export function Sources({ ids }: { ids: string[] }) {
  const open = useOpenSource()
  if (ids.length === 0) return null
  return (
    <span className="inline-flex flex-wrap gap-1.5">
      {ids.map((id) => (
        <button key={id} type="button" onClick={() => open(id)} aria-label={`Open filing ${id}`}
          className="rounded-xs bg-primary-container px-2 py-0.5 font-mono text-mono-sm text-primary transition-colors hover:bg-primary/15">
          {id}
        </button>
      ))}
    </span>
  )
}

const GOOD = 'bg-secondary-container text-on-secondary-container'
const BAD = 'bg-error-container text-on-error-container'

/** Rows that reconciliation set aside. */
const SET_ASIDE: Record<Exclude<Status, 'active'>, { text: string; look: string }> = {
  duplicate: { text: 'Duplicate, counted once', look: 'bg-tertiary-container text-on-tertiary-container' },
  superseded: { text: 'Superseded by a revision', look: 'bg-tertiary-container text-on-tertiary-container' },
  conflict: { text: 'Conflicting, not used', look: BAD },
  unreadable: { text: 'Unreadable, not used', look: BAD },
}
/** Accepted rows, by whether their values can feed the figures. */
const ACCEPTED: Record<Exclude<CalculationUse, 'not-selected'>, { text: string; look: string }> = {
  'used': { text: 'Used', look: GOOD },
  'partly-used': { text: 'Partly used, an amount is not usable', look: BAD },
  'withheld': { text: 'Shown as filed, left out of growth', look: BAD },
  'unusable': { text: 'Amounts not usable, left out of figures', look: BAD },
  'shown-only': { text: 'Shown as filed, not used in figures', look: BAD },
}

/** How a row was used. Reconciliation and calculation use are decided separately. */
export function statusOf(report: CompanyReport, f: Filing): { text: string; look: string } {
  if (f.status !== 'active') return SET_ASIDE[f.status]
  const use = calculationUse(f, report.years)
  return use === 'not-selected' ? ACCEPTED['shown-only'] : ACCEPTED[use]
}
