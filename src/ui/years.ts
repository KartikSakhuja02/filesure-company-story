import type { Change, CompanyReport, Filing } from '../pipeline'
import { formatDate, formatPct, joinList, plural } from '../pipeline/format'
import { fyOfDate, fyStart } from '../pipeline/normalise'

/**
 * How a filing relates to a financial year. The two are never merged:
 * 'for' means the filing carries that year's label, whenever it was filed.
 * 'during' means it carries no year label, and was filed between 1 April and 31 March of that year.
 * A filing labelled for one year is never tied to another by its filing date.
 */
export type Relation = 'for' | 'during'

export function relationTo(f: Filing, fy: string | null): Relation | null {
  if (!fy) return null
  if (f.fyRaw !== null) return f.fy === fy ? 'for' : null
  return f.filed.iso && fyOfDate(f.filed.iso) === fy ? 'during' : null
}

export const relationText = (relation: Relation, fy: string) => `${relation === 'for' ? 'For' : 'Filed during'} FY ${fy}`

/** "1 Apr 2019 to 31 Mar 2020" */
export const fySpan = (fy: string) => `${formatDate(`${fyStart(fy)}-04-01`)} to ${formatDate(`${fyStart(fy) + 1}-03-31`)}`

/** Says where a year's filings appear, because they are usually filed in a later calendar year. */
export function whereFiled(report: CompanyReport, fy: string): string {
  const mine = report.timeline.filter((e) => relationTo(e.filing, fy) === 'for')
  if (mine.length === 0) {
    const during = report.timeline.filter((e) => relationTo(e.filing, fy) === 'during').length
    return during ? `${plural(during, 'filing')} with no year label ${during === 1 ? 'was' : 'were'} filed during it. See the timeline.` : `No filing is labelled FY ${fy}.`
  }
  const calendar = [...new Set(mine.map((e) => e.filing.filed.iso?.slice(0, 4) ?? 'Undated'))].sort()
  return `${mine.length === 1 ? 'Its filing is' : `Its ${mine.length} filings are`} in the timeline under ${joinList(calendar)}, by filing date.`
}

/** "2 filings for this year, 1 more filed during it". One filing supplied in several rows counts once, here and in the register, which adds the rows. */
export function countRelated(filings: Filing[], fy: string): string {
  const rows = (r: Relation) => filings.filter((f) => relationTo(f, fy) === r)
  const count = (r: Relation) => new Set(rows(r).map((f) => (f.status === 'duplicate' ? f.replacedByRow ?? f.row : f.row))).size
  const [mine, during] = [count('for'), count('during')]
  const supplied = rows('for').length
  return `${plural(mine, 'filing')} for this year${supplied > mine ? ` in ${supplied} rows` : ''}${during ? `, ${during} more filed during it` : ''}`
}

/**
 * The revenue change to a year, only where it means something. There is no percentage for a year whose
 * unit is in doubt, or measured from what may be a part-year. The years compared are always named.
 */
export function revenueChange(report: CompanyReport, fy: string): { shown: Change | null; text: string; note: string } {
  const y = report.years.find((x) => x.fy === fy)
  const c = report.changes.find((x) => x.to === fy)
  if (y?.state === 'suspect') return { shown: null, text: 'Withheld', note: 'The unit is in doubt' }
  if (!y?.revenue.ok) return { shown: null, text: 'Not available', note: 'No revenue for this year' }
  if (!c) return { shown: null, text: 'Not available', note: 'No earlier year to compare with' }
  if (!c.revenuePct.ok) return { shown: null, text: 'Not available', note: c.revenuePct.reason }
  if (c.basePossiblyPartYear) return { shown: null, text: 'Not shown', note: `FY ${c.from} may be a part-year` }
  return { shown: c, text: formatPct(c.revenuePct.value), note: `over ${plural(c.years, 'year')}, from FY ${c.from}` }
}
