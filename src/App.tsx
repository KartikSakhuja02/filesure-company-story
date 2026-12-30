import { useEffect, useState } from 'react'
import { flushSync } from 'react-dom'
import type { CompanyReport } from './pipeline'
import { plural } from './pipeline/format'
import { CompanyPage } from './ui/CompanyPage'
import { Landing } from './ui/Landing'
import { legalName } from './ui/names'
import { UploadDialog } from './ui/UploadDialog'

/** One company on the page. `file` is the uploaded file's name, or null for the sample. `visit` is new each time, even for the same file. */
interface Dataset { report: CompanyReport; file: string | null; visit: number }

/** The page starts with no company. One that is chosen is kept in memory only, so a refresh returns to the start. */
export default function App() {
  const [data, setData] = useState<Dataset | null>(null)
  const [changing, setChanging] = useState(false)
  const [news, setNews] = useState('')
  useEffect(() => { document.title = data ? `${legalName(data.report.company).main}: the story in its filings` : 'FileSure: every company has a story' }, [data])

  const show = (next: Dataset | null, words: string) => {
    // A link into the last company's page means nothing on this one. It goes first, because sections read it as they appear.
    history.replaceState(null, '', location.pathname + location.search)
    // Closed first, while the page is still the one it opened over.
    flushSync(() => setChanging(false))
    flushSync(() => { setData(next); setNews(words) })
    scrollTo({ top: 0, behavior: 'instant' })
    document.getElementById(next ? 'company' : 'start')?.focus({ preventScroll: true })
  }
  const load = (report: CompanyReport, file: string | null) => show({ report, file, visit: (data?.visit ?? 0) + 1 },
    `${file === null ? 'Sample company open:' : 'Now showing'} ${report.company}, ${plural(report.filings.length, 'source row')}.`)

  return (
    <>
      <p role="status" className="sr-only">{news}</p>
      {/* The key makes React build the whole report afresh, so no search, filter, year, open finding, evidence or story is left from the last company. */}
      {data ? <CompanyPage key={data.visit} report={data.report} file={data.file} onChange={() => setChanging(true)} onStartOver={() => show(null, 'No company is open. Choose a file, or the sample.')} />
        : <Landing onLoad={load} />}
      {data && <UploadDialog open={changing} isSample={data.file === null} onClose={() => setChanging(false)} onLoad={load} />}
    </>
  )
}
