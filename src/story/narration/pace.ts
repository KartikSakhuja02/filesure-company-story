import type { Scene } from '../scenes'
import { secondsToSay } from '../spoken'
import type { Source } from './useNarration'

/** By now every scene has finished drawing. */
export const DRAWN = 4.6
/** The quiet before a scene's first line. */
export const LEAD = 0.4
/** The quiet after its last. */
export const TAIL = 0.6

/** A wait shorter than this is not worth mentioning. */
export const NOTICED = 0.8
/** How long the recording may take to start or to pick up again. Measured on an overloaded computer, it took up to 6 seconds. */
export const PATIENCE = 15
/** Loaded, but silent for this long: it is started once more, in case the start was lost. */
export const NUDGE = 7
/** How long the story waits to learn what voice there is. After that it plays, and the voice joins in when it can. */
export const LOOKING = 8
/** How far a scene is drawn before the device's voice has begun. */
export const AHEAD = 1.5

/** How long each scene lasts. Exact when silent or recorded. With the device's voice it is an estimate, because voices differ. */
export function pace(scenes: Scene[], source: Source | null): number[] {
  if (!source) return scenes.map((s) => s.seconds)
  if (source.kind === 'track') return source.cues.map((c) => c.end - c.start)
  return scenes.map((s) => Math.max(DRAWN, LEAD + s.says.reduce((sum, l) => sum + secondsToSay(l), 0) + TAIL))
}
