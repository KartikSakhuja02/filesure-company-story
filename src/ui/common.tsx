import { ChevronDown } from 'lucide-react'
import { type CSSProperties, type ReactNode } from 'react'
import type { CalculationUse, CompanyReport, Filing, Finding, Status } from '../pipeline'
import { calculationUse } from '../pipeline/derive'
import { filedOn } from '../pipeline/format'
import { rowFor, type Claim } from './claims'
import { useEvidence } from './EvidencePanel'
import { useDrawOnce } from './motion'

/** The thin rule above a section. It is drawn as it comes into view. The heading below it never waits. */
function Rule() {
  const { ref, draw } = useDrawOnce<HTMLSpanElement>(700, { rootMargin: '0px 0px -8% 0px' })
  return <span ref={ref} aria-hidden data-rule={draw} className="absolute inset-x-0 -top-px h-px before:block before:h-full before:bg-ink" />
}

export function Section({ id, title, note, margin, className = '', children }: { id: string; title: string; note?: string; margin?: ReactNode; className?: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className={`relative border-t border-transparent pt-6 ${className}`}>
      <Rule />
      <div className="annotated mb-6">
        <div>
          <h2 id={`${id}-title`} tabIndex={-1} data-landing className="font-serif text-second">{title}</h2>
          {note && <p className="mt-1 max-w-[62ch] text-data text-pretty text-muted">{note}</p>}
        </div>
        {margin && <div className="self-end text-note text-muted margin:justify-self-end">{margin}</div>}
      </div>
      {children}
    </section>
  )
}

export const Chevron = ({ open, size = 20 }: { open: boolean; size?: number }) => <ChevronDown size={size} aria-hidden className={`shrink-0 text-muted transition-transform duration-(--time-open) ${open ? 'rotate-180' : ''}`} />

function IdButton({ id, claim, children }: { id: string; claim: Claim; children?: ReactNode }) {
  const { show, active } = useEvidence()
  const on = active === id
  return (
    <button type="button" onClick={(e) => show(claim, id, e.currentTarget)} aria-label={`Open filing ${id}`} aria-haspopup="dialog" className="touch group inline-flex min-h-8 max-w-full min-w-0 flex-wrap items-center gap-x-2.5 text-left">
      <span className={`max-w-full rounded-xs px-1.5 py-0.5 font-mono text-id wrap-anywhere transition-colors group-hover:bg-evidence group-hover:text-on-evidence group-focus-visible:bg-evidence group-focus-visible:text-on-evidence group-active:bg-ink group-active:text-on-evidence ${on ? 'bg-evidence text-on-evidence' : 'bg-evidence-wash text-evidence'}`}>{id}</span>
      {children}
    </button>
  )
}

/** Keeps a financial year on one line. */
export const Prose = ({ text }: { text: string }) => text.split(/(FY \d{4}-\d{2})/).map((part, i) => (i % 2 ? <span key={i} className="whitespace-nowrap">{part}</span> : part))

/**
 * The filings behind a claim. Each opens the evidence panel. The claim's text is the element marked
 * data-claim inside the nearest data-claim-area. `only` limits the list where a column shows just some.
 */
export function Sources({ claim, only }: { claim: Claim; only?: string[] }) {
  const ids = only ?? claim.supports.map((s) => s.id)
  if (ids.length === 0) return null
  return <span className="sources inline-flex max-w-full min-w-0 flex-wrap gap-x-2">{ids.map((id) => <IdButton key={id} id={id} claim={claim} />)}</span>
}

/** One quiet control for the filings behind a claim, however many there are. The panel then lists each with its own part, and opens any of them. */
export function SourceLink({ claim }: { claim: Claim }) {
  const { show } = useEvidence()
  const ids = claim.supports.map((s) => s.id)
  if (ids.length === 0) return null
  return (
    <button type="button" data-filings={ids.join(' ')} aria-haspopup="dialog" onClick={(e) => show(claim, ids[0]!, e.currentTarget)}
      className="touch inline-flex min-h-8 items-center text-note font-medium text-evidence underline decoration-evidence/50 underline-offset-4 hover:decoration-evidence">
      {ids.length === 1 ? 'Source' : `${ids.length} sources`}<span className="sr-only"> for {claim.label}</span>
    </button>
  )
}

/** The evidence margin: each filing with what it is. Narrow screens show the IDs alone, under the text. */
export function Evidence({ claim }: { claim: Claim }) {
  const { report } = useEvidence()
  const about = (id: string) => {
    const f = report && rowFor(report, id)
    return f ? `${f.form}, ${f.fyRaw ? `FY ${f.fyRaw}` : filedOn(f.filed.iso).replace('Filed', 'filed')}` : ''
  }
  return (
    <ul data-divider className="flex flex-wrap gap-x-2 margin:relative margin:block margin:pl-[21px] margin:before:absolute margin:before:inset-y-0 margin:before:left-0 margin:before:w-px margin:before:bg-line">
      {claim.supports.map(({ id }, i) => (
        <li key={id} className="flex max-w-full" style={{ '--i': Math.min(i, 8) } as CSSProperties}>
          <IdButton id={id} claim={claim}><span className="hidden min-w-0 flex-[1_1_8rem] text-note text-muted group-hover:text-ink margin:inline">{about(id)}</span></IdButton>
        </li>
      ))}
    </ul>
  )
}

/** A link to a point that needs checking. */
export const PointLink = ({ finding, children }: { finding: Finding; children?: ReactNode }) => (
  <a href={`#finding-${finding.key}`} className="touch inline-flex min-h-8 items-center text-note font-medium text-doubt underline decoration-doubt/40 underline-offset-4 hover:decoration-doubt active:text-ink">{children ?? finding.rule}</a>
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
