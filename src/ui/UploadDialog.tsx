import { Dialog } from './Dialog'
import { FileButton, FormatHelp, ProblemNote, SampleDownload, useCompanyChoice, type Load } from './FileChooser'

/** Chooses another company while one is open. Closing it, or a file that cannot be used, leaves that company as it was. */
export function UploadDialog({ open, isSample, onClose, onLoad }: { open: boolean; isSample: boolean; onClose: () => void; onLoad: Load }) {
  const choice = useCompanyChoice({ active: open, onLoad })
  return (
    <Dialog open={open} onClose={onClose} title="Change file"
      footer={<>
        <SampleDownload choice={choice} className="button" />
        {!isSample && <button type="button" onClick={choice.openSample} className="button">Open sample company</button>}
      </>}>
      <div className="flex flex-col gap-4 text-data">
        <p className="text-pretty">Choose another company’s filings. This report and its story stay until the new file has been read.</p>
        <div data-drop className={`rounded-xs border border-dashed px-4 py-5 ${choice.over ? 'border-evidence bg-evidence-wash' : 'border-control'}`}><FileButton choice={choice} /></div>
        <ProblemNote problem={choice.problem} after="The company on the page has not changed." />
        <p className="text-pretty">Processed in this browser. Your file stays on this device, and is forgotten when you refresh or leave.</p>
        <FormatHelp className="border-t border-line pt-3" />
      </div>
    </Dialog>
  )
}
