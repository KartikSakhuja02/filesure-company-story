import type { CompanyReport, Filing } from '../pipeline'
import { plural } from '../pipeline/format'
import { fyFromStart } from '../pipeline/normalise'
import { Sources, statusOf } from './common'

/**
 * Rewrites a typed financial year to the filed form: with or without "FY", any case, spacing or
 * dash, and long or short years. Dates and non-consecutive years are left alone.
 */
export function normaliseQuery(query: string): string {
  return query.toLowerCase()
    .replace(/\b(?:f\.?\s?y\.?|financial\s+year)\s*(?=\d)/g, 'fy')
    .replace(/(fy)?(?<!\d|\d[-/])(\d{4}|\d{2})\s*[-–—/]\s*(\d{4}|\d{2})(?!\d|\s*[-/]\s*\d)/g, (typed, fy, from, to) => {
      if (from.length === 2 && !fy) return typed
      const start = from.length === 2 ? 2000 + Number(from) : Number(from)
      const next = to.length === 2 ? (start + 1) % 100 : start + 1
      return Number(to) === next ? fyFromStart(start) : typed
    })
    .replace(/\bfy(?=\d)|\bfy\b/g, '')
}

/** Matches anything in the source row, plus how it was used. */
export function searchRows(report: CompanyReport, query: string): Filing[] {
  const words = normaliseQuery(query).split(/\s+/).filter(Boolean)
  return report.filings.filter((f) => {
    const text = `${JSON.stringify(Object.values(f.raw ?? {}))} ${f.id} ${f.filed.iso} ${statusOf(report, f).text}`.toLowerCase()
    return words.every((w) => text.includes(w))
  })
}

export function Register({ report, query }: { report: CompanyReport; query: string }) {
  const rows = searchRows(report, query)
  const cell = 'px-3 py-2.5 lg:px-4 lg:py-3'
  return (
    <section id="register" aria-labelledby="register-title" className="flex flex-col gap-4 pb-12 lg:gap-6">
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
        <div>
          <h2 id="register-title" className="text-headline-lg-mobile lg:text-headline-lg">Filing register</h2>
          <p className="mt-1 text-on-surface-variant">Every row in the supplied file and how it was used.</p>
        </div>
        <p className="text-label-md text-on-surface-variant tabular-nums">Showing {rows.length} of {plural(report.filings.length, 'row')}</p>
      </div>
      <div className="card overflow-x-auto" tabIndex={0} role="region" aria-label="Filing register">
        <table className="w-full min-w-[44rem] border-collapse text-left">
          <thead>
            <tr className="border-b border-outline-variant bg-surface-container-low">
              {['Row', 'Filing ID', 'Form', 'Filing date, as written', 'Financial year', 'How it was used'].map((h) => <th key={h} scope="col" className={`${cell} text-label-md text-on-surface-variant`}>{h}</th>)}
            </tr>
          </thead>
          <tbody className="divide-y divide-outline-variant tabular-nums">
            {rows.map((f) => {
              const status = statusOf(report, f)
              return (
                <tr key={f.row}>
                  <td className={`${cell} text-on-surface-variant`}>{f.row}</td>
                  <td className={cell}><Sources ids={[f.id]} /></td>
                  <td className={`${cell} font-medium`}>{f.form}</td>
                  <td className={`${cell} text-on-surface-variant`}>{f.filed.raw || 'None'}</td>
                  <td className={`${cell} text-on-surface-variant`}>{f.fyRaw ?? 'Not applicable'}</td>
                  <td className={cell}><span className={`chip ${status.look}`}>{status.text}</span></td>
                </tr>
              )
            })}
            {rows.length === 0 && <tr><td colSpan={6} className={`${cell} text-on-surface-variant`}>{report.filings.length ? `No rows match “${query.trim()}”.` : 'There are no filings in this dataset.'}</td></tr>}
          </tbody>
        </table>
      </div>
    </section>
  )
}
