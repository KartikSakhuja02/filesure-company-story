import { createContext, useContext, useMemo, useState, type ReactNode } from 'react'
import type { CompanyReport } from '../pipeline'
import { filedOn } from '../pipeline/format'
import { statusOf } from './common'
import { Code, Dialog } from './Dialog'

interface File { report: CompanyReport | null; open: (id: string) => void }
const FileContext = createContext<File>({ report: null, open: () => {} })
export const useFile = () => useContext(FileContext)

export function SourceProvider({ report, children }: { report: CompanyReport; children: ReactNode }) {
  const [id, setId] = useState<string | null>(null)
  const file = useMemo(() => ({ report, open: setId }), [report])
  const rows = report.filings.filter((f) => f.id === id)
  const related = report.findings.filter((f) => id && f.filingIds.includes(id))
  const close = () => setId(null)
  return (
    <FileContext value={file}>
      {children}
      <Dialog open={id !== null} onClose={close} title={`Filing ${id ?? ''}${rows[0] ? `: ${rows[0].form}` : ''}`} subtitle="Exactly as it appears in the supplied file">
        <div className="flex flex-col gap-6">
          {rows.map((f) => (
            <div key={f.row}>
              <Code>{JSON.stringify(f.raw, null, 2)}</Code>
              <p className="mt-2 text-note text-muted">Row {f.row}. {filedOn(f.filed.iso)}. <span className={statusOf(report, f).look}>{statusOf(report, f).text}.</span></p>
            </div>
          ))}
          {related.length > 0 && (
            <div className="border-t border-line pt-4">
              <h3 className="text-data font-semibold">Mentioned in</h3>
              <ul className="mt-1 divide-y divide-line">
                {related.map((f) => <li key={f.key}><a href={`#finding-${f.key}`} onClick={close} className="block py-2 text-data text-evidence underline decoration-evidence/40 underline-offset-4 hover:decoration-evidence">{f.title}</a></li>)}
              </ul>
            </div>
          )}
        </div>
      </Dialog>
    </FileContext>
  )
}
