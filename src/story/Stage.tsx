import { memo, type CSSProperties, type ReactNode } from 'react'
import { formatInr } from '../pipeline/format'
import { legalName, longestLine } from '../ui/names'
import { roomFor, shownTicks } from '../ui/ticks'
import type { Scene, Sheet, Slot, Visual } from './scenes'
import { along, bend, between, clamp, during, lifted, mix, pathOf, pop, ring, smooth, travel, type Spot, type Thread } from './thread'

export interface Size { w: number; h: number }
const PAPER = { w: 320, head: 104, row: 54, mark: 70, foot: 26 }
/** Paper is laid out this much larger and scaled back, so its words stay sharp when it is drawn large. */
const SHARP = 1.5
/** How long one scene takes to become the next. */
const TURN = 0.95
/** Seconds after which a scene has nothing left to draw. */
export const SETTLED = 60

/** Where a sheet lies: its middle, its scale and its tilt in degrees. */
interface Lie { x: number; y: number; s: number; tilt: number }
const rowsOf = (sheet: Sheet, most: number) => {
  const marked = sheet.lines[sheet.mark ?? -1]
  // The line the scene is about is always there, whatever else has to go.
  const kept = sheet.lines.filter((l, i) => l === marked || sheet.lines.slice(0, i).filter((x) => x !== marked).length < most - (marked ? 1 : 0))
  return { rows: kept, at: marked ? kept.indexOf(marked) : -1 }
}
const tallOf = (sheet: Sheet, most: number) => { const { rows, at } = rowsOf(sheet, most); return PAPER.head + rows.length * PAPER.row + (at >= 0 ? PAPER.mark - PAPER.row : 0) + PAPER.foot }
/** A point on a sheet, given from its top left corner, in stage pixels. */
const onSheet = (lie: Lie, tall: number, x: number, y: number): [number, number] => {
  const a = (lie.tilt * Math.PI) / 180, dx = (x - PAPER.w / 2) * lie.s, dy = (y - tall / 2) * lie.s
  return [lie.x + dx * Math.cos(a) - dy * Math.sin(a), lie.y + dx * Math.sin(a) + dy * Math.cos(a)]
}
const corners = (lie: Lie, tall: number) => [[0, 0], [PAPER.w, 0], [PAPER.w, tall], [0, tall]].map(([x, y]) => onSheet(lie, tall, x!, y!).join(',')).join(' ')
/** Where the marked line's words are on a sheet: its foot, and its middle. */
const markAt = (sheet: Sheet, most: number) => { const { at } = rowsOf(sheet, most), top = PAPER.head + Math.max(at, 0) * PAPER.row; return { foot: top + PAPER.mark - 12, middle: top + 45 } }
const wordsWide = (text: string, px: number) => Math.min(PAPER.w - 48, longestLine(text, 1) * px * 1.08)

/** Everything a scene needs to place itself. `hz` is the height of the zero line, which stays put from scene to scene. */
interface Frame { w: number; h: number; hz: number; tall: boolean; left: number; right: number }
const frameOf = ({ w, h }: Size): Frame => { const gutter = w < 640 ? 16 : Math.max(32, Math.min(72, w * 0.05)); return { w, h, hz: h * 0.78, tall: h > w * 0.95, left: gutter, right: w - gutter } }

interface Cast { sheets: { sheet: Sheet; lie: Lie; most: number }[] }
/** The documents in a scene, at rest. */
function castOf(v: Visual, f: Frame): Cast {
  const fit = (sheet: Sheet, most: number, high: number, wide: number) => Math.min(1.25, (f.h * high) / tallOf(sheet, most), (f.w * wide) / PAPER.w)
  switch (v.kind) {
    case 'opening': return { sheets: [{ sheet: v.sheet, most: 4, lie: f.tall ? { x: f.w * 0.5, y: f.h * 0.66, s: fit(v.sheet, 4, 0.6, 0.82), tilt: -2.5 } : { x: f.w * 0.24, y: f.h * 0.5, s: fit(v.sheet, 4, 0.92, 0.32), tilt: -3 } }] }
    case 'result': return { sheets: [{ sheet: v.sheet, most: 4, lie: f.tall ? { x: f.w * 0.36, y: f.h * 0.34, s: fit(v.sheet, 4, 0.62, 0.62), tilt: 2 } : { x: f.w * 0.24, y: f.h * 0.46, s: fit(v.sheet, 4, 0.86, 0.32), tilt: 2 } }] }
    case 'doubt': return { sheets: [{ sheet: v.sheet, most: 4, lie: { x: f.w * (f.tall ? 0.5 : 0.52), y: f.h * 0.47, s: fit(v.sheet, 4, 0.88, 0.82), tilt: -1.5 } }] }
    case 'sheets': {
      const n = v.sheets.length || 1, most = 2, step = f.tall ? f.h / n : (f.right - f.left) / n
      return { sheets: v.sheets.map((sheet, i) => ({ sheet, most, lie: f.tall
        ? { x: f.w * (v.doubt ? (n === 1 ? 0.5 : i % 2 ? 0.56 : 0.44) : i % 2 ? 0.58 : 0.55), y: step * (i + 0.5), s: fit(sheet, most, 0.94 / n, 0.8), tilt: i % 2 ? 1.6 : -1.6 }
        : { x: n === 1 ? f.w * 0.5 : f.left + step * (i + 0.5), y: f.hz - (tallOf(sheet, most) * fit(sheet, most, 0.72, 0.84 / Math.max(n, 2))) / 2 - 14, s: fit(sheet, most, 0.72, 0.84 / Math.max(n, 2)), tilt: i % 2 ? 1.4 : -1.4 } })) }
    }
    default: return { sheets: [] }
  }
}

/** The totals over a chart: how large they are, and the height they keep for themselves. */
const headOf = (f: Frame) => { const big = f.w < 640 ? clamp(f.h / 8, 26, 36) : Math.min(76, f.w / 15, f.h / 6), small = Math.max(15, big * 0.34); return { big, small, height: big + small + 20 } }
/** Free height over a chart: for a label over its highest point, and under the totals where there are any. */
const topOf = (f: Frame, headed: boolean) => (headed ? headOf(f).height + 34 : f.tall ? 140 : 60)

/** Slots along the axis, with one scale for the whole chart that always holds zero. */
function chartOf(slots: Slot[], f: Frame, zero: number, foot: number, top: number) {
  const step = (f.right - f.left) / slots.length, values = slots.flatMap((s) => (s.value === null ? [] : [s.value]))
  const up = Math.max(0, ...values), down = Math.max(0, ...values.map((v) => -v))
  const per = Math.min(up ? (zero - top) / up : Infinity, down ? Math.max(20, foot) / down : Infinity)
  const y = (v: number) => (Number.isFinite(per) ? zero - v * per : zero)
  const x = (i: number) => f.left + step * (i + 0.5)
  return { step, x, y, spots: slots.map((s, i): Spot => ({ x: x(i), y: s.value === null ? null : y(s.value) })) }
}
/**
 * Where zero goes when amounts may fall on both sides of it. Gains and losses share one scale, so equal amounts are equally
 * long. `top` and `foot` are kept for words. With no loss, zero stays where every other scene has it.
 */
export function sharedZero(values: number[], f: { h: number; hz: number }, top: number, foot: number): { zero: number; per: number } {
  const up = Math.max(0, ...values), down = Math.max(0, ...values.map((v) => -v))
  if (down === 0) return { zero: f.hz, per: up ? (f.hz - top) / up : 0 }
  const per = Math.max(0, f.h - top - foot) / (up + down)
  return { zero: top + up * per, per }
}
const RESULTS = { top: 44, foot: 34 }
const resultsZero = (slots: Slot[], f: Frame) => sharedZero(slots.map((s) => s.value ?? 0), f, RESULTS.top, RESULTS.foot).zero

/** The latest amounts side by side, each named over its own column. */
function pairOf(v: Extract<Visual, { kind: 'latest' }>, f: Frame) {
  const parts = [v.revenue && { name: 'Revenue', ...v.revenue }, v.profit && { name: v.profit.value < 0 ? 'Loss' : 'Profit', ...v.profit }].filter((x) => !!x)
  const step = Math.min((f.right - f.left) / Math.max(parts.length, 1), 400), words = (x: number) => (f.w < 760 ? short(x) : formatInr(x))
  const size = Math.min(f.w < 760 ? 28 : 46, ...parts.map((x) => (step - 14) / (words(x.value).length * 0.53)))
  return {
    ...sharedZero(parts.map((x) => x.value), f, size + 52, 14), size, words, width: Math.min(f.w < 640 ? 84 : 128, step * 0.5),
    parts: parts.map((x, i) => ({ ...x, at: f.w / 2 + (i - (parts.length - 1) / 2) * step })),
  }
}
/** The chart under a doubtful or latest scene, if it has one. */
const slotsIn = (v: Visual) => (v.kind === 'trend' || v.kind === 'doubt' || v.kind === 'latest' ? v.slots : null)

/**
 * The part of a scene's line that the next scene picks up. The chart it drew stays behind, so only the last stretch of it
 * moves on.
 */
function handedOn(v: Visual, f: Frame): Thread {
  if (v.kind !== 'trend') return threadOf(v, f, SETTLED).line
  const c = chartOf(v.slots, f, f.hz, f.h * 0.12, topOf(f, v.headed)), end = v.slots.findIndex((s) => s.fy === v.upTo), [a, b] = [c.spots[end - 1], c.spots[end]!]
  return along([a && a.y !== null ? [a.x, a.y] : [b.x - 1, b.y!], [b.x, b.y!]])
}

/** The thread in a scene, `p` seconds after it began. */
function threadOf(v: Visual, f: Frame, p: number): { line: Thread; drawn: number } {
  const [first, second] = castOf(v, f).sheets
  const under = (c: Cast['sheets'][number]) => { const tall = tallOf(c.sheet, c.most), y = markAt(c.sheet, c.most).foot; return [onSheet(c.lie, tall, 24, y), onSheet(c.lie, tall, PAPER.w - 24, y), onSheet(c.lie, tall, PAPER.w + 4, y)] }
  const flat = (y = f.hz) => along([[f.left, y], [f.right, y]])
  switch (v.kind) {
    case 'opening': {
      const [a, b, c] = under(first!) as [[number, number], [number, number], [number, number]]
      return { line: along([a, b, c, ...(f.tall ? bend(c, [f.w + 8, c[1] + 10]) : bend(c, [Math.max(c[0] + 14, f.w * 0.44), f.hz])), [f.w + 8, f.tall ? c[1] + 10 : f.hz]]), drawn: during(p, 0.8, 2.6) }
    }
    case 'result': {
      const [a, b, c] = under(first!) as [[number, number], [number, number], [number, number]]
      return { line: along([a, b, c, ...bend(c, [c[0] + (f.right - c[0]) * 0.28, f.hz]), [f.right, f.hz]]), drawn: 1 }
    }
    case 'trend': {
      const c = chartOf(v.slots, f, f.hz, f.h * 0.12, topOf(f, v.headed)), end = v.slots.findIndex((s) => s.fy === v.upTo)
      const from = c.x(0) - 1, to = c.x(end) + 6
      const spots = c.spots.map((s, i) => (i <= end ? s : { ...s, y: null }))
      const pen = mix(from, to, during(p, 0.7, 4.4))
      return { line: lifted(spots, f.left, f.right, f.hz, pen), drawn: 1 }
    }
    case 'doubt': {
      const c = first!, value = c.sheet.lines[c.sheet.mark ?? 0]?.value ?? '', wide = wordsWide(value, 30), [x, y] = onSheet(c.lie, tallOf(c.sheet, c.most), 24 + wide / 2, markAt(c.sheet, c.most).middle)
      return { line: along(ring(x, y, (wide / 2 + 20) * c.lie.s, 27 * c.lie.s)), drawn: 1 }
    }
    case 'latest': {
      if (v.slots && v.revenue) {
        // It stands up from zero in its own year. Nothing is drawn across a year whose accounts are missing or in doubt.
        const c = chartOf(v.slots, f, f.hz, f.h * 0.12, topOf(f, true)), b = v.slots.findIndex((s) => s.fy === v.revenue!.fy)
        if (b >= 0) return { line: along([[c.x(b), f.hz], [c.x(b), c.spots[b]!.y!]]), drawn: 1 }
      }
      return { line: flat(v.slots ? f.hz : pairOf(v, f).zero), drawn: 1 }
    }
    case 'results': return { line: flat(resultsZero(v.slots, f)), drawn: 1 }
    case 'sheets': {
      if (v.missing !== null) return { line: flat(), drawn: 1 }
      if (v.doubt && first) {
        const a = under(first), b = second ? under(second) : null
        return { line: along(b ? [...a.slice(0, 2), ...bend(a[2]!, b[0]!), b[1]!] : a.slice(0, 2)), drawn: 1 }
      }
      return { line: f.tall ? along([[f.w * 0.07, 4], [f.w * 0.07, f.h - 4]]) : flat(), drawn: 1 }
    }
    case 'record': return { line: flat(f.h * 0.62), drawn: 1 }
  }
}

const Paper = memo(function Paper({ sheet, most, doubt }: { sheet: Sheet; most: number; doubt?: boolean }) {
  const { rows, at } = rowsOf(sheet, most)
  return (
    <>
      <div data-paper-head><p>{sheet.form}</p><p>{sheet.id}</p></div>
      {rows.map((l, i) => (
        <div key={l.label} data-paper-row={i === at ? (doubt ? 'doubt' : 'mark') : ''}><span>{l.label}</span><strong><b>{l.value}</b></strong></div>
      ))}
    </>
  )
})

/** A paper label, stuck on once the ring is round the figure. */
const Label = ({ x, y, p, children }: { x: number; y: number; p: number; children: ReactNode }) => (p <= 0 ? null
  : <p data-stuck style={{ transform: `translate(${x}px, ${y}px) translate(-50%, -50%) rotate(${mix(9, 3, smooth(p * 3))}deg) scale(${pop(p / 0.45)})` }}>{children}</p>)

const short = (v: number) => formatInr(v).replace(' crore', '\u00a0cr').replace(' lakh', '\u00a0L')
const wide = (text: string, px: number) => text.length * px * 0.58 + 8

/** A year's name under its place, moved in where a long record puts that place at the very edge. */
const tickAt = (x: number, long: boolean, wide: number) => clamp(x, long ? 32 : 24, wide - (long ? 32 : 24))
/** Years under a chart, as many as fit. */
function Ticks({ slots, x, step, y, seen, wide }: { slots: Slot[]; x: (i: number) => number; step: number; y: number; seen: number; wide: number }) {
  const long = step >= 66, shown = shownTicks(slots.length, step, long ? 66 : 50)
  return slots.map((s, i) => shown.has(i) && <text key={s.fy} x={tickAt(x(i), long, wide)} y={y} data-tick-label textAnchor="middle" opacity={i <= seen ? 1 : 0.45}>{long ? s.fy : s.fy.slice(2)}</text>)
}
/** Hatched, with its reason, so a missing year is never read as a fall to zero. */
function Breaks({ slots, x, step, top, foot, seen }: { slots: Slot[]; x: (i: number) => number; step: number; top: number; foot: number; seen: (i: number) => number }) {
  return slots.map((s, i) => {
    if (s.state === 'value') return null
    const t = seen(i), words = s.state === 'gap' ? 'No accounts' : s.state === 'doubt' ? (foot - top < 150 ? 'In doubt' : 'Unit in doubt') : 'Not usable'
    // Neighbours without figures share one label.
    const alone = slots[i - 1]?.state !== s.state
    return t > 0 && (
      <g key={s.fy} data-break={s.state} style={{ clipPath: `inset(${(1 - t) * 100}% 0 0 0)` }}>
        <rect x={x(i) - step / 2} y={top} width={step} height={foot - top} fill={`url(#${s.state === 'doubt' ? 'hatch-doubt' : 'hatch'})`} />
        {alone && step > 17 && (step >= 96 ? <text x={x(i)} y={foot - 16} textAnchor="middle">{words}</text> : <text transform={`translate(${x(i) + 5} ${foot - 12}) rotate(-90)`}>{words}</text>)}
      </g>
    )
  })
}

/** Revenue up to a year. While it is being drawn the thread is the line, so only its points and words are here. */
function Trend({ slots, upTo, f, reach, drawn, plain, headed, avoid }: { slots: Slot[]; upTo: string; f: Frame; reach: number; drawn: boolean; plain?: boolean; headed: boolean; avoid?: { x: number; y: number } }) {
  const c = chartOf(slots, f, f.hz, f.h * 0.12, topOf(f, headed)), end = slots.findIndex((s) => s.fy === upTo)
  const pen = mix(c.x(0) - 1, c.x(end) + 6, reach)
  const seen = slots.map((_, i) => i <= end && c.x(i) <= pen)
  const values = slots.map((s) => s.value), first = values.findIndex((v) => v !== null)
  const lows = values.map((v, i) => { const before = values.slice(0, i).findLast((x) => x !== null); return v !== null && before != null && v < before })
  const rank = (i: number) => (i === end ? 0 : i === first ? 1 : lows[i] ? 2 : 3)
  const labels = roomFor(slots.flatMap((s, i) => (s.value === null || i > end || (c.step < 60 && rank(i) === 3) ? [] : [{ at: i, y: c.spots[i]!.y! }])).sort((a, b) => rank(a.at) - rank(b.at) || b.at - a.at), c.step, f.w < 640 ? 62 : 92)
  /** Beside its point, clear of the line: under a low, and to the left of a climb. */
  const place = (i: number) => {
    const { x, y } = { x: c.x(i), y: c.spots[i]!.y! }, half = wide(short(slots[i]!.value!), 15) / 2, next = i < end ? values[i + 1] : null, last = values[i - 1], room = f.hz - y > 36
    const climbs = next != null && next > values[i]!, under = room && (climbs || (lows[i]! && i === end)) && (last == null || last > values[i]!)
    return { x: clamp(climbs && !under ? x - half + 6 : x, f.left + half - 8, f.right - half + 8), y: y + (under ? 28 : climbs && c.step < 60 ? -28 : -16) }
  }
  const pieces = slots.slice(1).flatMap((_, i) => { const [a, b] = [c.spots[i]!, c.spots[i + 1]!]; return i + 1 <= end && a.y !== null && b.y !== null ? [`M${a.x} ${a.y}L${b.x} ${b.y}`] : [] })
  return (
    <g>
      <Breaks slots={slots} x={c.x} step={c.step} top={headed ? headOf(f).height + 6 : f.tall ? 104 : f.h * 0.08} foot={f.hz} seen={(i) => (i <= end ? clamp((pen - c.x(i) + c.step / 2) / c.step) : plain ? 1 : 0)} />
      <line x1={f.left} x2={f.right} y1={f.hz} y2={f.hz} data-zero />
      {drawn && <path d={pieces.join('')} data-trend />}
      <Ticks slots={slots} x={c.x} step={c.step} y={f.hz + 24} seen={plain ? slots.length : seen.lastIndexOf(true)} wide={f.w} />
      {slots.map((s, i) => s.value !== null && seen[i] && (
        <g key={s.fy}>
          <circle cx={c.x(i)} cy={c.spots[i]!.y!} r={c.step < 24 ? 3 : i === end ? 7 : 5} data-point />
          {labels.has(i) && !(avoid && Math.abs(place(i).x - avoid.x) < 74 && Math.abs(place(i).y - avoid.y) < 22) && <text {...place(i)} textAnchor="middle" data-amount={i === end ? 'last' : ''}>{short(s.value)}</text>}
        </g>
      ))}
    </g>
  )
}

/** One amount as a column from the zero line. A loss hangs below it. */
const Column = ({ x, zero, size, width, grown, loss }: { x: number; zero: number; size: number; width: number; grown: number; loss: boolean }) => (
  <rect data-column={loss ? 'loss' : 'gain'} x={x - width / 2} width={width} y={loss ? zero : zero - size * grown} height={Math.max(0, size * grown)} />
)

/** What a scene draws behind the paper. */
function Back({ v, f, p, out }: { v: Visual; f: Frame; p: number; out: number }) {
  const gone = 1 - during(out, 0, 0.55)
  switch (v.kind) {
    case 'result': {
      const loss = v.value < 0, x = f.tall ? f.w * 0.8 : f.w * 0.62, width = f.tall ? 54 : 84, room = loss ? f.h - f.hz - 34 : f.hz - (f.tall ? 120 : 90), size = v.value === 0 ? 0 : Math.max(24, f.tall && !loss ? room * 0.5 : room * 0.9)
      const grown = during(p, 1.5, 2.6) * gone, said = during(p, 2.3, 2.8) * gone, words = f.w < 760 ? short(v.value) : formatInr(v.value)
      return (
        <g>
          <Column x={x} zero={f.hz} size={size} width={width} grown={grown} loss={loss} />
          <g style={{ clipPath: `inset(0 ${(1 - said) * 100}% 0 0)` }}>
            {f.tall ? <><text x={x - width / 2 - 12} y={loss ? f.hz + room * 0.55 : f.hz - size - 14} textAnchor={loss ? 'end' : 'middle'} dx={loss ? 0 : width / 2} data-figure={loss ? 'loss' : ''} style={{ fontSize: loss ? 30 : 22 }}>{short(v.value)}</text></>
              : <text x={x + width / 2 + 24} y={loss ? f.hz + Math.min(room, 64) : f.hz - size / 2} data-figure={loss ? 'loss' : ''} style={{ fontSize: Math.min(68, f.w / 15, (f.right - x - width / 2 - 24) / (words.length * 0.52)) }}>{words}</text>}
          </g>
          {said > 0 && (f.tall && loss ? <text x={x - width / 2 - 12} y={f.hz + room * 0.55 + 26} textAnchor="end" data-tick-label>FY {v.fy}</text>
            : <text x={x} y={loss ? f.hz - 14 : f.hz + 26} textAnchor="middle" data-tick-label>FY {v.fy}</text>)}
        </g>
      )
    }
    case 'trend': return <g opacity={gone}><Trend slots={v.slots} upTo={v.upTo} f={f} reach={during(p, 0.7, 4.4)} drawn={out > 0} headed={v.headed} /></g>
    case 'doubt': return v.slots && <g opacity={Math.min(mix(1, 0.28, during(p, 0, 0.9)), gone)}><Trend slots={v.slots} upTo={v.upTo || (v.slots.at(-1)?.fy ?? '')} f={f} reach={1} drawn plain headed={v.headed} /></g>
    case 'latest': {
      const shown = during(p, 0.7, 1.5) * gone, side = during(p, 1.6, 2.3) * gone
      if (v.slots && v.revenue) {
        const c = chartOf(v.slots, f, f.hz, f.h * 0.12, topOf(f, true)), end = v.slots.findIndex((s) => s.fy === v.revenue!.fy), from = v.slots.findIndex((s) => s.fy === v.compare?.from), last = c.spots[end]!
        const upTo = v.slots[from >= 0 ? from : 0]!.fy, words = { x: Math.min(last.x, f.right - wide(short(v.revenue.value), 18) / 2 + 12), y: last.y! - 18 }
        return (
          <g opacity={gone}>
            <Trend slots={v.slots} upTo={upTo} f={f} reach={1} drawn plain headed avoid={words} />
            <g style={{ opacity: shown > 0 ? 1 : 0 }}>
              <circle cx={last.x} cy={last.y!} r={9 * pop(shown)} data-point />
              <text {...words} textAnchor="middle" data-amount="last">{short(v.revenue.value)}</text>
            </g>
            <Totals v={v} f={f} side={side} />
          </g>
        )
      }
      // No line to join: each amount stands alone on the zero line, named with its own year.
      const { parts, zero, per, size: big, words, width } = pairOf(v, f)
      return (
        <g opacity={gone}>
          {parts.map((x, i) => {
            const { at } = x, loss = x.value < 0, grown = during(p, 0.8 + i * 0.5, 1.9 + i * 0.5)
            const size = x.value === 0 ? 0 : Math.max(2, Math.abs(x.value) * per), top = zero - (loss ? 0 : size) - 16
            return (
              <g key={x.name}>
                <Column x={at} zero={zero} size={size} width={width} grown={grown} loss={loss} />
                <g style={{ clipPath: `inset(0 ${(1 - during(p, 1.3 + i * 0.5, 1.9 + i * 0.5)) * 100}% 0 0)` }}>
                  <text x={at} y={top} textAnchor="middle" data-figure={loss ? 'loss' : ''} style={{ fontSize: big }}>{words(x.value)}</text>
                  <text x={at} y={top - big - 6} textAnchor="middle" data-tick-label>{x.name}, FY {x.fy}</text>
                </g>
              </g>
            )
          })}
        </g>
      )
    }
    case 'results': {
      const zero = resultsZero(v.slots, f), c = chartOf(v.slots, f, zero, f.h - zero - RESULTS.foot, RESULTS.top), n = v.slots.length, last = v.slots.findLastIndex((s) => s.value !== null)
      const rank = (i: number) => (i === last ? 0 : (v.slots[i]!.value ?? 0) < 0 ? 1 : 2)
      const labels = roomFor(v.slots.flatMap((s, i) => (s.value === null ? [] : [{ at: i, y: c.spots[i]!.y! }])).sort((a, b) => rank(a.at) - rank(b.at) || b.at - a.at), c.step, f.w < 640 ? 64 : 92)
      const grown = (i: number) => during(p, 0.9 + (i / n) * 2.2, 1.7 + (i / n) * 2.2)
      const below = v.slots.some((s) => (s.value ?? 0) < 0)
      return (
        <g opacity={gone}>
          <Breaks slots={v.slots} x={c.x} step={c.step} top={f.h * 0.08} foot={Math.max(zero, below ? f.h - 40 : zero)} seen={grown} />
          <line x1={f.left} x2={f.right} y1={zero} y2={zero} data-zero />
          {/* Beside a loss the year goes above the zero line, clear of the column. */}
          {v.slots.map((s, i) => shownTicks(n, c.step, c.step >= 66 ? 66 : 50).has(i) && <text key={s.fy} x={tickAt(c.x(i), c.step >= 66, f.w)} y={(s.value ?? 0) < 0 ? zero - 12 : zero + 24} textAnchor="middle" data-tick-label>{c.step >= 66 ? s.fy : s.fy.slice(2)}</text>)}
          {v.slots.map((s, i) => s.value !== null && (
            <g key={s.fy}>
              <Column x={c.x(i)} zero={zero} size={Math.max(s.value === 0 ? 0 : 2, Math.abs(c.y(s.value) - zero))} width={clamp(c.step * 0.5, 3, 92)} grown={grown(i)} loss={s.value < 0} />
              {labels.has(i) && grown(i) > 0.9 && <text x={c.x(i)} y={c.y(s.value) + (s.value < 0 ? 24 : -12)} textAnchor="middle" data-amount={s.value < 0 ? 'loss' : i === last ? 'last' : ''}>{short(s.value)}</text>}
            </g>
          ))}
        </g>
      )
    }
    case 'record': {
      const n = v.marks.length, step = (f.right - f.left) / n, zero = f.h * 0.62, high = Math.min(150, f.h * 0.34), width = clamp(step * 0.26, 1.2, 12)
      const starts = v.marks.flatMap((m, i) => (v.marks[i - 1]?.year === m.year ? [] : [i]))
      let free = -Infinity
      return (
        <g>
          {v.marks.map((m, i) => {
            const at = 0.9 + (i / n) * 1.5, t = smooth((p - at) / 0.35), size = high * (m.tall ? 1 : 0.5)
            return t > 0 && <rect key={i} data-record-mark={m.doubt ? 'doubt' : ''} x={f.left + step * i} width={m.doubt ? Math.max(width * 1.5, 3) : width} y={zero - size - (1 - t) * 26} height={size} fill={m.doubt ? 'url(#hatch-mark)' : undefined} />
          })}
          {starts.map((i) => {
            const x = f.left + step * i, words = v.marks[i]!.year
            if (x < free || x + wide(words, 15) > f.w) return null
            free = x + wide(words, 15) + 6
            return p > 0.9 + (i / n) * 1.5 && <text key={i} x={x} y={zero + 32} data-tick-label style={{ fontSize: 16 }}>{words}</text>
          })}
        </g>
      )
    }
    default: return null
  }
}

/** The latest revenue and profit in full, with their year and what they are compared with, in the height kept for them over the chart. */
function Totals({ v, f, side }: { v: Extract<Visual, { kind: 'latest' }>; f: Frame; side: number }) {
  const { big, small } = headOf(f), revenue = formatInr(v.revenue!.value), year = `Revenue, FY ${v.revenue!.fy}`
  const profit = v.profit && v.profit.fy === v.revenue!.fy ? `${v.profit.value < 0 ? 'Loss' : 'Profit'} ${formatInr(Math.abs(v.profit.value))}` : ''
  const change = v.compare ? `${v.compare.text} ${v.compare.text.startsWith('+') || v.compare.text.startsWith('-') ? 'from' : 'since'} FY ${v.compare.from}` : ''
  const room = f.right - f.left, figure = Math.min(big, (room - year.length * 7.6 - 12) / (revenue.length * 0.5)), under = Math.min(small, room / ((profit.length + change.length + 3) * 0.54))
  return (
    <g data-totals style={{ clipPath: `inset(0 ${(1 - side) * 100}% 0 0)` }}>
      <text x={f.left} y={big} data-figure="" style={{ fontSize: figure }}>{revenue}<tspan dx={10} data-tick-label>{year}</tspan></text>
      <text x={f.left} y={big + small + 8} style={{ fontSize: under }}>
        {profit && <tspan data-under={v.profit!.value < 0 ? 'loss' : ''}>{profit}</tspan>}
        {change && <tspan dx={profit ? under * 1.2 : 0} data-compare>{change}</tspan>}
      </text>
    </g>
  )
}

/** Paper slides in and lands, and is pulled away to the left when the scene turns. */
function lieAt(rest: Lie, f: Frame, p: number, out: number, i: number, hinge: boolean): Lie {
  const inn = clamp((p - i * 0.28) / 0.75), away = smooth(out / 0.6), eased = smooth(inn)
  if (hinge) return { ...rest, s: rest.s * (p - i * 0.28 <= 0 ? 0.0001 : pop(inn)), x: rest.x - away * f.w * 1.1, tilt: rest.tilt - away * 6 }
  // From above, so it never passes over the words.
  return { x: mix(rest.x + f.w * 0.16, rest.x, eased) - away * f.w * 0.95, y: mix(-f.h * 0.75, rest.y, eased), s: rest.s * mix(1.06, 1, smooth((inn - 0.6) / 0.4)), tilt: rest.tilt + (1 - eased) * 11 - away * 7 }
}

/**
 * One moment of the story. Everything here follows from the scene and the time, so pausing, stepping and replaying need
 * nothing more than another time. `p` is seconds into the scene; `before` is the scene it is turning away from.
 */
export function Stage({ scene, before, p, size }: { scene: Scene; before: Scene | null; p: number; size: Size }) {
  // A ring waits for its paper to land.
  const f = frameOf(size), v = scene.visual, wait = v.kind === 'doubt' ? 0.75 : 0, leaving = before && p < TURN + wait ? before : null
  const own = threadOf(v, f, p), t = during(p, wait, TURN + wait)
  const turns = leaving && (v.kind === 'doubt') !== (leaving.visual.kind === 'doubt')
  const line = leaving ? (turns ? travel : between)(handedOn(leaving.visual, f), own.line, t) : own.line
  const d = pathOf(line, own.drawn)
  const doubt = scene.tone === 'doubt' && v.kind !== 'record' ? (leaving ? t : 1) : leaving?.tone === 'doubt' ? 1 - t : 0
  const papers = [
    ...(leaving ? castOf(leaving.visual, f).sheets.map((c, i) => ({ ...c, key: `${leaving.id}-${i}`, now: lieAt(c.lie, f, SETTLED, p, i, leaving.visual.kind === 'sheets'), out: p, doubt: leaving.tone === 'doubt' })) : []),
    ...castOf(v, f).sheets.map((c, i) => ({ ...c, key: `${scene.id}-${i}`, now: lieAt(c.lie, f, p, 0, i, v.kind === 'sheets'), out: 0, doubt: scene.tone === 'doubt' })),
  ]
  const tip = v.kind === 'trend' && p > 0.7 && p < 4.4 ? line.findLast((q) => q.on && q.y !== f.hz) : null
  const name = v.kind === 'opening' ? v.company : null, legal = name && legalName(name), room = f.tall ? f.right - f.left : f.right - f.w * 0.46
  // Never too small to read. A name too long for that wraps, anywhere if it must, and ends in an ellipsis. The player's own label has it whole.
  const high = f.tall ? f.h * 0.33 : f.hz - 18, letters = name ? clamp(Math.min(room / longestLine(name, 3) * 0.97, f.h / (f.tall ? 9 : 4.4)), f.w < 640 ? 24 : 32, f.tall ? 50 : 96) : 0
  const ink = `color-mix(in oklab, #a9ded4, #f2b25c ${Math.round(doubt * 100)}%)`
  return (
    <>
      <svg className="absolute inset-0 size-full overflow-visible" aria-hidden>
        <defs>
          <pattern id="hatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="1.4" height="8" fill="#4d756d" /></pattern>
          <pattern id="hatch-doubt" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="1.4" height="8" fill="#8d7440" /></pattern>
          <pattern id="hatch-mark" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="2.4" height="5" fill="#f2b25c" /></pattern>
        </defs>
        {leaving && <Back v={leaving.visual} f={f} p={SETTLED} out={slotsIn(leaving.visual) && slotsIn(v) ? 0.0001 + (v.kind === 'latest' ? 0 : p) : p} />}
        <Back v={v} f={f} p={p} out={0} />
        {v.kind === 'sheets' && !v.doubt && papers.map((c) => c.out === 0 && p > 0.6 && <circle key={c.key} cx={f.tall ? f.w * 0.07 : c.now.x} cy={f.tall ? c.now.y : f.hz} r={6} data-point />)}
        {v.kind === 'sheets' && v.missing !== null && <g><rect x={f.w / 2 - 110} y={f.h * 0.1} width={220} height={f.hz - f.h * 0.1} data-missing /><text x={f.w / 2} y={f.h * 0.44} textAnchor="middle">Not in this file</text></g>}
      </svg>
      {name && legal && (
        <p data-company title={name} style={{ left: f.tall ? f.left : f.w * 0.46, top: f.tall ? 0 : undefined, bottom: f.tall ? undefined : f.h - f.hz + 18, width: room, fontSize: letters, WebkitLineClamp: Math.max(1, Math.floor(high / (letters * 1.02))), clipPath: `inset(-10% ${(1 - during(p, 0.25, 1.3)) * 100}% -10% 0)` } as CSSProperties}>{legal.main} {legal.form}</p>
      )}
      {papers.map((c) => (
        <div key={c.key} data-paper style={{ zoom: SHARP, width: PAPER.w, height: tallOf(c.sheet, c.most), transform: `translate(${c.now.x / SHARP}px, ${c.now.y / SHARP}px) translate(-50%, -50%) rotate(${c.now.tilt}deg) scale(${c.now.s / SHARP})`, '--swipe': c.out ? 1 : during(p, 1.1, 1.8), '--again': c.out ? 1 : during(p, 1.6, 2.2) } as CSSProperties}>
          <Paper sheet={c.sheet} most={c.most} doubt={c.doubt} />
        </div>
      ))}
      <svg className="absolute inset-0 size-full overflow-visible" aria-hidden>
        <clipPath id="on-paper">{papers.map((c) => <polygon key={c.key} points={corners(c.now, tallOf(c.sheet, c.most))} />)}</clipPath>
        <path d={d} data-thread-line stroke={ink} />
        {/* The same line in a darker ink wherever it crosses paper. */}
        {papers.length > 0 && <path d={d} data-thread-line stroke={`color-mix(in oklab, #00625b, #b86a00 ${Math.round(doubt * 100)}%)`} clipPath="url(#on-paper)" />}
        {tip && <circle cx={tip.x} cy={tip.y} r={8} data-tip />}
      </svg>
      {v.kind === 'doubt' && papers.filter((c) => !c.out).map((c) => { const [x, y] = onSheet(c.lie, tallOf(c.sheet, c.most), PAPER.w - 26, markAt(c.sheet, c.most).middle - 34); return <Label key="label" x={Math.min(x, f.w - 66)} y={y} p={p - 2.1}>Unit to check</Label> })}
    </>
  )
}
