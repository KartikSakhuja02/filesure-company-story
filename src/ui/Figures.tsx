import { ArrowRight } from 'lucide-react'
import { useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { flushSync } from 'react-dom'
import type { CompanyReport, Metric } from '../pipeline'
import { formatFiledPair, formatInr, formatPct } from '../pipeline/format'
import { Charts } from './Charts'
import { changeClaim, yearClaim } from './claims'
import { Prose, Section, Sources } from './common'
import { useYear, YearDetail } from './YearSelection'
import { onward } from './Summary'
import { revenueChange } from './years'

const TABS = [['revenue', 'Revenue'], ['profit', 'Profit']] as const

/** Revenue or profit over the years, one at a time. The two together, with every control, are in the yearly figures. */
export function Figures({ report }: { report: CompanyReport }) {
  const has = (of: 'revenue' | 'profit') => report.years.some((y) => y[of].ok)
  const [view, setView] = useState<'revenue' | 'profit'>(has('revenue') || !has('profit') ? 'revenue' : 'profit')
  const tabs = useRef<HTMLDivElement>(null)
  if (!has('revenue') && !has('profit')) return null
  const onKey = (e: KeyboardEvent) => {
    const to = { ArrowLeft: 'revenue', Home: 'revenue', ArrowRight: 'profit', End: 'profit' }[e.key] as typeof view | undefined
    if (!to) return
    e.preventDefault()
    setView(to)
    tabs.current!.querySelector<HTMLElement>(`#tab-${to}`)!.focus()
  }
  return (
    <section id="figures" aria-labelledby="figures-title" className="min-w-0">
      <h2 id="figures-title" tabIndex={-1} data-landing className="sr-only">Revenue and profit</h2>
      <div className="flex items-center justify-between gap-x-6">
        <div ref={tabs} role="tablist" aria-labelledby="figures-title" data-tabs onKeyDown={onKey}>
          {TABS.map(([id, label]) => <button key={id} type="button" role="tab" id={`tab-${id}`} aria-selected={view === id} aria-controls="figures-chart" tabIndex={view === id ? 0 : -1} onClick={() => setView(id)}>{label}</button>)}
        </div>
        <a href="#yearly-figures" className={onward}>Yearly figures<ArrowRight size={16} aria-hidden /></a>
      </div>
      <div id="figures-chart" role="tabpanel" aria-labelledby={`tab-${view}`}>
        {has(view) ? <><Charts report={report} only={view} /><Chosen report={report} /></> : <p className="py-6 text-muted">No usable {view} was filed.</p>}
      </div>
    </section>
  )
}

/** The year picked on the chart, in a line. */
function Chosen({ report }: { report: CompanyReport }) {
  const { fy, choose } = useYear(), y = report.years.find((x) => x.fy === fy)
  if (!y) return null
  const known = y.revenue.ok || y.profit.ok
  return (
    <p data-chosen className="flex flex-wrap items-center gap-x-4 text-data">
      <span><strong className="font-semibold">FY {y.fy}</strong> {known ? <>Revenue {show(y.revenue)}, profit {show(y.profit)}.{y.state === 'suspect' && <span className="text-doubt"> As filed. The unit is in doubt.</span>}</> : `${y.revenue.ok ? '' : y.revenue.reason}. This is missing data, not zero.`}</span>
      <a href="#years" className={onward}>Details and filings</a>
      <button type="button" onClick={() => choose(null)} className={onward}>Clear</button>
    </p>
  )
}

/** Both charts with the year picker and the chosen year's figures. Drawn only while it is out, because a hidden chart has no size. */
function Both({ report }: { report: CompanyReport }) {
  const box = useRef<HTMLDivElement>(null)
  const [seen, setSeen] = useState(typeof document === 'undefined')
  useLayoutEffect(() => {
    const look = () => setSeen(box.current!.clientWidth > 0)
    look()
    // At once, before the charts inside measure themselves at nothing.
    const sized = new ResizeObserver(() => flushSync(look))
    sized.observe(box.current!)
    return () => sized.disconnect()
  }, [])
  return <div ref={box} className="mb-10">{seen && <Charts report={report} />}<YearDetail report={report} /></div>
}

const show = (m: Metric) => (m.ok ? formatInr(m.value) : 'Not available')

export function YearTable({ report }: { report: CompanyReport }) {
  const { years, filings } = report
  const { fy } = useYear()
  // Narrow enough on a phone for revenue and profit to be seen together beside the pinned year.
  const cell = 'py-3 pr-6 max-sm:pr-4 align-top last:pr-0'
  const small = 'block text-note font-normal text-muted'
  const tone = (m: Metric) => (m.ok && m.value < 0 ? 'text-loss' : '')
  return (
    <Section id="yearly-figures" title="Yearly figures" note="As filed, in rupees. Nothing has been corrected.">
      {years.length === 0 ? <p className="text-muted">There are no accounts in this dataset.</p> : <>
      <Both report={report} />
      <p className="mb-3 text-note text-muted lg:hidden">Scroll the table sideways to see every column.</p>
      <div className="overflow-x-auto border-t border-ink" tabIndex={0} role="region" aria-label="Yearly figures">
        <table className="w-full min-w-[58rem] border-collapse text-left text-data">
          <thead>
            <tr className="border-b border-line">
              {['Financial year', 'Revenue', 'Profit or loss', 'Margin', 'Revenue change', 'Revenue / profit, as filed', 'Source'].map((h, i) => (
                <th key={h} scope="col" className={`${cell} text-note font-medium text-muted ${i === 0 ? 'sticky left-0 bg-paper max-sm:min-w-24' : ''}`}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-line border-b border-line tabular-nums">
            {years.map((y) => {
              const change = revenueChange(report, y.fy)
              const c = change.shown
              const old = filings.filter((f) => f.kind === 'accounts' && f.fy === y.fy && f.status === 'superseded')
              const before = old.at(-1)
              const suspect = y.state === 'suspect'
              return (
                <tr key={y.fy} data-claim-area aria-current={y.fy === fy || undefined} className={y.fy === fy ? 'bg-wash shadow-[inset_3px_0_0_var(--color-ink)]' : ''}>
                  <th scope="row" className={`${cell} sticky left-0 font-semibold whitespace-nowrap proportional-nums ${y.fy === fy ? 'bg-wash shadow-[inset_3px_0_0_var(--color-ink)] pl-3' : 'bg-paper'}`}><span data-claim>{y.fy}</span>{before && <span className={small}>Revised</span>}</th>
                  {y.revenue.ok || y.profit.ok ? (
                    <>
                      <td className={cell}>
                        <span data-claim className={suspect ? 'font-medium text-doubt' : 'font-medium'}>{show(y.revenue)}</span>
                        {before?.revenue?.inr != null && <span className={small}>Before: {formatInr(before.revenue.inr)}</span>}
                        {suspect && <span className="block max-w-44 text-note text-doubt max-sm:max-w-28">As filed. Unit to verify.</span>}
                      </td>
                      <td className={cell}>
                        <span data-claim className={`font-medium ${suspect ? 'text-doubt' : tone(y.profit)}`}>{show(y.profit)}</span>
                        {before?.profit?.inr != null && <span className={small}>Before: {formatInr(before.profit.inr)}</span>}
                      </td>
                      <td className={`${cell} ${tone(y.margin)}`}>{y.margin.ok ? formatPct(y.margin.value, false) : 'Not available'}</td>
                      <td className={cell} data-claim-area>
                        {c ? <span data-claim>{change.text}</span> : <span className={suspect ? 'text-doubt' : ''}>{change.text}</span>}
                        <span className={small}><Prose text={change.note} /></span>
                        {c && <span className="flex"><Sources claim={changeClaim(years, c)} /></span>}
                      </td>
                      <td className={`${cell} text-muted`}>{y.filing?.revenue && y.filing.profit ? formatFiledPair(y.filing.revenue, y.filing.profit) : ''}</td>
                    </>
                  ) : <td colSpan={5} className={`${cell} text-muted`}>{y.revenue.ok ? '' : `${y.revenue.reason}.`}</td>}
                  <td className={`${cell} !py-1.5`}><span className="block max-w-64"><Sources claim={yearClaim(y, old)} /></span></td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <p className="mt-3 max-w-[80ch] text-note text-muted">
        Margin is profit divided by revenue. It does not depend on the unit, so it is shown even where the unit is in doubt. The filings do not say whether profit is before or after tax.
      </p>
      </>}
    </Section>
  )
}
