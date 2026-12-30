import { ChevronDown, X } from 'lucide-react'
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import type { CompanyReport, Money } from '../pipeline'
import { calculationUse } from '../pipeline/derive'
import { filedOn, formatDate, formatFiled, formatInr, plural } from '../pipeline/format'
import { basis, conversion, exclusion, repeated, rowFor, standing, warnings, type Claim } from './claims'
import { statusOf } from './common'
import { Code } from './Dialog'
import { claimNear, film, useTrail } from './useTrail'

interface Evidence {
  report: CompanyReport | null
  /** The filing now shown in the panel. */
  active: string | null
  show: (claim: Claim, id: string, reference: HTMLElement) => void
}
const EvidenceContext = createContext<Evidence>({ report: null, active: null, show: () => {} })
export const useEvidence = () => useContext(EvidenceContext)

export function EvidenceProvider({ report, children }: { report: CompanyReport; children: ReactNode }) {
  const [trace, setTrace] = useState<{ claim: Claim; id: string; visit: number; onPage: string } | null>(null)
  const [open, setOpen] = useState(false)
  const panel = useRef<HTMLDialogElement>(null)
  const path = useRef<SVGPathElement>(null)
  const claim = useRef<HTMLElement[]>([])
  /** Where the reader was, so closing returns them there. */
  const origin = useRef<{ reference: HTMLElement; scroll: number } | null>(null)
  const active = open ? trace?.id ?? null : null

  const value = useMemo(() => ({
    report, active,
    show: (c: Claim, id: string, reference: HTMLElement) => {
      claim.current = claimNear(reference)
      origin.current = { reference, scroll: scrollY }
      const onPage = claim.current.map((e) => e.textContent).join(' ').replace(/\s+/g, ' ').trim()
      setTrace((t) => ({ claim: c, id, onPage, visit: (t?.visit ?? 0) + 1 }))
      setOpen(true)
    },
  }), [report, active])

  useTrail({ open, visit: trace?.visit ?? 0, id: active, claim, panel, path })

  const started = useRef(0)
  useEffect(() => {
    if (!open || !active || !trace) return
    const first = started.current !== trace.visit
    started.current = trace.visit
    // When the panel covers the claim, the reader starts at its copy of the claim.
    if (first && panel.current?.hasAttribute('data-alone')) { panel.current.querySelector<HTMLElement>('[data-said]')?.focus({ preventScroll: true }); return }
    const row = panel.current?.querySelector<HTMLElement>('[data-active]')
    const list = row?.closest<HTMLElement>('[data-scroll]')
    row?.querySelector('button')?.focus({ preventScroll: true })
    // Brings the chosen filing up when a long list would leave it below the fold.
    if (row && list && row.getBoundingClientRect().top - list.getBoundingClientRect().top > list.clientHeight * 0.45) list.scrollTop += row.getBoundingClientRect().top - list.getBoundingClientRect().top - 12
  }, [open, active, trace?.visit])

  /** The reader is going somewhere else on the page, so the old position is not restored. */
  const leave = () => { origin.current = null; close() }
  // All in one step, not on the dialog's close event: that comes late, and could undo a panel opened meanwhile.
  function close() {
    const from = origin.current
    origin.current = null
    panel.current?.close()
    flushSync(() => setOpen(false))
    if (!from?.reference.isConnected) return
    from.reference.focus({ preventScroll: true })
    scrollTo({ top: from.scroll })
  }

  // The page header stays usable while the panel is open, so the panel is not modal and handles these itself.
  useEffect(() => {
    if (!open) return
    const box = panel.current!
    const onKey = (e: KeyboardEvent) => {
      if (document.querySelector('dialog:modal')) return // the export window handles its own keys
      if (e.key === 'Escape') { e.preventDefault(); close() }
      if (e.key !== 'Tab') return
      // Tab moves through the header and the panel, and skips the page between them.
      const stops = [film() ?? document.querySelector('header')!, box].map((area) => [...area.querySelectorAll<HTMLElement>('button, a[href], input')].filter((x) => x.checkVisibility() && !x.matches(':disabled')))
      const [header, own] = stops as [HTMLElement[], HTMLElement[]]
      const now = document.activeElement
      const [ends, starts] = e.shiftKey ? [[header[0], own[0]], [own.at(-1), header.at(-1)]] : [[header.at(-1), own.at(-1)], [own[0], header[0]]]
      const next = now === ends[0] ? starts[0] : now === ends[1] ? starts[1] : [...header, ...own].some((x) => x === now) ? null : own[0]
      if (next) { e.preventDefault(); next.focus() }
    }
    const onClick = (e: MouseEvent) => {
      const on = e.target as Element
      if (on.closest('dialog, [aria-haspopup="dialog"]')) return
      if (on.closest('header')) { if (on.closest('a')) leave() } else if (on.closest('a, button, summary, [data-years]')) leave()
      else close()
    }
    // A search can filter out the very row being traced.
    const onInput = () => setTimeout(() => { if (origin.current && !origin.current.reference.isConnected) leave() })
    document.addEventListener('keydown', onKey)
    document.addEventListener('click', onClick)
    document.addEventListener('submit', leave)
    document.addEventListener('input', onInput)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('click', onClick)
      document.removeEventListener('submit', leave)
      document.removeEventListener('input', onInput)
    }
  }, [open])

  return (
    <EvidenceContext value={value}>
      {children}
      <svg aria-hidden data-trail className="pointer-events-none fixed inset-0 z-20 size-full overflow-visible">
        {/* Pale over the green opening, green over the page below it. useTrail.ts moves the change to where the opening ends. */}
        <linearGradient id="trail" gradientUnits="userSpaceOnUse" x1={0} x2={0} y1={0} y2={1}><stop stopColor="var(--color-evidence-pale)" /><stop offset={1} stopColor="var(--color-evidence)" /></linearGradient>
        <path ref={path} pathLength={1} strokeDasharray="1 1" fill="none" stroke="url(#trail)" strokeWidth={1.5} />
      </svg>
      <dialog ref={panel} className="evidence" aria-labelledby="evidence-title">
        {trace && <Panel key={trace.visit} report={report} claim={trace.claim} id={trace.id} onPage={trace.onPage} onPick={(id) => setTrace({ ...trace, id })} onClose={close} onLeave={leave} />}
      </dialog>
    </EvidenceContext>
  )
}

function Panel({ report, claim, id, onPage, onPick, onClose, onLeave }: { report: CompanyReport; claim: Claim; id: string; onPage: string; onPick: (id: string) => void; onClose: () => void; onLeave: () => void }) {
  const many = claim.supports.length > 1
  return (
    <>
      <header className="flex items-center justify-between gap-4 border-b shrink-0 border-line py-1.5 pr-3 pl-5">
        <h2 id="evidence-title" className="text-data font-semibold">Evidence{many && <span className="font-normal text-muted"> from {claim.supports.length} filings</span>}</h2>
        <button type="button" onClick={onClose} aria-label="Close evidence" className="inline-flex size-11 shrink-0 items-center justify-center rounded-sm text-muted hover:bg-wash hover:text-ink"><X size={18} aria-hidden /></button>
      </header>
      <div data-scroll className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <div className="min-w-0 px-5 pt-4 pb-5">
          <div data-said tabIndex={-1} className="font-serif text-[1.0625rem] leading-6 text-pretty focus-visible:outline-none">
            <p className="mb-0.5 font-sans text-note text-muted">{claim.label}</p>
            <p data-short>{claim.text}</p>
            {/* Shown instead when the panel covers the page: the words exactly as the page has them. */}
            <p data-whole>{onPage}</p>
          </div>
          {claim.working?.map((w) => <p key={w} className="mt-2 text-note text-muted tabular-nums"><span className="font-medium text-ink">Worked out as </span>{w}</p>)}
          <p className="mt-2 text-note font-medium">{basis(claim)}</p>
        </div>
        <ol className="border-t border-line">
          {claim.supports.map((s) => {
            const on = s.id === id
            return (
              <li key={s.id} data-active={on || undefined} className={`border-b border-line border-l-3 transition-colors ${on ? 'border-l-evidence bg-evidence-wash/45' : 'border-l-transparent'}`}>
                <h3>
                  <button type="button" aria-expanded={on} disabled={on && !many} onClick={() => !on && onPick(s.id)} className={`flex w-full flex-wrap items-start gap-x-3 gap-y-1 py-3 pr-4 pl-4 text-left focus-visible:-outline-offset-3 disabled:cursor-default ${on ? '' : 'hover:bg-wash'}`}>
                    <span className={`max-w-full rounded-xs px-1.5 py-0.5 font-mono text-id wrap-anywhere ${on ? 'bg-evidence text-white' : 'bg-evidence-wash text-evidence'}`}>{s.id}</span>
                    <span className="min-w-0 flex-[1_1_10rem] text-data font-normal text-pretty"><span className="sr-only">Supports: </span>{s.role}</span>
                    {many && <ChevronDown size={16} aria-hidden className={`mt-0.5 shrink-0 text-muted transition-transform ${on ? 'rotate-180' : ''}`} />}
                  </button>
                </h3>
                {on && <Record key={s.id} report={report} id={s.id} onLeave={onLeave} />}
              </li>
            )
          })}
        </ol>
      </div>
    </>
  )
}

/** One filing: what was filed, how it was read and how it was used. */
function Record({ report, id, onLeave }: { report: CompanyReport; id: string; onLeave: () => void }) {
  const [raw, setRaw] = useState(false)
  const f = rowFor(report, id)
  if (!f) return null
  const rows = report.filings.filter((x) => x.id === id)
  const flags = warnings(report, id)
  const again = repeated(report, id)
  const doubt = exclusion(report, f)
  const year = report.years.find((y) => y.filing?.row === f.row)
  const amounts = ([['Revenue', f.revenue], ['Profit', f.profit], ['Amount', f.amount]] as const).filter((a): a is [typeof a[0], Money] => !!a[1])
  const other: [string, string | undefined][] = [
    ['Financial year', f.fyRaw ?? undefined], ['Lender', f.lender], ['Shares', f.shares?.toLocaleString('en-IN')], ['Shareholders', f.shareholders?.toString()], ['Directors', f.directors?.join(', ')], ['Director', f.name],
  ]
  return (
    <div className="animate-appear px-4 pb-5 text-data">
      <dl className="grid grid-cols-[7rem_minmax(0,1fr)] gap-x-3 gap-y-1.5">
        <Fact name="Form">{f.form}</Fact>
        <Fact name="Filing date">{f.filed.iso ? formatDate(f.filed.iso) : filedOn(null)}</Fact>
        {other.map(([name, text]) => text && <Fact key={name} name={name}>{text}</Fact>)}
        {again ? (
          <>
            <Fact name="How supplied">{again.summary}{flags.length > 0 && ` ${plural(flags.length, 'warning')} below.`}</Fact>
            <Fact name="Source rows">
              <ul className="grid grid-cols-[minmax(0,1fr)] gap-1.5">
                {again.rows.map((x) => (
                  <li key={x.row} data-source-row={x.row}>Row {x.row} <Standing>{x.label}</Standing><span className="mt-0.5 block text-note text-muted">{x.text}</span></li>
                ))}
              </ul>
            </Fact>
          </>
        ) : (
          <Fact name="Status">
            <span className="flex flex-wrap gap-1.5">
              <Standing>{standing(report, f).label}</Standing>
              {flags.length > 0 && <span className="rounded-xs bg-doubt px-1.5 py-0.5 text-note font-semibold text-white">Flagged</span>}
            </span>
            <span className="mt-1 block text-note text-muted">Row {f.row}. {standing(report, f).text}</span>
          </Fact>
        )}
      </dl>

      {amounts.length > 0 && (
        <Part title="Amounts">
          <dl className="grid grid-cols-[minmax(0,1fr)] gap-3">
            {amounts.map(([name, m]) => (
              <div key={name}>
                <dt className="text-note text-muted">{name}, as filed</dt>
                <dd className={`font-mono text-[1.0625rem] font-medium ${doubt ? 'text-doubt' : (m.inr ?? 0) < 0 ? 'text-loss' : ''}`}>{formatFiled(m)}</dd>
                <dd className="mt-0.5 text-note text-muted tabular-nums">{conversion(m)}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-2 text-note text-muted">The filed amount is never changed.</p>
        </Part>
      )}

      <Part title="How it was read and used">
        <ul className="grid grid-cols-[minmax(0,1fr)] gap-1.5">
          {rows.filter((x) => x.filed.format === 'dmy').map((x) => <li key={x.row}>Row {x.row}: the date “{x.filed.raw}” was read as {formatDate(x.filed.iso)}, day first.</li>)}
          <li>{doubt ?? (calculationUse(f, report.years) !== 'used' ? `${statusOf(report, f).text}.` : year ? 'Used in the yearly figures.' : 'Used as filed.')}</li>
          {doubt && year?.hypothesis && <li className="text-doubt">If the unit were {year.hypothesis.unit}, revenue would be {formatInr(year.hypothesis.revenue)}{year.hypothesis.profit !== null && ` and profit ${formatInr(year.hypothesis.profit)}`}. This is unverified and not used.</li>}
        </ul>
      </Part>

      {flags.length > 0 && (
        <Part title="Warnings">
          <ul className="grid grid-cols-[minmax(0,1fr)] gap-2">
            {flags.map((x) => (
              <li key={x.key} className="border-l-2 border-doubt pl-3">
                <a href={`#finding-${x.key}`} onClick={onLeave} className="font-medium text-doubt underline decoration-doubt/40 underline-offset-4 hover:decoration-doubt">{x.title}</a>
                <span className="mt-0.5 block text-note text-muted">{x.detail}</span>
              </li>
            ))}
          </ul>
        </Part>
      )}

      <button type="button" aria-expanded={raw} onClick={() => setRaw(!raw)} className="button mt-4 bg-sheet">{raw ? 'Hide' : 'Show'} original JSON</button>
      {raw && <div className="mt-3 grid animate-appear grid-cols-[minmax(0,1fr)] gap-2">{rows.map((x) => (
        <div key={x.row}><p className="mb-1 text-note text-muted">Row {x.row}, exactly as supplied</p><Code>{JSON.stringify(x.raw, null, 2)}</Code></div>
      ))}</div>}
    </div>
  )
}

const Standing = ({ children }: { children: string }) => <span className="rounded-xs bg-sheet px-1.5 py-0.5 text-note font-semibold ring-1 ring-line">{children}</span>
const Fact = ({ name, children }: { name: string; children: ReactNode }) => <><dt className="text-note leading-5 text-muted">{name}</dt><dd className="min-w-0">{children}</dd></>
const Part = ({ title, children }: { title: string; children: ReactNode }) => <section className="mt-4 border-t border-line pt-3"><h4 className="mb-1.5 font-semibold">{title}</h4>{children}</section>
