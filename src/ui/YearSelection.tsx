import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import type { CompanyReport, Filing, Metric, YearFigures } from '../pipeline'
import { formatInr, formatPct } from '../pipeline/format'
import { changeClaim, findingClaim, yearClaim } from './claims'
import { PointLink, Prose, Sources } from './common'
import { countRelated, fySpan, relationText, relationTo, revenueChange, whereFiled } from './years'

/** The financial year chosen anywhere on the page, or null for all years. */
const YearContext = createContext<{ fy: string | null; choose: (fy: string | null) => void }>({ fy: null, choose: () => {} })
export const useYear = () => useContext(YearContext)

export function YearProvider({ children }: { children: ReactNode }) {
  const [fy, choose] = useState<string | null>(null)
  return <YearContext value={useMemo(() => ({ fy, choose }), [fy])}>{children}</YearContext>
}

const STATE: Partial<Record<YearFigures['state'], string>> = { gap: 'no accounts', suspect: 'unit in doubt', conflict: 'accounts disagree', unusable: 'not usable' }

/**
 * Chooses the financial year. Real radio buttons, so the arrow keys, touch and screen readers work as they
 * do anywhere else. With room, each sits exactly under its column and is the chart's axis (see `plot` in
 * Charts.tsx). Without it, the buttons keep their full size and scroll sideways, with "All" always in reach.
 */
export function YearPicker({ years, aligned }: { years: YearFigures[]; aligned: boolean }) {
  const { fy, choose } = useYear()
  const row = useRef<HTMLDivElement>(null)
  // A year chosen from a chart may be out of sight here. Only the row scrolls, never the page.
  useEffect(() => {
    const [box, on] = [row.current, row.current?.querySelector('input:checked')?.parentElement]
    if (!box || !on || box.scrollWidth <= box.clientWidth) return
    box.scrollTo({ left: on.offsetLeft - (box.clientWidth - on.offsetWidth) / 2, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' })
  }, [fy, aligned])

  const option = `relative flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-xs text-center transition-colors has-checked:bg-ink has-checked:font-semibold has-checked:text-white has-focus-visible:outline-2 has-focus-visible:outline-offset-1 has-focus-visible:outline-evidence ${
    aligned ? 'flex-wrap content-center leading-3.5 text-muted not-has-checked:hover:bg-wash not-has-checked:hover:text-ink' : 'text-ink ring-1 ring-control ring-inset has-checked:ring-ink'}`
  const input = 'absolute inset-0 m-0 size-full cursor-pointer appearance-none focus-visible:outline-none'
  return (
    <fieldset id="years" data-years className={`flex min-w-0 tabular-nums ${aligned ? 'pr-4 text-[12px]' : 'mt-3 items-center text-note'}`}>
      <legend className={aligned ? 'sr-only' : 'pb-1 text-muted'}>{aligned ? 'Financial year to mark across the page' : 'Mark a financial year'}</legend>
      <label className={`${option} mr-1 w-[50px] shrink-0 font-medium`}><input type="radio" name="financial-year" className={input} checked={fy === null} onChange={() => choose(null)} />All<span className="sr-only"> years</span></label>
      <div ref={row} data-year-row className={aligned ? 'grid flex-1' : 'relative flex min-w-0 flex-1 gap-1.5 overflow-x-auto overscroll-x-contain p-1 [scrollbar-width:thin]'}
        style={aligned ? { gridTemplateColumns: `repeat(${years.length}, minmax(0, 1fr))` } : undefined}>
        {years.map((y) => (
          <label key={y.fy} className={`${option} ${aligned ? '' : 'w-[4.75rem] shrink-0'}`}>
            <input type="radio" name="financial-year" className={input} value={y.fy} checked={fy === y.fy} onChange={() => choose(y.fy)} aria-label={`FY ${y.fy}${STATE[y.state] ? `, ${STATE[y.state]}` : ''}`} />
            {aligned ? <><span aria-hidden>{y.fy.slice(0, 4)}</span><span aria-hidden>{y.fy.slice(4)}</span></> : <span aria-hidden>{y.fy}</span>}
          </label>
        ))}
      </div>
    </fieldset>
  )
}

const show = (m: Metric) => (m.ok ? formatInr(m.value) : 'Not available')

/** Years that need care when reading the charts. Choosing one shows the reason in full, with its filings. */
function yearNotes(report: CompanyReport) {
  return report.years.flatMap((y) => {
    const text = STATE[y.state] ?? (superseded(report, y.fy).length ? 'revised' : '')
    return text ? [{ y, text }] : []
  })
}
const superseded = (r: CompanyReport, fy: string) => r.filings.filter((f) => f.kind === 'accounts' && f.fy === fy && f.status === 'superseded')

/** The chosen year in figures, with the evidence for each. With no year chosen, the same space holds the years to read with care. */
export function YearDetail({ report }: { report: CompanyReport }) {
  const { fy, choose } = useYear()
  const y = report.years.find((x) => x.fy === fy)
  const frame = 'mt-3 min-h-[28rem] border-y border-line py-4 sm:min-h-[19.5rem] lg:min-h-[18.75rem] min-[75rem]:min-h-[17rem]'
  if (!y) {
    const notes = yearNotes(report), more = notes.length - 3
    return (
      <div data-year-detail className="mt-1 flex flex-wrap items-center gap-x-6">
        <h3 className="sr-only">All years</h3>
        <p className="py-1.5 text-note text-muted">{notes.length > 0 ? 'Read with care:' : 'Choose a year for its figures.'}</p>
        {notes.length > 0 && (
          <ul className="flex flex-wrap gap-x-6">
            {notes.slice(0, 3).map(({ y: x, text }) => (
              <li key={x.fy}><button type="button" onClick={() => choose(x.fy)} className="touch min-h-8 text-left text-note"><span className="font-semibold underline decoration-control underline-offset-4">FY {x.fy}</span> <span className={x.state === 'suspect' ? 'text-doubt' : 'text-muted'}>{text}</span></button></li>
            ))}
            {more > 0 && <li className="py-1.5 text-note text-muted">and {more} more</li>}
          </ul>
        )}
      </div>
    )
  }
  const doubt = y.state === 'suspect'
  const older = superseded(report, y.fy)
  const gap = report.findings.find((f) => f.key === `gap-${y.fy}`)
  /** Filed during a year with no accounts, but labelled for another. */
  const labelled = report.timeline.map((e) => e.filing).filter((f) => f.fyRaw !== null && gap?.filingIds.includes(f.id))
  const loss = (m: Metric) => (doubt ? 'text-doubt' : m.ok && m.value < 0 ? 'text-loss' : '')
  return (
    <div data-year-detail className={frame}>
      <div className="flex flex-wrap items-baseline gap-x-4">
        <h3 className="font-serif text-item">FY {y.fy}</h3>
        <p className="text-data text-muted tabular-nums">{fySpan(y.fy)}</p>
      </div>
      {y.revenue.ok || y.profit.ok ? (
        <div className="mt-3 grid grid-cols-[minmax(0,1fr)] gap-x-8 gap-y-4 sm:grid-cols-2 lg:gap-x-12 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
          <div data-claim-area>
            <dl className="grid grid-cols-2 gap-x-6 gap-y-2 lg:grid-cols-3">
              <Value name={doubt ? 'Revenue, as filed' : 'Revenue'}><span data-claim className={doubt ? 'text-doubt' : ''}>{show(y.revenue)}</span></Value>
              <Value name={y.profit.ok && y.profit.value < 0 ? 'Loss, as filed' : 'Profit, as filed'}><span data-claim className={loss(y.profit)}>{show(y.profit)}</span></Value>
              <Value name="Margin"><span className={loss(y.margin)}>{y.margin.ok ? formatPct(y.margin.value, false) : 'Not available'}</span></Value>
            </dl>
            <div className="mt-2 flex flex-wrap items-center gap-x-3 text-note text-muted">
              <span>{older.length ? 'Revised and original' : 'From'}</span><Sources claim={yearClaim(y, older)} />
              {doubt && <DoubtLink report={report} fy={y.fy} />}
            </div>
            {older.map((f) => <p key={f.row} className="text-note text-pretty text-muted">{f.id} first stated revenue {amount(f.revenue)} and profit {amount(f.profit)}. Superseded, not used.</p>)}
            <p className="text-note text-muted">{whereFiled(report, y.fy)}</p>
          </div>
          <Comparison report={report} fy={y.fy} />
        </div>
      ) : (
        <div data-claim-area className="mt-3 max-w-[62ch]">
          <p data-claim>{y.revenue.ok ? '' : `${y.revenue.reason}. This is missing data, not zero.`}</p>
          <div className="mt-2 flex flex-wrap items-center gap-x-3 text-note text-muted">
            {gap && gap.filingIds.length > 0 && <><span>Other filings made during it</span><Sources claim={findingClaim(report, gap)} /></>}
            {!gap && <Sources claim={yearClaim(y, older)} />}
          </div>
          <p className="text-note text-muted">{labelled.length ? labelled.map((f) => `${f.id} is labelled FY ${f.fyRaw}, so it counts for that year.`).join(' ') : whereFiled(report, y.fy)}</p>
        </div>
      )}
    </div>
  )
}

const amount = (m: Filing['revenue']) => (m?.inr != null ? formatInr(m.inr) : 'that cannot be read')
function DoubtLink({ report, fy }: { report: CompanyReport; fy: string }) {
  const finding = report.findings.find((f) => f.key === `unit-${fy}`)
  return finding ? <PointLink finding={finding}>Unit requires verification</PointLink> : null
}

/** The revenue change, with both years it is measured between, their filings and the sum itself. */
function Comparison({ report, fy }: { report: CompanyReport; fy: string }) {
  const { shown, text, note } = revenueChange(report, fy)
  const rule = 'border-line max-sm:border-t max-sm:pt-3 sm:border-l sm:pl-6 lg:pl-8'
  if (!shown) {
    return <div className={rule}><p className="text-note text-muted">Revenue change</p><p className="font-semibold">{text}</p><p className="text-note text-muted"><Prose text={note} /></p></div>
  }
  const claim = changeClaim(report.years, shown)
  return (
    <div className={rule} data-claim-area data-comparison>
      <p className="text-note text-muted">Revenue change</p>
      <p data-claim><span className="font-semibold tabular-nums">{text}</span> <span className="text-data text-muted"><Prose text={note} /></span></p>
      <ul className="mt-1 text-data tabular-nums">
        {[shown.from, shown.to].map((end) => {
          const y = report.years.find((x) => x.fy === end)!
          return <li key={end} className="flex flex-wrap items-center gap-x-3"><span className="w-24 text-muted">FY {end}</span><span className="w-24">{show(y.revenue)}</span><Sources claim={claim} only={y.revenue.sources} /></li>
        })}
      </ul>
      {claim.working?.map((w) => <p key={w} className="mt-1 text-note text-muted tabular-nums">{w}</p>)}
    </div>
  )
}

const Value = ({ name, children }: { name: string; children: ReactNode }) => (
  <div>
    <dt className="text-note text-muted">{name}</dt>
    <dd className="text-[1.25rem] leading-7 font-semibold tabular-nums">{children}</dd>
  </div>
)

/** Above a list whose entries are marked: which year, how many, and a way to clear it. */
export function YearStatus({ filings, partial }: { filings: Filing[]; partial?: string }) {
  const { fy, choose } = useYear()
  const box = useRef<HTMLParagraphElement>(null)
  const clear = () => {
    flushSync(() => choose(null))
    // The button has gone, so focus moves to what took its place.
    box.current?.querySelector('a')?.focus({ preventScroll: true })
  }
  const action = 'touch inline-flex min-h-8 items-center font-medium text-evidence underline decoration-evidence/40 underline-offset-4 hover:decoration-evidence'
  return (
    <p ref={box} className="flex min-h-8 flex-wrap items-center gap-x-4 text-note text-muted">
      {fy
        ? <><span><strong className="font-semibold text-ink">FY {fy}</strong> marked: {countRelated(filings, fy)}{partial && ` ${partial}`}.</span><button type="button" onClick={clear} className={action}>Clear year</button></>
        : <><span>No year marked.</span><a href="#years" className={action}>Choose a financial year</a></>}
    </p>
  )
}

/** Solid for a filing labelled with the chosen year, outlined for one only filed during it. */
export function YearTag({ filing }: { filing: Filing }) {
  const { fy } = useYear()
  const relation = relationTo(filing, fy)
  if (!fy || !relation) return null
  return <span className={`inline-block rounded-xs px-1.5 py-px text-note font-medium whitespace-nowrap ring-1 ring-ink ring-inset ${relation === 'for' ? 'bg-ink text-white' : 'bg-paper text-ink'}`}>{relationText(relation, fy)}</span>
}
