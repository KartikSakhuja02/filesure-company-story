/** A line from a filing's mark down to the fact that filing supports. Lengths are in pixels, from the top left of the opening. */
export interface Hang { x: number; y: number; block: { left: number; right: number; top: number } }

const round = (n: number) => Math.round(n * 2) / 2

export interface Line { d: string; length: number }

/** Straight down where the fact is below. Otherwise along a lane to its nearest side. */
function line({ x, y, block }: Hang, lane: number): Line {
  const to = Math.min(Math.max(x, block.left), block.right)
  if (to === x) return { d: `M${round(x)} ${round(y)}V${round(block.top)}`, length: Math.ceil(Math.abs(block.top - y)) }
  return {
    d: `M${round(x)} ${round(y)}V${round(lane)}H${round(to)}${lane === block.top ? '' : `V${round(block.top)}`}`,
    length: Math.ceil(Math.abs(lane - y) + Math.abs(to - x) + Math.abs(block.top - lane)),
  }
}

/**
 * The two lines under the strip. The doubtful figure stands to the left of the latest one, so when its
 * filing comes after the latest one's the lines would have to cross. It then has none: its ID still names it.
 */
export function hangLines(doubt: Hang | null, latest: Hang | null): { doubt: Line | null; latest: Line | null } {
  const crossed = !!doubt && !!latest && doubt.x >= latest.x
  const lane = doubt?.block.top ?? (latest ? latest.y + 24 : 0)
  // Going right, the line from the later filing keeps above the other. Going left, below it.
  const apart = latest && latest.x < latest.block.left ? -12 : 12
  return { doubt: doubt && !crossed ? line(doubt, lane) : null, latest: latest && line(latest, doubt && !crossed ? lane + apart : lane) }
}
