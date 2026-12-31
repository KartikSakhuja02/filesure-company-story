import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { formatInr } from '../src/pipeline/format'
import { brief, latestYear, milestones, profitHeadline, revenueHeadline, takeaway, warning } from '../src/ui/brief'
import { mainCaveat } from '../src/ui/caveat'
import * as companies from './companies'
import { accounts, company, longHistory, reportFor } from './helpers'

const sample = JSON.parse(readFileSync('Filings/filings.json', 'utf8'))
const of = (input: unknown) => { const r = reportFor(input), b = brief(r); return { r, lead: b?.lead, care: b?.care, revenue: revenueHeadline(r), profit: profitHeadline(r) } }
const declining = company(accounts('A', '2020-21', 500, 20), accounts('B', '2021-22', 400, 10), accounts('C', '2022-23', 300, -5))
const zero = company(accounts('A', '2020-21', 0, 0), accounts('B', '2021-22', 0, -3))
const fromZero = company(accounts('A', '2020-21', 0, 0), accounts('B', '2021-22', 50, 3))
const gaps = company(accounts('A', '2018-19', 500, 20), accounts('C', '2022-23', 600, 25))
const lastInDoubt = company(accounts('A', '2019-20', 900, 20), accounts('B', '2020-21', 950, 12), accounts('C', '2021-22', 9.8, 1))
const troubled = company(
  { id: 7 }, null, accounts('A', '2016-17', 100, 5), accounts('B', '2017-18', 110, 6), accounts('B', '2017-18', 170, 9), accounts('C', '2018-19', 1.2, 0.1), accounts('D', '2019-20', 130, 6), accounts('E', '2019-20', 135, 7, { note: 'Revised', filed: '2021-05-05' }),
  accounts('F', '2021-22', 'x', 'y'), { id: 'G', form: 'Loan repaid', filed: '2019-01-01', lender: 'X', amount_inr: 100 }, { id: 'H', form: 'Loan registered', filed: '2020-01-01', lender: 'X', amount_inr: 100 },
)
const everything: Record<string, unknown> = { sample, ...companies, large: companies.large(500), longHistory, declining, zero, fromZero, gaps, lastInDoubt, troubled }

describe('the company in two sentences', () => {
  it('sums up the supplied filings', () => {
    expect(brief(reportFor(sample))).toMatchObject({
      lead: 'Revenue grew 11.7× between FY 2017-18 and FY 2024-25, and the last of its two reported losses was in FY 2019-20.',
      care: 'The FY 2023-24 accounts may state the wrong unit, so that year is left out of the growth comparison until it is checked.',
    })
  })
  it.each([
    ['growing', companies.growing, /^Revenue grew 165\.0% .* no loss appears in the five years/, /^No serious inconsistencies .* does not guarantee/],
    ['always at a loss', companies.losing, /^Revenue fell 50\.0% .* a loss in all three years/, /^No serious/],
    ['declining', declining, /^Revenue fell 40\.0% .* the latest usable year shows a loss, the only one in three years/, /^No serious/],
    ['one year', companies.oneYear, /only year with usable accounts and it shows a profit, so no trend can be judged/, /^No serious/],
    ['no accounts', companies.noAccounts, /no accounts, so revenue, profit and growth cannot be shown/, /^No serious/],
    ['zero revenue', zero, /filed as zero for both .* latest usable year shows a loss/, /^No serious/],
    ['missing years', gaps, /^Revenue grew 20\.0% between FY 2018-19 and FY 2022-23/, /No accounts are labelled FY 2019-20, 2020-21 and 2021-22, .* unknown rather than zero/],
    ['a last year in doubt', lastInDoubt, /between FY 2019-20 and FY 2020-21/, /FY 2021-22 accounts may state the wrong unit/],
  ])('%s', (_, input, lead, care) => {
    expect(of(input).lead).toMatch(lead)
    expect(of(input).care).toMatch(care)
  })
  it('has nothing to say about an empty file', () => expect(brief(reportFor(companies.empty))).toBeNull())

  it.each(Object.entries(everything).filter(([, v]) => typeof v === 'object'))('%s: short, cited, and claims no more than the filings do', (_, input) => {
    const r = reportFor(input), b = brief(r)
    if (!b) return
    const said = `${b.lead} ${b.care}`, ids = b.claim.supports.map((s) => s.id)
    expect(said.split(/\s+/).length).toBeLessThanOrEqual(52)
    expect(said).not.toMatch(/undefined|NaN|null|Infinity|healthy|strong|stable|fraud|invest|will |because of|due to|turnaround|recover/i)
    expect(new Set(ids).size).toBe(ids.length)
    for (const s of b.claim.supports) expect(s.role).toMatch(/\.$/)
    // Every year named is one the claim cites, or one with no accounts to cite.
    for (const [fy] of said.matchAll(/\d{4}-\d{2}/g)) {
      const y = r.years.find((x) => x.fy === fy)
      expect(y, fy).toBeTruthy()
      if (y!.filing) expect(ids, fy).toContain(y!.filing.id)
    }
    // A serious point is never left unsaid because its explanation is folded away.
    if (mainCaveat(r)) expect(b.care).not.toMatch(/^No serious/)
  })
})

describe('what changed, in one sentence', () => {
  const said = (...rows: Parameters<typeof company>) => takeaway(reportFor(company(...rows))).text
  const pair = (a: [unknown, unknown], b: [unknown, unknown]) => said(accounts('A', '2022-23', 80, 4), accounts('B', '2023-24', ...a), accounts('C', '2024-25', ...b))
  it('sums up the supplied filings', () => {
    expect(takeaway(reportFor(sample)).text).toBe('Compared with FY 2022-23, revenue rose 76.3% and profit nearly doubled.')
    expect(warning(reportFor(sample))).toEqual({ head: 'FY 2023-24 excluded.', text: 'The accounts may use the wrong unit.' })
  })
  it.each<[string, [unknown, unknown], [unknown, unknown], string]>([
    ['a profit turned into a loss', [120, 8], [150, -12], 'revenue rose 25%, but an ₹8 lakh profit became a ₹12 lakh loss.'],
    ['a loss turned into a profit', [120, -11], [150, 18], 'revenue rose 25% and an ₹11 lakh loss became an ₹18 lakh profit.'],
    ['both falling', [200, 10], [150, 9], 'revenue fell 25% and profit fell 10%.'],
    ['a loss growing', [100, -5], [120, -9], 'revenue rose 20%, but the loss grew from ₹5 lakh to ₹9 lakh.'],
    ['a loss narrowing', [100, -9], [90, -5], 'revenue fell 10%, but the loss narrowed from ₹9 lakh to ₹5 lakh.'],
    ['to zero', [100, 5], [0, 0], 'revenue went from ₹1 crore to zero and a ₹5 lakh profit became neither a profit nor a loss.'],
    ['no change', [100, 5], [100, 5], 'revenue was unchanged and profit was unchanged.'],
    ['no profit filed', [100, 5], [110, undefined], 'revenue rose 10%.'],
    ['no revenue filed before', [undefined, 5], [110, 6], 'revenue rose 37.5% and profit rose 50%.'],
  ])('%s', (name, a, b, text) => expect(pair(a, b)).toBe(`Compared with FY ${name === 'no revenue filed before' ? '2022-23' : '2023-24'}, ${text}`))
  // The later of the two headline figures' years is the one described. An older trend is never put beside a newer result.
  it.each<[string, Parameters<typeof company>, string, string[]]>([
    ['a loss after the last revenue', [accounts('A', '2020-21', 120, 5), accounts('B', '2021-22', 150, 15), accounts('C', '2022-23', null, -12)], 'Compared with FY 2021-22, a ₹15 lakh profit became a ₹12 lakh loss. Revenue for FY 2022-23 is unavailable.', ['C', 'B']],
    ['a profit after the last revenue', [accounts('B', '2021-22', 150, 15), accounts('C', '2022-23', null, 20)], 'Compared with FY 2021-22, profit rose from ₹15 lakh to ₹20 lakh. Revenue for FY 2022-23 is unavailable.', ['C', 'B']],
    ['a lower profit after the last revenue', [accounts('B', '2021-22', 150, 15), accounts('C', '2022-23', null, 9)], 'Compared with FY 2021-22, profit fell from ₹15 lakh to ₹9 lakh. Revenue for FY 2022-23 is unavailable.', ['C', 'B']],
    ['breaking even after the last revenue', [accounts('B', '2021-22', 150, 15), accounts('C', '2022-23', null, 0)], 'Compared with FY 2021-22, a ₹15 lakh profit became neither a profit nor a loss. Revenue for FY 2022-23 is unavailable.', ['C', 'B']],
    ['the profit missing instead', [accounts('B', '2021-22', 120, 15), accounts('C', '2022-23', 150, null)], 'Compared with FY 2021-22, revenue rose 25%.', ['C', 'B']],
    ['no earlier profit', [accounts('B', '2021-22', 150, null), accounts('C', '2022-23', null, -12)], 'There is no earlier profit to compare with. Revenue for FY 2022-23 is unavailable.', ['C', 'B']],
    ['no earlier revenue', [accounts('B', '2021-22', null, 5), accounts('C', '2022-23', 150, null)], 'There is no earlier revenue to compare with.', ['C', 'B']],
    ['no revenue in the year before', [accounts('B', '2021-22', null, 5), accounts('C', '2022-23', 150, 6)], 'Compared with FY 2021-22, profit rose 20%. FY 2021-22 gives no revenue to compare.', ['C', 'B']],
    ['no profit in the year before', [accounts('B', '2021-22', 120, null), accounts('C', '2022-23', 150, 6)], 'Compared with FY 2021-22, revenue rose 25%. FY 2021-22 gives no profit to compare.', ['C', 'B']],
  ])('describes the latest year with %s', (_, rows, text, ids) => {
    const { text: is, claim } = takeaway(reportFor(company(...rows)))
    expect(is).toBe(text)
    expect(claim!.supports.map((s) => s.id)).toEqual(ids)
    expect(claim!.text.endsWith(text)).toBe(true)
  })
  it('does not compare a profit with a possible part-year, or use a year whose unit is in doubt', () => {
    const start = { id: 'I', form: 'Incorporation', filed: '2021-12-01' }
    const part = takeaway(reportFor(company(start, accounts('B', '2021-22', 150, 15), accounts('C', '2022-23', null, -12)))).text
    expect(part).toBe('FY 2021-22 may cover only part of a year, so profit has no fair comparison. Revenue for FY 2022-23 is unavailable.')
    expect(said(accounts('A', '2019-20', 900, 20), accounts('B', '2020-21', 950, 12), accounts('C', '2021-22', 9.8, 1))).toBe('Compared with FY 2019-20, revenue rose 5.6%, but profit fell 40%.')
  })
  it('compares nothing it cannot', () => {
    expect(takeaway(reportFor(companies.oneYear)).text).toBe('There is no earlier usable year to compare with.')
    expect(takeaway(reportFor(companies.noAccounts))).toEqual({ text: 'This file has no accounts, so there is no revenue or profit to show.', claim: null })
    expect(warning(reportFor(companies.growing))).toBeNull()
  })
  it.each(Object.entries(everything).filter(([, v]) => typeof v === 'object'))('%s: every year it names is cited, and nothing is judged', (_, input) => {
    const { text, claim } = takeaway(reportFor(input)), r = reportFor(input), w = warning(r)
    expect([text, w?.head, w?.text].join(' ')).not.toMatch(/undefined|NaN|Infinity|healthy|strong|fraud/)
    for (const [fy] of (claim?.text ?? '').matchAll(/\d{4}-\d{2}/g)) { const y = r.years.find((x) => x.fy === fy)!; if (y.filing) expect(claim!.supports.map((s) => s.id)).toContain(y.filing.id) }
    expect(!!w).toBe(!!mainCaveat(r))
  })
})

describe('the headline figures', () => {
  it('name what they are compared with, and never call two years one', () => {
    expect(of(sample).revenue).toMatchObject({ fy: '2024-25', value: 112460000, note: '+76.3% over 2 years, from FY 2022-23' })
    expect(of(sample).profit).toMatchObject({ fy: '2024-25', value: 10230000, note: 'Compared with a profit of ₹54 lakh in FY 2022-23' })
    expect(of(gaps).revenue.note).toBe('+20.0% over 4 years, from FY 2018-19')
  })
  it('are honest about losses, zeros and figures that are not there', () => {
    expect(of(declining).profit).toMatchObject({ value: -500000, note: 'Compared with a profit of ₹10 lakh in FY 2021-22' })
    expect(of(zero).revenue).toMatchObject({ value: 0, note: 'Compared with ₹0 in FY 2020-21' })
    expect(of(fromZero).revenue).toMatchObject({ value: 5000000, note: 'Compared with ₹0 in FY 2020-21' })
    expect(of(companies.noAccounts).revenue).toEqual({ fy: null, value: null, note: 'No accounts in this file', claim: null })
    expect(of(companies.revenueOnly).profit).toMatchObject({ value: null, note: 'No usable profit was filed' })
    expect(of(companies.oneYear).revenue.note).toBe('No earlier year to compare with')
  })
  it('say when a later year had to be set aside', () => {
    expect(latestYear(reportFor(sample)).text).toBe('Latest usable year: FY 2024-25')
    expect(latestYear(reportFor(lastInDoubt)).text).toBe('Latest usable year: FY 2020-21. FY 2021-22 is later, but in doubt')
    expect(latestYear(reportFor(companies.empty)).text).toBe('No accounts in this file')
  })
  it('come straight from the report', () => {
    for (const input of Object.values(everything)) if (typeof input === 'object') {
      const { r, revenue, profit } = of(input)
      for (const [h, key] of [[revenue, 'revenue'], [profit, 'profit']] as const) if (h.fy) {
        const m = r.years.find((y) => y.fy === h.fy)![key]
        expect(m.ok && m.value).toBe(h.value)
        expect(h.claim!.supports.map((s) => s.id)).toContain(m.sources[0])
      }
    }
  })
})

describe('milestones', () => {
  it.each(Object.entries(everything).filter(([, v]) => typeof v === 'object'))('%s: a few filings, in filing order, each its own source', (_, input) => {
    const r = reportFor(input), all = milestones(r)
    expect(all.length).toBeLessThanOrEqual(5)
    expect(all.map((m) => m.filing.filed.iso)).toEqual(all.map((m) => m.filing.filed.iso).sort())
    expect(new Set(all.map((m) => m.filing.id)).size).toBe(all.length)
    for (const m of all) {
      expect(m.filing.status).toBe('active')
      expect(m.claim.supports.map((s) => s.id)).toEqual([m.filing.id])
      for (const a of m.text.match(/₹[\d.,]*\d(?: (?:lakh|crore))?/g) ?? []) expect([m.filing.revenue, m.filing.profit, m.filing.amount].map((x) => x?.inr != null && formatInr(Math.abs(x.inr)))).toContain(a)
    }
  })
})
