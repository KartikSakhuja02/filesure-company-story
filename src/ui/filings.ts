import type { CompanyReport, Filing, Finding, TimelineEvent } from '../pipeline'
import { filedOn, joinList, plural } from '../pipeline/format'
import { groupBy } from '../pipeline/reconcile'

/** Settled by the rules. Any other flag is still an open question. */
export const SETTLED = new Set(['Revised filing', 'Duplicate filing', 'Date format'])

/** One filing ID, however many source rows it was supplied in. For any view that shows filings one by one. */
export interface FilingMark {
  id: string
  event: TimelineEvent
  /** Every source row with this ID, in file order. */
  rows: Filing[]
  iso: string | null
  /** The calendar year it was filed, or "Undated". */
  year: string
  accounts: boolean
  /** 'doubt' is an open question about its content. 'replaced' is a filing a later revision stands in for. */
  look: 'plain' | 'replaced' | 'doubt'
  /** One word for what sets it apart, or null for an ordinary filing. */
  word: string | null
  /** Other filings made on the same date. */
  sameDay: string[]
  /** Filed on the same date as the mark before it. */
  joined: boolean
}

/** Where the timeline shows a calendar year of filing. */
export const filedId = (year: string) => `filed-${year.toLowerCase()}`

/** Two filings one finding is about, because of the order they were filed in. */
export interface FilingLink { from: number; to: number; finding: Finding }

export interface FilingRecord {
  /** In order of filing date. */
  marks: FilingMark[]
  years: { year: string; marks: FilingMark[] }[]
  links: FilingLink[]
  counts: { rows: number; filings: number; dates: number; undated: number; unreadable: number }
}

export function filingRecord(r: CompanyReport): FilingRecord {
  const rowsOf = groupBy(r.filings, (f) => f.id)
  const events = [...new Map([...r.timeline].reverse().map((e) => [e.filing.id, e])).values()].reverse()
  const days = groupBy(events.filter((e) => e.filing.filed.iso), (e) => e.filing.filed.iso!)
  const suspect = new Set(r.years.flatMap((y) => (y.state === 'suspect' && y.filing ? [y.filing.id] : [])))
  const order = (key: string) => key.startsWith('loan-order-')

  const marks = events.map((event, i): FilingMark => {
    const { filing } = event
    const rows = rowsOf.get(filing.id)!
    const iso = filing.filed.iso
    const open = event.findingKeys.some((k) => !order(k) && !SETTLED.has(r.findings.find((f) => f.key === k)?.rule ?? ''))
    const doubt = suspect.has(filing.id) ? 'unit?' : filing.status === 'conflict' ? 'conflict' : open || filing.status === 'unreadable' ? 'check' : null
    return {
      id: filing.id, event, rows, iso, year: iso?.slice(0, 4) ?? 'Undated', accounts: filing.kind === 'accounts',
      look: doubt ? 'doubt' : filing.status === 'superseded' ? 'replaced' : 'plain',
      word: doubt ?? (filing.status === 'superseded' ? 'replaced' : filing.revised ? 'revised' : rows.length > 1 ? `${rows.length} rows` : null),
      sameDay: iso ? days.get(iso)!.map((e) => e.filing.id).filter((id) => id !== filing.id) : [],
      joined: !!iso && events[i - 1]?.filing.filed.iso === iso,
    }
  })

  const readable = r.filings.filter((f) => f.status !== 'unreadable')
  return {
    marks,
    years: [...groupBy(marks, (m) => m.year)].map(([year, own]) => ({ year, marks: own })),
    links: r.findings.filter((f) => order(f.key)).flatMap((finding) => {
      const [from, to] = finding.filingIds.slice(0, 2).map((id) => marks.findIndex((m) => m.id === id)).sort((a, b) => a - b)
      return from === undefined || to === undefined || from < 0 ? [] : [{ from, to, finding }]
    }),
    counts: {
      rows: r.filings.length, filings: new Set(readable.map((f) => f.id)).size,
      dates: new Set(r.filings.flatMap((f) => f.filed.iso ?? [])).size,
      undated: marks.filter((m) => !m.iso && m.event.filing.status !== 'unreadable').length, unreadable: r.filings.length - readable.length,
    },
  }
}

/** "19 source rows, 18 filings, 17 filing dates" */
export function countText({ rows, filings, dates, undated, unreadable }: FilingRecord['counts']): string {
  return [plural(rows, 'source row'), plural(filings, 'filing'), plural(dates, 'filing date'),
    undated && `${undated} undated`, unreadable && `${unreadable} unreadable`].filter(Boolean).join(', ')
}

/** Everything a mark says by its shape, in words. */
export function markText(r: CompanyReport, m: FilingMark): string {
  const f = m.event.filing
  const other = r.filings.find((x) => x.row === f.replacedByRow)
  return [
    `${m.event.title}.`, `${filedOn(m.iso)}.`,
    m.sameDay.length > 0 && `Same day as ${joinList(m.sameDay)}.`,
    m.rows.some((x) => x.status === 'duplicate') && `Supplied in ${m.rows.length} rows, counted once.`,
    f.status === 'superseded' && `Replaced by ${other?.id ?? 'a later revision'}.`,
    m.word === 'unit?' && 'Unit requires verification.',
    m.word === 'conflict' && 'Disagrees with another filing.',
    m.word === 'check' && 'Has an open point to check.',
  ].filter(Boolean).join(' ')
}
