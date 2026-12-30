import { useCallback, useEffect, useRef, useState } from 'react'
import type { Story } from '../scenes'
import type { Track } from './track'

export type Source = { kind: 'track'; sound: HTMLAudioElement; cues: Track['cues'] } | { kind: 'device' }
export interface Narration {
  on: boolean
  /** Where the voice comes from, once that is known. Until then the story plays without it. */
  source: Source | null
  /** Why there is no voice, when there should be. */
  note: string | null
  turn: (on: boolean) => void
  /** The voice stopped working. The story goes on without it. */
  fail: (why: string) => void
}

export const NO_VOICE = 'This device has no English voice of its own, so the story plays with captions only.'
export const BLOCKED = 'The browser blocked the sound. Press Narration to try again.'
export const BROKEN = 'The voice stopped, so the story goes on with captions only.'
/** Trying again can help with these. It cannot give a device a voice it does not have. */
export const canRetry = (note: string | null) => note === BLOCKED || note === BROKEN

/**
 * Whether the story is narrated, and by what. Off until someone asks. The bundled sample has a recording, fetched when it is
 * first wanted. Any other company is read out by the device itself, so nothing about it is sent anywhere.
 */
export function useNarration(story: Story, isSample: boolean): Narration {
  const [state, setState] = useState<Pick<Narration, 'on' | 'source' | 'note'>>({ on: false, source: null, note: null })
  // Each press is a new request. An answer to an earlier one, or to one from a company that has gone, is dropped.
  const request = useRef(0), made = useRef<Made>({ sound: null, gone: false })
  useEffect(() => {
    const mine = made.current
    mine.gone = false
    return () => { request.current++; mine.gone = true; if (mine.sound) { discard(mine.sound); mine.sound = null } }
  }, [])

  const turn = useCallback((on: boolean) => {
    const mine = ++request.current
    if (!on) { setState((s) => ({ ...s, on: false, note: null })); return }
    setState((s) => ({ on: true, source: s.source, note: null }))
    void (async () => {
      const source = await find(story, isSample, made.current).catch(() => null)
      if (request.current === mine) setState(source ? { on: true, source, note: null } : { on: false, source: null, note: NO_VOICE })
    })()
  }, [story, isSample])
  const fail = useCallback((note: string) => { request.current++; setState((s) => ({ on: false, source: s.source, note })) }, [])
  return { ...state, turn, fail }
}

/** The recording, loaded from memory and let go with the company it belongs to. */
interface Made { sound: HTMLAudioElement | null; gone: boolean }

/**
 * Made as soon as narration is turned on, not when the story opens. Reading the file can take seconds on a busy computer, and
 * this way that is usually over before anyone presses Play. It makes no sound until the player asks it to.
 */
function prepare(file: Blob): HTMLAudioElement {
  const sound = new Audio()
  sound.dataset.voice = ''
  sound.preload = 'auto'
  sound.src = URL.createObjectURL(file)
  return sound
}
function discard(sound: HTMLAudioElement) {
  const { src } = sound
  sound.pause()
  sound.remove()
  sound.removeAttribute('src')
  sound.load()
  URL.revokeObjectURL(src)
}

async function find(story: Story, isSample: boolean, made: Made): Promise<Source | null> {
  if (!story.ok) return null
  const [{ findVoice }, track] = await Promise.all([import('./voice'), isSample ? recording(story, made) : null])
  return track ?? ((await findVoice()) ? { kind: 'device' } : null)
}
/** Fetched whole, so moving between scenes never waits for the network. Without it, the sample is read out like any other company. */
async function recording(story: Extract<Story, { ok: true }>, made: Made): Promise<Source | null> {
  try {
    const [{ trackFor }, sample] = await Promise.all([import('./track'), import('../../sample')])
    const track = await trackFor(sample.default, story.scenes)
    if (!track) return null
    if (!made.sound) {
      const reply = await fetch(track.url)
      if (!reply.ok) return null
      const file = await reply.blob()
      if (made.gone) return null
      made.sound ??= prepare(file)
    }
    return { kind: 'track', sound: made.sound, cues: track.cues }
  } catch { return null }
}
