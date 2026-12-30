/** Which axis labels to print when each year has `room` pixels and a label needs `need`. They are counted back from the latest. The chosen one is always printed, in place of any beside it. */
export function shownTicks(count: number, room: number, need: number, chosen = -1): Set<number> {
  const step = Math.max(1, Math.ceil(need / Math.max(room, 1)))
  const shown = new Set<number>()
  for (let i = count - 1; i >= 0; i -= step) if (chosen < 0 || Math.abs(i - chosen) >= step) shown.add(i)
  if (chosen >= 0) shown.add(chosen)
  return shown
}

/** One value label: its year's position, and its height on the plot in pixels. */
export interface Spot { at: number; y: number }

/** Keeps the labels that fit, most important first. Two may share a column's width only when they sit at clearly different heights. */
export function roomFor(spots: Spot[], room: number, need: number, tall = 36): Set<number> {
  const kept: Spot[] = []
  for (const s of spots) if (kept.every((k) => k.at !== s.at && (Math.abs(k.at - s.at) * room >= need || Math.abs(k.y - s.y) >= tall))) kept.push(s)
  return new Set(kept.map((k) => k.at))
}

/**
 * A monetary axis that always holds zero: the smallest round step that covers the values in three intervals.
 * The step has two significant figures at most and is never under a rupee, so no two ticks print the same.
 */
export function moneyScale(values: number[]): { low: number; high: number; ticks: number[] } {
  const [min, max] = [Math.min(0, ...values), Math.max(0, ...values)]
  if (min === max) return { low: 0, high: 1, ticks: [0] } // nothing but zeros: only zero is worth naming
  const rough = (max - min) / 3
  const unit = Math.max(1, 10 ** (Math.floor(Math.log10(rough)) + 1) / 20)
  const below = (step: number) => Math.ceil(-min / step), above = (step: number) => Math.ceil(max / step)
  let step = Math.max(1, Math.ceil(rough / unit)) * unit
  while (below(step) + above(step) > 3) step += unit
  const ticks = Array.from({ length: below(step) + above(step) + 1 }, (_, i) => (i - below(step)) * step)
  return { low: ticks[0]!, high: ticks.at(-1)!, ticks }
}

export interface Box { left: number; right: number; top: number; bottom: number }

/** The lowest free place for a label over its column. It may lean to either side, as long as it stays above the column. */
export function clearSpot(centre: number, base: number, width: number, height: number, taken: Box[]): { x: number; bottom: number } {
  const lean = width / 2 - 4
  return [0, -0.5, 0.5, -1, 1].map((n) => {
    const x = centre + n * lean, hits = (bottom: number) => taken.find((b) => b.left < x + width / 2 && b.right > x - width / 2 && b.top < bottom && b.bottom > bottom - height)
    let bottom = base
    for (let hit = hits(bottom); hit; hit = hits(bottom)) bottom = hit.top - 3
    return { x, bottom }
  }).reduce((best, spot) => (spot.bottom > best.bottom ? spot : best))
}
