import { ArrowDown, Info, TriangleAlert } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import type { AnalysisResult, CompanyReport } from './pipeline'
import { trusted } from './pipeline/derive'
import { filedRange, formatInr, formatPct, joinList, plural } from './pipeline/format'
import { isSerious } from './pipeline/story'
import { Section, Sources } from './ui/common'
import { Figures } from './ui/Figures'
import { Findings } from './ui/Findings'
import { Header } from './ui/Header'
import { People } from './ui/People'
import { Register } from './ui/Register'
import { SourceProvider } from './ui/SourceDialog'
import { Timeline } from './ui/Timeline'

export default function App({ result }: { result: AnalysisResult }) {
  if (!result.ok) {
    return (
      <main role="alert" className="mx-auto max-w-2xl px-5 py-20">
        <h1 className="text-headline-lg">The filings could not be read</h1>
        <p className="mt-3 text-on-surface-variant">{result.error}</p>
      </main>
    )
  }
  return <SourceProvider report={result.report}><Page report={result.report} /></SourceProvider>
}

function Page({ report: r }: { report: CompanyReport }) {
  const [query, setQuery] = useState('')
  const serious = r.findings.filter(isSerious).length
  return (
    <>
      <Header report={r} serious={serious} query={query} onQuery={setQuery} />
      <main className="mx-auto flex w-full max-w-7xl flex-col gap-8 px-4 py-5 lg:gap-12 lg:px-6 lg:py-8">
        {r.sourceNote && (
          <div role="note" className="flex items-start gap-3 rounded-card border border-tertiary/25 bg-tertiary-container px-4 py-3 text-on-tertiary-container">
            <Info size={18} aria-hidden className="mt-px shrink-0" />
            <p><strong className="font-semibold">Sample data:</strong> The source file states: “{r.sourceNote}”</p>
          </div>
        )}
        <Company report={r} serious={serious} />
        <Section id="story" title="What the filings say" note="Written only from the supplied filings. Select any filing ID to see its source record."
          aside={r.summary && (
            <div className="mt-2 flex flex-col gap-2 rounded-card border border-outline-variant bg-surface-container-low p-4">
              <h3 className="text-label-sm text-on-surface-variant">{r.summary.heading}</h3>
              <p className="text-pretty">{r.summary.text}</p>
              <Sources ids={r.summary.sources} />
            </div>
          )}>
          <div className="card divide-y divide-outline-variant px-4 lg:px-6">
            {r.story.length === 0 && <p className="py-5 text-on-surface-variant">These filings do not contain enough readable information for a summary.</p>}
            {r.story.map((p) => (
              <div key={p.heading} className="flex flex-col gap-2 py-5">
                <h3 className="text-title-md">{p.heading}</h3>
                <p className="max-w-prose text-pretty text-on-surface-variant">{p.text}</p>
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <Sources ids={p.sources} />
                  {p.findingKey && (
                    <a href={`#finding-${p.findingKey}`} className="chip gap-1 bg-error-container text-on-error-container hover:underline">
                      <TriangleAlert size={14} aria-hidden />{r.findings.find((f) => f.key === p.findingKey)?.rule}
                    </a>
                  )}
                </div>
              </div>
            ))}
          </div>
        </Section>
        <Figures report={r} />
        <Findings findings={r.findings} empty={r.filings.length === 0} />
        <Section id="timeline" title="Timeline" note="In order of filing date, which is not necessarily the order in which things happened."><Timeline report={r} /></Section>
        <Section id="people" title="People and capital" note="Directors, shareholder counts, share capital and loans recorded in the filings."><People report={r} /></Section>
        <Register report={r} query={query} />
      </main>
    </>
  )
}

function Company({ report: r, serious }: { report: CompanyReport; serious: number }) {
  const latest = trusted(r.years).at(-1)
  const change = r.changes.find((c) => c.to === latest?.fy)
  // Departures count too: they are why a former director is not included.
  const boardIds = [...new Set([...r.directors, ...r.formerDirectors].flatMap((d) => d.sources))]
  return (
    <section aria-labelledby="company" className="flex flex-col gap-6 border-b border-outline-variant pb-8">
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap gap-2.5">
          <span className="chip bg-surface-container text-on-surface-variant tabular-nums">{filedRange(r.firstFiled, r.lastFiled)}</span>
          <span className="chip bg-surface-container text-on-surface-variant">{plural(r.filings.length, 'source row')}</span>
        </div>
        <h1 id="company" className="text-display-lg-mobile text-balance lg:text-display-lg">{r.company}</h1>
        <p className="max-w-3xl text-body-lg text-pretty text-on-surface-variant">
          The company’s story, using only its filings. Every date here is a <strong className="font-semibold text-on-surface">filing date</strong>. The records do not say when the events themselves happened.
        </p>
      </div>
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-5">
        <Kpi label={latest ? `Revenue, FY ${latest.fy}` : 'Revenue'} value={latest?.revenue.ok ? formatInr(latest.revenue.value) : 'Not available'}
          note={change?.revenuePct.ok ? `${formatPct(change.revenuePct.value)} over ${plural(change.years, 'year')}` : undefined}>
          <Sources ids={[...new Set([...(latest?.revenue.sources ?? []), ...(change?.revenuePct.ok ? change.revenuePct.sources : [])])]} />
        </Kpi>
        <Kpi label={latest ? `Profit as filed, FY ${latest.fy}` : 'Profit as filed'} value={latest?.profit.ok ? formatInr(latest.profit.value) : 'Not available'}
          tone={latest?.profit.ok ? (latest.profit.value < 0 ? 'text-error' : 'text-secondary') : undefined}
          note={latest?.margin.ok ? `${formatPct(latest.margin.value, false)} of revenue` : undefined}>
          <Sources ids={latest?.profit.sources ?? []} />
        </Kpi>
        <Kpi label="Directors, per these filings" value={boardIds.length ? String(r.directors.length) : 'Not available'} note={joinList(r.directors.map((d) => d.name))}>
          <Sources ids={boardIds} />
        </Kpi>
        <Kpi label="Serious points to check" value={String(serious)} tone={serious ? 'text-error' : undefined} alert={serious > 0}>
          <a href="#checks" className="inline-flex items-center gap-1 text-label-md text-primary hover:underline">See what needs checking<ArrowDown size={14} aria-hidden /></a>
        </Kpi>
      </dl>
    </section>
  )
}

function Kpi({ label, value, note, tone = 'text-on-surface', alert, children }: { label: string; value: string; note?: string; tone?: string; alert?: boolean; children: ReactNode }) {
  return (
    <div className={`card flex flex-col justify-between gap-3 p-3.5 lg:gap-4 lg:p-5 ${alert ? 'border-error/30' : ''}`}>
      <div className="flex flex-col gap-1">
        <dt className={`text-label-md ${alert ? 'text-error' : 'text-on-surface-variant'}`}>{label}</dt>
        <dd className={`text-headline-lg-mobile font-bold tabular-nums lg:text-headline-lg lg:font-bold ${tone}`}>{value}</dd>
      </div>
      <dd className="flex flex-wrap items-center justify-between gap-2 border-t border-outline-variant pt-3">
        {note && <span className="text-body-sm text-on-surface-variant">{note}</span>}
        {children}
      </dd>
    </div>
  )
}
