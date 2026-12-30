import { Download, FileUp } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import type { CompanyReport } from '../pipeline'
import { MAX_BYTES, MAX_ROWS, readCompanyFile } from '../upload'
import { saveText } from './save'
import { FORMS } from './schema'

export interface Problem { title: string; error: string }
export type Load = (report: CompanyReport, file: string | null) => void

/** The sample arrives only when it is asked for, and goes through the same reading as any other file. */
const sampleText = () => import('../sample').then((m) => m.default)

/**
 * Everything needed to choose a company: a file, a drop anywhere on the window, or the sample. Shared by the first page and
 * the dialog. Nothing changes until a file has been read and analysed in full.
 */
export function useCompanyChoice({ active, onLoad }: { active: boolean; onLoad: Load }) {
  const [busy, setBusy] = useState<string | null>(null)
  const [over, setOver] = useState(false)
  const [problem, setProblem] = useState<Problem | null>(null)
  /** Counts choices. A file that finishes reading after a later choice, or after closing, is ignored. */
  const latest = useRef(0)

  const read = async (name: string | null, get: () => Promise<Pick<File, 'size' | 'arrayBuffer'>>) => {
    const mine = ++latest.current
    setProblem(null)
    setBusy(name === null ? 'Opening the sample…' : 'Reading the file…')
    const result = await get().then(readCompanyFile, () => ({ ok: false as const, error: 'The sample could not be loaded. Check the connection and try again.' }))
    // A pause, so the message above is on screen before a long record keeps the browser busy drawing.
    await new Promise((done) => setTimeout(done, 30))
    if (mine !== latest.current) return
    setBusy(null)
    if (result.ok) onLoad(result.report, name)
    else setProblem({ title: name === null ? 'The sample did not open' : `${name} could not be used`, error: result.error })
  }
  const take = async (files: ArrayLike<File>) => {
    const file = files[0]
    if (!file) return
    if (files.length > 1) { latest.current++; setBusy(null); setProblem({ title: `${files.length} files could not be used`, error: 'Choose one file at a time. Each file holds one company.' }); return }
    await read(file.name, async () => file)
  }
  const openSample = () => read(null, async () => new Blob([await sampleText()]))
  const downloadSample = () => sampleText().then((text) => saveText('sample-filings.json', text),
    () => setProblem({ title: 'The sample was not downloaded', error: 'It could not be loaded. Check the connection and try again.' }))

  const latestTake = useRef(take)
  latestTake.current = take
  // The whole window takes the drop. A file that missed a smaller target would replace this page in the browser.
  useEffect(() => {
    if (!active) return
    const onOver = (e: DragEvent) => { e.preventDefault(); setOver(true) }
    const onLeave = (e: DragEvent) => { if (!e.relatedTarget) setOver(false) }
    const onDrop = (e: DragEvent) => { e.preventDefault(); setOver(false); void latestTake.current(e.dataTransfer?.files ?? []) }
    addEventListener('dragover', onOver)
    addEventListener('dragleave', onLeave)
    addEventListener('drop', onDrop)
    return () => {
      removeEventListener('dragover', onOver)
      removeEventListener('dragleave', onLeave)
      removeEventListener('drop', onDrop)
      latest.current++
      setBusy(null); setOver(false); setProblem(null)
    }
  }, [active])

  return { busy, over, problem, take, openSample, downloadSample }
}
export type CompanyChoice = ReturnType<typeof useCompanyChoice>

/** The file button, the limits and the status. `large` is for the first page, where it is the main action. */
export function FileButton({ choice, large }: { choice: CompanyChoice; large?: boolean }) {
  const hint = useId()
  return (
    <>
      <div className={large ? 'flex flex-wrap items-center gap-x-4 gap-y-1' : 'text-center'}>
        <label className={`button cursor-pointer border-ink bg-ink text-white hover:bg-ink/85 active:bg-ink has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-evidence ${large ? 'min-h-12 px-5 text-body max-sm:w-full max-sm:justify-center' : ''}`}>
          <FileUp size={large ? 18 : 16} aria-hidden />Choose JSON file
          {/* Emptied after each choice, so choosing the same file again counts as a choice. */}
          <input type="file" accept=".json,application/json" aria-describedby={hint} className="sr-only" onChange={(e) => { const files = [...e.target.files ?? []]; e.target.value = ''; void choice.take(files) }} />
        </label>
        <span className={`pointer-coarse:hidden ${large ? '' : 'mt-2 block text-note text-muted'}`}>{choice.over ? 'Drop it now' : 'or drop it here'}</span>
      </div>
      <p id={hint} className={`text-note text-muted ${large ? 'mt-3' : 'mt-1 text-center'}`}>One company · up to {MAX_BYTES / 1e6} MB · {MAX_ROWS.toLocaleString('en-IN')} filings</p>
      <p role="status" className={`text-note font-medium ${large ? '' : 'text-center'}`}>{choice.busy}</p>
    </>
  )
}

/** Why the last choice was not used, and what is on the page now. */
export const ProblemNote = ({ problem, after }: { problem: Problem | null; after: string }) => (
  <div role="alert">
    {problem && (
      <div data-problem className="border-l-3 border-doubt bg-doubt-wash px-3 py-2.5 text-data">
        <p className="font-semibold wrap-anywhere text-doubt">{problem.title}</p>
        <p className="text-pretty wrap-anywhere">{problem.error}</p>
        <p className="mt-1 text-note text-muted">{after}</p>
      </div>
    )}
  </div>
)

export const SampleDownload = ({ choice, className }: { choice: CompanyChoice; className: string }) => (
  <button type="button" onClick={choice.downloadSample} className={className}><Download size={16} aria-hidden />Download sample JSON</button>
)

const Name = ({ children }: { children: string }) => <code className="font-mono text-id">{children}</code>

export const FormatHelp = ({ className = '' }: { className?: string }) => (
  <details className={className}>
    <summary className="cursor-pointer font-medium">What format does my file need?</summary>
    <p className="mt-2 text-pretty">A <Name>company</Name> name and a list of <Name>filings</Name>. Each filing needs an <Name>id</Name>, a <Name>form</Name> and a <Name>filed</Name> date, written year-month-day or day/month/year. The rest depends on the form:</p>
    <dl className="mt-2 divide-y divide-line border-y border-line">
      {FORMS.map(([form, fields]) => (
        <div key={form} className="grid gap-x-4 py-1.5 sm:grid-cols-[13rem_minmax(0,1fr)]"><dt>{form}</dt><dd className="font-mono text-id text-muted">{fields}</dd></div>
      ))}
    </dl>
    <p className="mt-2 text-pretty">A <Name>unit</Name> is rupees, lakhs or crores. Any mix of forms will do. A row that cannot be read is listed on the page and left out of the figures. It does not stop the rest.</p>
  </details>
)
