import { useState, type ReactNode } from 'react'
import type { AnalysisResult, CompanyReport } from './pipeline'
import { trusted } from './pipeline/derive'
import { filedRange, formatInr, formatPct, joinList, plural } from './pipeline/format'
import { isSerious } from './pipeline/story'
import { Evidence, PointLink, Prose, Section, Sources } from './ui/common'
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
        <h1 className="font-serif text-section lg:text-section-lg">The filings could not be read</h1>
        <p className="mt-3 text-muted">{result.error}</p>
      </main>
    )
  }
  return <SourceProvider report={result.report}><Page report={result.report} /></SourceProvider>
}

function Page({ report: r }: { report: CompanyReport }) {
  const [query, setQuery] = useState('')
  return (
    <>
      <Header report={r} serious={r.findings.filter(isSerious).length} query={query} onQuery={setQuery} />
      {r.sourceNote && (
        <div role="note" className="bg-wash"><p className="page py-2 text-note"><strong className="font-semibold">Sample data.</strong> The source file states: “{r.sourceNote}”</p></div>
      )}
      <main className="page flex flex-col gap-16 pt-8 pb-16 lg:gap-24 lg:pt-14 lg:pb-24">
        <Opening report={r} />
        <Section id="story" title="What the filings say" note="Written only from the supplied filings. Every statement names its evidence." margin="Select a filing to see the record as filed.">
          {r.story.length === 0 && <p className="text-muted">These filings do not contain enough readable information for a summary.</p>}
          <div className="divide-y divide-line">
            {r.story.map((p) => {
              const point = r.findings.find((f) => f.key === p.findingKey)
              return (
                <div key={p.heading} className="annotated py-7 first:pt-0 last:pb-0">
                  <div className="grid gap-x-8 gap-y-2 md:grid-cols-[11rem_minmax(0,1fr)]">
                    <h3 className="font-serif text-item text-balance">{p.heading}</h3>
                    <div>
                      <p className="max-w-[62ch] text-pretty"><Prose text={p.text} /></p>
                      {point && <p className="mt-1"><PointLink finding={point} /></p>}
                    </div>
                  </div>
                  <div className="md:pl-[13rem] margin:pl-0"><Evidence ids={p.sources} /></div>
                </div>
              )
            })}
          </div>
        </Section>
        <Figures report={r} />
        <Findings findings={r.findings} empty={r.filings.length === 0} />
        <Section id="timeline" title="Timeline" note="In order of filing date, grouped by the calendar year of filing. The records do not say when the events themselves happened."><Timeline report={r} /></Section>
        <Section id="people" title="People and capital" note="Directors, shareholder counts, share capital and loans recorded in the filings."><People report={r} /></Section>
        <Register report={r} query={query} />
      </main>
    </>
  )
}

function Opening({ report: r }: { report: CompanyReport }) {
  const latest = trusted(r.years).at(-1)
  const change = r.changes.find((c) => c.to === latest?.fy)
  const points = r.findings.filter(isSerious)
  // Departures count too: they are why a former director is not included.
  const boardIds = [...new Set([...r.directors, ...r.formerDirectors].flatMap((d) => d.sources))]
  return (
    <section aria-labelledby="company">
      <h1 id="company" className="max-w-[18ch] font-serif text-name text-balance lg:text-name-lg">{r.company}</h1>
      <p className="mt-4 flex flex-wrap gap-x-6 text-data text-muted tabular-nums"><span>{filedRange(r.firstFiled, r.lastFiled)}</span> <span>{plural(r.filings.length, 'source row')}</span> <span>All dates are filing dates</span></p>

      {r.summary && (
        <div className="annotated mt-8 lg:mt-12">
          <p className="max-w-[46ch] font-serif text-lead text-pretty lg:text-lead-lg"><Prose text={r.summary.text} /></p>
          <Evidence ids={r.summary.sources} />
        </div>
      )}

      <dl className="mt-10 grid border-t border-ink sm:grid-cols-2 lg:mt-14 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,1.1fr)]">
        <Figure main label={latest ? `Revenue, FY ${latest.fy}` : 'Revenue'} value={latest?.revenue.ok ? formatInr(latest.revenue.value) : 'Not available'}
          note={change?.revenuePct.ok ? `${formatPct(change.revenuePct.value)} over ${plural(change.years, 'year')}, from FY ${change.from}` : undefined}>
          <Sources ids={[...new Set([...(latest?.revenue.sources ?? []), ...(change?.revenuePct.ok ? change.revenuePct.sources : [])])]} />
        </Figure>
        <Figure label={latest ? `Profit as filed, FY ${latest.fy}` : 'Profit as filed'} value={latest?.profit.ok ? formatInr(latest.profit.value) : 'Not available'}
          loss={latest?.profit.ok && latest.profit.value < 0} note={latest?.margin.ok ? `${formatPct(latest.margin.value, false)} of revenue` : undefined}>
          <Sources ids={latest?.profit.sources ?? []} />
        </Figure>
        <Figure label="Directors, per these filings" value={boardIds.length ? String(r.directors.length) : 'Not available'} note={joinList(r.directors.map((d) => d.name))}>
          <Sources ids={boardIds} />
        </Figure>
      </dl>

      {points.length > 0 && (
        <div className="grid gap-x-10 gap-y-3 border-y border-line py-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,2.1fr)]">
          <h2 className="max-w-[24ch] font-serif text-item text-balance text-doubt">{plural(points.length, 'point')} to check first</h2>
          <ul className="grid gap-x-8 sm:grid-cols-2">
            {points.map((f) => <li key={f.key}><PointLink finding={f}>{f.title}</PointLink></li>)}
          </ul>
        </div>
      )}
    </section>
  )
}

function Figure({ label, value, note, main, loss, children }: { label: string; value: string; note?: string; main?: boolean; loss?: boolean; children: ReactNode }) {
  return (
    <div className={`flex flex-col border-line py-5 lg:py-6 ${main ? 'max-sm:border-b sm:max-lg:col-span-2 sm:max-lg:border-b' : 'max-sm:not-last:border-b lg:border-l lg:pl-8'}`}>
      <dt className="text-data text-muted">{label}</dt>
      <dd className={`mt-1 tabular-nums ${main ? 'text-figure lg:text-figure-lg' : 'text-second'} ${loss ? 'text-loss' : ''}`}>{value}</dd>
      <dd className="mt-1 flex flex-wrap items-center gap-x-4 lg:mt-auto lg:pt-3">
        {note && <span className="text-data text-muted">{note}</span>}
        {children}
      </dd>
    </div>
  )
}
