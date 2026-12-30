import { analyse, type CompanyReport } from '../src/pipeline'

export function reportFor(input: unknown): CompanyReport {
  const result = analyse(input)
  if (!result.ok) throw new Error(result.error)
  return result.report
}
export const company = (...filings: unknown[]) => ({ company: 'Test input', filings })
export const accounts = (id: string, fy: string, revenue: unknown, profit: unknown, extra: object = {}) =>
  ({ id, form: 'Accounts', filed: `${Number(fy.slice(0, 4)) + 1}-10-30`, financial_year: fy, unit: 'lakhs', revenue, profit, ...extra })
export const rules = (r: CompanyReport) => r.findings.map((f) => f.rule)
export const year = (r: CompanyReport, fy: string) => r.years.find((y) => y.fy === fy)!

const yearFrom = (n: number) => `${n}-${String((n + 1) % 100).padStart(2, '0')}`
/** Forty filings over twenty financial years, with long IDs and the doubtful one early. Made up here. */
export const longHistory = {
  company: 'Shri Venkateswara Integrated Packaging and Logistics Solutions (India) Private Limited',
  filings: Array.from({ length: 20 }, (_, i) => [accounts(`LONG${i}`, yearFrom(2001 + i), i === 3 ? 1.4 : 100 + i * 12, 5 + i), { id: `RETURN-${i}`, form: 'Annual return', filed: `${2002 + i}-11-28`, financial_year: yearFrom(2001 + i), shareholders: 3 }]).flat(),
}

const unbroken = (start: string, length: number) => start.padEnd(length, 'ABCDEFGHIJ')
/** Every kind of filing and finding, with IDs and names of the given lengths and nowhere to break them. Made up here. */
export function longWords(idLength: number, nameLength: number) {
  const id = (n: number) => unbroken(`F${n}X`, idLength), name = (s: string) => unbroken(s, nameLength)
  return company(
    { id: id(1), form: 'Incorporation', filed: '2016-07-11', directors: [name('Asha'), name('Bina')], capital_inr: 100000 },
    accounts(id(2), '2018-19', 96, 4), accounts(id(3), '2019-20', 215, 18), accounts(id(3), '2019-20', 215, 18),
    accounts(id(4), '2021-22', 403, 31), accounts(id(5), '2021-22', 413, 29, { note: 'Revised', filed: '2022-11-30' }),
    accounts(id(6), '2022-23', 8.9, 0.7), accounts(id(7), '2023-24', 1120, 101),
    { id: id(8), form: 'Annual return', filed: '2019-11-28', financial_year: '2018-19', shareholders: 2 },
    { id: id(9), form: 'Loan repaid', filed: '2019-12-02', lender: name('Lender'), amount_inr: 500000 },
    { id: id(10), form: 'Loan registered', filed: '2020-06-23', lender: name('Lender'), amount_inr: 500000 },
    { id: id(11), form: 'Director left', filed: '2020-12-02', name: name('Asha') }, { id: id(12), form: 'Director joined', filed: '2020-12-02', name: name('Chitra') },
    { id: id(13), form: name('Form'), filed: '2021-02-02' },
  )
}
