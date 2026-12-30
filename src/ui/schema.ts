/** What each kind of filing may hold, in the words the file uses. The rules themselves are in src/pipeline/validate.ts. */
export const FORMS: [form: string, fields: string][] = [
  ['Incorporation', 'directors, capital_inr'],
  ['Accounts', 'financial_year, unit, revenue, profit'],
  ['Annual return', 'financial_year, shareholders'],
  ['Share allotment', 'shares, raised_inr'],
  ['Loan registered, Loan repaid', 'lender, amount_inr'],
  ['Director joined, Director left', 'name'],
]
