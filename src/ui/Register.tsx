import { X } from 'lucide-react'
import { useMemo, useRef } from 'react'
import { flushSync } from 'react-dom'
import type { CompanyReport, Filing } from '../pipeline'
import { trusted } from '../pipeline/derive'
import { plural } from '../pipeline/format'
import { fyFromStart } from '../pipeline/normalise'
import { rowClaim } from './claims'
import { Section, Sources, statusOf } from './common'
import { countText, filingRecord } from './filings'
import { FilingStrip } from './FilingStrip'
import { YearStatus, YearTag } from './YearSelection'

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

/** A table this long is laid out only when it comes near the screen. Otherwise every chart label measured on the page would lay it out again. */
const LONG = 100

export function Register({ report, query, onQuery }: { report: CompanyReport; query: string; onQuery: (q: string) => void }) {
  const rows = searchRows(report, query)
  const record = useMemo(() => filingRecord(report), [report])
  const table = useRef<HTMLDivElement>(null)
  const clear = () => {
    flushSync(() => onQuery(''))
    // The button has gone, so focus moves to the rows it was filtering.
    table.current?.focus({ preventScroll: true })
  }
  const cell = 'py-1 pr-6 transition-colors last:pr-0'
  // Filed text can be any length. It wraps, so one long value cannot widen the table without end.
  const fit = 'block min-w-20 max-w-64 wrap-anywhere'
  const mark = 'group-hover/row:bg-wash group-active/row:bg-wash group-has-focus-visible/row:bg-wash'
  const head = 'z-10 bg-paper shadow-[inset_0_-1px_0_var(--color-ink)] lg:sticky lg:top-(--header)'
  return (
    <Section id="register" title="Filing register" note={`Every row in the file and how it was used: ${countText(record.counts)}.`}
      className={report.filings.length > LONG ? '[content-visibility:auto] [contain-intrinsic-size:auto_100vh]' : ''}
      margin={<span className="tabular-nums">Showing {rows.length} of {plural(report.filings.length, 'row')}</span>}>
      {/* Not narrowed by a search, so it makes way for the rows that are. */}
      <div data-record hidden={!!query.trim()} className="mb-8"><FilingStrip report={report} record={record} latest={trusted(report.years).at(-1)?.revenue.sources[0] ?? null} /></div>
      {query.trim() && (
        <div data-search className="mb-3 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-l-3 border-evidence bg-evidence-wash py-2 pr-2 pl-3">
          <p className="min-w-0 flex-[1_1_12rem] text-data">{rows.length ? `${rows.length} of ${plural(report.filings.length, 'row')} match` : 'No rows match'} <strong className="font-semibold">“{query.trim()}”</strong></p>
          <button type="button" onClick={clear} className="button bg-sheet"><X size={16} aria-hidden />Clear search</button>
        </div>
      )}
      <div className="mb-2"><YearStatus filings={rows} partial={query.trim() ? 'in this search' : undefined} /></div>
      <p className="mb-2 text-note text-muted md:hidden">Scroll the table sideways to see every column.</p>
      <div ref={table} className="overflow-x-auto max-lg:pb-1 lg:overflow-visible" tabIndex={0} role="region" aria-label="Filing register">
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
                <tr key={f.row} data-claim-area className="group/row">
                  <td className={`${cell} bg-paper ${mark} max-lg:sticky max-lg:left-0`}><span className="block max-w-40 sm:max-w-64"><Sources claim={rowClaim(report, f)} /></span></td>
                  <td className={`${cell} text-muted tabular-nums ${mark}`}>{f.row}</td>
                  <td className={`${cell} font-medium ${mark}`}><span data-claim className={fit}>{f.form}</span><span className="block"><YearTag filing={f} /></span></td>
                  <td className={`${cell} ${mark}`}><span className={fit}>{f.filed.raw || 'None'}</span></td>
                  <td className={`${cell} ${mark} ${f.fyRaw ? '' : 'text-muted'}`}><span className={fit}>{f.fyRaw ?? 'Not applicable'}</span></td>
                  <td className={`${cell} ${mark} ${status.look}`}>{status.text}</td>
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
