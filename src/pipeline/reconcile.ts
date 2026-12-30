import type { Filing } from './types'

export const groupBy = <T>(items: T[], key: (item: T) => string): Map<string, T[]> => {
  const out = new Map<string, T[]>()
  for (const item of items) {
    const k = key(item), group = out.get(k)
    if (group) group.push(item)
    else out.set(k, [item])
  }
  return out
}

/** Content of a row with its date normalised, so only real differences remain. */
function signature(f: Filing): string {
  const raw = { ...(f.raw as Record<string, unknown>), filed: f.filed.iso ?? f.filed.raw }
  return JSON.stringify(Object.entries(raw).sort(([a], [b]) => (a < b ? -1 : 1)))
}

/** Gives every row a status. Nothing is removed. */
export function reconcile(input: Filing[]): Filing[] {
  const filings = input.map((f) => ({ ...f }))

  // Same ID: identical content is a duplicate, different content is a conflict.
  for (const rows of groupBy(filings.filter((f) => f.status === 'active'), (f) => f.id).values()) {
    if (rows.length < 2) continue
    if (new Set(rows.map(signature)).size > 1) {
      rows.forEach((f) => (f.status = 'conflict'))
      continue
    }
    const kept = rows.find((f) => f.filed.format === 'iso') ?? rows[0]!
    for (const f of rows) if (f !== kept) Object.assign(f, { status: 'duplicate', replacedByRow: kept.row })
  }

  // Same form and year: only an explicit, latest "Revised" note settles which one counts.
  const yearly = filings.filter((f) => f.status === 'active' && f.fy && (f.kind === 'accounts' || f.kind === 'annual-return'))
  for (const rows of groupBy(yearly, (f) => `${f.kind}|${f.fy}`).values()) {
    if (rows.length < 2) continue
    const dated = rows.every((f) => f.filed.iso)
    const sorted = [...rows].sort((a, b) => (a.filed.iso ?? '').localeCompare(b.filed.iso ?? ''))
    const last = sorted.at(-1)!
    const settled = dated && last.revised && sorted.at(-2)!.filed.iso! < last.filed.iso!
    for (const f of rows) {
      if (!settled) f.status = 'conflict'
      else if (f !== last) Object.assign(f, { status: 'superseded', replacedByRow: last.row })
    }
  }
  return filings
}
