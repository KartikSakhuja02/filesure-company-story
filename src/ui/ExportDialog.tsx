import { useMemo, useState } from 'react'
import type { CompanyReport } from '../pipeline'
import { calculationUse } from '../pipeline/derive'
import { statusOf } from './common'
import { Code, Dialog } from './Dialog'
import { saveText } from './save'

/** Source rows are exported untouched, beside how each was used. */
export function exportReport(r: CompanyReport): string {
  return JSON.stringify({
    company: r.company,
    source_note: r.sourceNote,
    date_note: 'All dates are filing dates. Event and transaction dates are not in the source.',
    source_rows: r.filings.map((f) => ({ row: f.row, how_used: statusOf(r, f).text, reconciliation: f.status, calculation_use: calculationUse(f, r.years), as_filed: f.raw })),
    yearly_figures: r.years.map((y) => ({
      financial_year: y.fy, state: y.state,
      revenue_inr: y.revenue.ok ? y.revenue.value : null, profit_inr: y.profit.ok ? y.profit.value : null,
      sources: y.revenue.sources, unavailable_because: y.revenue.ok ? null : y.revenue.reason,
      unverified_reading: y.hypothesis ? { if_unit_were: y.hypothesis.unit, revenue_inr: y.hypothesis.revenue, profit_inr: y.hypothesis.profit } : null,
    })),
    points_to_check: r.findings.map((f) => ({ title: f.title, severity: f.severity, certainty: f.certainty, detail: f.detail, treatment: f.treatment, filings: f.filingIds })),
  }, null, 2)
}

/** The company's name as a file name: letters and digits of any script, and nothing a file system could trip over. */
export const exportName = (company: string) =>
  `${company.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, '-').slice(0, 60).replace(/^-|-$/g, '') || 'company'}-analysis.json`

export function ExportDialog({ report, open, onClose }: { report: CompanyReport; open: boolean; onClose: () => void }) {
  const [message, setMessage] = useState('')
  // Only worked out when asked for. A long record takes a moment.
  const json = useMemo(() => (open ? exportReport(report) : ''), [report, open])
  const copy = () => {
    Promise.resolve().then(() => navigator.clipboard.writeText(json))
      .then(() => setMessage('Copied.'), () => setMessage('Your browser blocked copying. Use Download instead.'))
  }
  const download = () => saveText(exportName(report.company), json)
  return (
    <Dialog open={open} wide onClose={() => { setMessage(''); onClose() }} title="Export as JSON" subtitle={`${report.company}. Source rows are unchanged.`}
      footer={<>
        <span role="status" className="mr-auto text-note text-muted">{message}</span>
        <button type="button" onClick={copy} className="button">Copy</button>
        <button type="button" onClick={download} className="button">Download</button>
      </>}>
      <Code>{json}</Code>
    </Dialog>
  )
}
