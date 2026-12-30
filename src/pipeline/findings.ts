import type { Filing, Finding, Loan, Severity, YearFigures } from './types'
import { daysBetween, fyFromStart, fyOfDate, fyStart } from './normalise'
import { formatDate, formatFiled, formatInr, joinList, plural } from './format'
import { findSuspectUnits } from './derive'
import { groupBy } from './reconcile'

const RANK: Record<Severity, number> = { critical: 0, high: 1, medium: 2, low: 3, info: 4 }

/** The filed fields, exactly as they appear in the source. */
const original = (f: Filing) => ({ id: f.id, row: f.row, text: JSON.stringify(f.raw) })
const ids = (rows: Filing[]) => [...new Set(rows.map((f) => f.id))]
const base = (rows: Filing[]) => ({ filingIds: ids(rows), originals: rows.map(original) })

interface Context {
  filings: Filing[]
  years: YearFigures[]
  suspects: ReturnType<typeof findSuspectUnits>
  loans: Loan[]
  unmatchedDepartures: Filing[]
}

export function collectFindings({ filings, years, suspects, loans, unmatchedDepartures }: Context): Finding[] {
  const out: Finding[] = []
  const readable = filings.filter((f) => f.status !== 'unreadable')
  const live = filings.filter((f) => f.status === 'active')

  for (const f of filings.filter((x) => x.status === 'unreadable')) {
    out.push({
      key: `unreadable-${f.row}`, rule: 'Unreadable row', severity: 'high', certainty: 'confirmed', affects: 'both',
      title: `Row ${f.row} cannot be read`,
      detail: 'The row has no usable filing ID or form name.',
      treatment: 'Listed with the source rows and left out of every calculation.', ...base([f]),
    })
  }

  for (const [id, rows] of groupBy(readable, (f) => f.id)) {
    if (rows.length < 2) continue
    if (rows.some((f) => f.status === 'duplicate')) {
      const identical = new Set(rows.map((f) => JSON.stringify(f.raw))).size === 1
      out.push({
        key: `duplicate-${id}`, rule: 'Duplicate filing', severity: 'medium', certainty: 'confirmed', affects: 'both',
        title: `${id} appears ${rows.length} times`,
        detail: identical ? 'The rows are identical.'
          : `The rows match once their dates are normalised (${joinList(rows.map((f) => `"${f.filed.raw}"`))}).`,
        treatment: 'Counted once. Every source row is kept.', ...base(rows),
      })
    } else if (rows.every((f) => f.status === 'conflict')) {
      out.push({
        key: `id-conflict-${id}`, rule: 'Same ID, different content', severity: 'high', certainty: 'confirmed', affects: 'both',
        title: `${id} is used for different content`,
        detail: 'Rows share a filing ID but their values differ, so neither can be preferred.',
        treatment: 'All versions are shown. None is used in a calculation.', ...base(rows),
      })
    }
  }

  const yearly = readable.filter((f) => f.fy && (f.kind === 'accounts' || f.kind === 'annual-return') && f.status !== 'duplicate')
  for (const [key, rows] of groupBy(yearly, (f) => `${f.kind}|${f.fy}`)) {
    const fy = rows[0]!.fy!
    const used = rows.find((f) => f.status === 'active')
    const old = rows.filter((f) => f.status === 'superseded')
    if (used && old.length) {
      const prev = old.sort((a, b) => a.filed.iso!.localeCompare(b.filed.iso!)).at(-1)!
      const diff = (a?: { inr: number | null }, b?: { inr: number | null }) =>
        a?.inr != null && b?.inr != null ? `${formatInr(a.inr)} to ${formatInr(b.inr)}` : null
      const parts = [
        diff(prev.revenue, used.revenue) && `Revenue went from ${diff(prev.revenue, used.revenue)}.`,
        diff(prev.profit, used.profit) && `Profit went from ${diff(prev.profit, used.profit)}.`,
        prev.shareholders != null && used.shareholders != null && `Shareholders went from ${prev.shareholders} to ${used.shareholders}.`,
      ].filter(Boolean)
      out.push({
        key: `revised-${key}`, rule: 'Revised filing', severity: 'high', certainty: 'confirmed',
        affects: rows[0]!.kind === 'accounts' ? 'both' : 'timeline',
        title: `FY ${fy} ${rows[0]!.form.toLowerCase()} were revised`.replace('return were', 'return was'),
        detail: `${used.id}, filed ${formatDate(used.filed.iso)}, is marked "Revised". ${parts.join(' ')}`,
        matters: 'Anyone still working from the first version has different figures.',
        notEstablished: `Why it was revised. ${used.id} does not name the filing it replaces, so the two are matched by form and year.`,
        treatment: `${used.id} is used. ${joinList(ids(old))} ${ids(old).length > 1 ? 'stay' : 'stays'} visible, marked as superseded.`, ...base([...old, used]),
      })
    } else if (!used && rows.length > 1 && new Set(rows.map((f) => f.id)).size > 1) {
      out.push({
        key: `year-conflict-${key}`, rule: 'Competing filings', severity: 'high', certainty: 'confirmed', affects: 'both',
        title: `FY ${fy} has competing ${rows[0]!.form.toLowerCase()} filings`,
        detail: 'There is more than one filing for the year and no latest one marked "Revised".',
        treatment: 'All are shown. None is used in a calculation.', ...base(rows),
      })
    }
  }

  for (const y of years) {
    const hit = suspects.get(y.fy)
    if (hit && y.filing && y.hypothesis && y.revenue.ok) {
      const f = y.filing
      const value = y.revenue.value
      // Always "N times as much" from the smaller side, because "N times below" has no exact meaning.
      const compare = hit.neighbours.map((n) => {
        const other = n.revenue!.inr!, times = Math.round(Math.max(value / other, other / value))
        return value < other ? `FY ${n.fy} reports about ${times} times as much (${formatInr(other)})` : `it is about ${times} times the FY ${n.fy} figure (${formatInr(other)})`
      })
      out.push({
        key: `unit-${y.fy}`, rule: 'Unit looks wrong', severity: 'critical', certainty: 'suspected', affects: 'calculations',
        title: `FY ${y.fy} may be labelled with the wrong unit`,
        detail: `${f.id} reports revenue of ${formatFiled(f.revenue!)}. By comparison, ${joinList(compare)}. `
          + `If the unit were ${y.hypothesis.unit}, revenue would be ${formatInr(y.hypothesis.revenue)}, which is close in scale to ${hit.neighbours.length > 1 ? 'both years' : 'that year'}.`,
        matters: 'Taken at face value, this one filing would show a sudden collapse or surge in revenue that may never have happened.',
        notEstablished: `Which unit is right. These filings alone cannot settle it.${hit.neighbours.length === 1 ? ' Only one neighbouring year was available to compare, so confidence is lower.' : ''}`,
        treatment: 'The value is shown exactly as filed, with a flag. It is left out of growth and headline figures.',
        filingIds: ids([f, ...hit.neighbours]), originals: [original(f), ...hit.neighbours.map(original)],
      })
    }
    if (y.state === 'gap') {
      const during = live.filter((f) => f.filed.iso && fyOfDate(f.filed.iso) === y.fy).sort((a, b) => a.filed.iso!.localeCompare(b.filed.iso!))
      const returns = live.some((f) => f.kind === 'annual-return' && f.fy === y.fy)
      out.push({
        key: `gap-${y.fy}`, rule: 'Gap in financial reporting data', severity: 'high', certainty: 'confirmed', affects: 'both',
        title: `No accounts are labelled FY ${y.fy}`,
        detail: `${returns ? 'An annual return exists for the year, but no accounts do.' : 'No annual return is labelled with this year either.'} `
          + (during.length
            ? `This is a gap in reporting data, not a year without filings: ${joinList(during.map((f) => f.id))} ${during.length === 1 ? 'was' : 'were'} filed during it.`
            : 'No other filing in the dataset was made during it.'),
        matters: 'Revenue and profit for the year are unknown, so any growth measured across it covers more than one year.',
        notEstablished: 'Whether the company failed to file. The accounts may simply be missing from this dataset.',
        treatment: 'Shown as a gap, never as zero or an estimate. Growth across it states how many years it covers.',
        ...base(during),
      })
    }
  }

  for (const loan of loans.filter((l) => l.state === 'out-of-sequence')) {
    const reg = loan.registered!
    const early = loan.repayments.find((f) => f.filed.iso! < reg.filed.iso!)!
    out.push({
      key: `loan-order-${reg.id}`, rule: 'Filing dates out of sequence', severity: 'high', certainty: 'confirmed', affects: 'timeline',
      title: `Repayment filing predates loan registration filing by ${daysBetween(early.filed.iso!, reg.filed.iso!)} days`,
      detail: `${early.id}, which records a loan as repaid, was filed on ${formatDate(early.filed.iso)}. ${reg.id}, which registers a loan, was filed on ${formatDate(reg.filed.iso)}. `
        + `Both name ${loan.lender} and ${formatInr(reg.amount!.inr!)}.`,
      matters: 'A loan is normally registered before it is repaid, so these two filings do not tell a clear story about what was borrowed or is still owed.',
      notEstablished: 'Whether both filings concern the same loan, whether either date is wrong, and when any money moved. The records give filing dates only.',
      treatment: 'Both stay at their filed dates, with a warning. No date is changed and no loan period is worked out.',
      ...base([early, reg]),
    })
  }

  for (const f of filings) {
    if (f.filed.format === 'dmy') {
      out.push({
        key: `date-${f.row}`, rule: 'Date format', severity: f.filed.ambiguous ? 'medium' : 'low', certainty: f.filed.ambiguous ? 'suspected' : 'confirmed',
        affects: 'timeline', title: `${f.id} (row ${f.row}) uses a different date format`,
        detail: `"${f.filed.raw}" is read as ${formatDate(f.filed.iso)}.${f.filed.ambiguous ? ' It could also be read month first.' : ' No other reading is a valid date.'}`,
        treatment: 'Read as day/month/year. The original text is kept.', ...base([f]),
      })
    } else if (f.filed.format === 'invalid' && f.status !== 'unreadable') {
      out.push({
        key: `date-${f.row}`, rule: 'Date unreadable', severity: 'medium', certainty: 'confirmed', affects: 'timeline',
        title: `${f.id} has no usable filing date`, detail: `The filed value is "${f.filed.raw}".`,
        treatment: 'Placed at the end of the timeline as undated.', ...base([f]),
      })
    }
  }

  for (const f of live) {
    const problem = (severity: Severity, rule: string, title: string, detail: string, treatment: string, affects: Finding['affects']) =>
      out.push({ key: `${rule}-${f.row}`, rule, severity, certainty: 'confirmed', title, detail, treatment, affects, ...base([f]) })
    if (f.kind === 'unknown') problem('medium', 'Unrecognised form', `${f.id} has an unrecognised form`, `The form is "${f.form}".`, 'Shown on the timeline as filed. Not used in any figure.', 'timeline')
    if ((f.kind === 'accounts' || f.kind === 'annual-return') && !f.fy) {
      problem('high', 'Financial year unreadable', `${f.id} has no usable financial year`, `The filed value is ${JSON.stringify(f.fyRaw)}.`, 'Kept on the timeline. Not used in yearly figures.', 'both')
    }
    const bad = [['revenue', f.revenue], ['profit', f.profit], ['amount', f.amount]] as const
    const unread = bad.filter(([, m]) => m && m.inr === null).map(([name]) => name)
    if (unread.length) problem('high', 'Amount unusable', `${f.id}: ${joinList(unread)} cannot be used`, 'The number or its unit is missing, not recognised or too large.', 'Shown as unavailable. It is not treated as zero.', 'both')
  }

  for (const f of unmatchedDepartures) {
    out.push({
      key: `departure-${f.row}`, rule: 'Unmatched departure', severity: 'medium', certainty: 'confirmed', affects: 'timeline',
      title: `${f.name} left without a filing that shows them joining`, detail: `${f.id} is the only filing here that names them.`,
      treatment: 'Shown as filed.', ...base([f]),
    })
  }

  const returnYears = live.filter((f) => f.kind === 'annual-return' && f.fy).map((f) => f.fy!)
  if (years.length && returnYears.length) {
    const span = Array.from({ length: fyStart(years.at(-1)!.fy) - fyStart(years[0]!.fy) + 1 }, (_, i) => fyFromStart(fyStart(years[0]!.fy) + i))
    const absent = span.filter((fy) => !returnYears.includes(fy))
    if (absent.length) {
      out.push({
        key: 'returns-gap', rule: 'Annual returns incomplete', severity: 'medium', certainty: 'confirmed', affects: 'timeline',
        title: `${plural(absent.length, 'year')} of ${span.length} have no annual return`.replace(/^1 year of (\d+) have/, '1 year of $1 has'),
        detail: `None is labelled FY ${joinList(absent)}. Shareholder numbers for those years are unknown.`,
        notEstablished: 'When shareholders joined or left between returns, or why.',
        treatment: 'Only filed counts are shown. Nothing is filled in between them.', ...base(live.filter((f) => f.kind === 'annual-return')),
      })
    }
  }

  const accounts = live.filter((f) => f.kind === 'accounts' && f.revenue?.unit)
  const units = groupBy(accounts, (f) => f.revenue!.unit!)
  if (units.size > 1) {
    out.push({
      key: 'mixed-units', rule: 'Mixed units', severity: 'info', certainty: 'confirmed', affects: 'calculations',
      title: `Accounts are filed in ${units.size} different units`,
      detail: `${[...units].map(([u, rows]) => `${u}: ${joinList(rows.map((f) => f.id))}`).join('. ')}. Mixed units are not errors in themselves.`,
      treatment: 'Converted to rupees for comparison. Filed values and units are kept.', ...base(accounts),
    })
  }

  return out.sort((a, b) => RANK[a.severity] - RANK[b.severity])
}
