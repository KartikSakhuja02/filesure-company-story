import type { AnalysisResult, CompanyReport } from './types'
import { parseEnvelope, readRow } from './validate'
import { reconcile } from './reconcile'
import { byDate, deriveBoard, deriveChanges, deriveLoans, deriveYears, findSuspectUnits } from './derive'
import { collectFindings } from './findings'
import { describe, summarise, tellStory } from './story'

export * from './types'

/** validate -> normalise -> reconcile -> check -> derive -> narrate. Pure: same input, same report. */
export function analyse(input: unknown): AnalysisResult {
  const envelope = parseEnvelope(input)
  if (!envelope.success) {
    const problems = envelope.error.issues.map((i) => `${i.path.join('.') || 'file'}: ${i.message}`)
    return { ok: false, error: `The file does not have the expected shape. ${problems.join('; ')}` }
  }
  const { company, note, filings: rows } = envelope.data
  const filings = reconcile(rows.map((raw, i) => readRow(raw, i + 1)))
  const live = filings.filter((f) => f.status === 'active')

  const suspects = findSuspectUnits(live.filter((f) => f.kind === 'accounts'))
  const years = deriveYears(filings, suspects)
  const loans = deriveLoans(filings)
  const { directors, formerDirectors, unmatched } = deriveBoard(filings)
  const findings = collectFindings({ filings, years, suspects, loans, unmatchedDepartures: unmatched })
  const dates = filings.flatMap((f) => f.filed.iso ?? []).sort()

  const report: Omit<CompanyReport, 'story' | 'summary'> = {
    company, sourceNote: note ?? null, filings, findings, years, loans, directors, formerDirectors,
    changes: deriveChanges(years),
    timeline: filings
      .filter((f) => f.status !== 'duplicate')
      .sort(byDate)
      .map((filing) => ({
        filing, ...describe(filing),
        findingKeys: findings
          .filter((x) => x.severity !== 'info' && x.key !== 'returns-gap' && flags(x.key, x.filingIds, filing.id))
          .map((x) => x.key),
      })),
    shareholders: live
      .filter((f) => f.kind === 'annual-return' && f.fy && f.shareholders != null)
      .map((f) => ({ fy: f.fy!, count: f.shareholders!, source: f.id }))
      .sort((a, b) => a.fy.localeCompare(b.fy)),
    allotments: live.filter((f) => f.kind === 'allotment').sort(byDate).map((filing) => ({
      filing,
      perShare: filing.shares && filing.amount?.inr != null
        ? { ok: true, value: filing.amount.inr / filing.shares, sources: [filing.id], formula: 'amount raised / shares allotted' }
        : { ok: false, reason: 'Needs both the amount raised and the number of shares', sources: [filing.id] },
    })),
    firstFiled: dates[0] ?? null,
    lastFiled: dates.at(-1) ?? null,
  }
  return { ok: true, report: { ...report, summary: summarise(report), story: tellStory(report) } }
}

/** Neighbours and bystanders are evidence in a finding, not the subject of it. */
function flags(key: string, ids: string[], id: string): boolean {
  if (key.startsWith('gap-')) return false
  if (key.startsWith('unit-')) return ids[0] === id
  if (key.startsWith('loan-order-')) return ids.slice(0, 2).includes(id)
  return ids.includes(id)
}

export function analyseText(text: string): AnalysisResult {
  try {
    return analyse(JSON.parse(text))
  } catch (e) {
    return { ok: false, error: `The file is not valid JSON. ${e instanceof Error ? e.message : ''}`.trim() }
  }
}
