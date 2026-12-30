import { ChevronDown } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { CompanyReport, Finding, Severity } from '../pipeline'
import { plural } from '../pipeline/format'
import { isSerious } from '../pipeline/story'
import { findingClaim } from './claims'
import { Evidence, Prose, Section } from './common'
import { fragmentId } from './fragment'

const LOOK: Record<Severity, { label: string; look: string }> = {
  critical: { label: 'Critical', look: 'bg-doubt text-white' },
  high: { label: 'High', look: 'bg-doubt-wash text-doubt' },
  medium: { label: 'Medium', look: 'bg-wash text-ink' },
  low: { label: 'Low', look: 'bg-wash text-muted' },
  info: { label: 'Note', look: 'bg-wash text-muted' },
}
const AFFECTS = { calculations: 'Affects the figures', timeline: 'Affects the timeline', both: 'Affects the figures and the timeline' }

export function Findings({ report }: { report: CompanyReport }) {
  const { findings } = report
  const [moved, setMoved] = useState(false)
  const [open, setOpen] = useState(() => new Set(findings.filter((f) => f.severity === 'critical').map((f) => f.key)))
  const [all, setAll] = useState(false)
  const shown = all ? findings : findings.filter(isSerious)
  const serious = findings.filter(isSerious).length, rest = findings.length - serious
  const count = !serious || !rest ? plural(findings.length, 'point') : `${plural(findings.length, 'point')}: ${serious} serious, listed first, and ${rest} less serious`

  // A link to a finding reveals it first, even if it is collapsed, hidden or already in the address bar.
  useEffect(() => {
    const reveal = () => {
      const id = fragmentId(location.hash)
      const target = findings.find((f) => `finding-${f.key}` === id)
      if (!target) return
      setOpen((s) => new Set(s).add(target.key))
      if (!isSerious(target)) setAll(true)
      setTimeout(() => {
        const row = document.getElementById(id)
        row?.scrollIntoView()
        row?.querySelector('button')?.focus({ preventScroll: true })
        // A brief tint, so the eye finds the row. Not possible with :target, which misses rows that were hidden.
        if (!matchMedia('(prefers-reduced-motion: reduce)').matches) row?.animate([{ backgroundColor: '#fbf0dc' }, { backgroundColor: '#fbf0dc', offset: 0.5 }, { backgroundColor: 'transparent' }], 1800)
      }, 50)
    }
    const onClick = (e: MouseEvent) => {
      if ((e.target as Element).closest?.('a[href^="#finding-"]')) setTimeout(reveal)
    }
    reveal()
    addEventListener('click', onClick)
    addEventListener('popstate', reveal)
    return () => { removeEventListener('click', onClick); removeEventListener('popstate', reveal) }
  }, [findings])

  return (
    <Section id="checks" title="Needs checking" note={findings.length === 0 ? 'Inconsistencies found by comparing the filings with each other. This is not a judgement of the company.' : `${count}. Found by comparing the filings with each other. Nothing has been corrected.`}
      margin={rest > 0 && (
        <button type="button" aria-expanded={all} onClick={() => setAll(!all)} className="button text-ink">
          {all ? 'Show serious points only' : `Show ${rest} less serious points`}
        </button>
      )}>
      <ol data-moved={moved || undefined} className="divide-y divide-line border-y border-line">
        {shown.length === 0 && <li className="py-5 text-muted">{report.filings.length === 0 ? 'There are no filings to check.' : 'No serious inconsistencies were found between these filings.'}</li>}
        {shown.map((f, i) => {
          const isOpen = open.has(f.key)
          return (
            <li key={f.key} id={`finding-${f.key}`} data-claim-area className="annotated !gap-y-0 pb-3 margin:pb-0">
              <div>
                <h3>
                  <button type="button" aria-expanded={isOpen} aria-controls={`body-${f.key}`} className="group grid w-full grid-cols-[1.75rem_minmax(0,1fr)_1.25rem] items-start gap-x-3 pt-5 pb-3 text-left md:grid-cols-[2rem_5.5rem_minmax(0,1fr)_1.25rem] margin:pb-5"
                    onClick={() => { setMoved(true); setOpen((s) => { const n = new Set(s); if (!n.delete(f.key)) n.add(f.key); return n }) }}>
                    <span className="pt-0.5 font-mono text-data text-muted tabular-nums">{String(i + 1).padStart(2, '0')}</span>
                    <span className="max-md:col-start-2 max-md:row-start-2 max-md:mt-2 md:pt-0.5"><span className={`inline-block rounded-xs px-2 py-0.5 text-note font-semibold ${LOOK[f.severity].look}`}>{LOOK[f.severity].label}</span></span>
                    <span className="max-md:col-start-2 max-md:row-start-1">
                      <span className="block font-serif text-item text-balance underline decoration-transparent underline-offset-4 transition-colors group-hover:decoration-control group-active:decoration-ink"><span data-claim>{f.title}</span></span>
                      <span className="mt-1 block text-note text-muted">{f.certainty === 'suspected' ? 'Suspected, not proven.' : 'Confirmed in the source.'} {AFFECTS[f.affects]}.</span>
                    </span>
                    <ChevronDown size={20} aria-hidden className={`mt-1 text-muted transition-transform duration-(--time-open) max-md:col-start-3 max-md:row-start-1 ${isOpen ? 'rotate-180' : ''}`} />
                  </button>
                </h3>
                {/* Closed means hidden, to the keyboard and screen readers too. The height change is in index.css. */}
                <div id={`body-${f.key}`} hidden={!isOpen} data-fold><div className="min-h-0 overflow-hidden">
                  <div className="flex max-w-[calc(66ch+10rem)] flex-col gap-4 pb-4 pl-10 text-data md:pl-[9rem] margin:pb-7">
                    <p className="text-body text-pretty"><Prose text={f.detail} /></p>
                    <dl className="grid grid-cols-[minmax(0,1fr)] gap-x-6 gap-y-3 sm:grid-cols-[8.5rem_minmax(0,1fr)] [&>dt]:font-semibold sm:[&>dt]:font-medium sm:[&>dt]:text-muted max-sm:[&>dd]:-mt-3">
                      {f.matters && <><dt>Why it matters</dt><dd>{f.matters}</dd></>}
                      {f.notEstablished && <><dt>Still uncertain</dt><dd>{f.notEstablished}</dd></>}
                      <dt>How it was handled</dt><dd>{f.treatment}</dd>
                    </dl>
                    {f.originals.length > 0 && <SourceRows finding={f} />}
                  </div>
                </div></div>
              </div>
              <div className="pl-10 md:pl-[9rem] margin:py-4 margin:pl-0"><Evidence claim={findingClaim(report, f)} /></div>
            </li>
          )
        })}
      </ol>
    </Section>
  )
}

/** The rows exactly as supplied. Closed at first, because the words above already say what they show. */
function SourceRows({ finding: f }: { finding: Finding }) {
  const [open, setOpen] = useState(false)
  const id = `rows-${f.key}`
  return (
    <div>
      <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)} className="touch inline-flex min-h-8 items-center gap-1.5 font-medium underline decoration-control underline-offset-4 hover:decoration-ink">
        <ChevronDown size={16} aria-hidden className={`transition-transform ${open ? 'rotate-180' : ''}`} />{open ? 'Hide' : 'View'} original source {f.originals.length === 1 ? 'row' : `rows (${f.originals.length})`}
      </button>
      <ul id={id} hidden={!open} className="mt-2 divide-y divide-line rounded-xs bg-wash px-3">
        {f.originals.map((o) => <li key={o.row} className="grid gap-x-4 py-2.5 grid-cols-[minmax(0,1fr)] sm:grid-cols-[4rem_minmax(0,1fr)]"><span className="text-note text-muted">Row {o.row}</span><code className="font-mono min-w-0 text-id wrap-anywhere">{o.text.split(/(?<=,)/).map((part, n) => <span key={n} className="inline-block max-w-full">{part}</span>)}</code></li>)}
      </ul>
    </div>
  )
}
