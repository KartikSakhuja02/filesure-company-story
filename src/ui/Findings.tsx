import { ChevronDown } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { Finding, Severity } from '../pipeline'
import { plural } from '../pipeline/format'
import { isSerious } from '../pipeline/story'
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
      setTimeout(() => {
        const row = document.getElementById(id)
        row?.scrollIntoView()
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
    <Section id="checks" title="Needs checking" note={`${plural(findings.length, 'point')} found by comparing the filings with each other. Nothing has been corrected.`}
      margin={rest > 0 && (
        <button type="button" aria-expanded={all} onClick={() => setAll(!all)} className="button text-ink">
          {all ? 'Show serious points only' : `Show ${rest} less serious points`}
        </button>
      )}>
      <ol className="divide-y divide-line border-y border-line">
        {shown.length === 0 && <li className="py-5 text-muted">{empty ? 'There are no filings to check.' : 'No serious inconsistencies were found.'}</li>}
        {shown.map((f, i) => {
          const isOpen = open.has(f.key)
          return (
            <li key={f.key} id={`finding-${f.key}`} className="annotated !gap-y-0 pb-3 margin:pb-0">
              <div>
                <h3>
                  <button type="button" aria-expanded={isOpen} aria-controls={`body-${f.key}`} className="group grid w-full grid-cols-[1.75rem_minmax(0,1fr)_1.25rem] items-start gap-x-3 pt-5 pb-3 text-left md:grid-cols-[2rem_5.5rem_minmax(0,1fr)_1.25rem] margin:pb-5"
                    onClick={() => setOpen((s) => { const n = new Set(s); if (!n.delete(f.key)) n.add(f.key); return n })}>
                    <span className="pt-0.5 font-mono text-data text-muted tabular-nums">{String(i + 1).padStart(2, '0')}</span>
                    <span className="max-md:col-start-2 max-md:row-start-2 max-md:mt-2 md:pt-0.5"><span className={`inline-block rounded-xs px-2 py-0.5 text-note font-semibold ${LOOK[f.severity].look}`}>{LOOK[f.severity].label}</span></span>
                    <span className="max-md:col-start-2 max-md:row-start-1">
                      <span className="block font-serif text-item text-balance group-hover:underline group-hover:decoration-line group-hover:underline-offset-4">{f.title}</span>
                      <span className="mt-1 block text-note text-muted">{f.certainty === 'suspected' ? 'Suspected, not proven.' : 'Confirmed in the source.'} {AFFECTS[f.affects]}.</span>
                    </span>
                    <ChevronDown size={20} aria-hidden className={`mt-1 text-muted transition-transform duration-150 max-md:col-start-3 max-md:row-start-1 ${isOpen ? 'rotate-180' : ''}`} />
                  </button>
                </h3>
                <div id={`body-${f.key}`} hidden={!isOpen} className="pb-4 pl-10 md:pl-[9rem] margin:pb-7">
                  <div className="flex max-w-[66ch] animate-appear flex-col gap-4 text-data">
                    <p className="text-body text-pretty"><Prose text={f.detail} /></p>
                    {f.notEstablished && <p><strong className="block font-semibold">Not known</strong>{f.notEstablished}</p>}
                    <p><strong className="block font-semibold">How it is handled</strong>{f.treatment}</p>
                    {f.originals.length > 0 && (
                      <div>
                        <p className="font-semibold">Original values</p>
                        <ul className="mt-1.5 divide-y divide-line rounded-xs bg-wash px-3">
                          {f.originals.map((o) => <li key={o.row} className="grid gap-x-4 py-2.5 grid-cols-[minmax(0,1fr)] sm:grid-cols-[4rem_minmax(0,1fr)]"><span className="text-note text-muted">Row {o.row}</span><code className="font-mono min-w-0 text-id wrap-anywhere">{o.text.split(/(?<=,)/).map((part, n) => <span key={n} className="inline-block max-w-full">{part}</span>)}</code></li>)}
                        </ul>
                      </div>
                    )}
                  </div>
                </div>
              </div>
              <div className="pl-10 md:pl-[9rem] margin:py-4 margin:pl-0"><Evidence ids={f.filingIds} /></div>
            </li>
          )
        })}
      </ol>
    </Section>
  )
}
