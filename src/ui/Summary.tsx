import { ArrowRight, Play } from 'lucide-react'
import { useEffect, useMemo, useState, type RefObject } from 'react'
import type { CompanyReport } from '../pipeline'
import { formatInr, plural } from '../pipeline/format'
import { isSerious } from '../pipeline/story'
import { pace } from '../story/narration/pace'
import type { Narration } from '../story/narration/useNarration'
import { lengthInWords, type Story } from '../story/scenes'
import { latestYear, milestones, profitHeadline, revenueHeadline, takeaway, warning, type Headline } from './brief'
import { amountParts } from './caveat'
import { Prose, SourceLink } from './common'
import { useEvidence } from './EvidencePanel'
import { legalName } from './names'
import { NarrationSwitch } from './NarrationSwitch'

export const onward = 'touch inline-flex min-h-9 items-center gap-2 text-data font-medium text-evidence underline decoration-transparent underline-offset-4 hover:decoration-evidence'

/** Who the company is, its latest revenue and profit, and what changed. */
export function Summary({ report: r, file, story, opener, narration, failed, onPlay, onWarm }: {
  report: CompanyReport; file: string | null; story: Story; opener: RefObject<HTMLButtonElement | null>; narration: Narration; failed: boolean; onPlay: () => void; onWarm: () => void
}) {
  const [said, revenue, profit, latest] = useMemo(() => [takeaway(r), revenueHeadline(r), profitHeadline(r), latestYear(r)] as const, [r])
  const { show } = useEvidence()
  const name = legalName(r.company), source = narration.on ? narration.source : null
  const length = story.ok ? `${source?.kind === 'device' ? 'about ' : ''}${lengthInWords(pace(story.scenes, source).reduce((a, b) => a + b, 0))}` : ''
  // One line is drawn once per visit. Every word and figure is there from the first frame.
  const [opening, setOpening] = useState(true)
  useEffect(() => { const end = setTimeout(() => setOpening(false), 700); return () => clearTimeout(end) }, [])

  return (
    <section id="overview" aria-labelledby="company" data-opening={opening || undefined} className="board">
      <div data-cover data-claim-area className="page">
        <div data-identity>
          <p data-origin>
            {latest.fy && <span>{latest.later && 'Latest usable: '}<span className="whitespace-nowrap">FY {latest.fy}</span></span>}
            <span>{file === null ? 'Sample data' : 'Uploaded data'}</span>
            {said.claim && said.claim.supports.length > 0 && (
              <button type="button" data-filings={said.claim.supports.map((s) => s.id).join(' ')} aria-haspopup="dialog" onClick={(e) => show(said.claim!, said.claim!.supports[0]!.id, e.currentTarget)}
                className="touch text-evidence underline decoration-evidence/60 underline-offset-4 hover:decoration-evidence">View sources</button>
            )}
          </p>
          <h1 id="company" tabIndex={-1} data-landing>{name.main}{name.form && <> <span className="whitespace-nowrap">{name.form}</span></>}</h1>
        </div>
        <i aria-hidden data-line-drawn />
        {said.claim && (
          <dl data-metrics>
            <Metric name="revenue" label="Revenue" of={revenue} period={latest.fy} />
            <Metric name="profit" label={profit.value !== null && profit.value < 0 ? 'Loss' : 'Profit'} of={profit} period={latest.fy} />
          </dl>
        )}
        <p data-fact="conclusion" data-alone={!said.claim || undefined}><Prose text={said.text.replace(/(₹[\d.,]+) (?=lakh|crore)/g, '$1\u00a0')} /></p>
        <div data-watch>
          {story.ok
            ? <><button ref={opener} type="button" onClick={onPlay} onPointerEnter={onWarm} onFocus={onWarm} data-play aria-haspopup="dialog" className="button min-h-12 border-ink bg-ink px-4 font-semibold text-on-evidence hover:bg-white active:bg-evidence"><Play size={16} fill="currentColor" aria-hidden />Play story<span className="font-normal tabular-nums">{length}</span></button><NarrationSwitch compact on={narration.on} onTurn={(on) => { onWarm(); narration.turn(on) }} /></>
            : <p data-no-story className="text-data text-muted">{story.reason}</p>}
          <p role="status" data-narration-note className="basis-full text-data empty:hidden">{narration.note}</p>
          <p role="alert" className="basis-full text-data empty:hidden">{failed && 'The story could not be loaded. The report is complete without it. Press Play to try again.'}</p>
        </div>
      </div>
    </section>
  )
}

/** The year is named only where it is not the one at the top. */
function Metric({ name, label, of: { fy, value, note }, period }: { name: string; label: string; of: Headline; period: string | null }) {
  const amount = amountParts(value === null ? 'Not available' : formatInr(value)), loss = value !== null && value < 0
  return (
    <div data-fact={name}>
      <dt>{label}{fy && fy !== period && `, FY ${fy}`}</dt>
      <dd data-figure data-none={value === null || undefined}><span data-claim className={loss ? 'text-loss' : ''}>{amount.number}{amount.scale && <small> {amount.scale}</small>}</span></dd>
      {value === null && <dd className="text-note text-muted">{note}</dd>}
    </div>
  )
}

/** The one filing problem that matters most, and the way to all of them. Nothing at all when there is none. */
export function Warning({ report: r }: { report: CompanyReport }) {
  const main = warning(r), serious = r.findings.filter(isSerious).length
  if (!main) return null
  return (
    <div data-fact="caveat">
      <p><strong><Prose text={main.head} /></strong> <Prose text={main.text} /></p>
      <a href="#checks" className={onward}>Review {plural(serious, 'filing issue')}<ArrowRight size={16} aria-hidden /></a>
    </div>
  )
}

/** The company's history in a handful of filings, above the whole of it. */
export function History({ report: r }: { report: CompanyReport }) {
  const chosen = useMemo(() => milestones(r), [r])
  if (!chosen.length) return null
  return (
    <div data-history className="mb-10">
      <h3 className="font-serif text-item">Milestones <span className="text-note font-normal tracking-normal text-muted">by year filed</span></h3>
      <ol>
        {chosen.map((m) => (
          <li key={m.filing.row} data-claim-area>
            <span className="font-serif text-item tabular-nums">{m.year}</span>
            <span><span data-claim className="text-data text-pretty"><Prose text={m.text} /></span> <SourceLink claim={m.claim} /></span>
          </li>
        ))}
      </ol>
    </div>
  )
}
