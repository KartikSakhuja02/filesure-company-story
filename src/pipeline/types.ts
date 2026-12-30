export type Kind =
  | 'incorporation' | 'accounts' | 'annual-return' | 'allotment'
  | 'loan-registered' | 'loan-repaid' | 'director-left' | 'director-joined' | 'unknown'

export type Unit = 'rupees' | 'lakhs' | 'crores'

/** Every source row ends in exactly one of these. */
export type Status = 'active' | 'duplicate' | 'superseded' | 'conflict' | 'unreadable'

/**
 * Whether a row's values feed the figures. Separate from Status: a filing can be the
 * accepted one for its year and still hold amounts that cannot be used.
 */
export type CalculationUse =
  | 'used' | 'partly-used' | 'withheld' | 'unusable'
  /** Not the row chosen when filings were reconciled. */
  | 'not-selected'
  /** On the timeline only: an unrecognised form, or no readable name or count. */
  | 'shown-only'

/** A filing date. The source never states when the underlying event happened. */
export interface FilingDate {
  raw: string
  iso: string | null
  format: 'iso' | 'dmy' | 'invalid'
  /** True for DD/MM/YYYY dates that would also be valid as MM/DD/YYYY. */
  ambiguous: boolean
}

/** An amount in whole rupees beside exactly what was filed. */
export interface Money {
  raw: unknown
  /** The number as filed, before unit conversion. */
  filed: number | null
  unit: Unit | null
  inr: number | null
}

export interface Filing {
  /** 1-based position in the source file. */
  row: number
  raw: unknown
  id: string
  form: string
  kind: Kind
  filed: FilingDate
  fyRaw: string | null
  fy: string | null
  revised: boolean
  revenue?: Money
  profit?: Money
  amount?: Money
  lender?: string
  shares?: number | null
  shareholders?: number | null
  directors?: string[]
  name?: string
  status: Status
  /** Row that is used instead of this one, when there is one. */
  replacedByRow?: number
}

export type Severity = 'critical' | 'high' | 'medium' | 'low' | 'info'

export interface Finding {
  key: string
  rule: string
  severity: Severity
  certainty: 'confirmed' | 'suspected'
  title: string
  detail: string
  /** What it changes for someone relying on the figures, where that is not already plain. */
  matters?: string
  notEstablished?: string
  treatment: string
  affects: 'calculations' | 'timeline' | 'both'
  filingIds: string[]
  originals: { id: string; row: number; text: string }[]
}

/** A number with its sources, or the reason there is no number. Never a silent zero. */
export type Metric =
  | { ok: true; value: number; sources: string[]; formula: string }
  | { ok: false; reason: string; sources: string[] }

export interface YearFigures {
  fy: string
  state: 'reported' | 'suspect' | 'gap' | 'conflict' | 'unusable'
  filing: Filing | null
  revenue: Metric
  profit: Metric
  margin: Metric
  /** Reading under another unit. A hypothesis only; never used in a calculation. */
  hypothesis?: { unit: Unit; revenue: number; profit: number | null }
  possiblyPartYear: boolean
}

export interface Change {
  from: string
  to: string
  years: number
  revenuePct: Metric
  revenueCagr: Metric
  profitFrom: Metric
  profitTo: Metric
  basePossiblyPartYear: boolean
}

export interface TimelineEvent {
  filing: Filing
  title: string
  detail: string
  findingKeys: string[]
}

export interface Loan {
  lender: string
  registered: Filing | null
  repayments: Filing[]
  state: 'no-repayment-filing' | 'repayment-filed' | 'part-repayment-filed' | 'out-of-sequence' | 'no-registration-filing' | 'undetermined'
  summary: string
}

export interface StoryPoint {
  heading: string
  text: string
  sources: string[]
  findingKey?: string
}

export interface CompanyReport {
  company: string
  sourceNote: string | null
  filings: Filing[]
  findings: Finding[]
  years: YearFigures[]
  changes: Change[]
  timeline: TimelineEvent[]
  directors: { name: string; sources: string[] }[]
  formerDirectors: { name: string; sources: string[] }[]
  shareholders: { fy: string; count: number; source: string }[]
  allotments: { filing: Filing; perShare: Metric }[]
  loans: Loan[]
  summary: StoryPoint | null
  story: StoryPoint[]
  firstFiled: string | null
  lastFiled: string | null
}

export type AnalysisResult = { ok: true; report: CompanyReport } | { ok: false; error: string }
