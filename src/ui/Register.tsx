import type { CompanyReport, Filing } from '../pipeline'
import { plural } from '../pipeline/format'
import { fyFromStart } from '../pipeline/normalise'
import { Section, Sources, statusOf } from './common'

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
  const cell = 'py-1 pr-6 last:pr-0'
  const head = 'z-10 bg-paper shadow-[inset_0_-1px_0_var(--color-ink)] lg:sticky lg:top-[6.5rem]'
  return (
    <Section id="register" title="Filing register" note="Every row in the supplied file and how it was used."
      margin={<span className="tabular-nums">Showing {rows.length} of {plural(report.filings.length, 'row')}</span>}>
      <p className="mb-2 text-note text-muted md:hidden">Scroll the table sideways to see every column.</p>
      <div className="overflow-x-auto lg:overflow-visible" tabIndex={0} role="region" aria-label="Filing register">
        <table className="w-full min-w-[46rem] border-separate border-spacing-0 text-left text-data">
          <thead>
            <tr>
              {['Filing ID', 'Row', 'Form', 'Filing date, as written', 'Financial year', 'How it was used'].map((h, i) => (
                <th key={h} scope="col" className={`${cell} ${head} h-10 text-note font-medium text-muted ${i === 0 ? 'max-lg:sticky max-lg:left-0' : ''}`}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody className="[&_td]:border-b [&_td]:border-line">
            {rows.map((f) => {
              const status = statusOf(report, f)
              return (
                <tr key={f.row} className="group/row">
                  <td className={`${cell} bg-paper group-hover/row:bg-wash max-lg:sticky max-lg:left-0`}><Sources ids={[f.id]} /></td>
                  <td className={`${cell} text-muted tabular-nums group-hover/row:bg-wash`}>{f.row}</td>
                  <td className={`${cell} font-medium group-hover/row:bg-wash`}>{f.form}</td>
                  <td className={`${cell} group-hover/row:bg-wash`}>{f.filed.raw || 'None'}</td>
                  <td className={`${cell} group-hover/row:bg-wash ${f.fyRaw ? '' : 'text-muted'}`}>{f.fyRaw ?? 'Not applicable'}</td>
                  <td className={`${cell} group-hover/row:bg-wash ${status.look}`}>{status.text}</td>
                </tr>
              )
            })}
            {rows.length === 0 && <tr><td colSpan={6} className="py-5 text-muted">{report.filings.length ? `No rows match “${query.trim()}”.` : 'There are no filings in this dataset.'}</td></tr>}
          </tbody>
        </table>
      </div>
    </Section>
  )
}
