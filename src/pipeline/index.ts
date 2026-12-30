import type { AnalysisResult, CompanyReport, Filing } from './types'
import { parseEnvelope, readRow } from './validate'
import { fyStart } from './normalise'
import { reconcile } from './reconcile'
import { byDate, deriveBoard, deriveChanges, deriveLoans, deriveYears, findSuspectUnits } from './derive'
import { collectFindings } from './findings'
import { describe, summarise, tellStory } from './story'

export * from './types'

/** validate -> normalise -> reconcile -> derive -> check -> narrate. Pure: same input, same report. */
export function analyse(input: unknown): AnalysisResult {
  const envelope = parseEnvelope(input)
  if (!envelope.ok) return envelope
  const { company, note, filings: rows } = envelope
  const filings = reconcile(rows.map((raw, i) => readRow(raw, i + 1)))
  const tooLong = yearsTooFarApart(filings)
  if (tooLong) return { ok: false, error: tooLong }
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

/** Every year between the first and last accounts is shown, so one mistyped year could add a century of empty ones. */
const MAX_YEARS = 60
function yearsTooFarApart(filings: Filing[]): string | null {
  const dated = filings.filter((f) => f.kind === 'accounts' && f.fy).sort((a, b) => a.fy!.localeCompare(b.fy!))
  const [first, last] = [dated[0], dated.at(-1)]
  if (!first || !last || fyStart(last.fy!) - fyStart(first.fy!) < MAX_YEARS) return null
  return `The accounts run from FY ${first.fy} (${first.id}) to FY ${last.fy} (${last.id}). Up to ${MAX_YEARS} years can be shown. Check those two financial years for a typing mistake.`
}

export function analyseText(text: string): AnalysisResult {
  if (!text.trim()) return { ok: false, error: 'The file is empty.' }
  let input: unknown
  try {
    input = JSON.parse(text)
  } catch (e) {
    // The browser's own message is technical, but some name the line, which helps.
    const line = /line (\d+)/.exec(e instanceof Error ? e.message : '')?.[1]
    return { ok: false, error: `The file is not valid JSON.${line ? ` The problem is at or just before line ${line}.` : ''} Look for a missing comma, quotation mark or bracket.` }
  }
  return analyse(input)
}
