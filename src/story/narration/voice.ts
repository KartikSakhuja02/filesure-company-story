import { spoken } from '../spoken'

const engine = () => (typeof speechSynthesis === 'undefined' || typeof SpeechSynthesisUtterance === 'undefined' ? null : speechSynthesis)

/** Made for effect, not for reading: the joke voices on Apple devices, and the older robotic ones. */
const NOVELTY = /^(albert|bad news|bahh|bells|boing|bubbles|cellos|deranged|eddy|flo|fred|good news|grandma|grandpa|hysterical|jester|junior|kathy|organ|pipe organ|princess|ralph|reed|rocko|sandy|shelley|superstar|trinoids|whisper|wobble|zarvox)\b/i
/** Makers say in the name when a voice is one of their better ones, or an older or smaller one. */
const BETTER = /natural|neural|premium|enhanced|siri|wavenet/i, ROUGHER = /espeak|compact|desktop|festival|pico|eloquence/i

/**
 * The English voices that run on this device, most natural first. Others send the words to a server, so a voice that does not
 * plainly say it is local is never listed. Quality comes before accent: a plain voice is not better for being Indian.
 */
export function localVoices(voices: SpeechSynthesisVoice[]): SpeechSynthesisVoice[] {
  const quality = (v: SpeechSynthesisVoice) => (NOVELTY.test(v.name) ? 3 : BETTER.test(v.name) ? 0 : ROUGHER.test(v.name) ? 2 : 1)
  const accent = (v: SpeechSynthesisVoice) => { const at = ['en-gb', 'en-in', 'en-us'].indexOf(v.lang.replace('_', '-').toLowerCase()); return at < 0 ? 3 : at }
  const local = voices.filter((v) => v.localService === true && /^en([-_]|$)/i.test(v.lang)).sort((a, b) => quality(a) - quality(b) || accent(a) - accent(b))
  const serious = local.filter((v) => quality(v) < 3)
  return serious.length ? serious : local
}
/** The voice someone picked, kept only while the page is open. */
let picked: string | null = null
export const pickVoice = (uri: string | null) => { picked = uri }
/** The voice to speak with: the one picked while the device still has it, or else the most natural. */
export function localVoice(voices: SpeechSynthesisVoice[]): SpeechSynthesisVoice | null {
  const local = localVoices(voices)
  return local.find((v) => v.voiceURI === picked) ?? local[0] ?? null
}
export const deviceVoices = () => localVoices(engine()?.getVoices() ?? [])

/** Browsers often list their voices a moment after they are first asked. */
export async function findVoice(wait = 2500): Promise<SpeechSynthesisVoice | null> {
  const on = engine()
  if (!on) return null
  const now = localVoice(on.getVoices())
  if (now) return now
  return new Promise((done) => {
    const finish = (v: SpeechSynthesisVoice | null) => { clearTimeout(end); clearInterval(again); on.removeEventListener?.('voiceschanged', look); done(v) }
    const look = () => { const v = localVoice(on.getVoices()); if (v) finish(v) }
    // Some browsers fill the list without announcing it.
    const again = setInterval(look, 250), end = setTimeout(() => finish(null), wait)
    on.addEventListener?.('voiceschanged', look)
  })
}

export interface Speech { stop: () => void }
/**
 * Says lines one after another on the device. `onLine` is called as each begins and `onDone` after the last. A voice that
 * never starts is asked once more, because a busy device can lose the first request. One that still does not start, never ends
 * or reports an error calls `onFail` once instead. After `stop`, nothing more is said or called.
 */
export function say(lines: string[], from: number, { delay = 60, onLine, onDone, onFail }: { delay?: number; onLine: (i: number) => void; onDone: () => void; onFail: () => void }): Speech {
  const on = engine()
  let live = true, timer: ReturnType<typeof setTimeout> | undefined
  // Held here, because some browsers drop an utterance nothing refers to, and its end is never announced.
  let current: SpeechSynthesisUtterance | null = null
  const stop = () => { if (!live) return; live = false; clearTimeout(timer); current = null; on?.cancel() }
  const fail = () => { if (!live) return; stop(); onFail() }
  const line = (i: number, again = false) => {
    if (!live) return
    if (i >= lines.length) { live = false; current = null; onDone(); return }
    // Looked up again for every line. A voice that has gone is not replaced by one that is not local.
    const voice = on && localVoice(on.getVoices())
    if (!voice) { fail(); return }
    const words = spoken(lines[i]!), u = new SpeechSynthesisUtterance(words)
    current = u
    u.voice = voice
    u.lang = voice.lang
    u.rate = 1
    const mine = () => live && current === u
    u.onstart = () => { if (!mine()) return; clearTimeout(timer); timer = setTimeout(fail, 6000 + words.length * 160); onLine(i) }
    u.onend = () => { if (!mine()) return; clearTimeout(timer); line(i + 1) }
    u.onerror = () => { if (mine()) fail() }
    // A fresh request has its own words object, so anything late from the first is ignored.
    timer = setTimeout(again ? fail : () => { current = null; on.cancel(); timer = setTimeout(() => line(i, true), 60) }, 5000)
    on.speak(u)
  }
  on?.cancel()
  // A line asked for in the same moment as a cancel is sometimes lost.
  timer = setTimeout(() => line(from), delay)
  return { stop }
}
