import { createContext, useContext, useState, type ReactNode } from 'react'
import type { CompanyReport } from '../pipeline'
import { filedOn } from '../pipeline/format'
import { statusOf } from './common'
import { Code, Dialog } from './Dialog'

const OpenSource = createContext<(id: string) => void>(() => {})
export const useOpenSource = () => useContext(OpenSource)

export function SourceProvider({ report, children }: { report: CompanyReport; children: ReactNode }) {
  const [id, setId] = useState<string | null>(null)
  const rows = report.filings.filter((f) => f.id === id)
  const related = report.findings.filter((f) => id && f.filingIds.includes(id))
  const close = () => setId(null)
  return (
    <OpenSource value={setId}>
      {children}
      <Dialog open={id !== null} onClose={close} title={`Filing ${id ?? ''}${rows[0] ? `: ${rows[0].form}` : ''}`} subtitle="Exactly as it appears in the supplied file">
        <div className="flex flex-col gap-4">
          {rows.map((f) => (
            <div key={f.row} className="flex flex-col gap-2">
              <p className="text-on-surface-variant">Row {f.row}. {filedOn(f.filed.iso)}. {statusOf(report, f).text}.</p>
              <Code>{JSON.stringify(f.raw, null, 2)}</Code>
            </div>
          ))}
          {related.length > 0 && (
            <div>
              <h3 className="text-title-md">Mentioned in</h3>
              <ul className="mt-1 flex flex-col gap-1">
                {related.map((f) => <li key={f.key}><a href={`#finding-${f.key}`} onClick={close} className="underline underline-offset-2">{f.title}</a></li>)}
              </ul>
            </div>
          )}
        </div>
      </Dialog>
    </OpenSource>
  )
}
