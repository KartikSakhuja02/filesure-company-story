import type { CompanyReport, TimelineEvent } from '../pipeline'
import { formatInr, plural } from '../pipeline/format'

const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/**
 * What the documents filed in one calendar year add, in a line. Business events come first, then the accounts. Annual
 * returns are named only when nothing else was filed. Says what was filed, never when the event itself happened.
 */
export function yearSummary(r: CompanyReport, events: TimelineEvent[]): string {
  const of = (...kinds: string[]) => events.map((e) => e.filing).filter((f) => kinds.includes(f.kind) && f.status !== 'unreadable')
  const each = <T,>(all: T[], one: (x: T) => string, many: string) => (all.length > 2 ? [`${all.length} ${many}`] : all.map(one))
  const money = (f: { amount?: { inr: number | null } }) => (f.amount?.inr != null ? ` of ${formatInr(f.amount.inr)}` : '')
  const moves = of('director-left', 'director-joined')
  const accounts = of('accounts')
  const parts = [
    ...of('incorporation').map(() => 'incorporation filed'),
    ...each(of('allotment'), (f) => `share allotment${money(f)}`, 'share allotments'),
    ...each(of('loan-registered'), (f) => `loan${money(f)} registered`, 'loans registered'),
    ...each(of('loan-repaid'), (f) => `loan repayment${money(f)}`, 'loan repayments'),
    ...each(moves, (f) => (f.name ? `${f.name} recorded as ${f.kind === 'director-left' ? 'leaving' : 'joining'}` : 'a director change'), 'director changes'),
    ...each(accounts.filter((f) => !(f.status === 'superseded' && accounts.some((x) => x.row === f.replacedByRow))), (f) => {
      const y = r.years.find((x) => x.filing?.row === f.row), loss = y?.state === 'reported' && y.profit.ok && y.profit.value < 0 ? `, with a loss of ${formatInr(-y.profit.value)}` : ''
      const name = `${f.revised ? 'revised ' : ''}accounts for ${f.fy ? `FY ${f.fy}` : 'an unreadable year'}`
      return `${name}${loss}${y?.state === 'suspect' ? ', with its unit in doubt' : ''}${f.status === 'conflict' ? ', which disagree with another filing' : ''}`
    }, 'sets of accounts'),
  ]
  const other = of('unknown').length
  if (other) parts.push(plural(other, 'unrecognised form'))
  if (!parts.length) parts.push(...each(of('annual-return'), (f) => `annual return for ${f.fy ? `FY ${f.fy}` : 'an unreadable year'}`, 'annual returns'))
  return parts.length ? `${upper(parts.join('; '))}.` : 'Nothing that can be read.'
}
