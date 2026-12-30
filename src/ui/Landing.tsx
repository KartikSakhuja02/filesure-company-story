import { ArrowRight } from 'lucide-react'
import type { CSSProperties } from 'react'
import { FileButton, FormatHelp, ProblemNote, SampleDownload, useCompanyChoice, type Load } from './FileChooser'

/**
 * The first page. No company is chosen yet, and nothing here belongs to one. The sheet that takes the file is also the
 * drawing: its last rule runs off the paper and becomes the line the filings stand on.
 */
export function Landing({ onLoad }: { onLoad: Load }) {
  const choice = useCompanyChoice({ active: true, onLoad })
  return (
    <main data-start className="board flex min-h-dvh flex-col overflow-hidden">
      <div className="wide flex flex-1 flex-col pt-[env(safe-area-inset-top)]">
        <p className="pt-4 font-serif text-item sm:pt-6">FileSure</p>
        <div data-start-grid>
          <div data-start-words>
            <h1 id="start" tabIndex={-1} data-landing>Every company <br />has a story.</h1>
            <p className="max-w-[34ch] text-pretty text-muted sm:text-[1.25rem] sm:leading-8">Choose a filings JSON file to see the company’s financial report and watch its story.</p>
          </div>
          <div data-sheet data-over={choice.over || undefined} className="text-data">
            <h2 className="sr-only">Open a company</h2>
            <FileButton choice={choice} large />
            <ProblemNote problem={choice.problem} after="No company is open yet. Choose a corrected file, or the sample." />
            <div data-rule-line className="mt-4 border-t border-control pt-4 sm:mt-5 sm:pt-5">
              <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
                <button type="button" onClick={choice.openSample} className="button min-h-12 border-evidence px-5 text-body text-evidence hover:bg-evidence-wash max-sm:w-full max-sm:justify-center">Explore sample company<ArrowRight size={18} aria-hidden /></button>
                <SampleDownload choice={choice} className="touch inline-flex min-h-8 items-center gap-2 text-evidence underline decoration-evidence/50 underline-offset-4 hover:decoration-evidence" />
              </div>
            </div>
            <FormatHelp className="mt-3 border-t border-line pt-3 sm:mt-5 sm:pt-4" />
            <p className="mt-3 text-note text-muted">Processed in this browser. Your file stays on this device.</p>
          </div>
        </div>
      </div>
      <StartLine />
    </main>
  )
}

/** Marks for the drawing alone. They stand for no company: tall ones are accounts, short ones other filings, one is in doubt. */
const MARKS = [1, 2, 1, 2, 1, 1, 2, 1, 1, 2, 2, 1, 2, 3, 2]

function StartLine() {
  return (
    <div data-start-line aria-hidden>
      <div className="wide">
        <div data-start-marks>{MARKS.map((m, i) => <i key={i} data-size={m} style={{ '--i': i } as CSSProperties} />)}</div>
      </div>
      <span data-thread />
    </div>
  )
}
