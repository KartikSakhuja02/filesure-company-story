/**
 * The line that runs through the whole story. It is always the same number of points, so in every scene it can become
 * something else: a rule on a document, the zero line of a chart, revenue itself, a ring round a doubtful figure, and
 * at the end the line the filings stand on. Positions are in pixels of the stage.
 */
export interface Dot { x: number; y: number; on: boolean }
export type Thread = Dot[]
type At = [x: number, y: number]

export const POINTS = 260
export const clamp = (v: number, low = 0, high = 1) => Math.min(high, Math.max(low, v))
/** Starts and ends gently, and never overshoots. */
export const smooth = (v: number) => { const t = clamp(v); return t * t * (3 - 2 * t) }
/** 0 to 1 between two moments. */
export const during = (now: number, from: number, to: number) => smooth((now - from) / (to - from))
export const mix = (a: number, b: number, t: number) => a + (b - a) * t

/** How a sheet of paper lands: past its size, back, and still. */
const POP = [0.36, 0.8, 1.09, 0.95, 1.03, 0.985, 1.01, 1]
export function pop(v: number): number {
  const at = clamp(v) * (POP.length - 1), i = Math.min(Math.floor(at), POP.length - 2)
  return mix(POP[i]!, POP[i + 1]!, at - i)
}

/** Spreads the points evenly along a path. */
export function along(path: At[]): Thread {
  const lengths = [0]
  for (let i = 1; i < path.length; i++) lengths.push(lengths[i - 1]! + Math.hypot(path[i]![0] - path[i - 1]![0], path[i]![1] - path[i - 1]![1]))
  const total = lengths.at(-1) || 1
  let k = 1
  return Array.from({ length: POINTS }, (_, n) => {
    const want = (n / (POINTS - 1)) * total
    while (k < path.length - 1 && lengths[k]! < want) k++
    const [a, b] = [path[k - 1]!, path[k] ?? path[k - 1]!], span = (lengths[k] ?? 0) - lengths[k - 1]! || 1, t = clamp((want - lengths[k - 1]!) / span)
    return { x: mix(a[0], b[0], t), y: mix(a[1], b[1], t), on: true }
  })
}

/** From one level to another in an S, leaving and arriving flat. */
export const bend = (a: At, b: At): At[] => Array.from({ length: 25 }, (_, i) => { const t = i / 24; return [mix(a[0], b[0], t), mix(a[1], b[1], smooth(t))] })

/** A ring drawn by hand: a little over one turn, not quite closing on itself. */
export const ring = (x: number, y: number, rx: number, ry: number): At[] => Array.from({ length: 90 }, (_, i) => {
  const t = i / 89, turn = -2.5 + t * Math.PI * 2.16, grow = 1 + 0.07 * t + 0.02 * Math.sin(turn * 3)
  return [x + Math.cos(turn) * rx * grow, y + Math.sin(turn) * ry * grow]
})

export interface Spot { x: number; y: number | null }
/**
 * Revenue drawn by a pen moving right, using up the zero line ahead of it. Behind the pen the line is at each year's value.
 * It is broken at the pen, so no moment of the drawing looks like a fall to zero, and wherever two years with figures are not
 * neighbours, so nothing is drawn through a missing or doubtful year.
 */
export function lifted(spots: Spot[], left: number, right: number, zero: number, pen: number): Thread {
  return Array.from({ length: POINTS }, (_, n) => {
    const x = mix(left, right, n / (POINTS - 1)), step = (right - left) / (POINTS - 1)
    if (x >= pen) return { x, y: zero, on: x >= pen + step * 2 }
    const i = spots.findLastIndex((s) => s.x <= x), [a, b] = [spots[i], spots[i + 1]]
    if (!a || !b || a.y === null || b.y === null) return { x, y: zero, on: false }
    const t = (x - a.x) / (b.x - a.x)
    return { x, y: mix(a.y, b.y, t), on: x < pen - step }
  })
}

export const between = (a: Thread, b: Thread, t: number): Thread => (t <= 0 ? a : t >= 1 ? b : a.map((p, i) => {
  const q = b[i]!
  return { x: mix(p.x, q.x, t), y: mix(p.y, q.y, t), on: t < 0.45 ? p.on : q.on }
}))

/** The same line leaving one shape along a curve and running on into the next. Used where the two are too unlike to become each other. */
export function travel(a: Thread, b: Thread, t: number): Thread {
  const [from, to] = [a.at(-1)!, b[0]!]
  const link = bend([from.x, from.y], [to.x, to.y]).slice(1, -1).map(([x, y]) => ({ x, y, on: true }))
  const all = [...a, ...link, ...b], tail = t * (a.length + link.length), head = mix(a.length, all.length, t)
  return all.map((p, i) => ({ ...p, on: p.on && i >= Math.floor(tail) && i <= head }))
}

/** The drawn part of a thread, as an SVG path. `drawn` is how much of it exists yet. */
export function pathOf(thread: Thread, drawn = 1): string {
  let d = '', down = false
  const last = drawn * (thread.length - 1)
  thread.forEach((p, i) => {
    if (i > last || !p.on) { down = false; return }
    d += `${down ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`
    down = true
  })
  return d
}
