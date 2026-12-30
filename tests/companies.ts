/** Made-up companies in the format of the supplied file, one for each kind of record. None of it comes from the supplied dataset. */
import { accounts, longWords } from './helpers'

const yearFrom = (n: number) => `${n}-${String((n + 1) % 100).padStart(2, '0')}`
const started = (id: string, filed: string, ...directors: string[]) => ({ id, form: 'Incorporation', filed, directors, capital_inr: 500000 })
const annualReturn = (id: string, start: number, shareholders: number) => ({ id, form: 'Annual return', filed: `${start + 1}-11-20`, financial_year: yearFrom(start), shareholders })

/** Revenue and profit rise every year, and nothing is out of place. */
export const growing = {
  company: 'Nilgiri Tea Exports Limited',
  filings: [
    started('NT-01', '2015-05-04', 'Lakshmi Menon', 'Thomas Kurian'),
    ...[120, 156, 204, 251, 318].map((revenue, i) => accounts(`NT-1${i}`, yearFrom(2018 + i), revenue, 9 + i * 5)),
    ...[0, 1, 2, 3, 4].map((i) => annualReturn(`NT-2${i}`, 2018 + i, 4)),
    { id: 'NT-30', form: 'Loan registered', filed: '2020-06-01', lender: 'Coastal Bank', amount_inr: 8000000 },
    { id: 'NT-31', form: 'Loan repaid', filed: '2022-08-15', lender: 'Coastal Bank', amount_inr: 8000000 },
  ],
}
/** Losses in every year, on falling revenue. */
export const losing = { company: 'Deccan Looms Private Limited', filings: [started('DL1', '2012-02-10', 'Ravi Patil'), accounts('DL2', '2020-21', 300, -12), accounts('DL3', '2021-22', 240, -25), accounts('DL4', '2022-23', 150, -41)] }
export const oneYear = { company: 'Kaveri Robotics LLP', filings: [started('KR1', '2022-06-01', 'Asif Khan'), accounts('KR2', '2023-24', 42, 3)] }
/** On record, but with no accounts at all. */
export const noAccounts = {
  company: 'Malwa Heritage Trust Limited',
  filings: [started('MH1', '2019-03-12', 'Ila Sen', 'Dev Roy'), { id: 'MH2', form: 'Director left', filed: '2021-07-09', name: 'Dev Roy' }, { id: 'MH3', form: 'Director joined', filed: '2021-07-09', name: 'Omar Ali' }],
}
/** A missing year, a revision, a repeat, three units and one unit in doubt. */
export const untidy = {
  company: 'Sahyadri Castings Limited',
  filings: [
    accounts('SC1', '2016-17', 5000000, 200000, { unit: 'rupees' }), accounts('SC2', '2017-18', 71, 4), accounts('SC2', '2017-18', 71, 4),
    accounts('SC3', '2019-20', 90, 6), accounts('SC4', '2019-20', 94, 5, { note: 'Revised', filed: '2021-01-15' }),
    accounts('SC5', '2020-21', 1.3, 0.1), accounts('SC6', '2021-22', 1.6, 0.1, { unit: 'crores' }),
  ],
}
export const empty = { company: 'Blank Slate Limited', filings: [] }

/** As many filings as one file may hold: one set of accounts a year for forty years, and events in between. */
export const large = (rows: number) => ({
  company: 'Long Record Industries Limited',
  filings: Array.from({ length: rows }, (_, i) => (i < 40 ? accounts(`LR-A${i}`, yearFrom(1984 + i), 100 + i * 9, 5 + i)
    : { id: `LR-${i}`, form: i % 2 ? 'Director joined' : 'Director left', filed: `${1985 + (i % 39)}-0${1 + (i % 9)}-1${i % 10}`, name: `Person ${Math.floor(i / 2)}` })),
})
export const long = { ...longWords(112, 160), company: 'Shri Venkateswara Integrated Packaging Logistics and Warehousing Solutions (India) Private Limited' }

/** Text that would run as code if any of it reached the page as markup. */
export const hostile = {
  company: '<img src=x onerror="window.hacked=1">Acme & Sons <script>window.hacked=1</script>',
  note: '<svg onload="window.hacked=1">',
  filings: [
    { id: '"><script>window.hacked=1</script>', form: 'Incorporation', filed: '2018-01-01', directors: ['<b onclick="window.hacked=1">Bold</b>'], capital_inr: 1000 },
    accounts("H2'];window.hacked=1;['", '2019-20', 50, 2),
    { id: 'H3', form: '<iframe src="javascript:window.hacked=1"></iframe>', filed: '<i>soon</i>' },
    { id: 'constructor', form: 'constructor', filed: '2020-01-01' }, { id: '__proto__', form: 'Accounts', filed: '2021-01-01', financial_year: '2020-21', unit: 'constructor', revenue: 1, profit: 1 },
  ],
}

/** Accounts that give only one of the two amounts. Omitted fields are really absent, not null. */
const partial = (id: string, fy: string, amounts: object) => ({ id, form: 'Accounts', financial_year: fy, filed: `${Number(fy.slice(0, 4)) + 1}-11-15`, unit: 'lakhs', ...amounts })
export const profitOnly = { company: 'Periwinkle Goods', filings: [partial('P2023', '2023-24', { profit: 15 })] }
export const lossAfterRevenue = { company: 'Saffron Freight Limited', filings: [partial('Q2022', '2022-23', { revenue: 150, profit: 5 }), partial('Q2023', '2023-24', { profit: -7 })] }
export const revenueAfterProfit = { company: 'Indigo Tools Limited', filings: [partial('R2022', '2022-23', { revenue: 150, profit: 5 }), partial('R2023', '2023-24', { revenue: 180 })] }
export const revenueOnly = { company: 'Marigold Mills Limited', filings: [partial('T2023', '2023-24', { revenue: 90 })] }
