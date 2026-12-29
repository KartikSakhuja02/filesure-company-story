import { Children, type ReactNode } from 'react'
import type { CompanyReport } from '../pipeline'
import { filedOn, formatDate, formatInr, formatInrExact, plural } from '../pipeline/format'
import { Sources } from './common'

export function People({ report: r }: { report: CompanyReport }) {
  const start = r.filings.find((f) => f.kind === 'incorporation' && f.status === 'active')
  const departed = (ids: string[]) => r.filings.find((f) => f.kind === 'director-left' && f.id === ids.at(-1))?.filed.iso ?? null
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:gap-6">
      <Card title="Directors" note="According to these filings. Later changes may not be included.">
        {r.directors.map((d) => <Row key={d.name} text={d.name} ids={d.sources} />)}
        {r.formerDirectors.map((d) => <Row key={`${d.name}-${d.sources.at(-1)}`} text={d.name} sub={departed(d.sources) ? `Departure filed ${formatDate(departed(d.sources))}` : 'Departure filing date not readable'} ids={d.sources} />)}
      </Card>
      <Card title="Shareholders" note="Counts from annual returns. The filings do not name shareholders or say what they own.">
        {r.shareholders.map((s) => <Row key={s.source} text={plural(s.count, 'shareholder')} sub={`FY ${s.fy}`} ids={[s.source]} />)}
      </Card>
      <Card title="Capital" note="Face value is not given, so ownership and paid-up capital cannot be worked out.">
        {start?.amount?.inr != null && <Row text={formatInr(start.amount.inr)} sub="Capital stated in the incorporation filing" ids={[start.id]} />}
        {r.allotments.map(({ filing: f, perShare }) => (
          <Row key={f.row} text={f.amount?.inr != null ? `${formatInr(f.amount.inr)} raised` : 'Amount not readable'} ids={[f.id]}
            sub={`${f.shares?.toLocaleString('en-IN') ?? 'Unknown number of'} shares${perShare.ok ? `, ${formatInrExact(perShare.value)} each on average` : ''}. ${filedOn(f.filed.iso)}`} />
        ))}
      </Card>
      <Card title="Loans" note="Filing dates only. Transaction dates are not in the records.">
        {r.loans.map((l, i) => {
          const main = l.registered ?? l.repayments[0]!
          return (
            <Row key={i} text={`${main.amount?.inr != null ? formatInr(main.amount.inr) : 'Amount not readable'}, ${l.lender}`} sub={l.summary}
              tone={l.state === 'out-of-sequence' || l.state === 'undetermined' ? 'text-error' : undefined}
              ids={[l.registered, ...l.repayments].flatMap((f) => (f ? [f.id] : []))} />
          )
        })}
      </Card>
    </div>
  )
}

function Card({ title, note, children }: { title: string; note: string; children: ReactNode }) {
  return (
    <article className="card flex flex-col gap-3 p-4 lg:p-5">
      <div>
        <h3 className="text-title-md">{title}</h3>
        <p className="text-body-sm text-on-surface-variant">{note}</p>
      </div>
      {Children.toArray(children).length ? <ul className="divide-y divide-outline-variant">{children}</ul> : <p>Nothing filed.</p>}
    </article>
  )
}

function Row({ text, sub, ids, tone = 'text-on-surface-variant' }: { text: string; sub?: string; ids: string[]; tone?: string }) {
  return (
    <li className="flex items-center justify-between gap-3 py-3">
      <span className="font-medium">{text}{sub && <span className={`block text-body-sm font-normal ${tone}`}>{sub}</span>}</span>
      <span className="shrink-0"><Sources ids={ids} /></span>
    </li>
  )
}
