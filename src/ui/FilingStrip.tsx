import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react'
import type { CompanyReport } from '../pipeline'
import { plural } from '../pipeline/format'
import { plainClaim } from './claims'
import { useEvidence } from './EvidencePanel'
import { filedId, markText, type FilingLink, type FilingMark, type FilingRecord } from './filings'

/** The most extra strokes drawn for repeated rows. The word beside them gives the real number. */
const MOST_STROKES = 3

/**
 * Every filing as a mark, evenly spaced in filing order. Marks have a least width, so a long record, or a
 * narrow screen, scrolls sideways instead of shrinking them. It then stops only at whole marks. Each calendar
 * year leads to the same year in the timeline. Only the IDs that matter at a glance are printed: the latest filing and any in
 * doubt. The others appear when a mark is pointed at, focused or opened.
 */
export function FilingStrip({ report, record, latest }: { report: CompanyReport; record: FilingRecord; latest: string | null }) {
  const { marks, years, links } = record
  const { show, active } = useEvidence()
  const box = useRef<HTMLDivElement>(null)
  const least = useRef<HTMLElement>(null)
  /** How many whole marks fit at their least width. With more filings than that, the strip scrolls. */
  const [fit, setFit] = useState(Infinity)
  const scrolls = marks.length > fit
  const [ends, setEnds] = useState({ start: true, end: true })
  /** The mark being pointed at or focused, which the line above describes. */
  const [about, setAbout] = useState<number | null>(null)
  /** One stop for the Tab key. The arrow keys move along the marks from there. */
  const [stop, setStop] = useState(marks.length - 1)
  const [yearStop, setYearStop] = useState(years.length - 1)

  useLayoutEffect(() => {
    const e = box.current
    if (!e) return
    // Nothing can be measured while the register is put away, and what was known before still holds.
    let shown = false
    const read = () => {
      const width = e.parentElement!.clientWidth
      if (width) setFit(Math.max(1, Math.floor((width + 0.5) / least.current!.offsetWidth)))
      // Being put away sends the strip back to its start, so it opens at the latest filings each time it is brought out.
      if (width && !shown) requestAnimationFrame(() => { e.scrollLeft = e.scrollWidth })
      shown = width > 0
    }
    read()
    const sized = new ResizeObserver(read)
    sized.observe(e.parentElement!)
    return () => sized.disconnect()
  }, [])
  // It opens at the latest filings.
  useLayoutEffect(() => { if (scrolls) box.current!.scrollLeft = box.current!.scrollWidth }, [scrolls])
  useLayoutEffect(() => {
    const e = box.current
    if (!e) return
    const read = () => setEnds((was) => {
      const now = { start: e.scrollLeft <= 1, end: e.scrollLeft >= e.scrollWidth - e.clientWidth - 1 }
      return was.start === now.start && was.end === now.end ? was : now
    })
    // The browser stops the strip at whole marks, but a tap that interrupts it can leave it a few pixels short, and it does not
    // say so. This closes the gap once the strip has been still for a moment, and never under a finger.
    let rest = 0, held = false
    const settle = () => {
      const width = e.querySelector('[data-mark]')!.getBoundingClientRect().width
      const to = Math.round(e.scrollLeft / width) * width
      if (!held && Math.abs(to - e.scrollLeft) > 1) e.scrollTo({ left: to, behavior: 'instant' })
    }
    const soon = () => { clearTimeout(rest); rest = window.setTimeout(settle, 180) }
    const onScroll = () => { read(); soon() }
    const onTouch = (t: TouchEvent) => { held = t.touches.length > 0; soon() }
    const touches = ['touchstart', 'touchend', 'touchcancel'] as const
    read()
    e.addEventListener('scroll', onScroll, { passive: true })
    for (const t of touches) e.addEventListener(t, onTouch, { passive: true })
    return () => { clearTimeout(rest); e.removeEventListener('scroll', onScroll); for (const t of touches) e.removeEventListener(t, onTouch) }
  }, [fit])

  if (marks.length === 0) return <p className="text-data text-muted">No filings to show.</p>

  const page = (way: 1 | -1) => box.current!.scrollBy({ left: way * Math.max(1, fit - 1) * box.current!.querySelector('[data-mark]')!.getBoundingClientRect().width, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' })
  /** The arrow keys, Home and End, along the marks or along the years. */
  const onKey = (e: KeyboardEvent) => {
    const inYears = !!(e.target as Element).closest('[data-year-name]')
    const [at, move, items] = inYears ? [yearStop, setYearStop, '[data-year-name] > a'] as const : [stop, setStop, '[data-mark] > button'] as const
    const all = box.current!.querySelectorAll<HTMLElement>(items)
    const to = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: all.length - 1 }[e.key]
    if (to === undefined) return
    e.preventDefault()
    const next = Math.min(Math.max(to, 0), all.length - 1)
    move(next)
    all[next]?.focus()
  }
  const mark = (m: FilingMark) => {
    const i = marks.indexOf(m)
    const text = markText(report, m)
    return (
      <li key={m.id} data-mark={m.id} data-claim-area data-look={m.look} data-accounts={m.accounts || undefined} data-named={m.look === 'doubt' || m.id === latest || undefined} data-crowded={(m.word && marks[i - 1]?.word) || undefined} style={{ '--i': i } as CSSProperties}>
        <button type="button" tabIndex={i === stop ? 0 : -1} aria-haspopup="dialog" aria-label={`Open filing ${m.id}. ${text}`} data-active={active === m.id || undefined}
          onClick={(e) => { setStop(i); show(plainClaim(report, 'Filing', `${m.event.title}. ${m.event.detail}`.replace(/\.\.$/, '.'), [m.id]), m.id, e.currentTarget) }}
          onFocus={(e) => { if (e.currentTarget.matches(':focus-visible')) setAbout(i) }} onBlur={() => setAbout(null)}
          onPointerEnter={(e) => { if (e.pointerType === 'mouse') setAbout(i) }} onPointerLeave={() => setAbout(null)}>
          <span data-id><span data-claim>{m.id}</span></span>
          {m.word && <span data-word>{m.word}</span>}
          <span data-bar aria-hidden>
            <i />{Array.from({ length: Math.min(m.rows.length - 1, MOST_STROKES) }, (_, n) => <i key={n} data-again />)}
          </span>
          {m.iso && (m.joined ? <span data-tie data-avoid aria-hidden /> : <span data-tick data-avoid aria-hidden />)}
        </button>
      </li>
    )
  }
  /** An ID over 16 characters takes more lines rather than a wider mark. */
  const longest = Math.max(...marks.map((m) => m.id.length))
  const pointed = about === null ? null : marks[about]

  const note = (l: FilingLink, ids?: boolean) => (
    <a href={`#finding-${l.finding.key}`} className={`touch text-note text-muted underline decoration-control underline-offset-3 hover:text-ink ${ids ? 'inline-block min-h-8 max-w-full py-1.5' : ''}`}>
      {ids && <span className="font-mono text-id text-evidence">{marks[l.from]!.id}, {marks[l.to]!.id}</span>}{ids && ' '}{l.finding.title}
    </a>
  )

  return (
    <div data-strip data-scrolls={scrolls || undefined} className="relative" style={{ '--count': marks.length, '--tiers': links.length, '--chars': longest, '--id-lines': Math.ceil(longest / 16), ...(scrolls && { '--fit': fit }) } as CSSProperties}>
      {/* A fixed height, whatever it says, so describing a filing never moves the marks. The evidence panel has the full text. */}
      <div data-about>
        <p data-counts className={`text-data tabular-nums ${pointed ? 'line-clamp-2 lg:line-clamp-1' : ''}`}>
          {pointed ? <><span className="font-mono text-id text-evidence">{pointed.id}</span> {markText(report, pointed)}</> : `${plural(record.counts.filings, 'filing')}, in the order they were filed`}
        </p>
        <p className={`flex items-baseline gap-x-3 text-note whitespace-nowrap text-muted sm:gap-x-4 ${pointed ? 'max-xl:hidden' : ''}`}>
          <span><Key tall />Tall marks are accounts. Height is not an amount.</span>
        </p>
      </div>

      <div className="relative mt-1 sm:mt-2">
        <i ref={least} aria-hidden data-least />
        <div ref={box} data-scroller role="group" aria-label="Filings in order of filing date, then the years they were filed in. Use the arrow keys to move along them." onKeyDown={onKey}>
          <div data-track>
            {links.map((l, n) => (
              <p key={l.finding.key} data-link style={{ '--n': n, '--from': l.from, '--span': l.to - l.from, '--below': `calc(var(--tier) * ${links.length - 1 - n})`, '--drop-from': drop(marks[l.from]!), '--drop-to': drop(marks[l.to]!) } as CSSProperties} data-late={l.from > marks.length / 2 || undefined}>
                {!scrolls && note(l)}
              </p>
            ))}
            <span data-baseline data-avoid aria-hidden />
            <ol data-years-filed>
              {years.map((y, i) => (
                <li key={y.year} data-year style={{ '--own': y.marks.length } as CSSProperties}>
                  <ol>{y.marks.map(mark)}</ol>
                  <p data-year-name><a href={`#${filedId(y.year)}`} tabIndex={i === yearStop ? 0 : -1} onFocus={() => setYearStop(i)} aria-label={`${y.year}, go to ${plural(y.marks.length, 'filing')} in the timeline`}>{y.year}</a></p>
                </li>
              ))}
            </ol>
          </div>
        </div>
        {scrolls && !ends.start && <span aria-hidden data-more="before" />}
        {scrolls && !ends.end && <span aria-hidden data-more="after" />}
      </div>
      <div className={`mt-1 flex items-center justify-between gap-3 ${scrolls ? '' : 'sm:hidden'}`}>
        {scrolls && <button type="button" className="button min-h-11 pl-2" disabled={ends.start} onClick={() => page(-1)}><ChevronLeft size={18} aria-hidden />Earlier</button>}
        {scrolls && <p className="text-center text-note text-balance text-muted">Scroll for all {marks.length}</p>}
        {scrolls && <button type="button" className="button min-h-11 pr-2" disabled={ends.end} onClick={() => page(1)}>Later<ChevronRight size={18} aria-hidden /></button>}
      </div>
      {/* Outside the part that scrolls, so a note is always whole. The bracket in the strip marks the same two filings. */}
      {scrolls && links.length > 0 && <ul data-link-notes className="mt-1 -mb-1.5 leading-5">{links.map((l) => <li key={l.finding.key}>{note(l, true)}</li>)}</ul>}
    </div>
  )
}

/** How far a bracket reaches below the words' level to meet a mark. A word above the mark stops it. */
const drop = (m: FilingMark) => (m.word ? '0px' : m.accounts ? 'calc(var(--words) - 4px)' : 'calc(var(--words) + var(--tall) / 2 - 4px)')

const Key = ({ tall }: { tall?: boolean }) => <span aria-hidden className={`mr-1.5 inline-block w-1.5 bg-evidence ${tall ? 'h-3.5' : 'h-[7px]'}`} />
