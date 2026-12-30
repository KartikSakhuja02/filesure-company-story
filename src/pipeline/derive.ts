import type { CalculationUse, Change, Filing, Loan, Metric, Unit, YearFigures } from './types'
import { daysBetween, fyFromStart, fyOfDate, fyStart, toInr, UNITS } from './normalise'
import { formatDate, formatInr, joinList } from './format'
import { groupBy } from './reconcile'

/** A year must be this many times away from its neighbours to look wrongly scaled... */
export const SCALE_JUMP = 20
/** ...and another unit must bring it back within this many times of them. */
export const SCALE_FIT = 3

const missing = (reason: string, sources: string[] = []): Metric => ({ ok: false, reason, sources })
const found = (value: number, sources: string[], formula: string): Metric => ({ ok: true, value, sources, formula })
const apart = (a: number, b: number) => Math.max(a / b, b / a)

/**
 * Finds years whose declared unit looks wrong, keyed by FY.
 * Years with two neighbours go first and suspects are set aside, so that a
 * suspect year cannot make a correct first or last year look wrong.
 */
export function findSuspectUnits(accounts: Filing[]): Map<string, { unit: Unit; neighbours: Filing[] }> {
  const usable = accounts
    .filter((f) => f.fy && (f.revenue?.inr ?? 0) > 0)
    .sort((a, b) => a.fy!.localeCompare(b.fy!))
  const suspects = new Map<string, { unit: Unit; neighbours: Filing[] }>()

  const pass = (pool: Filing[], neighboursNeeded: number) => {
    const hits: [string, { unit: Unit; neighbours: Filing[] }][] = []
    pool.forEach((f, i) => {
      const neighbours = [pool[i - 1], pool[i + 1]].filter((n): n is Filing => !!n)
      if (neighbours.length !== neighboursNeeded) return
      const value = f.revenue!.inr!
      const sameDirection = new Set(neighbours.map((n) => value < n.revenue!.inr!)).size === 1
      if (!sameDirection || !neighbours.every((n) => apart(value, n.revenue!.inr!) >= SCALE_JUMP)) return
      const unit = UNITS.find((u) => u !== f.revenue!.unit
        && neighbours.every((n) => apart(toInr(f.revenue!.filed!, u), n.revenue!.inr!) <= SCALE_FIT))
      if (unit) hits.push([f.fy!, { unit, neighbours }])
    })
    hits.forEach(([fy, hit]) => suspects.set(fy, hit))
  }
  pass(usable, 2)
  pass(usable.filter((f) => !suspects.has(f.fy!)), 1)
  return suspects
}

export function deriveYears(filings: Filing[], suspects: ReturnType<typeof findSuspectUnits>): YearFigures[] {
  const accounts = filings.filter((f) => f.kind === 'accounts' && f.fy)
  if (accounts.length === 0) return []
  const starts = accounts.map((f) => fyStart(f.fy!))
  const incorporated = filings.find((f) => f.kind === 'incorporation' && f.status === 'active')?.filed.iso
  const years: YearFigures[] = []

  for (let s = Math.min(...starts); s <= Math.max(...starts); s++) {
    const fy = fyFromStart(s)
    const rows = accounts.filter((f) => f.fy === fy)
    const filing = rows.find((f) => f.status === 'active') ?? null
    const possiblyPartYear = !!incorporated && fyOfDate(incorporated) === fy
    const blank = (state: YearFigures['state'], reason: string, ids: string[]): YearFigures => ({
      fy, state, filing, possiblyPartYear,
      revenue: missing(reason, ids), profit: missing(reason, ids), margin: missing(reason, ids),
    })
    if (rows.length === 0) { years.push(blank('gap', `No accounts are labelled FY ${fy}`, [])); continue }
    if (!filing) {
      years.push(blank('conflict', 'Filings for this year disagree and none is marked as the revision', [...new Set(rows.map((f) => f.id))]))
      continue
    }

    const { revenue, profit } = filing as Required<Filing>
    const src = [filing.id]
    const metric = (m: typeof revenue, name: string): Metric =>
      m.inr !== null ? found(m.inr, src, `${name} as filed: ${String(m.raw)} ${m.unit}`)
        : missing(m.unit === null ? 'The unit is missing or not recognised' : m.filed === null ? `${name} is missing or not a number` : `${name} is too large to use`, src)
    // Both come from this one filing, so the unit cancels out and margin is available even when the unit is in doubt.
    const margin: Metric = revenue.inr !== null && profit.inr !== null && revenue.filed! > 0 && profit.filed !== null
      ? found((profit.filed / revenue.filed!) * 100, src, 'profit / revenue, both as filed')
      : missing('Needs a usable profit and revenue above zero', src)
    const suspect = suspects.get(fy)
    years.push({
      fy, filing, possiblyPartYear, margin,
      revenue: metric(revenue, 'Revenue'), profit: metric(profit, 'Profit'),
      state: suspect ? 'suspect' : revenue.inr === null && profit.inr === null ? 'unusable' : 'reported',
      ...(suspect && {
        hypothesis: {
          unit: suspect.unit,
          revenue: toInr(revenue.filed!, suspect.unit),
          profit: profit.filed === null ? null : toInr(profit.filed, suspect.unit),
        },
      }),
    })
  }
  return years
}

/** Decided from the values themselves, not from the reconciliation status. */
export function calculationUse(f: Filing, years: YearFigures[]): CalculationUse {
  if (f.status !== 'active') return 'not-selected'
  const amounts = [f.revenue, f.profit, f.amount].filter((m) => !!m)
  if (amounts.length) {
    const readable = amounts.filter((m) => m.inr !== null).length
    if (readable === 0 || (f.kind === 'accounts' && !f.fy)) return 'unusable'
    if (years.some((y) => y.state === 'suspect' && y.filing?.row === f.row)) return 'withheld'
    return readable < amounts.length ? 'partly-used' : 'used'
  }
  const usable = f.kind === 'annual-return' ? f.shareholders != null && !!f.fy : f.kind !== 'unknown' && !!f.name
  return usable ? 'used' : 'shown-only'
}

/** Change between neighbouring trustworthy years, always carrying the years elapsed. */
export function changeBetween(a: YearFigures, b: YearFigures): Change {
  const years = fyStart(b.fy) - fyStart(a.fy)
  const [x, y] = [a.revenue, b.revenue]
  const sources = [...x.sources, ...y.sources]
  const usable = x.ok && y.ok && x.value > 0
  const reason = 'Needs revenue in both years and a base above zero'
  return {
    from: a.fy, to: b.fy, years,
    revenuePct: usable ? found((y.value / x.value - 1) * 100, sources, `revenue FY ${b.fy} / revenue FY ${a.fy} - 1`) : missing(reason, sources),
    revenueCagr: usable && years > 1 && y.value > 0
      ? found(((y.value / x.value) ** (1 / years) - 1) * 100, sources, `compound yearly rate over ${years} years`)
      : missing(years > 1 ? reason : 'Only applies to periods longer than a year', sources),
    profitFrom: a.profit, profitTo: b.profit,
    basePossiblyPartYear: a.possiblyPartYear,
  }
}

/** Years whose revenue can be used. Growth is only ever measured between these. */
export const trusted = (years: YearFigures[]) => years.filter((y) => y.state === 'reported' && y.revenue.ok)
/** Years whose profit can be used. A year can be in one list and not the other, because accounts may give only one of the two. */
export const withProfit = (years: YearFigures[]) => years.filter((y) => y.state === 'reported' && y.profit.ok)

export function deriveChanges(years: YearFigures[]): Change[] {
  const ok = trusted(years)
  return ok.slice(1).map((y, i) => changeBetween(ok[i]!, y))
}

export const byDate = (a: Filing, b: Filing) =>
  (a.filed.iso ?? '9999').localeCompare(b.filed.iso ?? '9999') || a.id.localeCompare(b.id) || a.row - b.row

export function deriveBoard(filings: Filing[]) {
  const live = filings.filter((f) => f.status === 'active').sort(byDate)
  const now = new Map<string, string[]>()
  const former: { name: string; sources: string[] }[] = []
  const unmatched: Filing[] = []
  for (const f of live) if (f.kind === 'incorporation') f.directors?.forEach((d) => now.set(d, [f.id]))
  // Same-day changes are applied together: arrivals first, so no false one-director board appears.
  const moves = live.filter((f) => (f.kind === 'director-joined' || f.kind === 'director-left') && f.name)
  for (const day of groupBy(moves, (f) => f.filed.iso ?? `row ${f.row}`).values()) {
    for (const f of day) if (f.kind === 'director-joined') now.set(f.name!, [f.id])
    for (const f of day) {
      if (f.kind !== 'director-left') continue
      if (!now.has(f.name!)) unmatched.push(f)
      former.push({ name: f.name!, sources: [...(now.get(f.name!) ?? []), f.id] })
      now.delete(f.name!)
    }
  }
  return { directors: [...now].map(([name, sources]) => ({ name, sources })), formerDirectors: former, unmatched }
}

export function deriveLoans(filings: Filing[]): Loan[] {
  const live = filings.filter((f) => f.status === 'active').sort(byDate)
  const repaid = live.filter((f) => f.kind === 'loan-repaid')
  const used = new Set<Filing>()
  const loans: Loan[] = []

  for (const reg of live.filter((f) => f.kind === 'loan-registered')) {
    const lender = reg.lender ?? 'Lender not stated'
    const free = repaid.filter((f) => !used.has(f) && f.lender === reg.lender)
    const exact = free.find((f) => f.amount!.inr !== null && f.amount!.inr === reg.amount!.inr)
    const matched = exact ? [exact] : free.filter((f) => f.filed.iso && reg.filed.iso && f.filed.iso >= reg.filed.iso)
    matched.forEach((f) => used.add(f))
    const total = matched.reduce<number | null>((sum, f) => (sum === null || f.amount!.inr === null ? null : sum + f.amount!.inr), 0)

    let state: Loan['state']
    let summary: string
    if (matched.length === 0) {
      state = 'no-repayment-filing'
      summary = 'These filings include no repayment. That does not prove the loan is still owed.'
    } else if (total === null || reg.amount!.inr === null || matched.some((f) => !f.filed.iso) || !reg.filed.iso) {
      state = 'undetermined'
      summary = 'A repayment was filed, but an amount or a date cannot be read, so it is not clear how much of this loan it covers.'
    } else if (matched.some((f) => f.filed.iso! < reg.filed.iso!)) {
      state = 'out-of-sequence'
      const early = matched.find((f) => f.filed.iso! < reg.filed.iso!)!
      summary = `A repayment to the same lender was filed on ${formatDate(early.filed.iso)}, ${daysBetween(early.filed.iso!, reg.filed.iso!)} days before this registration. The records do not say whether it is for the same loan.`
    } else if (total < reg.amount!.inr) {
      state = 'part-repayment-filed'
      summary = `Repayments filed so far cover ${formatInr(total)} of ${formatInr(reg.amount!.inr)}.`
    } else {
      state = 'repayment-filed'
      summary = `Repayment was filed on ${joinList(matched.map((f) => formatDate(f.filed.iso)))}.`
    }
    loans.push({ lender, registered: reg, repayments: matched, state, summary })
  }
  for (const f of repaid.filter((r) => !used.has(r))) {
    loans.push({
      lender: f.lender ?? 'Lender not stated', registered: null, repayments: [f], state: 'no-registration-filing',
      summary: 'A repayment was filed, but these filings do not include the registration of a matching loan.',
    })
  }
  return loans
}
