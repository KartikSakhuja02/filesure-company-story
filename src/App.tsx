import { useEffect, useState } from 'react'
import { flushSync } from 'react-dom'
import type { AnalysisResult, CompanyReport } from './pipeline'
import { plural } from './pipeline/format'
import { isSerious } from './pipeline/story'
import { Evidence, PointLink, Prose, Section } from './ui/common'
import { Figures } from './ui/Figures'
import { Findings } from './ui/Findings'
import { Header } from './ui/Header'
import { legalName } from './ui/names'
import { Opening } from './ui/Opening'
import { People } from './ui/People'
import { Register } from './ui/Register'
import { storyClaim } from './ui/claims'
import { EvidenceProvider } from './ui/EvidencePanel'
import { Timeline } from './ui/Timeline'
import { UploadDialog } from './ui/UploadDialog'
import { YearProvider } from './ui/YearSelection'

/** One company on the page. `file` is the uploaded file's name, or null for the sample. `visit` is new each time, even for the same file. */
interface Dataset { result: AnalysisResult; file: string | null; visit: number }

/** `result` is the bundled sample. An uploaded company takes its place in memory only, so a refresh brings the sample back. */
export default function App({ result: sample }: { result: AnalysisResult }) {
  const [{ result, file, visit }, setData] = useState<Dataset>({ result: sample, file: null, visit: 0 })
  const [uploading, setUploading] = useState(false)
  const [news, setNews] = useState('')
  const company = result.ok ? result.report.company : null
  useEffect(() => { if (company) document.title = `${legalName(company).main}: the story in its filings` }, [company])

  const change = (next: AnalysisResult, from: string | null) => {
    // A link into the last company's page means nothing on this one. It goes first, because sections read it as they appear.
    history.replaceState(null, '', location.pathname + location.search)
    // Closed first, while the page is still the one it opened over.
    flushSync(() => setUploading(false))
    flushSync(() => {
      setData({ result: next, file: from, visit: visit + 1 })
      if (next.ok) setNews(`${from ? 'Now showing' : 'Sample company restored:'} ${next.report.company}, ${plural(next.report.filings.length, 'source row')}.`)
    })
    scrollTo({ top: 0, behavior: 'instant' })
    document.getElementById('company')?.focus({ preventScroll: true })
  }
  const restore = () => change(sample, null)

  return (
    <>
      <p role="status" className="sr-only">{news}</p>
      {/* The key makes React build the whole report afresh, so no search, filter, year, open finding or evidence is left from the last company. */}
      {result.ok ? (
        <EvidenceProvider key={visit} report={result.report}><YearProvider>
          <Page report={result.report} file={file} onUpload={() => setUploading(true)} onRestore={restore} />
        </YearProvider></EvidenceProvider>
      ) : (
        <main role="alert" className="mx-auto max-w-2xl px-5 py-20">
          <h1 className="font-serif text-section lg:text-section-lg">The filings could not be read</h1>
          <p className="mt-3 text-muted">{result.error}</p>
        </main>
      )}
      <UploadDialog open={uploading} onClose={() => setUploading(false)} onLoad={change} onRestore={file === null ? undefined : restore} />
    </>
  )
}

function Page({ report: r, file, onUpload, onRestore }: { report: CompanyReport; file: string | null; onUpload: () => void; onRestore: () => void }) {
  const [query, setQuery] = useState('')
  return (
    <>
      <Header report={r} serious={r.findings.filter(isSerious).length} query={query} onQuery={setQuery} onUpload={onUpload} />
      <main>
        <Opening report={r} file={file} onRestore={onRestore} />
        {/* As wide as the opening, so the charts line up with the strip above them. */}
        <div className="wide pt-10 lg:pt-14"><Figures report={r} /></div>
        <div className="page flex flex-col gap-16 pt-16 pb-16 lg:gap-24 lg:pt-24 lg:pb-24">
          <Section id="story" title="What the filings say" note="Written only from the supplied filings. Every statement names its evidence." margin="Select a filing to see the record as filed.">
            {r.story.length === 0 && <p className="text-muted">These filings do not contain enough readable information for a summary.</p>}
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
          <Findings report={r} />
          <Section id="timeline" title="Timeline" note="In order of filing date, grouped by the calendar year of filing. The records do not say when the events themselves happened."><Timeline report={r} /></Section>
          <Section id="people" title="People and capital" note="Directors, shareholder counts, share capital and loans recorded in the filings."><People report={r} /></Section>
          <Register report={r} query={query} onQuery={setQuery} />
        </div>
      </main>
    </>
  )
}
