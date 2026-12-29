import { ChevronDown } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { Finding, Severity } from '../pipeline'
import { plural } from '../pipeline/format'
import { isSerious } from '../pipeline/story'
import { Section, Sources } from './common'
import { fragmentId } from './fragment'

const LOOK: Record<Severity, { label: string; look: string }> = {
  critical: { label: 'Critical', look: 'bg-error text-on-error' },
  high: { label: 'High', look: 'bg-error-container text-on-error-container' },
  medium: { label: 'Medium', look: 'bg-tertiary-container text-on-tertiary-container' },
  low: { label: 'Low', look: 'bg-surface-container text-on-surface-variant' },
  info: { label: 'For information', look: 'bg-surface-container text-on-surface-variant' },
}
const AFFECTS = { calculations: 'Affects the figures', timeline: 'Affects the timeline', both: 'Affects the figures and the timeline' }

export function Findings({ findings, empty }: { findings: Finding[]; empty: boolean }) {
  const [open, setOpen] = useState(() => new Set(findings.filter((f) => f.severity === 'critical').map((f) => f.key)))
  const [all, setAll] = useState(false)
  const shown = all ? findings : findings.filter(isSerious)
  const rest = findings.length - findings.filter(isSerious).length

  // A link to a finding reveals it first, even if it is collapsed, hidden or already in the address bar.
  useEffect(() => {
    const reveal = () => {
      const id = fragmentId(location.hash)
      const target = findings.find((f) => `finding-${f.key}` === id)
      if (!target) return
      setOpen((s) => new Set(s).add(target.key))
      if (!isSerious(target)) setAll(true)
      setTimeout(() => document.getElementById(id)?.scrollIntoView(), 50)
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
    <Section id="checks" title="Needs checking" note={`${plural(findings.length, 'point')} found by comparing the filings with each other. Nothing has been corrected.`}
      aside={rest > 0 && (
        <button type="button" aria-expanded={all} onClick={() => setAll(!all)} className="card self-start px-3 py-1.5 text-label-md hover:bg-surface-container-low">
          {all ? 'Show serious points only' : `Show ${rest} less serious points`}
        </button>
      )}>
      <ul className="flex flex-col gap-3 lg:gap-4">
        {shown.length === 0 && <li className="card p-5 text-on-surface-variant">{empty ? 'There are no filings to check.' : 'No serious inconsistencies were found.'}</li>}
        {shown.map((f) => {
          const isOpen = open.has(f.key)
          return (
            <li key={f.key} id={`finding-${f.key}`} className={`card ${isSerious(f) ? 'border-error/40' : ''}`}>
              <h3>
                <button type="button" aria-expanded={isOpen} aria-controls={`body-${f.key}`} className="flex w-full items-start justify-between gap-4 p-4 text-left lg:p-5"
                  onClick={() => setOpen((s) => { const n = new Set(s); if (!n.delete(f.key)) n.add(f.key); return n })}>
                  <span className="flex flex-col gap-1.5">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className={`chip ${LOOK[f.severity].look}`}>{LOOK[f.severity].label}</span>
                      <span className="text-body-sm text-on-surface-variant">{f.certainty === 'suspected' ? 'Suspected, not proven.' : 'Confirmed in the source.'} {AFFECTS[f.affects]}.</span>
                    </span>
                    <span className="text-title-md">{f.title}</span>
                  </span>
                  <ChevronDown size={20} aria-hidden className={`shrink-0 text-on-surface-variant transition-transform ${isOpen ? 'rotate-180' : ''}`} />
                </button>
              </h3>
              <div id={`body-${f.key}`} hidden={!isOpen} className="px-4 pb-4 lg:px-5 lg:pb-5">
                <div className="flex flex-col gap-3 border-t border-outline-variant pt-3 text-on-surface-variant">
                  <p className="text-pretty">{f.detail}</p>
                  {f.notEstablished && <p><strong className="font-semibold text-on-surface">Not known:</strong> {f.notEstablished}</p>}
                  <p><strong className="font-semibold text-on-surface">How it is handled:</strong> {f.treatment}</p>
                  {f.originals.length > 0 && (
                    <div>
                      <p className="font-semibold text-on-surface">Original values</p>
                      <ul className="mt-1 flex flex-col gap-1.5">
                        {f.originals.map((o) => <li key={o.row} className="text-body-sm">Row {o.row}: <code className="font-mono text-mono-sm break-words">{o.text}</code></li>)}
                      </ul>
                    </div>
                  )}
                  <Sources ids={f.filingIds} />
                </div>
              </div>
            </li>
          )
        })}
      </ul>
    </Section>
  )
}
