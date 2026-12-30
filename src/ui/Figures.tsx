import { useState } from 'react'
import type { CompanyReport, Metric } from '../pipeline'
import { formatFiledPair, formatInr, formatPct } from '../pipeline/format'
import { Charts } from './Charts'
import { changeClaim, yearClaim } from './claims'
import { Chevron, GroupedSources, Prose, Section, Sources } from './common'
import { profitTakeaway } from './conclusion'
import { useReveal } from './reveal'
import { useYear, YearDetail } from './YearSelection'
import { revenueChange } from './years'

export function Figures({ report }: { report: CompanyReport }) {
  const { years } = report
  const takeaway = profitTakeaway(report)
  return (
    <Section id="figures" title="Revenue and profit" note="As filed, in rupees. Nothing has been corrected.">
      {years.length === 0 ? <p className="text-muted">There are no accounts in this dataset.</p> : (
        <>
          {takeaway && (
            <div data-takeaway data-claim-area className="-mt-2 mb-8 flex flex-wrap items-baseline gap-x-6">
              <p data-claim className="max-w-[46ch] font-serif text-item text-pretty"><Prose text={takeaway.text} /></p>
              <GroupedSources claim={takeaway.claim} />
            </div>
          )}
          <Charts report={report} />
          <YearDetail report={report} />
          <YearTable report={report} />
        </>
      )}
    </Section>
  )
}

const show = (m: Metric) => (m.ok ? formatInr(m.value) : 'Not available')

function YearTable({ report }: { report: CompanyReport }) {
  const { years, filings } = report
  const { fy } = useYear()
  const [open, setOpen] = useState(false)
  useReveal((to) => to === 'yearly-figures', () => setOpen(true))
  // Narrow enough on a phone for revenue and profit to be seen together beside the pinned year.
  const cell = 'py-3 pr-6 max-sm:pr-4 align-top last:pr-0'
  const small = 'block text-note font-normal text-muted'
  const tone = (m: Metric) => (m.ok && m.value < 0 ? 'text-loss' : '')
  return (
    <div id="yearly-figures" className="mt-4">
      <h3><button type="button" data-folds aria-expanded={open} aria-controls="yearly-body" onClick={() => setOpen(!open)} className="button">{open ? 'Hide' : 'View'} yearly figures<Chevron open={open} size={16} /></button></h3>
      <div id="yearly-body" hidden={!open} className="mt-5">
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
      </div>
    </div>
  )
}
