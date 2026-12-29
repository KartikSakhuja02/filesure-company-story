import type { CompanyReport, Filing, Metric, StoryPoint, TimelineEvent } from './types'
import { changeBetween, trusted } from './derive'
import { formatDate, formatInr, formatPct, joinList, plural } from './format'

const inr = (m: Metric) => (m.ok ? formatInr(m.value) : 'not available')
const money = (f: Filing) => (f.amount?.inr != null ? formatInr(f.amount.inr) : 'an unreadable amount')

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
const unique = (ids: string[]) => [...new Set(ids)]

export function describe(f: Filing): Pick<TimelineEvent, 'title' | 'detail'> {
  const fy = f.fy ? `FY ${f.fy}` : 'year not readable'
  switch (f.kind) {
    case 'incorporation':
      return { title: 'Incorporation filed', detail: `Directors named: ${joinList(f.directors ?? []) || 'none'}. Capital stated: ${money(f)}.` }
    case 'accounts': {
      const p = f.profit?.inr
      const profit = p == null ? 'profit not available' : p === 0 ? 'no profit or loss (₹0)' : p < 0 ? `loss of ${formatInr(-p)}` : `profit of ${formatInr(p)}`
      return { title: `${f.revised ? 'Revised accounts' : 'Accounts'} for ${fy}`, detail: `${f.revenue?.inr == null ? 'Revenue not available' : `Revenue of ${formatInr(f.revenue.inr)}`}, ${profit}.` }
    }
    case 'annual-return':
      return { title: `Annual return for ${fy}`, detail: f.shareholders == null ? 'Shareholder count not readable.' : `${plural(f.shareholders, 'shareholder')}.` }
    case 'allotment':
      return { title: 'Share allotment filed', detail: `${f.shares?.toLocaleString('en-IN') ?? 'An unreadable number of'} shares, raising ${money(f)}.` }
    case 'loan-registered':
      return { title: 'Loan registration filed', detail: `${capital(money(f))} from ${f.lender ?? 'an unnamed lender'}.` }
    case 'loan-repaid':
      return { title: 'Loan repayment filed', detail: `${capital(money(f))} to ${f.lender ?? 'an unnamed lender'}.` }
    case 'director-left':
      return { title: 'Director departure filed', detail: f.name ?? 'Name not readable.' }
    case 'director-joined':
      return { title: 'Director appointment filed', detail: f.name ?? 'Name not readable.' }
    default:
      return { title: f.form, detail: 'This form is not recognised, so it is shown as filed.' }
  }
}

const result = (m: Metric) => (!m.ok ? 'no usable profit figure' : m.value === 0 ? 'neither a profit nor a loss (₹0)' : `a ${m.value < 0 ? 'loss' : 'profit'} of ${formatInr(Math.abs(m.value))}`)

export const isSerious = (f: { severity: string }) => f.severity === 'critical' || f.severity === 'high'

/** The short version. Says only what the longer points below it also support. */
export function summarise(r: Omit<CompanyReport, 'story' | 'summary'>): StoryPoint | null {
  const full = trusted(r.years).filter((y) => !y.possiblyPartYear)
  const [first, last] = [full[0], full.at(-1)]
  if (!first || !last || first === last) return null
  const c = changeBetween(first, last)
  if (!c.revenuePct.ok) return null
  const usable = r.years.filter((y) => y.state === 'reported' && y.profit.ok)
  const losses = usable.filter((y) => y.profit.ok && y.profit.value < 0)
  const suspects = r.years.filter((y) => y.state === 'suspect')
  const serious = r.findings.filter(isSerious).length
  return {
    heading: 'Summary',
    text: `Reported revenue in FY ${last.fy} was ${(c.revenuePct.value / 100 + 1).toFixed(1)} times that of FY ${first.fy}, reaching ${inr(last.revenue)}. `
      + `${plural(losses.length, 'loss', 'losses')} appear in the ${usable.length} years with usable accounts. `.replace(/^1 loss appear/, '1 loss appears')
      + (serious ? `${plural(serious, 'serious point')} should be checked before relying on these figures.` : 'No serious inconsistencies were found.'),
    // The loss count rests on every year checked, and on the years set aside as doubtful.
    sources: unique([...usable.flatMap((y) => y.profit.sources), ...c.revenuePct.sources, ...suspects.flatMap((y) => y.revenue.sources)]),
  }
}

/** Sentences are fixed templates over derived facts, so none can state an unsupported cause. */
export function tellStory(r: Omit<CompanyReport, 'story' | 'summary'>): StoryPoint[] {
  const story: StoryPoint[] = []
  const live = r.filings.filter((f) => f.status === 'active')
  const key = (rule: string) => r.findings.find((f) => f.rule === rule)?.key

  const start = live.find((f) => f.kind === 'incorporation')
  if (start) {
    story.push({
      heading: 'The start',
      text: `The incorporation filing is dated ${formatDate(start.filed.iso)}. It names ${joinList(start.directors ?? []) || 'no directors'} as directors and states capital of ${money(start)}.`,
      sources: [start.id],
    })
  }

  const good = trusted(r.years)
  const full = good.filter((y) => !y.possiblyPartYear)
  const [first, last] = [full[0], full.at(-1)]
  if (first && last && first !== last) {
    const c = changeBetween(first, last)
    const pct = c.revenuePct
    const suspects = r.years.filter((y) => y.state === 'suspect')
    story.push({
      heading: 'Revenue',
      text: `Reported revenue went from ${inr(first.revenue)} in FY ${first.fy} to ${inr(last.revenue)} in FY ${last.fy}${pct.ok ? `, ${pct.value >= 200 ? `${(pct.value / 100 + 1).toFixed(1)} times as much` : `a change of ${formatPct(pct.value)}`} over ${plural(c.years, 'year')}` : ''}.`
        + (suspects.length ? ` FY ${joinList(suspects.map((y) => y.fy))} is left out because its unit is in doubt.` : ''),
      sources: unique([...pct.sources, ...suspects.flatMap((y) => y.revenue.sources)]), findingKey: suspects.length ? key('Unit looks wrong') : undefined,
    })
  }

  const profitYears = r.years.filter((y) => y.state === 'reported' && y.profit.ok)
  const losses = profitYears.filter((y) => y.profit.ok && y.profit.value < 0)
  if (profitYears.length) {
    const end = profitYears.at(-1)!
    const lossText = losses.length
      ? `The accounts show a loss in ${joinList(losses.map((y) => `FY ${y.fy} (${y.profit.ok ? formatInr(-y.profit.value) : ''})`))}.`
      : 'No loss appears in the usable accounts.'
    story.push({
      heading: 'Profit and loss',
      text: `${lossText} The latest usable year, FY ${end.fy}, shows ${result(end.profit)}. The filings give no reasons.`,
      // "No loss" is a statement about every usable year, so it cites them all.
      sources: unique((losses.length ? [...losses, end] : profitYears).flatMap((y) => y.profit.sources)),
    })
  }

  if (r.allotments.length || r.loans.length) {
    const allot = r.allotments.map(({ filing: f, perShare }) =>
      `A share allotment filed ${formatDate(f.filed.iso)} raised ${money(f)}${perShare.ok ? `, an average of ${formatInr(perShare.value)} a share` : ''}.`)
    const loans = r.loans.map((l) => l.registered
      ? `A ${money(l.registered)} loan from ${l.lender} was registered in a filing dated ${formatDate(l.registered.filed.iso)}. ${l.summary}`
      : `${l.lender}: ${l.summary}`)
    story.push({
      heading: 'Money raised and borrowed', text: [...allot, ...loans].join(' '),
      sources: [...r.allotments.map((a) => a.filing.id), ...r.loans.flatMap((l) => [l.registered, ...l.repayments]).flatMap((f) => (f ? [f.id] : []))],
      findingKey: key('Filing dates out of sequence'),
    })
  }

  const moves = live.filter((f) => f.kind === 'director-left' || f.kind === 'director-joined')
  const holders = r.shareholders
  if (moves.length || holders.length) {
    const moveText = moves.map((f) => `${f.name ?? 'an unnamed director'} ${f.kind === 'director-left' ? 'leaving' : 'joining'} (filed ${formatDate(f.filed.iso)})`)
    const [h0, h1] = [holders[0], holders.at(-1)]
    story.push({
      heading: 'People',
      text: [
        moves.length ? `Director filings record ${joinList(moveText)}.` : '',
        h0 && h1 && h0 !== h1 ? `Annual returns show ${plural(h0.count, 'shareholder')} in FY ${h0.fy} and ${h1.count} in FY ${h1.fy}.` : '',
      ].filter(Boolean).join(' '),
      sources: [...moves.map((f) => f.id), ...(h0 && h1 && h0 !== h1 ? [h0.source, h1.source] : [])],
    })
  }
  return story
}
