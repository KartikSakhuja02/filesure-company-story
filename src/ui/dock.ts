export type Dock = 'right' | 'left' | 'sheet'

/** Space kept between the claim and the panel, for the line. */
const GAP = 32

/**
 * Where the evidence opens, so that the claim never has to move sideways. The right side is preferred.
 * A claim on the right of the page gets the panel on the left. The bottom sheet is for narrow
 * screens, and for a claim too wide to leave either side free. Lengths are in pixels.
 */
export function dockFor({ viewport, rem, left, right }: { viewport: number; rem: number; left: number; right: number }): { dock: Dock; width: number } {
  if (viewport < 75 * rem) return { dock: 'sheet', width: viewport } // matches --breakpoint-margin
  // As wide as the evidence margin and the space outside it.
  const width = Math.min(30 * rem, (viewport - Math.min(viewport, 78 * rem)) / 2 + 21.5 * rem)
  if (right + GAP <= viewport - width) return { dock: 'right', width }
  if (left - GAP >= width) return { dock: 'left', width }
  return { dock: 'sheet', width: viewport }
}

/** The least the sheet can be and still be read: its title bar, and a few lines that scroll. */
const SHEET_LEAST = 176

/**
 * How tall the bottom sheet is. It takes up to 56% of the screen, less when the claim needs the room.
 * `room` is the height between the page header and the bottom edge or the on-screen keyboard. `safe` is
 * the strip at the bottom a phone keeps for itself. For a claim too long for even the least sheet, see cannotShareRoom.
 */
export function sheetHeight({ view, room, claim, safe }: { view: number; room: number; claim: number; safe: number }): number {
  const wanted = Math.min(view * 0.56, room - Math.max(claim + 24, 144))
  return Math.floor(Math.min(room, Math.max(wanted, SHEET_LEAST + safe)))
}

/**
 * True when the claim and the least readable sheet cannot both be shown, as on a phone held sideways.
 * The evidence then takes all the room under the page header, and repeats the claim in full at its top.
 */
export const cannotShareRoom = ({ room, claim, safe }: { room: number; claim: number; safe: number }): boolean => claim + 24 + SHEET_LEAST + safe > room

/** How far to scroll so the claim sits between two edges. Zero when it already does. Its start wins when it cannot fit. */
export function scrollNeeded(claim: { top: number; bottom: number }, from: number, to: number): number {
  if (claim.top >= from && claim.bottom <= to) return 0
  return claim.top < from || claim.bottom - claim.top > to - from ? claim.top - from : claim.bottom - to
}

export interface Rect { left: number; right: number; top: number; bottom: number }
type Point = [x: number, y: number]

/** Kept clear around other text, so the line never looks like it strikes a figure out. */
const CLEAR = 3
const hits = (texts: Rect[], a: Point, b: Point) => texts.some((t) =>
  Math.max(a[0], b[0]) > t.left - CLEAR && Math.min(a[0], b[0]) < t.right + CLEAR && Math.max(a[1], b[1]) > t.top - CLEAR && Math.min(a[1], b[1]) < t.bottom + CLEAR)

/**
 * The line from under a claim to a side panel's edge, level with the filing shown. It curves straight
 * there when nothing is in the way. Otherwise it takes the nearest gap between the lines of text,
 * then follows the panel's edge. Where no gap is wide enough there is no line, and the panel does without it.
 */
export function sideLine({ claim, y, dock, edge, end, texts }: { claim: Rect; y: number; dock: 'left' | 'right'; edge: number; end: number; texts: Rect[] }): string {
  const [far, near] = dock === 'left' ? [claim.right, claim.left - 8] : [claim.left, claim.right + 8]
  const bend = (near + edge) / 2
  const curve: Point[] = Array.from({ length: 41 }, (_, i) => {
    const t = i / 40, u = 1 - t
    return [u ** 3 * near + 3 * u * u * t * bend + 3 * u * t * t * bend + t ** 3 * edge, u ** 3 * y + 3 * u * u * t * y + 3 * u * t * t * end + t ** 3 * end]
  })
  const direct = `M${far} ${y} H${near} C${bend} ${y} ${bend} ${end} ${edge} ${end}`
  if (!curve.some((p, i) => i > 0 && hits(texts, curve[i - 1]!, p)) && !hits(texts, [far, y], [near, y])) return direct
  // Under the claim where there is room, or from its side where other text sits directly below.
  const other = dock === 'left' ? claim.right + 8 : claim.left - 8
  const middle = y - 13
  const starts = [
    ...(hits(texts, [claim.left, y], [claim.right, y]) ? [] : [{ from: `M${far} ${y} H${near}`, x: near, y }, { from: `M${near} ${y} H${other}`, x: other, y }]),
    { from: `M${near} ${middle}`, x: near, y: middle },
  ]
  for (let step = 0; step <= 240; step++) for (const s of starts) for (const level of [s.y + step, s.y - step]) {
    if (s.x === other && level < y && level > claim.top - CLEAR) continue // would run through the claim itself
    if (!hits(texts, [s.x, s.y], [s.x, level]) && !hits(texts, [s.x, level], [edge, level])) return `${s.from} V${level} H${edge} V${end}`
  }
  // Text above and below hems the claim in. The line runs on beside it first, then turns.
  const way = dock === 'left' ? -1 : 1
  for (const from of [y, middle]) for (let on = 16; on <= 240; on += 8) {
    const x = near + way * on
    if ((edge - x) * way <= 0 || hits(texts, [near, from], [x, from])) break
    for (let step = 0; step <= 240; step++) for (const level of [from + step, from - step]) {
      if (!hits(texts, [x, from], [x, level]) && !hits(texts, [x, level], [edge, level])) return `M${from === y ? far : near} ${from} H${x} V${level} H${edge} V${end}`
    }
  }
  return ''
}
