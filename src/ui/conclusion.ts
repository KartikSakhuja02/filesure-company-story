import type { CompanyReport } from '../pipeline'
import { changeBetween, trusted, withProfit } from '../pipeline/derive'
import { formatInr, formatPct } from '../pipeline/format'
import { ends, summaryClaim, type Claim } from './claims'

const WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten']
const word = (n: number) => WORDS[n] ?? String(n)

/** How revenue moved between the first and latest full years that can be trusted. States no cause. */
export function revenueSentence(r: CompanyReport): string {
  if (r.years.length === 0) return 'These filings include no accounts, so revenue, profit and growth cannot be shown.'
  const span = ends(r)
  if (!span) {
    const usable = trusted(r.years)
    return usable.length ? 'These filings do not give usable revenue for two full years, so growth cannot be worked out.' : 'These filings give no usable revenue figure.'
  }
  const [first, last] = span
  if (!first.revenue.ok || !last.revenue.ok) return 'These filings give no usable revenue figure.'
  const [a, b] = [first.revenue.value, last.revenue.value]
  const between = `between FY ${first.fy} and FY ${last.fy}`
  if (a === 0 && b === 0) return `Revenue was filed as zero for both FY ${first.fy} and FY ${last.fy}.`
  const change = changeBetween(first, last).revenuePct
  // A base of zero, or a negative figure, has no meaningful rate.
  if (!change.ok || b < 0) return `Revenue was ${a === 0 ? 'zero' : formatInr(a)} in FY ${first.fy} and ${formatInr(b)} in FY ${last.fy}. A growth rate cannot be given.`
  if (b === 0) return `Revenue fell from ${formatInr(a)} in FY ${first.fy} to zero in FY ${last.fy}.`
  if (a === b) return `Revenue was the same in FY ${first.fy} and FY ${last.fy}.`
  if (change.value >= 200) return `Revenue grew ${(change.value / 100 + 1).toFixed(1)}× ${between}.`
  const size = formatPct(Math.abs(change.value), false)
  return size === '0.0%' ? `Revenue was almost unchanged ${between}.` : `Revenue ${change.value > 0 ? 'grew' : 'fell'} ${size} ${between}.`
}

/** How many usable years show a loss. Null when no year has a usable profit figure, which is not the same as no loss. */
export function lossSentence(r: CompanyReport): string | null {
  const usable = withProfit(r.years)
  // Accounts can give revenue and no profit. With one profit figure, "the only year" must not seem to deny the years that gave revenue.
  const basis = r.years.some((y) => y.state === 'reported' && !y.profit.ok) ? 'a usable profit figure' : 'usable accounts'
  const losses = usable.filter((y) => y.profit.ok && y.profit.value < 0).length
  if (usable.length === 0) return null
  if (usable.length === 1) return `The company reported ${losses ? 'a loss' : 'no loss'} in the only year with ${basis}.`
  if (losses === usable.length) return `The company reported a loss in ${losses === 2 ? 'both' : `all ${word(losses)}`} years with usable accounts.`
  if (losses === 0) return `The company reported no loss in the ${word(usable.length)} years with usable accounts.`
  return `The company reported ${losses === 1 ? 'a loss' : 'losses'} in ${word(losses)} of the ${word(usable.length)} years with usable accounts.`
}

/** One thing to take from the charts that the opening has not said: where the last loss was, or the best year. Rests on usable profits alone. */
export function profitTakeaway(r: CompanyReport): { text: string; claim: Claim } | null {
  const usable = withProfit(r.years).flatMap((y) => (y.profit.ok ? [{ fy: y.fy, value: y.profit.value, sources: y.profit.sources }] : []))
  const last = usable.at(-1)
  if (!last || usable.length < 2) return null
  const say = (text: string) => ({ text, claim: { label: 'Profit and loss', text, supports: usable.map((y) => ({ id: y.sources[0]!, role: `Shows ${y.value === 0 ? 'neither a profit nor a loss' : `a ${y.value < 0 ? 'loss' : 'profit'} of ${formatInr(Math.abs(y.value))}`} in FY ${y.fy}.` })) } })
  const lastLoss = usable.findLast((y) => y.value < 0)
  const worst = usable.reduce((a, b) => (b.value < a.value ? b : a)), best = usable.reduce((a, b) => (b.value > a.value ? b : a))
  if (!lastLoss) return say(best.value === 0 ? 'No usable year shows a profit or a loss.' : `The highest reported profit is ${formatInr(best.value)}, in FY ${best.fy}.`)
  if (lastLoss !== last) return say(`The last reported loss was ${formatInr(-lastLoss.value)}, in FY ${lastLoss.fy}. No usable year since shows one.`)
  if (usable.every((y) => y.value < 0)) return say(`The largest loss is ${formatInr(-worst.value)}, in FY ${worst.fy}.`)
  return say(`The latest usable year, FY ${last.fy}, shows a loss of ${formatInr(-last.value)}.`)
}

export interface Conclusion { lead: string; rest: string | null; claim: Claim }

/** The short conclusion in the opening. "What the filings say" has the detail. Its evidence is the summary's, with each filing's own part. */
export function openingConclusion(r: CompanyReport): Conclusion | null {
  if (r.filings.length === 0) return null
  const [lead, rest] = [revenueSentence(r), lossSentence(r)]
  const text = [lead, rest].filter(Boolean).join(' ')
  const summary = summaryClaim(r)
  if (summary) return { lead, rest, claim: { ...summary, label: 'Conclusion', text } }
  // With no growth rate there is no summary, so the years that were looked at are cited as they stand.
  const looked = r.years.filter((y) => y.filing && (y.state === 'reported' || y.state === 'suspect'))
  return { lead, rest, claim: { label: 'Conclusion', text, supports: looked.map((y) => ({
    id: y.filing!.id,
    role: y.state === 'suspect' ? `Not counted. It shows why FY ${y.fy} is set aside: its unit is in doubt.`
      : `For FY ${y.fy}, revenue is ${y.revenue.ok ? formatInr(y.revenue.value) : 'not usable'} and profit is ${y.profit.ok ? formatInr(y.profit.value) : 'not usable'}.`,
  })) } }
}
