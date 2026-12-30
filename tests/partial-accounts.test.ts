import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import App from '../src/App'
import { analyse } from '../src/pipeline'
import { conversion, profitClaim, rowFor, yearClaim } from '../src/ui/claims'
import { exportReport } from '../src/ui/ExportDialog'
import { lossAfterRevenue, profitOnly, revenueAfterProfit, revenueOnly } from './companies'
import { accounts, company, reportFor, year } from './helpers'

const page = (input: unknown) => renderToStaticMarkup(createElement(App, { result: analyse(input) }))
const plain = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')
/** One figure in the opening: its words, and the filings its evidence buttons open. */
function fact(input: unknown, name: 'revenue' | 'profit') {
  const html = page(input).split(`data-fact="${name}"`)[1]!.split('</div>')[0]!
  return { text: plain(`<${html}`), sources: [...html.matchAll(/aria-label="Open filing ([^" ,]+)/g)].map((m) => m[1]) }
}
/** The "as filed" column of the yearly table, one entry a year. */
const asFiled = (input: unknown) => [...page(input).split('aria-label="Yearly figures"')[1]!.split('</table>')[0]!.matchAll(/<tr[^>]*data-claim-area[^]*?<\/tr>/g)].map((r) => plain([...r[0].matchAll(/<td[^>]*>[^]*?<\/td>/g)][4]![0]).trim())

describe('accounts that give only one of revenue and profit', () => {
  it('shows a profit when no revenue was filed', () => {
    const [revenue, profit] = [fact(profitOnly, 'revenue'), fact(profitOnly, 'profit')]
    expect(profit.text).toMatch(/Profit as filed, FY 2023-24 ₹15 lakh/)
    expect(revenue.text).toMatch(/Revenue, FY 2023-24 Not available/)
    expect([revenue.sources, profit.sources]).toEqual([['P2023'], ['P2023']])
    expect(exportReport(reportFor(profitOnly))).toContain('"profit_inr": 1500000')
  })
  it('shows the latest loss beside the latest revenue, each with its own year and filing', () => {
    const [revenue, profit] = [fact(lossAfterRevenue, 'revenue'), fact(lossAfterRevenue, 'profit')]
    expect(revenue.text).toMatch(/Revenue, FY 2022-23 ₹1.5 crore/)
    expect(profit.text).toMatch(/Loss as filed, FY 2023-24 -₹7 lakh/)
    expect([revenue.sources, profit.sources]).toEqual([['Q2022'], ['Q2023']])
    // -7 of 150 would be a margin made from two years.
    expect(profit.text).not.toContain('%')
    expect(page(lossAfterRevenue)).not.toMatch(/-4\.7%/)
  })
  it('shows the latest profit beside later revenue, and says which revenue its margin is of', () => {
    const [revenue, profit] = [fact(revenueAfterProfit, 'revenue'), fact(revenueAfterProfit, 'profit')]
    expect(revenue.text).toMatch(/Revenue, FY 2023-24 ₹1.8 crore \+20.0%/)
    expect(profit.text).toMatch(/Profit as filed, FY 2022-23 ₹5 lakh 3.3% of FY 2022-23 revenue/)
    expect([revenue.sources, profit.sources]).toEqual([['R2023', 'R2022'], ['R2022']])
    expect(plain(page(revenueAfterProfit))).toContain('no loss in the only year with a usable profit figure')
  })
  it('shows revenue when no profit was filed', () => {
    expect(fact(revenueOnly, 'revenue').text).toMatch(/FY 2023-24 ₹90 lakh/)
    expect(fact(revenueOnly, 'profit')).toEqual({ text: expect.stringMatching(/Profit as filed, FY 2023-24 Not available/), sources: ['T2023'] })
  })
  it('keeps doubtful, disputed and replaced accounts out of both figures', () => {
    const base = [accounts('A1', '2019-20', 200, 10), accounts('A2', '2020-21', 210, 11)]
    const doubtful = company(...base, accounts('A3', '2021-22', 2.2, 0.1))
    const disputed = company(...base, accounts('A3', '2021-22', 220, 12), accounts('A4', '2021-22', 230, 13))
    for (const input of [doubtful, disputed]) for (const name of ['revenue', 'profit'] as const) expect(fact(input, name).text).toContain('FY 2020-21')
    const revised = company(...base, accounts('A3', '2021-22', undefined, 12), accounts('A4', '2021-22', undefined, -3, { note: 'Revised', filed: '2023-01-10' }))
    expect(fact(revised, 'profit')).toEqual({ text: expect.stringMatching(/Loss as filed, FY 2021-22 -₹3 lakh/), sources: ['A4'] })
    expect(fact(revised, 'revenue').text).toContain('FY 2020-21')
  })
})

describe('margin', () => {
  it.each([[undefined, 5], [null, 5], [100, undefined], [100, null], [0, 5], [-10, 5], ['n/a', 5], [1e15, 5]])('is not given for revenue %s and profit %s', (revenue, profit) => {
    expect(year(reportFor(company(accounts('M1', '2020-21', revenue, profit))), '2020-21').margin.ok).toBe(false)
  })
  it('is given for a zero profit on real revenue', () => {
    expect(year(reportFor(company(accounts('M1', '2020-21', 100, 0))), '2020-21').margin).toMatchObject({ ok: true, value: 0 })
  })
})

describe('values that were not supplied', () => {
  it('reads an omitted field and an explicit null alike, and keeps the source as it was', () => {
    const [omitted, nulled] = [profitOnly, { ...profitOnly, filings: [{ ...profitOnly.filings[0], revenue: null }] }]
    for (const input of [omitted, nulled]) {
      const r = reportFor(input)
      expect(asFiled(input)).toEqual(['Not supplied / 15 lakhs'])
      expect(fact(input, 'profit').text).toContain('₹15 lakh')
      expect(r.filings[0]!.raw).toEqual(input.filings[0])
      expect(conversion(r.filings[0]!.revenue!)).toBe('The file gives no value here. It is not treated as zero.')
    }
    expect('revenue' in (reportFor(omitted).filings[0]!.raw as object)).toBe(false)
    expect((reportFor(nulled).filings[0]!.raw as { revenue: unknown }).revenue).toBeNull()
  })
  it('keeps the unit beside the amount that was supplied', () => {
    expect(asFiled(revenueAfterProfit)).toEqual(['150 / 5 lakhs', '180 lakhs / Not supplied'])
    expect(asFiled(company(accounts('Z1', '2020-21', 0, 5)))).toEqual(['0 / 5 lakhs'])
  })
  it('does not claim a filing gives what it lacks', () => {
    const r = reportFor(profitOnly), y = year(r, '2023-24')
    const said = [...profitClaim(y).supports, ...yearClaim(y, []).supports].map((s) => s.role).join(' ')
    expect(said).not.toMatch(/both the profit|revenue and profit used/)
    expect(rowFor(r, 'P2023')).toBeTruthy()
  })
  it.each(Object.entries({ profitOnly, lossAfterRevenue, revenueAfterProfit, revenueOnly, neither: company(accounts('N1', '2020-21', undefined, null)), odd: company(accounts('N1', '2020-21', {}, 5), accounts('N2', '2021-22', '', 5)) }))('never prints a stray value for %s', (_, input) => {
    const html = page(input)
    expect(html).not.toMatch(/undefined|NaN|Infinity|\[object/)
    expect(exportReport(reportFor(input))).not.toMatch(/undefined|NaN|Infinity/)
  })
})
