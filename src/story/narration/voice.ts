import { spoken } from '../spoken'

const engine = () => (typeof speechSynthesis === 'undefined' || typeof SpeechSynthesisUtterance === 'undefined' ? null : speechSynthesis)

/**
 * An English voice that runs on this device, India's first. Others send the words to a server, so a voice that does not
 * plainly say it is local is never used.
 */
export function localVoice(voices: SpeechSynthesisVoice[]): SpeechSynthesisVoice | null {
  const rank = (v: SpeechSynthesisVoice) => { const lang = v.lang.replace('_', '-').toLowerCase(), at = ['en-in', 'en-gb', 'en-us'].indexOf(lang); return at < 0 ? 3 : at }
  return voices.filter((v) => v.localService === true && /^en([-_]|$)/i.test(v.lang)).sort((a, b) => rank(a) - rank(b))[0] ?? null
}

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
    u.rate = 1.05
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
