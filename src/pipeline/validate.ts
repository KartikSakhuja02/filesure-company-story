import { z } from 'zod'
import type { Filing } from './types'
import { parseFilingDate, parseFy, parseKind, parseMoney, parseNumber, parseUnit } from './normalise'

const Envelope = z.looseObject({
  company: z.string().min(1),
  note: z.string().optional(),
  filings: z.array(z.unknown()),
})

/** The least a row needs to be placed anywhere. Other fields are checked one by one. */
const Row = z.looseObject({
  id: z.string().min(1),
  form: z.string().min(1),
})

export function parseEnvelope(input: unknown) {
  return Envelope.safeParse(input)
}

const text = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() ? v.trim() : undefined)

export function readRow(raw: unknown, row: number): Filing {
  const parsed = Row.safeParse(raw)
  if (!parsed.success) {
    const loose = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>
    return {
      row, raw, id: text(loose.id) ?? `row ${row}`, form: text(loose.form) ?? 'Unreadable row', kind: 'unknown',
      filed: parseFilingDate(loose.filed), fyRaw: null, fy: null, revised: false, status: 'unreadable',
    }
  }
  const r = parsed.data
  const kind = parseKind(r.form)
  const filing: Filing = {
    row, raw, id: r.id, form: r.form, kind,
    filed: parseFilingDate(r.filed),
    fyRaw: r.financial_year == null ? null : String(r.financial_year),
    fy: parseFy(r.financial_year),
    revised: typeof r.note === 'string' && /\brevised\b/i.test(r.note),
    status: 'active',
  }
  switch (kind) {
    case 'accounts': {
      const unit = parseUnit(r.unit)
      filing.revenue = parseMoney(r.revenue, unit)
      filing.profit = parseMoney(r.profit, unit)
      break
    }
    case 'annual-return':
      filing.shareholders = parseNumber(r.shareholders)
      break
    case 'incorporation':
      filing.directors = Array.isArray(r.directors) ? r.directors.filter((d): d is string => typeof d === 'string') : []
      filing.amount = parseMoney(r.capital_inr, 'rupees')
      break
    case 'allotment':
      filing.shares = parseNumber(r.shares)
      filing.amount = parseMoney(r.raised_inr, 'rupees')
      break
    case 'loan-registered':
    case 'loan-repaid':
      filing.lender = text(r.lender)
      filing.amount = parseMoney(r.amount_inr, 'rupees')
      break
    case 'director-left':
    case 'director-joined':
      filing.name = text(r.name)
      break
  }
  return filing
}
