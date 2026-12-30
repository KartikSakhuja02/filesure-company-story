import type { CompanyReport, Finding, YearFigures } from '../pipeline'
import { formatInr, joinList } from '../pipeline/format'
import { isSerious } from '../pipeline/story'

/** The one open question the opening shows. */
export interface Caveat {
  finding: Finding
  /** The filing it is about, when it is about one. */
  id: string | null
  heading: string
  label: string | null
  value: string | null
  text: string
}

export function mainCaveat(r: CompanyReport): Caveat | null {
  const suspects = r.years.filter((y): y is YearFigures & { filing: NonNullable<YearFigures['filing']> } => y.state === 'suspect' && !!y.filing)
  const y = suspects.at(-1)
  const finding = y && r.findings.find((f) => f.key === `unit-${y.fy}`)
  if (y && finding && y.revenue.ok) {
    const others = suspects.slice(0, -1).map((x) => x.fy)
    return {
      finding, id: y.filing.id, heading: 'Unit requires verification', label: `Revenue as filed, FY ${y.fy}`, value: formatInr(y.revenue.value),
      text: `Its declared unit, ${y.filing.revenue!.unit}, is suspected to be wrong. The value is excluded from trusted growth calculations.${others.length ? ` The same applies to FY ${joinList(others)}.` : ''}`,
    }
  }
  const first = r.findings.find(isSerious)
  if (!first) return null
  const subject = r.timeline.filter((e) => e.findingKeys.includes(first.key)).map((e) => e.filing.id)
  return { finding: first, id: subject.length === 1 ? subject[0]! : null, heading: 'Check this first', label: null, value: null, text: `${first.title}. ${first.treatment}` }
}

/** "₹11.25 crore" as its number and its scale, so the scale can be set smaller. */
export function amountParts(value: string): { number: string; scale: string | null } {
  const m = /^(-?₹[\d.,]+)\s+(\w+)$/.exec(value)
  return m ? { number: m[1]!, scale: m[2]! } : { number: value, scale: null }
}
