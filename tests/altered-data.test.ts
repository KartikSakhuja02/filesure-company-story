import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { analyse, analyseText } from '../src/pipeline'
import { parseFilingDate, parseFy, parseNumber, parseUnit } from '../src/pipeline/normalise'
import { accounts, company, reportFor, rules, year } from './helpers'

describe('reading values', () => {
  it('parses numbers without turning blanks into zero', () => {
    expect(['96.4', '1,84,000', 0, '-3'].map(parseNumber)).toEqual([96.4, 184000, 0, -3])
    expect([null, undefined, '', 'n/a', NaN, '12abc'].map(parseNumber)).toEqual([null, null, null, null, null, null])
  })
  it('knows unit spellings and rejects the rest', () => {
    expect(['Lakh', 'Cr', 'INR', ' crores '].map(parseUnit)).toEqual(['lakhs', 'crores', 'rupees', 'crores'])
    expect([undefined, 'millions', ''].map(parseUnit)).toEqual([null, null, null])
  })
  it('rejects impossible dates and marks ambiguous ones', () => {
    expect(parseFilingDate('31/02/2020').iso).toBeNull()
    expect(parseFilingDate('2021-02-29').iso).toBeNull()
    expect(parseFilingDate('03/04/2020')).toMatchObject({ iso: '2020-04-03', ambiguous: true })
    expect(parseFilingDate('29/10/2019')).toMatchObject({ iso: '2019-10-29', ambiguous: false })
  })
  it('checks that financial years are consecutive', () => {
    expect(['1999-00', '2018-19', '2018-20', 'FY19'].map(parseFy)).toEqual(['1999-00', '2018-19', null, null])
  })
})

describe('duplicates, conflicts and revisions', () => {
  it('does not merge one ID with different figures', () => {
    const r = reportFor(company(accounts('A1', '2018-19', 100, 5), accounts('A1', '2018-19', 120, 5)))
    expect(r.filings.map((f) => f.status)).toEqual(['conflict', 'conflict'])
    expect(year(r, '2018-19')).toMatchObject({ state: 'conflict', revenue: { ok: false } })
    expect(rules(r)).toContain('Same ID, different content')
  })
  it('does not treat a later date alone as a revision', () => {
    const r = reportFor(company(accounts('A1', '2018-19', 100, 5), accounts('A2', '2018-19', 120, 5, { filed: '2020-01-01' })))
    expect(year(r, '2018-19').state).toBe('conflict')
    expect(rules(r)).toContain('Competing filings')
  })
  it('uses the latest of several revisions, whatever the file order', () => {
    const r = reportFor(company(
      accounts('A3', '2018-19', 130, 5, { filed: '2020-03-01', note: 'Revised' }),
      accounts('A1', '2018-19', 100, 5),
      accounts('A2', '2018-19', 120, 5, { filed: '2020-01-01', note: 'Revised' })))
    expect(year(r, '2018-19').revenue).toMatchObject({ value: 13_000_000, sources: ['A3'] })
    expect(r.filings.filter((f) => f.status === 'superseded')).toHaveLength(2)
  })
  it('accepts a revision whose original is absent', () => {
    expect(year(reportFor(company(accounts('A2', '2018-19', 120, 5, { note: 'Revised' }))), '2018-19').state).toBe('reported')
  })
})

describe('suspect units', () => {
  it('does not blame a good last year for a suspect neighbour', () => {
    const r = reportFor(company(
      accounts('A1', '2021-22', 412.9, 29), accounts('A2', '2022-23', 638, 54),
      accounts('A3', '2023-24', 8.91, 0.77), accounts('A4', '2024-25', 11.246, 1, { unit: 'crores' })))
    expect(r.years.map((y) => y.state)).toEqual(['reported', 'reported', 'suspect', 'reported'])
  })
  it('flags a suspect final year with lower confidence', () => {
    const r = reportFor(company(accounts('A1', '2021-22', 400, 20), accounts('A2', '2022-23', 600, 30), accounts('A3', '2023-24', 8.9, 0.7)))
    expect(year(r, '2023-24').state).toBe('suspect')
    expect(r.findings.find((f) => f.rule === 'Unit looks wrong')!.notEstablished).toContain('confidence is lower')
  })
  it('leaves a real collapse alone when no unit explains it', () => {
    const r = reportFor(company(accounts('A1', '2021-22', 400, 20), accounts('A2', '2022-23', 16, -30), accounts('A3', '2023-24', 420, 7)))
    expect(year(r, '2022-23').state).toBe('reported')
  })
})

describe('unusable values', () => {
  it('does not default an unknown unit to rupees', () => {
    const r = reportFor(company(accounts('A1', '2018-19', 100, 5, { unit: 'millions' }), accounts('A2', '2019-20', 100, 5, { unit: undefined })))
    expect(r.years.map((y) => [y.state, y.revenue.ok])).toEqual([['unusable', false], ['unusable', false]])
    expect(rules(r)).toContain('Amount unusable')
  })
  it('tells null from zero', () => {
    const r = reportFor(company(accounts('A1', '2018-19', 0, 0), accounts('A2', '2019-20', null, 5)))
    expect(year(r, '2018-19')).toMatchObject({ revenue: { ok: true, value: 0 }, margin: { ok: false } })
    expect(year(r, '2019-20').revenue.ok).toBe(false)
  })
  it('gives no growth rate from zero revenue', () => {
    const r = reportFor(company(accounts('A1', '2018-19', 0, 0), accounts('A2', '2019-20', 10, 1)))
    expect(r.changes[0]!.revenuePct.ok).toBe(false)
  })
})

describe('events', () => {
  const loan = (id: string, form: string, filed: string, amount_inr: number, lender = 'Bank') => ({ id, form, filed, lender, amount_inr })
  it.each([
    ['repayment-filed', [loan('L1', 'Loan registered', '2020-01-01', 100), loan('L2', 'Loan repaid', '2021-01-01', 100)]],
    ['part-repayment-filed', [loan('L1', 'Loan registered', '2020-01-01', 100), loan('L2', 'Loan repaid', '2021-01-01', 40)]],
    ['no-repayment-filing', [loan('L1', 'Loan registered', '2020-01-01', 100)]],
    ['no-registration-filing', [loan('L2', 'Loan repaid', '2021-01-01', 100)]],
    ['undetermined', [loan('L1', 'Loan registered', '2020-01-01', 100), loan('L2', 'Loan repaid', 'soon', 100)]],
  ])('loan state: %s', (state, rows) => expect(reportFor(company(...rows)).loans[0]!.state).toBe(state))
  it('keeps loans from different lenders apart', () => {
    const r = reportFor(company(loan('L1', 'Loan registered', '2020-01-01', 100), loan('L2', 'Loan repaid', '2019-01-01', 100, 'Other')))
    expect(r.loans.map((l) => l.state)).toEqual(['no-repayment-filing', 'no-registration-filing'])
  })
  it('reports a departure with no recorded appointment', () => {
    expect(rules(reportFor(company({ id: 'D1', form: 'Director left', filed: '2020-01-01', name: 'X' })))).toContain('Unmatched departure')
  })
  it('keeps unknown forms, undated and unreadable rows', () => {
    const r = reportFor(company({ id: 'U1', form: 'Auditor changed', filed: '2020-01-01' }, { id: 'U2', form: 'Loan repaid', filed: '31/02/2020', lender: 'B', amount_inr: 1 }, null, 42, { form: 'Accounts' }))
    expect(r.timeline).toHaveLength(5)
    expect(r.filings.filter((f) => f.status === 'unreadable')).toHaveLength(3)
    expect(rules(r)).toEqual(expect.arrayContaining(['Unrecognised form', 'Date unreadable', 'Unreadable row']))
  })
})

describe('whole-file problems', () => {
  it('handles no filings and one filing', () => {
    expect(reportFor(company())).toMatchObject({ years: [], changes: [], story: [], findings: [] })
    expect(reportFor(company(accounts('A1', '2018-19', 1, 1))).years).toHaveLength(1)
  })
  it('explains bad input instead of throwing', () => {
    expect(analyseText('{oops')).toMatchObject({ ok: false })
    for (const bad of [null, [], {}, { company: 'X', filings: 'none' }]) expect(analyse(bad).ok).toBe(false)
  })
})

it('has no filing IDs or company facts in the application code', () => {
  for (const f of ['validate', 'normalise', 'reconcile', 'derive', 'findings', 'story', 'format', 'index']) {
    expect(readFileSync(`src/pipeline/${f}.ts`, 'utf8')).not.toMatch(/S1\d{3}|Tarangini|Sample Bank|Meera|Arvind|Farah/)
  }
})
