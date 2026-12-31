import { ArrowRight } from 'lucide-react'
import { Component, lazy, Suspense, useMemo, useRef, useState, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import type { CompanyReport } from '../pipeline'
import { plural } from '../pipeline/format'
import { isSerious } from '../pipeline/story'
import { useNarration } from '../story/narration/useNarration'
import { buildStory } from '../story/scenes'
import { storyClaim } from './claims'
import { Evidence, PointLink, Prose, Section, SourceLink } from './common'
import { EvidenceProvider } from './EvidencePanel'
import { Explore, type Panel } from './Explore'
import { Figures, YearTable } from './Figures'
import { Findings } from './Findings'
import { Header } from './Header'
import { People } from './People'
import { Register } from './Register'
import { reveal, useRevealingLinks } from './reveal'
import { brief } from './brief'
import { History, onward, Summary, Warning } from './Summary'
import { Timeline } from './Timeline'
import { YearProvider } from './YearSelection'

const loadFilm = () => import('../story/Film')

/** The report for one company, and its story over the top when someone asks to watch it. */
export function CompanyPage({ report: r, file, onChange, onStartOver }: { report: CompanyReport; file: string | null; onChange: () => void; onStartOver: () => void }) {
  const [query, setQuery] = useState('')
  const story = useMemo(() => buildStory(r), [r])
  const narration = useNarration(story, file === null)
  const [playing, setPlaying] = useState(false)
  const [failed, setFailed] = useState(false)
  // Made again for each attempt, because React keeps a failed one.
  const [Film, setFilm] = useState(() => lazy(loadFilm))
  const opener = useRef<HTMLButtonElement>(null)
  useRevealingLinks()

  const play = () => {
    if (failed) { setFailed(false); setFilm(() => lazy(loadFilm)) }
    setPlaying(true)
  }
  /** Back to where the reader was, or on to a part of the report they chose. */
  const close = (to?: string, onward?: boolean) => {
    flushSync(() => setPlaying(false))
    // A link was followed, and takes the reader there itself.
    if (onward) return
    if (!to) { opener.current?.focus({ preventScroll: true }); return }
    reveal(to)
    history.pushState(null, '', `#${to}`)
    const target = document.getElementById(to)
    target?.scrollIntoView({ behavior: 'instant' })
    ;(target?.querySelector<HTMLElement>('h1[tabindex], h2[tabindex]') ?? target)?.focus({ preventScroll: true })
  }

  const filings = useMemo(() => new Set(r.timeline.map((e) => e.filing.id)).size, [r])
  const panels: Panel[] = [
    { id: 'yearly-figures', title: 'Yearly figures', about: r.years.length ? plural(r.years.length, 'financial year') : 'No accounts', body: <YearTable report={r} /> },
    { id: 'timeline', title: 'Timeline', about: plural(filings, 'filing'), body: <Section id="timeline" title="Timeline" note="By the year each document was filed. The records do not say when the events themselves happened."><History report={r} /><Timeline report={r} /></Section> },
    { id: 'checks', title: 'Findings', about: plural(r.findings.length, 'point'), body: <Findings report={r} /> },
    { id: 'story', title: 'Full account', about: 'The history in words', body: <FullAccount report={r} /> },
    { id: 'people', title: 'People and capital', about: 'Directors, shares, loans', body: <Section id="people" title="People and capital" note="Directors, shareholder counts, share capital and loans."><People report={r} /></Section> },
    { id: 'register', title: 'Filing register', about: plural(r.filings.length, 'source row'), body: <Register report={r} query={query} onQuery={setQuery} /> },
  ]

  return (
    <EvidenceProvider report={r}><YearProvider>
      <div inert={playing} data-report>
        <Header report={r} serious={r.findings.filter(isSerious).length} query={query} onQuery={setQuery} origin={`${file === null ? 'Sample data' : `Uploaded data: ${file}`}.${r.sourceNote ? ` The file states: “${r.sourceNote}”` : ''}`} onUpload={onChange} onStartOver={onStartOver} />
        <main>
          <Summary report={r} file={file} story={story} opener={opener} narration={narration} failed={failed} onPlay={play} onWarm={() => void loadFilm().catch(() => {})} />
          <div className="page pb-12" data-glance>
            <Warning report={r} />
            <Figures report={r} />
            <p data-onward>
              <a href="#timeline" className={onward}>Company timeline<ArrowRight size={16} aria-hidden /></a>
              <a href="#report" className={onward}>View full report<ArrowRight size={16} aria-hidden /></a>
            </p>
            <Explore panels={panels} />
          </div>
        </main>
      </div>
      {playing && story.ok && (
        <Guard onError={() => { setFailed(true); close() }}>
          <Suspense fallback={<div className="fixed inset-0 z-40 grid place-items-center bg-[#0c3a35] text-white" role="status">Opening the story…</div>}>
            <Film report={r} story={story} narration={narration} sample={file === null} onClose={close} />
          </Suspense>
        </Guard>
      )}
    </YearProvider></EvidenceProvider>
  )
}

function FullAccount({ report: r }: { report: CompanyReport }) {
  const short = useMemo(() => brief(r), [r])
  return (
    <Section id="story" title="Full written account" note="Every statement with its evidence.">
      {r.story.length === 0 && <p className="text-muted">These filings do not contain enough readable information for a summary.</p>}
      {short && <div data-claim-area className="mb-8 max-w-[62ch]"><p data-claim className="text-pretty"><Prose text={`${short.lead} ${short.care}`} /></p><SourceLink claim={short.claim} /></div>}
      <div className="divide-y divide-line">
        {r.story.map((p) => {
          const point = r.findings.find((f) => f.key === p.findingKey)
          return (
            <div key={p.heading} data-claim-area className="annotated py-7 first:pt-0 last:pb-0">
              <div className="grid grid-cols-[minmax(0,1fr)] gap-x-8 gap-y-2 md:grid-cols-[11rem_minmax(0,1fr)]">
                <h3 className="font-serif text-item text-balance">{p.heading}</h3>
                <div>
                  <p className="max-w-[62ch] text-pretty" data-claim><Prose text={p.text} /></p>
                  {point && <p className="mt-1"><PointLink finding={point} /></p>}
                </div>
              </div>
              <div className="md:pl-[13rem] margin:pl-0"><Evidence claim={storyClaim(r, p)} /></div>
            </div>
          )
        })}
      </div>
    </Section>
  )
}

/** If the story cannot load or draw, it closes and the report is still there. */
class Guard extends Component<{ onError: () => void; children: ReactNode }, { broken: boolean }> {
  override state = { broken: false }
  static getDerivedStateFromError = () => ({ broken: true })
  override componentDidCatch() { setTimeout(this.props.onError) }
  override render() { return this.state.broken ? null : this.props.children }
}
