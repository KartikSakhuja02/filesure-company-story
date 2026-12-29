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
