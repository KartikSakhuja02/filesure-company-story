import { Children, type ReactNode } from 'react'
import type { CompanyReport } from '../pipeline'
import { filedOn, formatDate, formatInr, formatInrExact, plural } from '../pipeline/format'
import { Sources } from './common'

export function People({ report: r }: { report: CompanyReport }) {
  const start = r.filings.find((f) => f.kind === 'incorporation' && f.status === 'active')
  const departed = (ids: string[]) => r.filings.find((f) => f.kind === 'director-left' && f.id === ids.at(-1))?.filed.iso ?? null
  return (
    <div className="grid gap-x-16 gap-y-12 lg:grid-cols-2">
      <div className="flex flex-col gap-10">
        <Ledger title="Directors" note="According to these filings. Later changes may not be included.">
          {r.directors.map((d) => <Row key={d.name} text={d.name} ids={d.sources} />)}
          {r.formerDirectors.map((d) => <Row key={`${d.name}-${d.sources.at(-1)}`} text={d.name} sub={departed(d.sources) ? `Departure filed ${formatDate(departed(d.sources))}` : 'Departure filing date not readable'} ids={d.sources} />)}
        </Ledger>
        <Ledger title="Shareholders" note="Counts from annual returns. The filings do not name shareholders or say what they own.">
          {r.shareholders.map((s) => <Row key={s.source} text={plural(s.count, 'shareholder')} sub={`FY ${s.fy}`} ids={[s.source]} />)}
        </Ledger>
      </div>
      <div className="flex flex-col gap-10">
        <Ledger title="Capital" note="Face value is not given, so ownership and paid-up capital cannot be worked out.">
          {start?.amount?.inr != null && <Row text={formatInr(start.amount.inr)} sub="Capital stated in the incorporation filing" ids={[start.id]} />}
          {r.allotments.map(({ filing: f, perShare }) => (
            <Row key={f.row} text={f.amount?.inr != null ? `${formatInr(f.amount.inr)} raised` : 'Amount not readable'} ids={[f.id]}
              sub={`${f.shares?.toLocaleString('en-IN') ?? 'Unknown number of'} shares${perShare.ok ? `, ${formatInrExact(perShare.value)} each on average` : ''}. ${filedOn(f.filed.iso)}`} />
          ))}
        </Ledger>
        <Ledger title="Loans" note="Filing dates only. Transaction dates are not in the records.">
          {r.loans.map((l, i) => {
            const main = l.registered ?? l.repayments[0]!
            return (
              <Row key={i} text={`${main.amount?.inr != null ? formatInr(main.amount.inr) : 'Amount not readable'}, ${l.lender}`} sub={l.summary}
                doubt={l.state === 'out-of-sequence' || l.state === 'undetermined'}
                ids={[l.registered, ...l.repayments].flatMap((f) => (f ? [f.id] : []))} />
            )
          })}
        </Ledger>
      </div>
    </div>
  )
}

function Ledger({ title, note, children }: { title: string; note: string; children: ReactNode }) {
  return (
    <div>
      <h3 className="font-serif text-item">{title}</h3>
      <p className="mt-1 text-note text-pretty text-muted">{note}</p>
      <div className="mt-3 border-y border-line">
        {Children.toArray(children).length ? <ul className="divide-y divide-line">{children}</ul> : <p className="py-3 text-data">Nothing filed.</p>}
      </div>
    </div>
  )
}

function Row({ text, sub, ids, doubt }: { text: string; sub?: string; ids: string[]; doubt?: boolean }) {
  return (
    <li className="flex items-start justify-between gap-4 py-2.5">
      <span className="pt-1 font-medium">{text}{sub && <span className={`block text-data font-normal text-pretty ${doubt ? 'text-doubt' : 'text-muted'}`}>{sub}</span>}</span>
      <span className="shrink-0"><Sources ids={ids} /></span>
    </li>
  )
}
