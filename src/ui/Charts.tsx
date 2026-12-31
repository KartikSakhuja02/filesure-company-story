import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react'
import { Bar, CartesianGrid, Cell, ComposedChart, LabelList, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { CompanyReport, Metric, YearFigures } from '../pipeline'
import { formatInr } from '../pipeline/format'
import { useDrawOnce } from './motion'
import { clearSpot, moneyScale, roomFor, shownTicks } from './ticks'
import { useYear, YearPicker } from './YearSelection'

const INK = { ink: '#14213d', loss: '#b42318', doubt: '#8a4b00', muted: '#4a5568', line: '#d9d3c5', paper: '#fbf9f4' }
/** Keeps lines from running through a label. */
const HALO = { stroke: INK.paper, strokeWidth: 4, paintOrder: 'stroke', strokeLinejoin: 'round' } as const
const value = (m: Metric) => (m.ok ? m.value : null)
const short = (v: number) => (v === 0 ? '0' : formatInr(v).replace(' crore', '\u00a0cr').replace(' lakh', '\u00a0L'))

/** Space beside the plot, shared by both charts, the year picker, the bands and the marker, so their columns line up. */
const plot = { left: 54, right: 16 }
/** The smallest comfortable touch target, in pixels. */
const TARGET = 44

function useWidth() {
  const ref = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(1200)
  // In a part of the report that is put away there is nothing to measure.
  useLayoutEffect(() => {
    const read = () => { if (ref.current!.clientWidth) setWidth(ref.current!.clientWidth) }
    const seen = new ResizeObserver(read)
    read()
    seen.observe(ref.current!)
    return () => seen.disconnect()
  }, [])
  return { ref, width }
}

/** Points, labels and axes are there from the start. Only the line between the points, and the columns, are drawn. */
function Plot({ height, label, children }: { height: number; label: string; children: ReactNode }) {
  const { ref, draw } = useDrawOnce<HTMLDivElement>(1300, { threshold: 0.35 })
  return <div ref={ref} data-draw={draw} className="relative"><div style={{ height }} role="img" aria-label={label}>{children}</div></div>
}

/** Slides between years, so the eye can follow the choice from one column to the next. */
function Marker({ years }: { years: YearFigures[] }) {
  const { fy } = useYear()
  const at = years.findIndex((y) => y.fy === fy)
  const last = useRef(0)
  useEffect(() => { if (at >= 0) last.current = at }, [at])
  return (
    <div aria-hidden className="pointer-events-none absolute inset-y-0" style={plot}>
      <div data-marker={fy ?? ''} className={`h-full border-x border-ink/35 bg-ink/6 transition-[translate,opacity] duration-(--time-open) ${at < 0 ? 'opacity-0' : ''}`}
        style={{ width: `${100 / years.length}%`, translate: `${(at < 0 ? last.current : at) * 100}% 0` }} />
    </div>
  )
}

/** Years without figures, hatched down both plots. Neighbours with the same reason share one band. */
function Bands({ years, room, low }: { years: YearFigures[]; room: number; low: boolean }) {
  const bands: { from: number; count: number; text: string }[] = []
  years.forEach((y, i) => {
    if (y.revenue.ok || y.profit.ok) return
    const text = y.state === 'gap' ? 'Missing accounts' : 'Not usable', before = bands.at(-1)
    if (before && before.from + before.count === i && before.text === text) before.count++
    else bands.push({ from: i, count: 1, text })
  })
  return (
    <div aria-hidden className="pointer-events-none absolute inset-y-0" style={plot}>
      {bands.map((b) => (
        <div key={b.from} data-band={years.slice(b.from, b.from + b.count).map((y) => y.fy).join(' ')} className={`hatched absolute inset-y-0 flex justify-center ${low && b.count * room >= 90 ? 'pt-14' : 'pt-8'}`}
          style={{ left: `${(b.from / years.length) * 100}%`, width: `${(b.count / years.length) * 100}%` }}>
          <span className={`h-fit bg-paper text-center text-note text-muted ${b.count * room >= 90 ? 'px-2 py-1' : 'px-px py-1.5 leading-4 whitespace-nowrap [writing-mode:vertical-rl] rotate-180'}`}>{b.text}</span>
        </div>
      ))}
    </div>
  )
}

type Scale = ReturnType<typeof moneyScale>
interface Label { text: string; note?: string }
interface Point { year: YearFigures; label: string; revenue: number | null; filed: number | null; profit: number | null; revenueLabel: Label | null; profitLabel: Label | null }

/**
 * Revenue above profit: one set of years, each with its own scale, labelled in place instead of by a legend.
 * With `only`, one of the two by itself, and no year picker.
 */
export function Charts({ report, only }: { report: CompanyReport; only?: 'revenue' | 'profit' }) {
  const { years } = report
  const { fy, choose } = useYear()
  const { ref, width } = useWidth()
  const room = (width - plot.left - plot.right) / years.length
  const wide = width >= 592, roomy = room >= 104
  // The picker is the charts' axis only where every year gets a full-size target.
  const aligned = !only && wide && room >= TARGET
  const [revenueHeight, profitHeight] = only ? [wide ? 244 : 208, wide ? 244 : 208] : wide ? [204, aligned ? 172 : 200] : [208, 200]
  const at = years.findIndex((y) => y.fy === fy), last = years.findLastIndex((y) => y.state === 'reported')

  // Every year is labelled where there is room. Otherwise: the chosen year, doubtful values, the latest, then losses.
  const labelled = (metric: (y: YearFigures) => Metric, height: number) => {
    const values = years.map((y) => value(metric(y)))
    const known = values.filter((v) => v !== null), top = Math.max(0, ...known), range = top - Math.min(0, ...known) || 1
    const rank = (i: number) => (i === at ? 0 : years[i]!.state === 'suspect' ? 1 : i === last ? 2 : (values[i] ?? 0) < 0 ? 3 : 4)
    const spots = values.flatMap((v, i) => (v === null || (!wide && rank(i) === 4) ? [] : [{ at: i, y: ((top - v) / range) * (height - 80) }]))
    return roomFor(spots.sort((a, b) => rank(a.at) - rank(b.at) || b.at - a.at), room, wide ? 66 : 54)
  }
  const [revenueShown, profitShown] = [labelled((y) => y.revenue, revenueHeight), labelled((y) => y.profit, profitHeight)]
  const data: Point[] = years.map((y, i) => {
    const suspect = y.state === 'suspect', [revenue, profit] = [value(y.revenue), value(y.profit)]
    const revised = y.filing?.revised && report.filings.some((f) => f.status === 'superseded' && f.kind === 'accounts' && f.fy === y.fy)
    const label = (v: number | null, shown: Set<number>, note?: string): Label | null => (v === null || !shown.has(i) ? null
      : suspect ? { text: `${short(v)}${roomy ? ' as filed' : ''}`, note: roomy ? 'Unit to verify' : 'unit?' } : { text: short(v), note })
    return {
      year: y, label: y.fy, profit, revenue: suspect ? null : revenue, filed: suspect ? revenue : null,
      revenueLabel: label(revenue, revenueShown, revised && roomy ? 'Revised' : undefined), profitLabel: label(profit, profitShown),
    }
  })
  const [revenueScale, profitScale] = [years.map((y) => value(y.revenue)), years.map((y) => value(y.profit))].map((v) => moneyScale(v.filter((x) => x !== null))) as [Scale, Scale]
  // A loss that reaches the foot of the plot keeps its label clear of the years below.
  const axisHeight = room >= 58 ? 28 : 38, profitMargin = { top: 40, right: plot.right, left: 0, bottom: aligned ? 20 : 4 }
  const fullPlot = profitHeight - profitMargin.top - profitMargin.bottom - (aligned ? 0 : axisHeight)
  const below = ((Math.min(0, ...years.map((y) => value(y.profit) ?? 0)) - profitScale.low) / (profitScale.high - profitScale.low)) * fullPlot
  const foot = aligned || profitScale.low === 0 || below >= 20 ? 0 : 20, profitPlot = fullPlot - foot
  const profitY = (v: number) => profitMargin.top + ((profitScale.high - v) / (profitScale.high - profitScale.low)) * profitPlot
  const missing = years.map((y) => (y.revenue.ok || y.profit.ok ? '' : ` FY ${y.fy} has no value: ${y.revenue.reason}.`)).join('')
  const doubtful = years.filter((y) => y.state === 'suspect').map((y) => ` The unit filed for FY ${y.fy} needs checking.`).join('')
  const pick = (e: MouseEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect()
    const year = years[Math.floor((e.clientX - box.left - plot.left) / room)]?.fy
    if (year) choose(year === fy ? null : year)
  }

  const size = wide ? 12 : 11, oneLine = room >= 58
  const ticks = shownTicks(years.length, room, oneLine ? 58 : wide ? 34 : 28, at)
  const shared = (scale: Scale, bottom = 0) => (
    <>
      <CartesianGrid syncWithTicks vertical={false} stroke={INK.line} strokeWidth={0.75} />
      <YAxis tick={{ fill: INK.muted, fontSize: size }} tickLine={false} axisLine={false} width={plot.left} domain={[scale.low, scale.high]} ticks={scale.ticks} interval={0} padding={{ bottom }} tickFormatter={short} />
      {/* Years without figures are kept, so the tooltip can say why. */}
      <Tooltip filterNull={false} animationDuration={160} content={<ChartTip />} cursor={{ stroke: INK.muted, strokeWidth: 1, fill: 'transparent' }} />
    </>
  )
  const axis = <XAxis dataKey="label" scale="band" height={axisHeight} tick={<YearTick size={size} oneLine={oneLine} shown={ticks} chosen={fy} />} tickLine={false} axisLine={false} interval={0} />
  const unseen = { stroke: 'none', isAnimationActive: false, activeDot: false } as const
  // A note under the amount makes the label taller, and the highest point must still have room for it.
  const margin = { top: data.some((d) => d.revenueLabel?.note) ? 44 : 34, right: plot.right, left: 0, bottom: 4 }

  return (
    <div ref={ref}>
      {!only && <h3 className="mt-1 text-data font-semibold">Revenue</h3>}
      <div data-years data-plots onClick={pick} className="relative cursor-pointer">
        <Bands years={years} room={room} low={!!only} />
        {only !== 'profit' && <Plot key="revenue" height={revenueHeight} label={`Line chart of revenue by financial year.${missing}${doubtful} The yearly figures in the full report hold the same figures.`}>
          <ResponsiveContainer>
            <ComposedChart data={data} margin={margin}>
              {shared(revenueScale)}
              {axis}
              <ReferenceLine y={0} stroke={INK.ink} strokeWidth={1} />
              <Line dataKey="revenue" className="trend" stroke={INK.ink} strokeWidth={wide ? 3 : 2.5} strokeLinejoin="round" connectNulls={false} isAnimationActive={false}
                dot={{ r: room < 20 ? 3 : wide ? 5 : 4, fill: INK.ink, stroke: INK.paper, strokeWidth: 2 }} activeDot={{ r: 6, fill: INK.ink }}>
                <LabelList dataKey="revenue" content={<RevenueLabel of="revenue" data={data} size={size} frame={width} tight={room < 58} last={last} floor={revenueHeight - margin.bottom - axisHeight} />} />
              </Line>
              {/* The value as filed, whose unit is in doubt. It never joins the trend. */}
              <Line dataKey="filed" {...unseen} dot={{ r: wide ? 5 : 4, fill: INK.paper, stroke: INK.doubt, strokeWidth: 2 }}><LabelList dataKey="filed" content={<RevenueLabel of="filed" data={data} size={size} frame={width} tight={room < 58} last={last} floor={revenueHeight - margin.bottom - axisHeight} />} /></Line>
            </ComposedChart>
          </ResponsiveContainer>
        </Plot>}
        {!only && <h3 className="relative mt-1 w-fit bg-paper pr-2 text-data font-semibold">Profit or loss, as filed</h3>}
        {only !== 'revenue' && <Plot key="profit" height={profitHeight} label={`Column chart of profit or loss by financial year.${missing}${doubtful} The yearly figures in the full report hold the same figures.`}>
          <ResponsiveContainer>
            <ComposedChart data={data} margin={profitMargin}>
              {shared(profitScale, foot)}
              {/* Where the year picker lines up below, it is this chart's axis. */}
              {aligned ? <XAxis dataKey="label" scale="band" hide /> : axis}
              <ReferenceLine y={0} stroke={INK.ink} strokeWidth={1} />
              <Bar dataKey="profit" maxBarSize={wide ? 56 : 20} isAnimationActive={false} shape={<Column step={Math.min(60, 540 / years.length)} />}>
                {data.map((d) => <Cell key={d.label} fill={d.year.state === 'suspect' ? INK.doubt : (d.profit ?? 0) < 0 ? INK.loss : INK.ink} />)}
                <LabelList dataKey="profit" content={<ProfitLabel data={data} size={size} frame={width} tight={room < 58} room={room} toY={profitY} />} />
              </Bar>
            </ComposedChart>
          </ResponsiveContainer>
        </Plot>}
        <Marker years={years} />
      </div>
      {!only && <YearPicker years={years} aligned={aligned} />}
    </div>
  )
}

/** One profit or loss. It grows away from the zero line: up for a profit, down for a loss. */
function Column({ x = 0, y = 0, width = 0, height = 0, fill, index = 0, payload, step }: { step: number; x?: number; y?: number; width?: number; height?: number; fill?: string; index?: number; payload?: Point }) {
  const loss = (payload?.profit ?? 0) < 0
  return <rect data-column={loss ? 'loss' : 'profit'} x={x} y={Math.min(y, y + height)} width={width} height={Math.abs(height)} fill={fill} style={{ animationDelay: `${index * step}ms` }} />
}

/** On two lines where years are close together. Years left out here are still in the picker and the table. */
function YearTick({ x = 0, y = 0, index = 0, size, oneLine, shown, chosen, payload }: { size: number; oneLine: boolean; shown: Set<number>; chosen: string | null; x?: number; y?: number; index?: number; payload?: { value: string } }) {
  const fy = payload?.value ?? ''
  if (!shown.has(index)) return null
  return (
    <text x={x} y={y} data-year-tick textAnchor="middle" fill={fy === chosen ? INK.ink : INK.muted} fontWeight={fy === chosen && oneLine ? 600 : 400} fontSize={size}>
      {oneLine ? <tspan x={x} dy={14}>{fy}</tspan> : <><tspan x={x} dy={12}>{fy.slice(0, 4)}</tspan><tspan x={x} dy={14}>{fy.slice(4)}</tspan></>}
    </text>
  )
}

interface LabelProps { x?: number; y?: number; width?: number; height?: number; index?: number; data: Point[]; size: number; frame: number }
const textWidth = (label: Label, size: number) => Math.max(label.text.length, label.note?.length ?? 0) * size * 0.6 + 4
/** Moves a centred label just far enough to stay inside the chart. */
const inside = (centre: number, label: Label, size: number, frame: number) => {
  const half = textWidth(label, size) / 2
  return Math.min(Math.max(centre, half), frame - half)
}

/** Beside the line, never on it: left of a rising line, right of a falling one, under a low point. Close columns centre them all. */
function RevenueLabel({ x = 0, y = 0, width = 0, index = 0, data, size, frame, last, of, tight, floor }: LabelProps & { last: number; floor: number; tight: boolean; of: 'revenue' | 'filed' }) {
  const d = data[index], label = d?.revenueLabel
  if (!d || !label || d[of] === null) return null
  const own = d.revenue ?? 0, before = data[index - 1]?.revenue ?? null, after = data[index + 1]?.revenue ?? null
  const joined = d.revenue !== null, up = joined && after !== null && after > own, down = joined && before !== null && before > own
  const anchor = tight || up === down || (down && index === data.length - 1) ? 'middle' : up ? 'end' : 'start'
  // The last amount goes under the end of a falling line, where there is room above the axis.
  const falling = !tight && down && index === data.length - 1 && Number(y) + 28 < floor
  const under = (up && down) || falling, big = index === last ? size + 3 : size, middle = Number(x) + Number(width) / 2
  const centre = anchor === 'middle' ? inside(middle, label, big, frame) : middle + (anchor === 'end' ? 6 : -6)
  const top = under ? Number(y) + 22 : Number(y) - 12 - (label.note ? 14 : 0)
  return (
    <text x={centre} y={top} textAnchor={anchor} fontSize={big} fontWeight={600} {...HALO} fill={d.year.state === 'suspect' ? INK.doubt : INK.ink}>
      <tspan x={centre}>{label.text}</tspan>
      {label.note && <tspan x={centre} dy={14} fontSize={size} fontWeight={500} fill={joined ? INK.muted : INK.doubt}>{label.note}</tspan>}
    </text>
  )
}

/** Above a profit, below a loss, in the colour of its column. A profit too small to see is still named, at its true height. */
function ProfitLabel({ x = 0, y = 0, width = 0, height = 0, index = 0, data, size, frame, tight, room, toY }: LabelProps & { tight: boolean; room: number; toY: (v: number) => number }) {
  const d = data[index], label = d?.profitLabel
  if (!d || !label) return null
  const loss = (d.profit ?? 0) < 0, ends = [Number(y), Number(y) + Number(height)], middle = Number(x) + Number(width) / 2, column = Math.min(...ends)
  let centre = inside(middle, label, size, frame), last = column - 7
  if (tight && label.note && !loss) {
    // Between close columns it is lifted clear of its neighbours and joined to its own column by a thin line, always above zero.
    const taken = data.flatMap((p, i) => {
      if (i === index || p.profit === null || p.profit < 0) return []
      const at = middle + (i - index) * room, top = toY(p.profit), half = p.profitLabel ? textWidth(p.profitLabel, size) / 2 : 0
      const bar = { left: at - Number(width) / 2, right: at + Number(width) / 2, top, bottom: toY(0) }
      return half ? [bar, { left: at - half, right: at + half, top: top - 7 - size, bottom: top }] : [bar]
    })
    const spot = clearSpot(centre, column - 7, textWidth(label, size), 14 + size, taken)
    centre = inside(spot.x, label, size, frame)
    last = spot.bottom - 3
  }
  return (
    <>
      {last < column - 12 && <line data-leader x1={middle} x2={middle} y1={last + 4} y2={column} stroke={INK.doubt} strokeWidth={1} />}
      <text data-profit-label x={centre} y={loss ? Math.max(...ends) + 14 : last - (label.note ? 14 : 0)} textAnchor="middle" fontSize={size} fontWeight={600} {...HALO}
        fill={d.year.state === 'suspect' ? INK.doubt : loss ? INK.loss : INK.ink}>
        <tspan x={centre}>{label.text}</tspan>
        {label.note && <tspan x={centre} dy={14} fontWeight={500}>{label.note}</tspan>}
      </text>
    </>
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
          <p className={y.state !== 'suspect' && y.profit.ok && y.profit.value < 0 ? 'text-loss' : ''}>Profit {show(y.profit)}</p>
          {y.state === 'suspect' && <p className="mt-1 text-doubt">As filed. The unit needs checking.</p>}
          <p className="mt-1 text-note text-muted">From {y.revenue.sources.join(', ')}</p>
        </>
      ) : <p className="text-muted">{`${y.revenue.reason}. This is missing data, not zero.`}</p>}
    </div>
  )
}
