import { useSyncExternalStore } from 'react'
import { Bar, CartesianGrid, Cell, ComposedChart, LabelList, Line, ReferenceArea, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { Metric, YearFigures } from '../pipeline'
import { formatInr } from '../pipeline/format'

const INK = { ink: '#14213d', loss: '#b42318', doubt: '#8a4b00', muted: '#4a5568', line: '#d9d3c5', band: '#f3efe6', paper: '#fbf9f4' }
/** Keeps grid lines from running through a label. */
const HALO = { stroke: INK.paper, strokeWidth: 4, paintOrder: 'stroke', strokeLinejoin: 'round' } as const
const value = (m: Metric) => (m.ok ? m.value : null)
const short = (v: number) => (v === 0 ? '0' : formatInr(v).replace(' crore', '\u00a0cr').replace(' lakh', '\u00a0L'))

const WIDE = '(min-width: 40rem)'
const useWide = () => useSyncExternalStore(
  (changed) => {
    const query = matchMedia(WIDE)
    query.addEventListener('change', changed)
    return () => query.removeEventListener('change', changed)
  },
  () => matchMedia(WIDE).matches,
  () => true,
)

/** Revenue above profit, on the same year axis, labelled in place instead of by a legend. */
export function Charts({ years }: { years: YearFigures[] }) {
  const wide = useWide()
  const last = years.findLastIndex((y) => y.state === 'reported')
  const data = years.map((y, i) => {
    const [revenue, profit, suspect] = [value(y.revenue), value(y.profit), y.state === 'suspect']
    const keep = (v: number | null, onPhone: boolean) => (v !== null && (wide || onPhone) ? short(v) : '')
    return {
      year: y, label: y.fy,
      revenue: suspect ? null : revenue, revenueLabel: suspect ? '' : keep(revenue, i === last),
      filed: suspect ? revenue : null, filedLabel: suspect && revenue !== null ? `${short(revenue)} as filed` : '',
      other: y.hypothesis?.revenue ?? null, otherLabel: y.hypothesis ? `${short(y.hypothesis.revenue)} if ${y.hypothesis.unit}` : '',
      // Phones have room for the losses and the latest year only.
      profit, profitLabel: keep(profit, i === last || (profit ?? 0) < 0),
      otherProfit: y.hypothesis?.profit ?? null, otherProfitLabel: wide && y.hypothesis?.profit != null ? `${short(y.hypothesis.profit)} if ${y.hypothesis.unit}` : '',
    }
  })
  const empty = data.filter((d) => !d.year.revenue.ok && !d.year.profit.ok)
  const missing = empty.map((d) => (d.year.revenue.ok ? '' : ` FY ${d.label} has no value: ${d.year.revenue.reason}.`)).join('')
  const tick = { fill: INK.muted, fontSize: wide ? 12 : 11 }
  const label = { fontSize: wide ? 12 : 11, fontWeight: 600, ...HALO }

  const shared = (
    <>
      <CartesianGrid vertical={false} stroke={INK.line} strokeWidth={0.75} />
      {empty.map((d) => <ReferenceArea key={d.label} x1={d.label} x2={d.label} fill={INK.band} fillOpacity={1} label={<BandLabel text={d.year.state === 'gap' ? 'No accounts' : 'Not usable'} />} />)}
      <XAxis dataKey="label" scale="band" height={40} tick={<YearTick size={wide ? 12 : 10} />} tickLine={false} axisLine={false} interval={0} />
      <YAxis tick={tick} tickLine={false} axisLine={false} width={54} tickCount={4} tickFormatter={short} />
      {/* Years without figures are kept, so the tooltip can say why. */}
      <Tooltip filterNull={false} content={<ChartTip />} cursor={{ stroke: INK.muted, strokeWidth: 1, fill: 'transparent' }} />
    </>
  )
  const filed = { r: 5, fill: INK.paper, stroke: INK.doubt, strokeWidth: 2 }
  const unverified = { ...filed, strokeDasharray: '2.5 2' }
  const margin = { top: 26, right: 16, left: 0, bottom: 0 }
  const unseen = { stroke: 'none', isAnimationActive: false, activeDot: false } as const

  return (
    <div>
      <h3 className="text-data font-semibold">Revenue</h3>
      <div className="h-72 lg:h-[22rem]" role="img" aria-label={`Line chart of revenue by financial year.${missing} The table below holds the same figures.`}>
        <ResponsiveContainer>
          <ComposedChart data={data} margin={margin}>
            {shared}
            {/* One filing read two ways: a vertical link, never part of the trend. */}
            {data.map((d) => d.filed !== null && d.other !== null && (
              <ReferenceLine key={d.label} segment={[{ x: d.label, y: d.filed }, { x: d.label, y: d.other }]} stroke={INK.doubt} strokeDasharray="2 4" />
            ))}
            <Line dataKey="revenue" stroke={INK.ink} strokeWidth={2} connectNulls={false} isAnimationActive={false}
              dot={{ r: 4, fill: INK.ink, stroke: INK.paper, strokeWidth: 2 }} activeDot={{ r: 5, fill: INK.ink }}>
              <LabelList dataKey="revenueLabel" position="top" content={<RevenueLabel data={data} {...label} />} />
            </Line>
            <Line dataKey="filed" {...unseen} dot={filed}><LabelList dataKey="filedLabel" position="left" offset={10} fill={INK.doubt} {...label} /></Line>
            <Line dataKey="other" {...unseen} dot={unverified}><LabelList dataKey="otherLabel" position="top" offset={9} fill={INK.doubt} {...label} /></Line>
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <h3 className="mt-6 text-data font-semibold">Profit or loss, as filed</h3>
      <div className="h-60" role="img" aria-label={`Column chart of profit or loss by financial year.${missing} The table below holds the same figures.`}>
        <ResponsiveContainer>
          <ComposedChart data={data} margin={margin}>
            {shared}
            <ReferenceLine y={0} stroke={INK.ink} strokeWidth={1} />
            <Bar dataKey="profit" maxBarSize={wide ? 32 : 18} isAnimationActive={false}>
              {data.map((d) => <Cell key={d.label} fill={d.year.state === 'suspect' ? INK.doubt : (d.profit ?? 0) < 0 ? INK.loss : INK.ink} />)}
              <LabelList dataKey="profitLabel" position="top" content={<ProfitLabel data={data} {...label} />} />
            </Bar>
            <Line dataKey="otherProfit" {...unseen} dot={unverified}><LabelList dataKey="otherProfitLabel" position="top" offset={9} fill={INK.doubt} {...label} /></Line>
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </div>
  )
}

/** Two lines, so nine years fit on a phone without colliding. */
function YearTick({ x, y, size, payload }: { size: number; x?: number; y?: number; payload?: { value: string } }) {
  const [from, to] = (payload?.value ?? '').split('-')
  return (
    <text x={x} y={y} textAnchor="middle" fill={INK.muted} fontSize={size}>
      <tspan x={x} dy={12}>{from}</tspan>
      <tspan x={x} dy={14}>-{to}</tspan>
    </text>
  )
}

function BandLabel({ text, viewBox }: { text: string; viewBox?: { x: number; y: number; width: number; height: number } }) {
  if (!viewBox) return null
  const [x, y] = [viewBox.x + viewBox.width / 2, viewBox.y + 48]
  return <text x={x} y={y} transform={`rotate(-90 ${x} ${y})`} textAnchor="middle" dominantBaseline="central" fill={INK.muted} fontSize={12}>{text}</text>
}

/** Centred above its point. Where the line starts, the label moves left so the line does not cross it. */
function RevenueLabel({ x = 0, y = 0, width = 0, value: text, index = 0, data, fontSize, fontWeight }: {
  x?: number; y?: number; width?: number; value?: string; index?: number; data: { revenue: number | null }[]; fontSize: number; fontWeight: number
}) {
  if (!text) return null
  const starts = data[index - 1]?.revenue == null && data[index + 1]?.revenue != null
  return <text x={Number(x) + Number(width) / 2 + (starts ? 6 : 0)} y={Number(y) - 11} textAnchor={starts ? 'end' : 'middle'} fontSize={fontSize} fontWeight={fontWeight} {...HALO} fill={INK.ink}>{text}</text>
}

/** Above a profit, below a loss, in the colour of its bar. */
function ProfitLabel({ x = 0, y = 0, width = 0, height = 0, value: text, index = 0, data, fontSize, fontWeight }: {
  x?: number; y?: number; width?: number; height?: number; value?: string; index?: number; data: { profit: number | null; year: YearFigures }[]; fontSize: number; fontWeight: number
}) {
  const d = data[index]
  if (!d || !text) return null
  const loss = (d.profit ?? 0) < 0
  return (
    <text x={Number(x) + Number(width) / 2} y={loss ? Math.max(Number(y), Number(y) + Number(height)) + 14 : Math.min(Number(y), Number(y) + Number(height)) - 7}
      textAnchor="middle" fontSize={fontSize} fontWeight={fontWeight} {...HALO} fill={d.year.state === 'suspect' ? INK.doubt : loss ? INK.loss : INK.ink}>{text}</text>
  )
}

const show = (m: Metric) => (m.ok ? formatInr(m.value) : 'Not available')

function ChartTip({ active, payload }: { active?: boolean; payload?: readonly { payload?: { year: YearFigures } }[] }) {
  const y = payload?.[0]?.payload?.year
  if (!active || !y) return null
  return (
    <div className="max-w-64 rounded-xs border border-ink bg-sheet px-3 py-2.5 text-data">
      <p className="font-semibold">FY {y.fy}</p>
      {y.revenue.ok || y.profit.ok ? (
        <>
          <p>Revenue {show(y.revenue)}</p>
          <p className={y.profit.ok && y.profit.value < 0 ? 'text-loss' : ''}>Profit {show(y.profit)}</p>
          {y.hypothesis && <p className="mt-1 text-doubt">Unit in doubt. If {y.hypothesis.unit}: {formatInr(y.hypothesis.revenue)} revenue. Unverified.</p>}
          <p className="mt-1 text-note text-muted">From {y.revenue.sources.join(', ')}</p>
        </>
      ) : <p className="text-muted">{y.revenue.ok ? '' : `${y.revenue.reason}. This is missing data, not zero.`}</p>}
    </div>
  )
}
