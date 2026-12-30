import { Download, FileUp } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import type { AnalysisResult } from '../pipeline'
import sampleText from '../sample'
import { MAX_BYTES, MAX_ROWS, readCompanyFile } from '../upload'
import { Dialog } from './Dialog'
import { saveText } from './save'
import { FORMS } from './schema'

/** Chooses another company's file. The page changes only once a file has been read and analysed in full. */
export function UploadDialog({ open, onClose, onLoad, onRestore }: {
  open: boolean; onClose: () => void; onLoad: (result: AnalysisResult, file: string) => void; onRestore?: () => void
}) {
  const [busy, setBusy] = useState(false)
  const [over, setOver] = useState(false)
  const [problem, setProblem] = useState<{ file: string; error: string } | null>(null)
  /** Counts choices. A file that finishes reading after a later choice, or after closing, is ignored. */
  const latest = useRef(0)
  const hint = useId()

  const take = async (files: ArrayLike<File>) => {
    const file = files[0]
    if (!file) return
    const mine = ++latest.current
    setProblem(null)
    if (files.length > 1) { setBusy(false); setProblem({ file: `${files.length} files`, error: 'Choose one file at a time. Each file holds one company.' }); return }
    setBusy(true)
    const result = await readCompanyFile(file)
    // A pause, so the message above is on screen before a long record keeps the browser busy drawing.
    await new Promise((done) => setTimeout(done, 30))
    if (mine !== latest.current) return
    setBusy(false)
    if (result.ok) onLoad(result, file.name)
    else setProblem({ file: file.name, error: result.error })
  }
  const latestTake = useRef(take)
  latestTake.current = take

  // The whole window takes the drop. A file that missed a smaller target would replace this page in the browser.
  useEffect(() => {
    if (!open) return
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
      setBusy(false); setOver(false); setProblem(null)
    }
  }, [open])

  return (
    <Dialog open={open} onClose={onClose} title="Upload company filings"
      footer={<>
        <button type="button" onClick={() => saveText('sample-filings.json', sampleText)} className="button"><Download size={16} aria-hidden />Download sample JSON</button>
        {onRestore && <button type="button" onClick={onRestore} className="button">Restore sample company</button>}
      </>}>
      <div className="flex flex-col gap-4 text-data">
        <p className="text-pretty">Choose a JSON file following the sample format. FileSure will build a company story, calculate financial trends and identify inconsistencies in the records.</p>
        <div data-drop className={`rounded-xs border border-dashed px-4 py-5 text-center ${over ? 'border-evidence bg-evidence-wash' : 'border-control'}`}>
          <label className="button cursor-pointer border-ink bg-ink text-white hover:bg-ink/85 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-evidence">
            <FileUp size={16} aria-hidden />Choose a JSON file
            {/* Emptied after each choice, so choosing the same file again counts as a choice. */}
            <input type="file" accept=".json,application/json" aria-describedby={hint} className="sr-only" onChange={(e) => { const files = [...e.target.files ?? []]; e.target.value = ''; void take(files) }} />
          </label>
          <p id={hint} className="mt-2 text-note text-muted"><span className="pointer-coarse:hidden">Or drop it here. </span>One company, up to {MAX_BYTES / 1e6} MB and {MAX_ROWS.toLocaleString('en-IN')} filings.</p>
          <p role="status" className="text-note">{busy && 'Reading the file…'}</p>
        </div>
        <div role="alert">
          {problem && (
            <div data-problem className="border-l-3 border-doubt bg-doubt-wash px-3 py-2.5">
              <p className="font-semibold wrap-anywhere text-doubt">{problem.file} could not be used</p>
              <p className="text-pretty wrap-anywhere">{problem.error}</p>
              <p className="mt-1 text-note text-muted">The company on the page has not changed.</p>
            </div>
          )}
        </div>
        <p className="text-pretty"><strong className="font-semibold">Private.</strong> Your file is processed in this browser and is not uploaded to a server. It is forgotten when you refresh or leave the page.</p>
        <details className="border-t border-line pt-3">
          <summary className="cursor-pointer font-medium">What the file should contain</summary>
          <p className="mt-2 text-pretty">A <code className="font-mono text-id">company</code> name and a list of <code className="font-mono text-id">filings</code>. Each filing needs an <code className="font-mono text-id">id</code>, a <code className="font-mono text-id">form</code> and a <code className="font-mono text-id">filed</code> date, written year-month-day or day/month/year. The rest depends on the form:</p>
          <dl className="mt-2 divide-y divide-line border-y border-line">
            {FORMS.map(([form, fields]) => (
              <div key={form} className="grid gap-x-4 py-1.5 sm:grid-cols-[13rem_minmax(0,1fr)]"><dt>{form}</dt><dd className="font-mono text-id text-muted">{fields}</dd></div>
            ))}
          </dl>
          <p className="mt-2 text-pretty">A <code className="font-mono text-id">unit</code> is rupees, lakhs or crores. Any mix of forms will do. A row that cannot be read is listed on the page and left out of the figures. It does not stop the rest.</p>
        </details>
      </div>
    </Dialog>
  )
}
