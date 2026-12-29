import { useEffect, useState, type ReactNode } from 'react'
import { Bar, CartesianGrid, Cell, ComposedChart, LabelList, Line, ReferenceArea, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { CompanyReport, Metric, YearFigures } from '../pipeline'
import { formatFiled, formatInr, formatPct, plural } from '../pipeline/format'
import { Sources } from './common'

const INK = { navy: '#0f2342', teal: '#006a63', red: '#b91c1c', amber: '#9b4500', muted: '#4a5568', line: '#e2dfd7', band: '#eae5dc' }
const tick = { fill: INK.muted, fontSize: 11 }
const value = (m: Metric) => (m.ok ? m.value : null)
const short = (v: number) => (v === 0 ? '0' : formatInr(v).replace(' crore', '\u00a0cr').replace(' lakh', '\u00a0L'))

function useWide(): boolean {
  const [query] = useState(() => matchMedia('(min-width: 40rem)'))
  const [wide, setWide] = useState(query.matches)
  useEffect(() => {
    const update = () => setWide(query.matches)
    query.addEventListener('change', update)
    return () => query.removeEventListener('change', update)
  }, [query])
  return wide
}

export function Figures({ report }: { report: CompanyReport }) {
  const { years } = report
  const wide = useWide()
  const last = years.findLastIndex((y) => y.state === 'reported')
  const data = years.map((y, i) => {
    const [revenue, profit, suspect] = [value(y.revenue), value(y.profit), y.state === 'suspect']
    return {
      year: y, label: y.fy, profit,
      revenue: suspect ? null : revenue,
      doubtful: suspect ? revenue : null,
      doubtfulLabel: suspect && revenue !== null ? short(revenue) : '',
      revenueIf: y.hypothesis?.revenue ?? null,
      profitIf: y.hypothesis?.profit ?? null,
      revenueLabel: i === last && revenue !== null ? short(revenue) : '',
      // Phones have room for the losses and the latest year only.
      profitLabel: profit !== null && (wide || i === last || profit < 0) ? short(profit) : '',
    }
  })
  const empty = data.filter((d) => !d.year.revenue.ok && !d.year.profit.ok)
  const suspects = years.filter((y) => y.hypothesis)

  const shared = (
    <>
      <CartesianGrid vertical={false} stroke={INK.line} strokeDasharray="3 3" />
      {empty.map((d) => <ReferenceArea key={d.label} x1={d.label} x2={d.label} fill={INK.band} fillOpacity={0.75} />)}
      <XAxis dataKey="label" scale="band" height={40} tick={<YearTick size={wide ? 11 : 10} />} tickLine={false} axisLine={{ stroke: INK.line }} interval={0} />
      <YAxis tick={tick} tickLine={false} axisLine={false} width={52} tickFormatter={short} />
      {/* Years without figures are kept, so the tooltip can say why. */}
      <Tooltip filterNull={false} content={<ChartTip />} cursor={{ stroke: INK.line, fill: 'transparent' }} />
    </>
  )
  const missing = empty.map((d) => (d.year.revenue.ok ? '' : ` FY ${d.label} has no value: ${d.year.revenue.reason}.`)).join('')
  const hollow = { r: 5, fill: '#ffffff', stroke: INK.amber, strokeWidth: 2.25 }

  return (
    <section id="figures" aria-labelledby="figures-title" className="flex flex-col gap-4 border-b border-outline-variant pb-8 lg:gap-8 lg:pb-10">
      <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
        <div className="flex flex-col gap-2">
          <h2 id="figures-title" className="text-headline-lg-mobile lg:text-headline-lg">Revenue and profit</h2>
          <p className="text-on-surface-variant">Converted to rupees from the units each filing declares. No figure has been corrected.</p>
        </div>
        {years.length > 0 && (
          <ul className="card flex flex-wrap gap-x-5 gap-y-2 px-4 py-2.5 text-label-md">
            <Key swatch={<span className="size-2.5 rounded-full bg-primary" />}>As filed</Key>
            {suspects.map((y) => <Key key={y.fy} swatch={<span className="size-2.5 rounded-full bg-error" />}>FY {y.fy} as filed, unit in doubt</Key>)}
            {suspects.map((y) => <Key key={`${y.fy}-if`} swatch={<span className="size-2.5 rounded-full border-2 border-tertiary" />}>FY {y.fy} if {y.hypothesis!.unit}; unverified</Key>)}
            {empty.map((d) => <Key key={d.label} swatch={<span className="size-3 rounded-xs border border-outline-variant bg-surface-container-high" />}>FY {d.label}: {d.year.state === 'gap' ? 'no accounts' : 'not usable'}</Key>)}
          </ul>
        )}
      </div>

      {years.length === 0 ? <p className="text-on-surface-variant">There are no accounts in this dataset.</p> : (
        <>
          <div className="grid gap-4 lg:grid-cols-2 lg:gap-6">
            <ChartCard title="Revenue by financial year" note="A break in the line means a year was left out" label={`Line chart of revenue by financial year.${missing} The table below holds the same figures.`}>
              <ComposedChart data={data} margin={{ top: 22, right: 14, left: 0, bottom: 0 }}>
                {shared}
                <Line dataKey="revenue" stroke={INK.navy} strokeWidth={2.25} connectNulls={false} isAnimationActive={false}
                  dot={{ r: 4, fill: INK.navy, stroke: '#ffffff', strokeWidth: 1.5 }} activeDot={{ r: 5.5 }}>
                  <LabelList dataKey="revenueLabel" position="left" offset={10} fill={INK.navy} fontSize={12} fontWeight={700} />
                </Line>
                <Line dataKey="doubtful" stroke="none" isAnimationActive={false} activeDot={false} dot={{ r: 4.5, fill: INK.red, stroke: '#ffffff', strokeWidth: 1.5 }}>
                  <LabelList dataKey="doubtfulLabel" position="top" offset={9} fill={INK.red} fontSize={11} fontWeight={600} />
                </Line>
                <Line dataKey="revenueIf" stroke="none" isAnimationActive={false} activeDot={false} dot={hollow} />
              </ComposedChart>
            </ChartCard>
            <ChartCard title="Profit or loss, as filed" note="Losses fall below the zero line" label={`Column chart of profit or loss by financial year.${missing} The table below holds the same figures.`}>
              <ComposedChart data={data} margin={{ top: 22, right: 14, left: 0, bottom: 0 }}>
                {shared}
                <ReferenceLine y={0} stroke={INK.navy} strokeWidth={1.25} />
                <Bar dataKey="profit" maxBarSize={24} radius={[2, 2, 0, 0]} isAnimationActive={false}>
                  {data.map((d) => <Cell key={d.label} fill={d.year.state === 'suspect' ? INK.amber : (d.profit ?? 0) < 0 ? INK.red : INK.teal} />)}
                  <LabelList dataKey="profitLabel" position="top" fill={INK.muted} fontSize={10.5} />
                </Bar>
                <Line dataKey="profitIf" stroke="none" isAnimationActive={false} activeDot={false} dot={hollow} />
              </ComposedChart>
            </ChartCard>
          </div>
          <YearTable report={report} />
        </>
      )}
    </section>
  )
}

const Key = ({ swatch, children }: { swatch: ReactNode; children: ReactNode }) => <li className="flex items-center gap-2">{swatch}<span>{children}</span></li>

function ChartCard({ title, note, label, children }: { title: string; note: string; label: string; children: ReactNode }) {
  return (
    <article className="card flex min-w-0 flex-col gap-4 p-4 lg:p-6">
      <div>
        <h3 className="text-title-md">{title}</h3>
        <p className="text-body-sm text-on-surface-variant">{note}</p>
      </div>
      <div className="h-60" role="img" aria-label={label}><ResponsiveContainer>{children}</ResponsiveContainer></div>
    </article>
  )
}

function YearTable({ report: { years, changes, filings } }: { report: CompanyReport }) {
  const cell = 'px-3 py-2.5 align-top lg:px-4 lg:py-3'
  const small = 'block text-body-sm font-normal text-on-surface-variant'
  const tone = (m: Metric) => (m.ok && m.value < 0 ? 'text-error' : m.ok ? 'text-secondary' : '')
  return (
    <div className="card overflow-hidden">
      <h3 className="border-b border-outline-variant px-4 py-4 text-title-md lg:px-6">Yearly figures</h3>
      <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Yearly figures">
        <table className="w-full min-w-[52rem] border-collapse text-left">
          <thead>
            <tr className="border-b border-outline-variant bg-surface-container-low">
              {['Financial year', 'Revenue', 'Profit or loss', 'Margin', 'Revenue change', 'Revenue / profit, as filed', 'Source'].map((h) => <th key={h} scope="col" className={`${cell} text-label-md text-on-surface-variant`}>{h}</th>)}
            </tr>
          </thead>
          <tbody className="divide-y divide-outline-variant tabular-nums">
            {years.map((y) => {
              const c = changes.find((x) => x.to === y.fy)
              const old = filings.filter((f) => f.kind === 'accounts' && f.fy === y.fy && f.status === 'superseded')
              const before = old.at(-1)
              const suspect = y.state === 'suspect'
              return (
                <tr key={y.fy} className={suspect ? 'bg-error-container/30' : y.state === 'reported' ? '' : 'bg-surface-container-low'}>
                  <th scope="row" className={`${cell} font-medium whitespace-nowrap`}>{y.fy}{before && <span className="block text-body-sm font-normal text-on-tertiary-container">Revised</span>}</th>
                  {y.revenue.ok || y.profit.ok ? (
                    <>
                      <td className={cell}>
                        <span className={suspect ? 'font-semibold text-error' : ''}>{show(y.revenue)}</span>
                        {before?.revenue?.inr != null && <span className={small}>Before: {formatInr(before.revenue.inr)}</span>}
                        {suspect && y.hypothesis && <span className="block text-body-sm text-on-tertiary-container">Unit in doubt. If {y.hypothesis.unit}: {formatInr(y.hypothesis.revenue)}, unverified</span>}
                      </td>
                      <td className={cell}>
                        <span className={suspect ? '' : tone(y.profit)}>{show(y.profit)}</span>
                        {before?.profit?.inr != null && <span className={small}>Before: {formatInr(before.profit.inr)}</span>}
                      </td>
                      <td className={cell}>{y.margin.ok ? formatPct(y.margin.value, false) : 'Not available'}</td>
                      <td className={cell}>
                        {suspect ? 'Withheld' : c?.revenuePct.ok ? <span className={tone(c.revenuePct)}>{formatPct(c.revenuePct.value)}</span> : 'Not available'}
                        {c?.revenuePct.ok && c.years > 1 && <span className={small}>over {plural(c.years, 'year')}, from {c.from}</span>}
                        {c?.basePossiblyPartYear && <span className={small}>{c.from} may be a part-year</span>}
                        {c?.revenuePct.ok && <span className={`${small} mt-1`}>Compared with <Sources ids={c.revenuePct.sources.filter((id) => id !== y.filing?.id)} /></span>}
                      </td>
                      <td className={`${cell} text-on-surface-variant`}>{y.filing?.revenue && y.filing.profit ? `${String(y.filing.revenue.raw)} / ${formatFiled(y.filing.profit)}` : ''}</td>
                    </>
                  ) : <td colSpan={5} className={`${cell} text-on-surface-variant`}>{y.revenue.ok ? '' : `${y.revenue.reason}.`}</td>}
                  <td className={cell}><Sources ids={[...new Set([...(y.filing ? [y.filing.id] : y.revenue.sources), ...old.map((f) => f.id)])]} /></td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <p className="border-t border-outline-variant bg-surface-container-low px-4 py-3 text-body-sm text-on-surface-variant lg:px-6">
        Margin is profit divided by revenue. It does not depend on the unit, so it is shown even where the unit is in doubt. The filings do not say whether profit is before or after tax.
      </p>
    </div>
  )
}

const show = (m: Metric) => (m.ok ? formatInr(m.value) : 'Not available')

/** Two lines, so nine years fit on a phone without colliding. */
function YearTick({ x, y, size, payload }: { size: number; x?: number; y?: number; payload?: { value: string } }) {
  const [from, to] = (payload?.value ?? '').split('-')
  return (
    <text x={x} y={y} textAnchor="middle" fill={tick.fill} fontSize={size}>
      <tspan x={x} dy={12}>{from}</tspan>
      <tspan x={x} dy={14}>-{to}</tspan>
    </text>
  )
}

function ChartTip({ active, payload }: { active?: boolean; payload?: readonly { payload?: { year: YearFigures } }[] }) {
  const y = payload?.[0]?.payload?.year
  if (!active || !y) return null
  return (
    <div className="card max-w-64 p-3 shadow-md">
      <p className="text-title-md">FY {y.fy}</p>
      {y.revenue.ok || y.profit.ok ? (
        <>
          <p>Revenue {show(y.revenue)}</p>
          <p>Profit {show(y.profit)}</p>
          {y.hypothesis && <p className="mt-1 text-on-tertiary-container">Unit in doubt. If {y.hypothesis.unit}: {formatInr(y.hypothesis.revenue)} revenue. Unverified.</p>}
          <p className="mt-1 text-body-sm text-on-surface-variant">From {y.revenue.sources.join(', ')}</p>
        </>
      ) : <p className="text-on-surface-variant">{y.revenue.ok ? '' : `${y.revenue.reason}. This is missing data, not zero.`}</p>}
    </div>
  )
}
