import cues from './sample-cues.json'
import voice from './sample-voice.m4a'
import type { Scene } from '../scenes'

/** A scene in the recording: when it starts and ends, and when each line is said. In seconds. */
export interface Cue { start: number; end: number; texts: [at: number, text: string][] }
export interface Track { url: string; cues: Cue[] }

/** The supplied file the recording was made from. */
export const RECORDED_FROM = 'ba2e47f2f4185975d3f34483f1397baf8e0a6db06c57d84d1baddd862dadff1c'

async function sha256(text: string): Promise<string | null> {
  // Browsers offer this only on a secure page. Without it the recording cannot be checked, so it is not used.
  if (!globalThis.crypto?.subtle) return null
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))].map((b) => b.toString(16).padStart(2, '0')).join('')
}

/** True when every line of the recording is one the story would itself say, scene by scene and in order. The story may say more. */
export const saysTheSame = (recorded: Cue[], scenes: Scene[]): boolean => recorded.length === scenes.length && recorded.every((cue, i) => {
  let from = 0
  return cue.texts.every(([, text]) => { const at = scenes[i]!.says.indexOf(text, from); from = at + 1; return at >= 0 })
})

/**
 * The recording for the bundled sample, or null. It is matched by the sample's exact bytes and by its words against this story,
 * never by a company's name. If either ever changes, the recording is left out and the device's voice speaks instead.
 */
export async function trackFor(sampleText: string, scenes: Scene[]): Promise<Track | null> {
  if (!saysTheSame(cues as Cue[], scenes) || await sha256(sampleText) !== RECORDED_FROM) return null
  return { url: voice, cues: cues as Cue[] }
}
