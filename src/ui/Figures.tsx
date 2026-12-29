import type { CompanyReport, Metric } from '../pipeline'
import { formatFiled, formatInr, formatPct, plural } from '../pipeline/format'
import { Charts } from './Charts'
import { PointLink, Section, Sources } from './common'

export function Figures({ report }: { report: CompanyReport }) {
  const { years, findings } = report
  const notes = years.flatMap((y) => {
    const finding = findings.find((f) => f.key === `unit-${y.fy}` || f.key === `gap-${y.fy}`)
    return finding && (y.state === 'suspect' || y.state === 'gap') ? [{ y, finding }] : []
  })
  return (
    <Section id="figures" title="Revenue and profit" note="Converted to rupees from the unit each filing declares. No figure has been corrected.">
      {years.length === 0 ? <p className="text-muted">There are no accounts in this dataset.</p> : (
        <>
          <div className="annotated">
            <Charts years={years} />
            <div className="grid content-start gap-6 sm:grid-cols-2 margin:grid-cols-1 margin:pt-8">
              {notes.map(({ y, finding }) => (
                <div key={y.fy} className="margin:border-l margin:border-line margin:pl-5">
                  <h3 className={`text-data font-semibold ${y.hypothesis ? 'text-doubt' : ''}`}>FY {y.fy}</h3>
                  <p className="mb-1 text-note text-muted">
                    {y.hypothesis
                      ? `One filing, read two ways. The lower circle is the value as filed. The dashed circle shows it if the unit were ${y.hypothesis.unit}, which is not verified. Neither joins the trend line.`
                      : 'No accounts carry this label, so the line breaks. This is missing data, not zero.'}
                  </p>
                  <p className="flex flex-wrap items-center gap-x-4"><Sources ids={y.filing ? [y.filing.id] : []} /><PointLink finding={finding}>See this point</PointLink></p>
                </div>
              ))}
            </div>
          </div>
          <YearTable report={report} />
        </>
      )}
    </Section>
  )
}

const show = (m: Metric) => (m.ok ? formatInr(m.value) : 'Not available')

function YearTable({ report: { years, changes, filings } }: { report: CompanyReport }) {
  const cell = 'py-3 pr-6 align-top last:pr-0'
  const small = 'block text-note font-normal text-muted'
  const tone = (m: Metric) => (m.ok && m.value < 0 ? 'text-loss' : '')
  return (
    <div className="mt-12 lg:mt-16">
      <h3 className="mb-3 font-serif text-item">Yearly figures</h3>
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
              const c = changes.find((x) => x.to === y.fy)
              const old = filings.filter((f) => f.kind === 'accounts' && f.fy === y.fy && f.status === 'superseded')
              const before = old.at(-1)
              const suspect = y.state === 'suspect'
              const base = c?.revenuePct.ok ? c.revenuePct.sources.filter((id) => id !== y.filing?.id) : []
              return (
                <tr key={y.fy}>
                  <th scope="row" className={`${cell} sticky left-0 bg-paper font-semibold whitespace-nowrap proportional-nums`}>{y.fy}{before && <span className={small}>Revised</span>}</th>
                  {y.revenue.ok || y.profit.ok ? (
                    <>
                      <td className={cell}>
                        <span className={suspect ? 'font-medium text-doubt' : 'font-medium'}>{show(y.revenue)}</span>
                        {before?.revenue?.inr != null && <span className={small}>Before: {formatInr(before.revenue.inr)}</span>}
                        {suspect && y.hypothesis && <span className="block max-w-44 text-note text-doubt">Unit in doubt. If {y.hypothesis.unit}: {formatInr(y.hypothesis.revenue)}, unverified</span>}
                      </td>
                      <td className={cell}>
                        <span className={`font-medium ${suspect ? 'text-doubt' : tone(y.profit)}`}>{show(y.profit)}</span>
                        {before?.profit?.inr != null && <span className={small}>Before: {formatInr(before.profit.inr)}</span>}
                      </td>
                      <td className={`${cell} ${tone(y.margin)}`}>{y.margin.ok ? formatPct(y.margin.value, false) : 'Not available'}</td>
                      <td className={cell}>
                        {suspect ? <span className="text-doubt">Withheld</span> : c?.revenuePct.ok ? formatPct(c.revenuePct.value) : 'Not available'}
                        {c?.revenuePct.ok && c.years > 1 && <span className={small}>over {plural(c.years, 'year')}, from <span className="whitespace-nowrap">{c.from}</span></span>}
                        {c?.basePossiblyPartYear && <span className={small}><span className="whitespace-nowrap">{c.from}</span> may be a part-year</span>}
                        {base.length > 0 && <span className="flex flex-wrap items-center gap-x-2 text-note text-muted">Compared with <Sources ids={base} /></span>}
                      </td>
                      <td className={`${cell} text-muted`}>{y.filing?.revenue && y.filing.profit ? `${String(y.filing.revenue.raw)} / ${formatFiled(y.filing.profit)}` : ''}</td>
                    </>
                  ) : <td colSpan={5} className={`${cell} text-muted`}>{y.revenue.ok ? '' : `${y.revenue.reason}.`}</td>}
                  <td className={`${cell} !py-1.5`}><Sources ids={[...new Set([...(y.filing ? [y.filing.id] : y.revenue.sources), ...old.map((f) => f.id)])]} /></td>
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
  )
}
