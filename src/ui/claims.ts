import type { Change, CompanyReport, Filing, Finding, Metric, Money, StoryPoint, TimelineEvent, YearFigures } from '../pipeline'
import { calculationUse, changeBetween, trusted, withProfit } from '../pipeline/derive'
import { filedOn, formatDate, formatFiled, formatInr, formatInrExact, formatPct, joinList, plural, supplied } from '../pipeline/format'
import { daysBetween, toInr } from '../pipeline/normalise'

/** One filing and the part of a claim it supports. */
export interface Support { id: string; role: string }

/** A statement on the page with every filing behind it. */
export interface Claim {
  label: string
  text: string
  supports: Support[]
  /** The arithmetic behind the claim, with its real inputs. */
  working?: string[]
}

/** The accepted row for an ID, or the first row when none was accepted. */
export const rowFor = (r: CompanyReport, id: string): Filing | undefined =>
  r.filings.find((f) => f.id === id && f.status === 'active') ?? r.filings.find((f) => f.id === id)

/** Says how the filings combine, so one record is never presented as proof of a wider conclusion. */
export function basis(c: Claim): string {
  const n = c.supports.length
  if (n === 0) return 'No filing supports this directly.'
  return n === 1 ? 'This comes from one filing.' : `This rests on ${n} filings together. No single one proves it.`
}

const unique = (supports: Support[]): Support[] =>
  [...supports.reduce((m, s) => m.set(s.id, m.has(s.id) ? `${m.get(s.id)} ${s.role}` : s.role), new Map<string, string>())].map(([id, role]) => ({ id, role }))
const inr = (m?: Money) => (m?.inr != null ? formatInr(m.inr) : 'an amount that cannot be read')
const outcome = (value: number) => (value === 0 ? 'neither a profit nor a loss' : `a ${value < 0 ? 'loss' : 'profit'} of ${formatInr(Math.abs(value))}`)

/** The years a long comparison runs between, chosen as the story chooses them. */
export function ends(r: CompanyReport): [YearFigures, YearFigures] | null {
  const full = trusted(r.years).filter((y) => !y.possiblyPartYear)
  const [first, last] = [full[0], full.at(-1)]
  return first && last && first !== last ? [first, last] : null
}

function growth(c: Change, from: YearFigures, to: YearFigures): string[] {
  if (!c.revenuePct.ok || !from.revenue.ok || !to.revenue.ok) return []
  const ratio = `${formatInrExact(to.revenue.value)} ÷ ${formatInrExact(from.revenue.value)}`
  return [c.revenuePct.value >= 200 ? `${ratio} = ${(c.revenuePct.value / 100 + 1).toFixed(1)} times` : `${ratio} - 1 = ${formatPct(c.revenuePct.value)}`]
}

const reported = (name: string, m?: Money) => (m && !supplied(m) ? `no ${name}` : `${name} of ${inr(m)}`)

/** What a filing says by itself, for claims that only repeat it. */
function states(f: Filing): string {
  switch (f.kind) {
    case 'incorporation': return `Names ${joinList(f.directors ?? []) || 'no directors'} as directors and states capital of ${inr(f.amount)}. ${filedOn(f.filed.iso)}.`
    case 'accounts': return `Reports ${reported('revenue', f.revenue)} and ${reported('profit', f.profit)} for FY ${f.fyRaw}.`
    case 'annual-return': return f.shareholders != null ? `Gives the count for FY ${f.fyRaw}: ${plural(f.shareholders, 'shareholder')}.` : 'The shareholder count cannot be read.'
    case 'allotment': return `Gives the amount raised, ${inr(f.amount)}, and the number of shares, ${f.shares?.toLocaleString('en-IN') ?? 'which cannot be read'}. ${filedOn(f.filed.iso)}.`
    case 'loan-registered': return `Gives the loan of ${inr(f.amount)} from ${f.lender ?? 'an unnamed lender'}. ${filedOn(f.filed.iso)}. It does not say when the loan was taken.`
    case 'loan-repaid': return `Gives the repayment of ${inr(f.amount)} to ${f.lender ?? 'an unnamed lender'}. ${filedOn(f.filed.iso)}. It does not say when the money was repaid.`
    case 'director-left': return `Records ${f.name ?? 'an unnamed director'} leaving. ${filedOn(f.filed.iso)}.`
    case 'director-joined': return `Records ${f.name ?? 'an unnamed director'} joining. ${filedOn(f.filed.iso)}.`
    default: return 'Shown as filed, because its form is not recognised.'
  }
}
const say = (r: CompanyReport, id: string): Support => {
  const f = rowFor(r, id)
  return { id, role: f ? states(f) : 'This record could not be found.' }
}

export const perShareWorking = (f: Filing, perShare: Metric): string[] => (perShare.ok && f.shares && f.amount?.inr != null
  ? [`${formatInrExact(f.amount.inr)} ÷ ${f.shares.toLocaleString('en-IN')} shares = ${formatInr(perShare.value)} a share`] : [])

export function summaryClaim(r: CompanyReport): Claim | null {
  const span = ends(r)
  if (!r.summary || !span) return null
  const [first, last] = span
  const usable = withProfit(r.years)
  const losses = usable.filter((y) => y.profit.ok && y.profit.value < 0)
  return {
    label: 'Summary', text: r.summary.text, working: growth(changeBetween(first, last), first, last),
    supports: r.summary.sources.map((id) => {
      const y = r.years.find((x) => x.filing?.id === id)
      if (!y) return say(r, id)
      if (y.state === 'suspect') return { id, role: `Not counted. It shows why FY ${y.fy} is set aside: its unit is in doubt.` }
      const parts = [
        y === first && y.revenue.ok && `Gives the starting revenue, ${formatInr(y.revenue.value)} in FY ${y.fy}.`,
        y === last && y.revenue.ok && `Gives the latest revenue, ${formatInr(y.revenue.value)} in FY ${y.fy}.`,
        losses.includes(y) && y.profit.ok ? `Shows ${losses.length > 1 ? `one of the ${losses.length} losses` : 'the only loss'}, ${formatInr(-y.profit.value)} in FY ${y.fy}.`
          : usable.includes(y) && `One of the ${usable.length} years checked for losses. FY ${y.fy} shows none.`,
      ].filter(Boolean)
      return { id, role: parts.join(' ') }
    }),
  }
}

export function storyClaim(r: CompanyReport, p: StoryPoint): Claim {
  const span = ends(r)
  const about = p.heading === 'Revenue' ? 'revenue' : 'profit'
  const prices = r.allotments.filter((a) => p.sources.includes(a.filing.id))
  return {
    label: p.heading, text: p.text,
    working: about === 'revenue' && span ? growth(changeBetween(...span), ...span)
      : prices.flatMap(({ filing, perShare }) => perShareWorking(filing, perShare)),
    supports: p.sources.map((id) => {
      const y = r.years.find((x) => x.filing?.id === id)
      if (!y) return say(r, id)
      if (y.state === 'suspect') return { id, role: `Not used in the comparison. It shows why FY ${y.fy} is left out: its unit is in doubt.` }
      if (about === 'revenue' && y.revenue.ok) return { id, role: `Gives the ${y === span?.[0] ? 'starting' : 'latest'} figure, ${formatInr(y.revenue.value)} in FY ${y.fy}.` }
      return { id, role: y.profit.ok ? `Shows ${outcome(y.profit.value)} in FY ${y.fy}.` : `Covers FY ${y.fy}.` }
    }),
  }
}

export function revenueClaim(y: YearFigures, c?: Change): Claim {
  const from = c?.revenuePct.ok ? c.revenuePct.sources.filter((id) => !y.revenue.sources.includes(id)) : []
  const value = y.revenue.ok ? formatInr(y.revenue.value) : 'Not available'
  return {
    label: `Revenue, FY ${y.fy}`,
    text: c?.revenuePct.ok ? `${value}, ${formatPct(c.revenuePct.value)} over ${plural(c.years, 'year')} from FY ${c.from}` : value,
    supports: [
      ...y.revenue.sources.map((id) => ({ id, role: y.revenue.ok ? `Gives the revenue for FY ${y.fy}, ${value}.` : `The accounts for FY ${y.fy}. They give no usable revenue.` })),
      ...from.map((id) => ({ id, role: `Gives the revenue for FY ${c!.from}, which the change is measured from.` })),
    ],
  }
}

/** The change on its own, for the column that shows it. */
export function changeClaim(years: YearFigures[], c: Change): Claim {
  const [from, to] = [c.from, c.to].map((fy) => years.find((y) => y.fy === fy)!) as [YearFigures, YearFigures]
  return {
    ...revenueClaim(to, c), label: `Revenue change, FY ${c.to}`, working: growth(c, from, to),
    text: `${c.revenuePct.ok ? formatPct(c.revenuePct.value) : 'Not available'} over ${plural(c.years, 'year')}, from FY ${c.from} to FY ${c.to}`,
  }
}

const marginWork = (y: YearFigures) => (y.margin.ok && y.filing?.profit && y.filing.revenue
  ? [`${String(y.filing.profit.filed)} ÷ ${String(y.filing.revenue.filed)} = ${formatPct(y.margin.value, false)}. Both are as filed, so the unit makes no difference.`] : [])

/** A year's result is called a loss where it is one. */
export const profitName = (y?: YearFigures) => (y?.profit.ok && y.profit.value < 0 ? 'Loss' : 'Profit')

export function profitClaim(y: YearFigures): Claim {
  return {
    label: `${profitName(y)} as filed, FY ${y.fy}`, working: marginWork(y),
    text: `${y.profit.ok ? formatInr(y.profit.value) : 'Not available'}${y.margin.ok ? `, ${formatPct(y.margin.value, false)} of revenue` : ''}`,
    supports: y.profit.sources.map((id) => ({ id, role: !y.profit.ok ? `The accounts for FY ${y.fy}. They give no usable profit.`
      : y.revenue.ok ? `Gives both the profit and the revenue for FY ${y.fy}.` : `Gives the profit for FY ${y.fy}. It gives no usable revenue, so there is no margin.` })),
  }
}

export function personClaim(r: CompanyReport, name: string, sources: string[], left: boolean): Claim {
  return {
    label: left ? 'Former director' : 'Director', text: left ? `${name} left the board` : `${name} is a director, per these filings`,
    supports: sources.map((id) => {
      const f = rowFor(r, id)
      return { id, role: f?.kind === 'incorporation' ? `Names ${name} as a director at incorporation.` : `Records ${name} ${f?.kind === 'director-left' ? 'leaving' : 'joining'}. ${filedOn(f?.filed.iso ?? null)}.` }
    }),
  }
}

/** A line that restates its filings. */
export const plainClaim = (r: CompanyReport, label: string, text: string, ids: string[], working?: string[]): Claim =>
  ({ label, text, working, supports: ids.map((id) => say(r, id)) })

export function yearClaim(y: YearFigures, older: Filing[]): Claim {
  const value = (m: YearFigures['revenue']) => (m.ok ? formatInr(m.value) : 'not available')
  return {
    label: `Yearly figures, FY ${y.fy}`, text: y.revenue.ok || y.profit.ok ? `Revenue ${value(y.revenue)}, profit ${value(y.profit)}` : y.revenue.ok ? '' : y.revenue.reason,
    working: marginWork(y),
    supports: unique([
      ...(y.filing ? [y.filing.id] : y.revenue.sources).map((id) => ({ id, role: y.state === 'suspect' ? `The only accounts for FY ${y.fy}. Shown as filed, with the unit in doubt.`
        : y.filing ? (y.revenue.ok && y.profit.ok ? `Gives the revenue and profit used for FY ${y.fy}.`
          : y.revenue.ok ? `Gives the revenue used for FY ${y.fy}. It gives no usable profit.`
            : y.profit.ok ? `Gives the profit used for FY ${y.fy}. It gives no usable revenue.` : `The accounts for FY ${y.fy}. They give no usable revenue or profit.`) : 'One of the versions that disagree. None is used.' })),
      ...older.map((f) => ({ id: f.id, role: `The earlier version, with revenue of ${inr(f.revenue)}. Superseded, so not used.` })),
    ]),
  }
}

export const eventClaim = (r: CompanyReport, e: TimelineEvent): Claim =>
  plainClaim(r, 'Timeline event', `${e.title}. ${e.detail}`.replace(/\.\.$/, '.'), [e.filing.id])

export const rowClaim = (r: CompanyReport, f: Filing): Claim => ({
  label: `Filing register, row ${f.row}`, text: `${f.form}${f.fyRaw ? `, FY ${f.fyRaw}` : ''}`,
  supports: [{ id: f.id, role: r.filings.filter((x) => x.id === f.id).length > 1 ? 'The filing in this row. Its ID appears more than once in the source file.' : 'The filing in this row.' }],
})

/** In a finding, some filings are its subject and others are only there for comparison. */
export function findingClaim(r: CompanyReport, x: Finding): Claim {
  const [subject, second] = x.filingIds
  const role = (id: string): string => {
    const f = rowFor(r, id)
    if (!f) return 'The row this point is about.'
    if (x.key.startsWith('unit-')) {
      return id === subject ? `The filing in question. It reports revenue of ${f.revenue ? formatFiled(f.revenue) : 'an unreadable amount'}.`
        : `Only for comparison. It reports ${inr(f.revenue)} for FY ${f.fy}.`
    }
    if (x.key.startsWith('revised-')) return f.status === 'superseded' ? `The earlier version, filed ${formatDate(f.filed.iso)}. Not used.` : `Marked "Revised" and filed ${formatDate(f.filed.iso)}. This version is used.`
    if (x.key.startsWith('gap-')) return `Shows that filings were still made during the year. ${filedOn(f.filed.iso)}. It holds no accounts for that year.`
    if (x.key.startsWith('loan-order-')) {
      return `Gives the filing date of the ${f.kind === 'loan-repaid' ? 'repayment' : 'registration'}, ${formatDate(f.filed.iso)}.`
    }
    if (x.key.startsWith('duplicate-')) return 'Its ID appears in more than one row. Both rows are kept, and one is counted.'
    if (x.key === 'returns-gap') return `An annual return that does exist, for FY ${f.fyRaw}. The other years have none.`
    if (x.key === 'mixed-units') return `Declares its amounts in ${f.revenue?.unit}.`
    return 'The record this point is about.'
  }
  const [a, b] = [subject, second].map((id) => (id ? rowFor(r, id) : undefined))
  const money = a?.revenue?.inr
  return {
    label: 'Point to check', text: x.title,
    supports: x.filingIds.map((id) => ({ id, role: role(id) })),
    working: x.key.startsWith('unit-') && money
      ? x.filingIds.slice(1).flatMap((id) => {
        const other = rowFor(r, id)?.revenue?.inr
        return other ? [`${formatInrExact(Math.max(other, money))} ÷ ${formatInrExact(Math.min(other, money))} = ${Math.round(Math.max(other / money, money / other))} times apart`] : []
      })
      : x.key.startsWith('loan-order-') && a?.filed.iso && b?.filed.iso ? [`${formatDate(a.filed.iso)} to ${formatDate(b.filed.iso)} = ${daysBetween(a.filed.iso, b.filed.iso)} days`]
        : undefined,
  }
}

/** "8.91 × 1,00,000 = ₹8,91,000". The filed number is only multiplied, never changed. */
export function conversion(m: Money): string {
  if (!supplied(m)) return 'The file gives no value here. It is not treated as zero.'
  if (m.filed === null) return 'The filed value is not a number, so nothing was converted. It is not treated as zero.'
  if (m.unit === null || m.inr === null) return 'The unit is missing or not recognised, so nothing was converted.'
  if (m.unit === 'rupees') return `Filed in rupees, so no conversion was needed: ${formatInrExact(m.inr)}`
  return `${String(m.raw)} × ${toInr(1, m.unit).toLocaleString('en-IN')} = ${formatInrExact(m.inr)}`
}

/** Where a row stands after reconciliation. Warnings about its content are separate. */
export function standing(r: CompanyReport, f: Filing): { label: string; text: string } {
  const other = r.filings.find((x) => x.row === f.replacedByRow)
  switch (f.status) {
    case 'active': return f.revised ? { label: 'Revised', text: 'Marked "Revised" in the source. This is the version used.' } : { label: 'Active', text: 'The accepted record.' }
    case 'duplicate': return { label: 'Duplicate', text: `Repeats ${other ? `row ${other.row}` : 'another row'}. Kept, but not counted again.` }
    case 'superseded': return { label: 'Superseded', text: `Replaced by ${other?.id ?? 'a later revision'}. Kept, but not used in the figures.` }
    case 'conflict': return { label: 'Conflicting', text: 'Disagrees with another filing, and neither can be preferred. Not used.' }
    default: return { label: 'Unreadable', text: 'It has no usable ID or form name. Kept, but not used.' }
  }
}

/** What became of an ID supplied in several rows. Null for an ID in one row. A revision has its own ID, so it is never counted here. */
export function repeated(r: CompanyReport, id: string): { summary: string; rows: { row: number; label: string; text: string }[] } | null {
  const rows = r.filings.filter((f) => f.id === id)
  if (rows.length < 2 || rows.some((f) => f.status === 'unreadable')) return null
  const times = rows.length === 2 ? 'twice' : `${rows.length} times`
  const kept = rows.find((f) => f.status !== 'duplicate')!
  const use = calculationUse(kept, r.years)
  const counted = kept.status !== 'active' ? 'Not used in financial calculations.'
    : use === 'withheld' ? 'Counted once, and left out of trusted growth calculations.'
      : (use === 'used' || use === 'partly-used') && (kept.revenue || kept.profit || kept.amount) ? 'Counted once in financial calculations.' : 'Counted once.'
  return {
    summary: kept.status === 'conflict' ? `One filing ID supplied ${times}, with different contents. ${counted}` : `One filing supplied ${times}. ${counted}`,
    rows: rows.map((f) => ({ row: f.row, ...standing(r, f), ...(f.status === 'active' && !f.revised && { label: 'Accepted', text: 'The row that is used.' }) })),
  }
}

/** Warnings about this filing itself, not findings that only compare with it. */
export function warnings(r: CompanyReport, id: string): Finding[] {
  const keys = new Set(r.timeline.filter((e) => e.filing.id === id).flatMap((e) => e.findingKeys))
  return r.findings.filter((x) => keys.has(x.key))
}

/** Why a doubtful year is missing from growth, and what growth uses instead. */
export function exclusion(r: CompanyReport, f: Filing): string | null {
  const y = r.years.find((x) => x.state === 'suspect' && x.filing?.row === f.row)
  if (!y) return null
  const across = r.changes.find((c) => c.from < y.fy && c.to > y.fy)
  return `Left out of trusted revenue growth, because a wrong unit would make the change meaningless.${across ? ` Growth to FY ${across.to} is measured from FY ${across.from} instead.` : ''}`
}
