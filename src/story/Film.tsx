import { ArrowRight, ChevronLeft, ChevronRight, Pause, Play, RotateCcw, X } from 'lucide-react'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react'
import type { CompanyReport } from '../pipeline'
import { Prose } from '../ui/common'
import { holdPage } from '../ui/Dialog'
import { useEvidence } from '../ui/EvidencePanel'
import { NarrationSwitch } from '../ui/NarrationSwitch'
import { AHEAD, DRAWN, LEAD, LOOKING, NOTICED, NUDGE, pace, PATIENCE, TAIL } from './narration/pace'
import { BLOCKED, BROKEN, canRetry, type Narration } from './narration/useNarration'
import { say, type Speech } from './narration/voice'
import { VoiceChoice } from './VoiceChoice'
import { together, type Story } from './scenes'
import { SETTLED, Stage, type Size } from './Stage'
import './film.css'

const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)')
/** Amounts and dates never break across two lines. */
const bind = (text: string) => text.replace(/(₹[\d.,]+) (lakh|crore)/g, '$1\u00a0$2').replace(/\b(\d{1,2}) ([A-Z][a-z]{2}) (\d{4})\b/g, '$1\u00a0$2\u00a0$3')
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

/** Where the story is: the scene, the seconds into it, and the seconds played in all. */
interface Place { at: number; p: number; played: number }
const START: Place = { at: 0, p: 0, played: 0 }

/**
 * Plays a company's story over its report. One place in it decides everything on screen. It moves only while the story is
 * playing, the tab is visible and no evidence is open. What moves it is the recording's own clock when there is one. With the
 * device's voice, a scene lasts until its lines are said and its drawing is done. Without a voice it is a plain timer. With
 * reduced motion each scene is shown finished, the reader moves on when ready, and a scene is read out only when asked.
 */
export default function Film({ report, story, narration, sample, onClose }: { report: CompanyReport; story: Extract<Story, { ok: true }>; narration: Narration; sample: boolean; onClose: (to?: string, onward?: boolean) => void }) {
  const { scenes } = story, { fail } = narration
  const source = narration.on ? narration.source : null, mode = source?.kind ?? 'silent', cues = source?.kind === 'track' ? source.cues : null
  const sound = narration.source?.kind === 'track' ? narration.source.sound : null, looking = narration.on && !source
  const lengths = useMemo(() => pace(scenes, source), [scenes, source]), total = lengths.reduce((a, b) => a + b, 0)
  const [still, setStill] = useState(() => reducedMotion().matches)
  const [place, setPlace] = useState(START), here = useRef(START)
  const [playing, setPlaying] = useState(!still)
  const [ended, setEnded] = useState(false)
  // Which of the scene's lines is being said, and the next one to say after a pause. A new jump starts the sound from the new place.
  const [line, setLine] = useState(0), next = useRef(0)
  const [jump, setJump] = useState(0)
  // The voice is on its way, and the picture waits for it.
  const [waiting, setWaiting] = useState(false)
  const speaker = useRef<HTMLSpanElement>(null)
  const { show, active } = useEvidence()
  const reading = active !== null
  const running = playing && !reading && (!still || mode !== 'silent')
  const { at } = place, scene = scenes[at]!, p = still ? SETTLED : place.p, last = at === scenes.length - 1

  useEffect(() => {
    const query = reducedMotion(), read = () => { setStill(query.matches); if (query.matches) setPlaying(false) }
    query.addEventListener('change', read)
    return () => query.removeEventListener('change', read)
  }, [])

  // The recording is in the page only while the story is.
  useLayoutEffect(() => {
    if (!sound) return
    speaker.current!.append(sound)
    return () => { sound.pause(); sound.remove() }
  }, [sound])

  // Another kind of voice begins the scene's lines again.
  useEffect(() => { next.current = 0; setLine(0) }, [mode])

  useEffect(() => {
    if (!running) return
    let live = true, frame = 0, before = performance.now(), quiet = 0, speech: Speech | null = null, said = false, begun = false, nudged = false
    const move = (at: number, p: number, dt: number) => { here.current = { at, p, played: here.current.played + dt }; setPlace(here.current) }
    const lineIs = (i: number) => { next.current = i; setLine(i) }
    /** The end of the story, or of the one scene that was asked for. */
    const finish = () => {
      live = false
      setPlaying(false)
      if (still) { move(here.current.at, 0, 0); next.current = 0 } else { move(scenes.length - 1, lengths.at(-1)!, 0); setEnded(true) }
    }
    const tell = (delay: number) => {
      said = begun = false
      quiet = 0
      const { says } = scenes[here.current.at]!
      speech = say(says, next.current, { delay: delay * 1000, onLine: (i) => { begun = true; lineIs(i) }, onDone: () => { said = true; next.current = says.length }, onFail: () => fail(BROKEN) })
    }
    /** On to the next scene, or to the end. */
    const onward = () => {
      const { at } = here.current
      if (still || at === scenes.length - 1) { finish(); return }
      move(at + 1, 0, 0)
      lineIs(0)
      if (mode === 'device') tell(LEAD)
    }

    if (mode === 'device') tell(next.current === 0 ? LEAD : 0.08)
    const seek = () => {
      const from = cues![here.current.at]!, to = from.start + Math.min(here.current.p, from.end - from.start - 0.05)
      if (Math.abs(sound!.currentTime - to) > 0.05) sound!.currentTime = to
    }
    const start = () => sound!.play().catch((e: Error) => { if (live && e.name !== 'AbortError') fail(e.name === 'NotAllowedError' ? BLOCKED : BROKEN) })
    const broke = () => { if (live) fail(BROKEN) }
    if (sound && cues) {
      sound.addEventListener('error', broke)
      // After an error it is read again from the start.
      if (sound.error) sound.load()
      // Asked for at once, while the press still counts as one. Some browsers forget a position set before the length is known.
      sound.addEventListener('loadedmetadata', seek)
      seek()
      void start()
    }
    const step = (now: number) => {
      if (!live) return
      // A long pause between frames, as on a computer that was asleep, is not skipped over.
      const dt = Math.max(0, Math.min(now - before, 500)) / 1000, { at, p } = here.current
      before = now
      if (sound && cues) {
        // Until the length is known, the clock says nothing about where the story is.
        const known = sound.readyState > 0, t = known ? sound.currentTime : cues[at]!.start + p, i = still ? at : Math.max(0, cues.findLastIndex((c) => c.start <= t + 0.001)), cue = cues[i]!, moved = t - cue.start
        quiet = i === at && moved <= p ? quiet + dt : 0
        if (sound.ended || t >= (still ? cue.end : cues.at(-1)!.end) - 0.03) finish()
        // Slow is not broken: a real failure is announced by the browser at once. But no wait goes on for ever.
        else if (quiet > PATIENCE) fail(BROKEN)
        else {
          if (quiet > NUDGE && !nudged && sound.readyState > 2) { nudged = true; sound.pause(); void start() }
          setWaiting(quiet > NOTICED)
          move(i, Math.max(0, moved), dt)
          lineIs(Math.max(0, cue.texts.findLastIndex(([from]) => from <= t)))
        }
      } else if ((looking && quiet < LOOKING) || (mode === 'device' && !begun && p >= AHEAD)) {
        // The picture waits for the voice, instead of running ahead of it.
        quiet += dt
        setWaiting(quiet > NOTICED)
      } else {
        if (!said) quiet = looking ? quiet : 0
        setWaiting(false)
        move(at, p + dt, dt)
        if (mode === 'device') { if (said) quiet += dt; if (said && quiet >= TAIL && (still || p >= DRAWN)) onward() }
        else if (p + dt >= lengths[at]!) onward()
      }
      if (live) frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
    return () => { live = false; cancelAnimationFrame(frame); speech?.stop(); setWaiting(false); sound?.pause(); sound?.removeEventListener('error', broke); sound?.removeEventListener('loadedmetadata', seek) }
  }, [running, mode, sound, cues, looking, jump, still, scenes, lengths, fail])

  useEffect(() => {
    const onHide = () => { if (document.hidden) setPlaying(false) }
    document.addEventListener('visibilitychange', onHide)
    return () => document.removeEventListener('visibilitychange', onHide)
  }, [])

  const go = (to: number, play?: boolean) => {
    here.current = { at: Math.min(Math.max(to, 0), scenes.length - 1), p: 0, played: here.current.played }
    next.current = 0
    setPlace(here.current)
    setLine(0)
    setEnded(false)
    setJump((n) => n + 1)
    if (still) setPlaying(false)
    else if (play || ended) setPlaying(true)
  }
  // Early in a scene, back means the one before. Later on it means the start of this one, as in any player.
  const back = () => go(!still && p > 2 ? at : at - 1)
  const replay = () => go(0, true)
  const toggle = () => (ended ? replay() : setPlaying(!playing))
  const { turn } = narration, voice = () => turn(!narration.on)

  // The reason there is no voice stays long enough to read. It is on the report too.
  const [noted, setNoted] = useState(false)
  useEffect(() => { if (!narration.note) { setNoted(false); return } setNoted(true); const end = setTimeout(() => { if (noteBox.current?.contains(document.activeElement)) main.current?.focus({ preventScroll: true }); setNoted(false) }, 9000); return () => clearTimeout(end) }, [narration.note])

  const root = useRef<HTMLDivElement>(null), stage = useRef<HTMLDivElement>(null), main = useRef<HTMLButtonElement>(null), noteBox = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState<Size | null>(null)
  useLayoutEffect(() => {
    holdPage()
    const box = stage.current!, read = () => setSize({ w: box.clientWidth, h: box.clientHeight })
    read()
    const sized = new ResizeObserver(read)
    sized.observe(box)
    return () => sized.disconnect()
  }, [])
  useEffect(() => { main.current?.focus({ preventScroll: true }) }, [])

  // A link in the evidence leads into the report, so the story gives way to it.
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const link = (e.target as Element).closest?.<HTMLAnchorElement>('dialog.evidence a[href^="#"]')
      if (link) onClose(link.hash.slice(1), true)
    }
    document.addEventListener('click', onClick, { capture: true })
    return () => document.removeEventListener('click', onClick, { capture: true })
  }, [onClose])

  const keys = { back, go, toggle, voice, at }
  const latest = useRef(keys)
  latest.current = keys
  const onKey = (e: KeyboardEvent) => {
    if (reading || e.altKey || e.ctrlKey || e.metaKey) return
    const k = latest.current, onButton = (e.target as Element).closest('button')
    if (e.key === 'Escape') onClose()
    else if (e.key === 'ArrowRight') k.go(k.at + 1)
    else if (e.key === 'ArrowLeft') k.back()
    // On a button, the space bar presses that button.
    else if ((e.key === ' ' && !onButton) || e.key === 'k') { if (!still) k.toggle() }
    else if (e.key === 'm') k.voice()
    else return
    e.preventDefault()
  }

  const press = useRef<{ x: number; y: number } | null>(null)
  const onUp = (e: PointerEvent) => {
    const from = press.current
    press.current = null
    if (!from || reading) return
    const [dx, dy] = [e.clientX - from.x, e.clientY - from.y]
    if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.5) { if (dx < 0) go(at + 1); else back() }
    else if (Math.hypot(dx, dy) < 8 && !still && !ended) toggle()
  }

  // While it is narrated, the words on screen are the ones being said. What the recording leaves out is still written under them.
  const telling = mode !== 'silent' && (!still || playing)
  const told = telling ? (cues ? cues[at]!.texts[line]?.[1] : scene.says[Math.min(line, scene.says.length - 1)]) ?? scene.says[0]! : scene.caption
  const unsaid = cues ? scene.says.filter((l) => !cues[at]!.texts.some(([, t]) => t === l)).join(' ') : ''
  // The evidence is for the words on screen: the line being said and whatever is written under it.
  const claim = telling ? together(scene.proof[Math.max(0, scene.says.indexOf(told))]!, ...(cues ? scene.proof.filter((_, i) => !cues[at]!.texts.some(([, t]) => t === scene.says[i])) : [])) : scene.claim
  const aside = telling ? unsaid : scene.aside, key = telling ? /₹[\d.,]*\d(?: (?:lakh|crore))?/.exec(told)?.[0] : scene.key
  const [lead, rest] = key ? [told.slice(0, told.indexOf(key)), told.slice(told.indexOf(key) + key.length)] : [told, '']
  const ids = claim.supports.map((s) => s.id)
  const done = (i: number) => (i < at || (i === at && (still || ended)) ? 1 : i === at ? Math.min(1, place.p / lengths[i]!) : 0)
  const time = ended ? total : lengths.slice(0, at).reduce((a, b) => a + b, 0) + Math.min(place.p, lengths[at]!)
  const icon = 'inline-flex size-11 shrink-0 items-center justify-center rounded-sm hover:bg-wash disabled:opacity-35 disabled:hover:bg-transparent'

  return (
    <div ref={root} data-film role="dialog" aria-modal="true" aria-label={`The story of ${report.company}`} onKeyDown={onKey} className="board" data-still={still || undefined}>
      <div data-film-bar>
        <p className="min-w-0 truncate"><span className="font-serif text-item">FileSure</span><span className="ml-4 text-data text-muted max-sm:hidden">{report.company}{sample && ' · Sample data'}</span></p>
        <div className="flex shrink-0 items-center gap-2">
          {mode === 'device' && <VoiceChoice quiet={running} onOpen={() => setPlaying(false)} />}
          <button type="button" onClick={() => onClose()} className="button min-h-11 shrink-0" aria-label="Close the story"><span>Skip to report</span><X size={18} aria-hidden /></button>
        </div>
      </div>

      <div ref={stage} data-film-stage onPointerDown={(e) => { press.current = { x: e.clientX, y: e.clientY } }} onPointerUp={onUp} onPointerCancel={() => { press.current = null }}>
        {/* One slow breath, so a scene is never quite still while it plays. */}
        {size && size.h > 0 && <div className="absolute inset-0" style={{ transform: still ? undefined : `scale(${1 + 0.006 * (1 - Math.cos(place.played * 0.45))})` }}><Stage scene={scene} before={still ? null : scenes[at - 1] ?? null} p={p} size={size} /></div>}
        <div ref={noteBox} role="status" data-voice-note data-shown={noted || waiting || undefined} onPointerDown={(e) => e.stopPropagation()}>
          {noted ? <>{narration.note}{canRetry(narration.note) && <button type="button" onClick={() => { main.current?.focus({ preventScroll: true }); turn(true) }}>Try again</button>}</> : waiting && 'Starting the voice…'}
        </div>
      </div>

      <div data-film-words data-claim-area>
        {/* A screen reader and the voice should not talk over each other. */}
        <div aria-live={telling ? 'off' : 'polite'} aria-atomic="true">
          <p key={`${scene.id} ${telling ? line : ''}`} data-caption data-tone={scene.tone}>
            <span data-claim><Prose text={bind(lead!)} />{key && <em className={key.length < 20 ? 'whitespace-nowrap' : undefined}>{key}</em>}<Prose text={bind(rest!)} /></span>
          </p>
          {aside && <p data-aside><Prose text={bind(aside)} /></p>}
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-x-5 gap-y-2">
          {last && (
            <>
              {report.findings.length > 0 && <button type="button" onClick={() => onClose('checks')} className="button min-h-11 border-ink bg-ink font-semibold text-on-evidence hover:bg-white">Review findings<ArrowRight size={16} aria-hidden /></button>}
              <button type="button" onClick={() => onClose('overview')} className="button min-h-11">Explore report</button>
              <button type="button" onClick={replay} className="button min-h-11"><RotateCcw size={16} aria-hidden />Replay</button>
            </>
          )}
          {still && mode !== 'silent' && <button type="button" data-listen onClick={() => setPlaying(!playing)} className="button min-h-11">{playing ? <Pause size={16} fill="currentColor" aria-hidden /> : <Play size={16} fill="currentColor" aria-hidden />}{playing ? 'Pause' : 'Listen'}</button>}
          {ids.length > 0 && (
            <button type="button" data-filings={ids.join(' ')} aria-haspopup="dialog" onClick={(e) => show(claim, ids[0]!, e.currentTarget)} className="touch inline-flex min-h-8 max-w-full items-center text-data font-medium text-evidence underline decoration-evidence/50 underline-offset-4 hover:decoration-evidence">
              <span className="truncate">{ids.length === 1 ? `Source: ${ids[0]}` : `${ids.length} sources`}</span>
            </button>
          )}
        </div>
      </div>

      <span ref={speaker} hidden />
      <div data-film-controls>
        <button type="button" onClick={back} disabled={at === 0 && (still || place.p < 0.1)} aria-label="Previous scene" className={icon}><ChevronLeft size={22} aria-hidden /></button>
        {still ? <button ref={main} type="button" onClick={() => go(last ? 0 : at + 1)} className="button min-h-11">{last ? 'Start again' : 'Next scene'}</button>
          : <button ref={main} type="button" onClick={toggle} aria-label={ended ? 'Replay' : playing ? 'Pause' : 'Play'} data-playing={running} className={`${icon} bg-ink text-on-evidence hover:bg-white`}>{ended ? <RotateCcw size={20} aria-hidden /> : playing ? <Pause size={20} fill="currentColor" aria-hidden /> : <Play size={20} fill="currentColor" aria-hidden />}</button>}
        <button type="button" onClick={() => go(at + 1)} disabled={last} aria-label="Next scene" className={icon}><ChevronRight size={22} aria-hidden /></button>
        <ol data-film-progress>
          {scenes.map((s, i) => (
            <li key={s.id} style={{ flexGrow: lengths[i] }}>
              <button type="button" onClick={() => go(i)} aria-current={i === at ? 'step' : undefined} aria-label={`Scene ${i + 1} of ${scenes.length}: ${s.chapter}`} title={s.chapter}>
                <i style={{ '--done': done(i) } as CSSProperties} />
              </button>
            </li>
          ))}
        </ol>
        <p className="shrink-0 text-note text-muted tabular-nums">{still ? `${at + 1} of ${scenes.length}` : <>{clock(ended ? Math.round(total) : time)}<span className="max-sm:hidden"> / {mode === 'device' && '~'}{clock(Math.round(total))}</span></>}</p>
        <NarrationSwitch on={narration.on} onTurn={turn} compact />
      </div>
    </div>
  )
}
