import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { basis, changeClaim, conversion, eventClaim, exclusion, findingClaim, personClaim, repeated, rowClaim, rowFor, standing, storyClaim, summaryClaim, warnings, yearClaim, type Claim } from '../src/ui/claims'
import { accounts, company, reportFor } from './helpers'

const r = reportFor(JSON.parse(readFileSync('Filings/filings.json', 'utf8')))
const role = (c: Claim, id: string) => c.supports.find((s) => s.id === id)?.role
const all: Claim[] = [
  summaryClaim(r)!, ...r.story.map((p) => storyClaim(r, p)), ...r.findings.map((f) => findingClaim(r, f)), ...r.timeline.map((e) => eventClaim(r, e)),
  ...r.filings.map((f) => rowClaim(r, f)), ...r.changes.map((c) => changeClaim(r.years, c)), ...r.years.map((y) => yearClaim(y, [])),
  ...r.directors.map((d) => personClaim(r, d.name, d.sources, false)), ...r.formerDirectors.map((d) => personClaim(r, d.name, d.sources, true)),
]

describe('a claim with several filings', () => {
  it('lists every filing cited, each with its own part', () => {
    expect(summaryClaim(r)!.supports.map((s) => s.id)).toEqual(r.summary!.sources)
    r.story.forEach((p) => expect(storyClaim(r, p).supports.map((s) => s.id)).toEqual(p.sources))
    r.findings.forEach((f) => expect(findingClaim(r, f).supports.map((s) => s.id)).toEqual(f.filingIds))
    for (const c of all) for (const s of c.supports) expect(s.role, `${c.label} ${s.id}`).toMatch(/^[A-Z"].{15,}\.$/)
  })
  it('never presents one filing as the whole proof', () => {
    for (const c of all) expect(basis(c)).toMatch(c.supports.length > 1 ? /No single one proves it/ : /one filing|No filing/)
  })
  it('has no broken values in any wording', () => {
    expect(JSON.stringify(all)).not.toMatch(/undefined|NaN|null|Infinity/)
  })
  it('explains the parts of the summary', () => {
    const c = summaryClaim(r)!
    expect(role(c, 'S1042')).toBe('Gives the starting revenue, ₹96.4 lakh in FY 2017-18. One of the 7 years checked for losses. FY 2017-18 shows none.')
    expect(role(c, 'S1129')).toBe('Shows one of the 2 losses, ₹22.6 lakh in FY 2019-20.')
    expect(role(c, 'S1239')).toMatch(/^Not counted\./)
    expect(c.working).toEqual(['₹11,24,60,000 ÷ ₹96,40,000 = 11.7 times'])
  })
  it('separates the subject of a finding from filings used for comparison', () => {
    const unit = findingClaim(r, r.findings.find((f) => f.rule === 'Unit looks wrong')!)
    expect(role(unit, 'S1239')).toMatch(/^The filing in question/)
    expect(role(unit, 'S1204')).toMatch(/^Only for comparison/)
    const loan = findingClaim(r, r.findings.find((f) => f.rule === 'Filing dates out of sequence')!)
    // Only the two filings it is about. Neighbouring IDs prove nothing about dates.
    expect(loan.supports.map((s) => s.id)).toEqual(['S1190', 'S1102'])
    expect(loan.working).toEqual(['30 Jun 2019 to 20 Jan 2020 = 204 days'])
  })
})

describe('a filing supplied more than once', () => {
  const rows = (...f: object[]) => reportFor(company(...f))
  const a = accounts('A1', '2018-19', 100, 5)
  it('is one filing, with a status for each row', () => {
    expect(repeated(r, 'S1081')).toEqual({
      summary: 'One filing supplied twice. Counted once in financial calculations.',
      rows: [{ row: 7, label: 'Duplicate', text: 'Repeats row 8. Kept, but not counted again.' }, { row: 8, label: 'Accepted', text: 'The row that is used.' }],
    })
  })
  it('is never said of a revision, or of any filing in one row', () => {
    expect(r.filings.map((f) => f.id).filter((id) => repeated(r, id))).toEqual(['S1081', 'S1081'])
  })
  it('follows what reconciliation decided', () => {
    expect(repeated(rows(a, a, a), 'A1')!.summary).toBe('One filing supplied 3 times. Counted once in financial calculations.')
    const differ = repeated(rows(a, { ...a, revenue: 200 }), 'A1')!
    expect(differ.summary).toBe('One filing ID supplied twice, with different contents. Not used in financial calculations.')
    expect(differ.rows.map((x) => x.label)).toEqual(['Conflicting', 'Conflicting'])
    const replaced = repeated(rows(a, a, { ...accounts('A2', '2018-19', 110, 5), filed: '2020-01-05', note: 'Revised' }), 'A1')!
    expect(replaced.rows.map((x) => x.label).sort()).toEqual(['Duplicate', 'Superseded'])
    expect(replaced.summary).toBe('One filing supplied twice. Not used in financial calculations.')
    const person = { id: 'D1', form: 'Director joined', filed: '2019-01-02', name: 'A Person' }
    expect(repeated(rows(person, person), 'D1')!.summary).toBe('One filing supplied twice. Counted once.')
  })
})

describe('a filing in the panel', () => {
  it('keeps the doubtful amount as filed and says why it is left out', () => {
    const f = rowFor(r, 'S1239')!
    expect(f.revenue!.raw).toBe(8.91)
    expect(conversion(f.revenue!)).toBe('8.91 × 1,00,000 = ₹8,91,000')
    expect(exclusion(r, f)).toBe('Left out of trusted revenue growth, because a wrong unit would make the change meaningless. Growth to FY 2024-25 is measured from FY 2022-23 instead.')
    expect(standing(r, f).label).toBe('Active')
    expect(warnings(r, 'S1239').map((w) => w.rule)).toEqual(['Unit looks wrong'])
  })
  it('names each standing', () => {
    const label = (row: number) => standing(r, r.filings.find((f) => f.row === row)!)
    expect(label(7)).toEqual({ label: 'Duplicate', text: 'Repeats row 8. Kept, but not counted again.' })
    expect(label(13).text).toMatch(/^Replaced by S1171/)
    expect(label(14).label).toBe('Revised')
  })
  it('does not warn about filings used only for comparison', () => {
    expect(warnings(r, 'S1204')).toEqual([])
    expect(exclusion(r, rowFor(r, 'S1204')!)).toBeNull()
  })
  it('never converts an amount it cannot read', () => {
    const t = reportFor(company(accounts('A1', '2020-21', 'n/a', 5), accounts('A2', '2021-22', 10, 1, { unit: 'bags' })))
    expect(conversion(t.filings[0]!.revenue!)).toMatch(/not treated as zero/)
    expect(conversion(t.filings[1]!.revenue!)).toMatch(/nothing was converted/)
  })
})
