import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { formatInr } from '../src/pipeline/format'
import cues from '../src/story/narration/sample-cues.json'
import { RECORDED_FROM, saysTheSame, trackFor, type Cue } from '../src/story/narration/track'
import { findVoice, localVoice, localVoices, pickVoice, say } from '../src/story/narration/voice'
import { buildStory } from '../src/story/scenes'
import { inWords, spoken, yearInWords } from '../src/story/spoken'
import * as companies from './companies'
import { accounts, company, longHistory, reportFor } from './helpers'

const text = readFileSync('Filings/filings.json', 'utf8')
const story = (input: unknown) => { const s = buildStory(reportFor(input)); if (!s.ok) throw new Error(s.reason); return s.scenes }
const all = (input: unknown) => story(input).flatMap((s) => s.says).join(' ')
const recorded = cues as Cue[]

describe('how figures are said', () => {
  it.each([
    ['₹96.4 lakh in 2017–18', 'ninety-six point four lakh rupees in twenty seventeen eighteen'],
    ['₹11.25 crore by March 2025', 'eleven point two five crore rupees by March twenty twenty-five'],
    ['-₹3.1 lakh', 'minus three point one lakh rupees'],
    ['₹77,000', 'seventy-seven thousand rupees'],
    ['₹12,345.67 crore', 'twelve thousand three hundred and forty-five point six seven crore rupees'],
    ['₹0', 'zero rupees'],
    ['filed on 11 Jul 2016', 'filed on eleven July twenty sixteen'],
    ['2001–02, 1999-00 and 2009–10', 'two thousand and one oh two, nineteen ninety-nine two thousand and two thousand and nine ten'],
    ['up 76.3%', 'up seventy-six point three percent'],
    ['<b>Acme & Sons</b> "x"', 'b Acme and Sons b x'],
  ])('%s', (written, said) => expect(spoken(written)).toBe(said))
  it('counts in lakh and crore, and names years as people do', () => {
    expect([891000, 100000, 15, 10500000].map(inWords)).toEqual(['eight lakh ninety-one thousand', 'one lakh', 'fifteen', 'one crore five lakh'])
    expect([1965, 2000, 2008, 2010, 1905].map(yearInWords)).toEqual(['nineteen sixty-five', 'two thousand', 'two thousand and eight', 'twenty ten', 'nineteen oh five'])
  })
})

describe('what the narrator says', () => {
  const every = { ...companies, large: companies.large(500), longHistory, supplied: JSON.parse(text) } as Record<string, unknown>
  it.each(Object.entries(every).filter(([k]) => k !== 'empty'))('%s: only its own amounts, no IDs, and nothing a voice would stumble on', (_, input) => {
    const r = reportFor(input), known = new Set(r.years.flatMap((y) => [y.revenue, y.profit]).concat().flatMap((m) => (m.ok ? [formatInr(Math.abs(m.value))] : [])))
    for (const f of r.filings) if (f.amount?.inr != null) known.add(formatInr(f.amount.inr))
    for (const s of story(input)) {
      expect(s.says.length, s.id).toBeGreaterThan(0)
      for (const line of s.says) {
        expect(line).not.toMatch(/undefined|NaN|null|Infinity|net profit|because of|due to|thanks to|driven by/)
        expect(spoken(line)).toMatch(/^[A-Za-z][^\d₹<>{}[\]|\\]*$/)
        for (const f of r.filings) if (f.id.length > 1 && /\d/.test(f.id)) expect(line).not.toContain(f.id)
        // The opening rounds down, and says so: "over ₹1 crore".
        if (!/over ₹/.test(line)) for (const amount of line.match(/₹[\d.,]*\d(?: (?:lakh|crore))?/g) ?? []) expect(known, line).toContain(amount)
      }
    }
  })
  it.each(Object.entries(every).filter(([k]) => k !== 'empty'))('%s: every line cites the filings that hold what it says', (_, input) => {
    const r = reportFor(input)
    const cited = (claim: { supports: { id: string }[] }) => claim.supports.map((s) => { const f = r.filings.find((x) => x.id === s.id && x.status === 'active') ?? r.filings.find((x) => x.id === s.id); expect(f, s.id).toBeTruthy(); return f! })
    const holds = (words: string, claim: { supports: { id: string }[] }) => {
      const filings = cited(claim), amounts = new Set(filings.flatMap((f) => [f.revenue, f.profit, f.amount]).flatMap((m) => (m?.inr != null ? [formatInr(Math.abs(m.inr))] : [])))
      for (const a of words.replace(/over ₹\S+/g, '').match(/₹[\d.,]*\d(?: (?:lakh|crore))?/g) ?? []) expect(amounts, words).toContain(a)
      // A year is named because its accounts are cited, or because it has none.
      for (const [, a, b] of words.matchAll(/\b(\d{4})[–-](\d{2})\b/g)) if (r.years.find((y) => y.fy === `${a}-${b}`)?.state !== 'gap') expect(filings.map((f) => f.fy), words).toContain(`${a}-${b}`)
      if (/incorporation (papers|document)|company’s incorporation/.test(words)) expect(filings.map((f) => f.kind), words).toContain('incorporation')
      for (const name of new Set(r.filings.flatMap((f) => [...(f.directors ?? []), ...(f.name ? [f.name] : [])]))) if (words.replaceAll(/Person \d+/g, (m) => `${m};`).includes(/^Person \d+$/.test(name) ? `${name};` : name)) expect(filings.some((f) => f.name === name || f.directors?.includes(name)), words).toBe(true)
      return filings
    }
    for (const s of story(input)) {
      expect(s.proof.length, s.id).toBe(s.says.length)
      holds(`${s.caption} ${s.aside ?? ''}`, s.claim)
      s.says.forEach((line, i) => {
        const filings = holds(line, s.proof[i]!)
        // Only a line that reports finding nothing has nothing to show.
        if (!line.startsWith('We found no serious')) expect(filings.length, line).toBeGreaterThan(0)
        if (/^(How|Did|Is|What do the accounts)\b/.test(line)) expect(filings.every((f) => f.kind === 'accounts'), line).toBe(true)
        if (/^How did/.test(line)) expect(filings.length, line).toBeGreaterThanOrEqual(2)
      })
    }
  })
  it('cites the loss and the profit for the sample’s question, not its incorporation', () => {
    const lines = Object.fromEntries(story(JSON.parse(text)).flatMap((s) => s.says.map((l, i) => [l, s.proof[i]!.supports.map((x) => x.id)])))
    expect(lines).toMatchObject({
      'How did Tarangini Packaging go from a loss to over ₹1 crore in profit?': ['S1014', 'S1266'],
      'The company filed its incorporation papers in 2016.': ['S1001'],
      'It dipped once, in the 2019–20 accounts.': ['S1081', 'S1129'],
      'There are no accounts here for 2020–21.': ['S1130', 'S1131', 'S1129'],
      'Just ₹8.91 lakh in 2023–24?': ['S1239', 'S1204', 'S1266'],
      'The company earned ₹1.02 crore in profit.': ['S1266'],
    })
    // The loan point is about two filings, so both are there.
    expect(lines['Four issues need a closer look. Start with the filing marked in gold.']).toEqual(expect.arrayContaining(['S1190', 'S1102', 'S1166', 'S1171']))
  })
  it('shows a missing year that nothing was filed in by the accounts on either side', () => {
    const revenue = story(company(accounts('A', '2018-19', 100, 1), accounts('B', '2022-23', 150, 2))).find((s) => s.id === 'revenue')!
    const at = revenue.says.indexOf('Accounts for 3 of these years are missing.')
    expect(revenue.proof[at]!.supports.map((s) => s.id)).toEqual(['A', 'B'])
  })
  it('asks the question the record can answer, without assuming growth or recovery', () => {
    const ask = (input: unknown) => story(input)[0]!.says[0]
    expect(ask(companies.growing)).toBe('How much has revenue grown at Nilgiri Tea Exports?')
    expect(ask(companies.losing)).toBe('Did Deccan Looms make a profit in any of these years?')
    expect(ask(companies.lossAfterRevenue)).toBe('How did Saffron Freight go from a profit to a loss of ₹7 lakh?')
    expect(ask(companies.noAccounts)).toBe('What do the filings tell us about Malwa Heritage Trust?')
    expect(ask(company(accounts('A', '2020-21', 300, null), accounts('B', '2021-22', 200, null)))).toBe('How far has revenue fallen at Test input?')
    expect(all(companies.losing)).toMatch(/revenue began to fall.*Every year with usable accounts shows a loss/)
    expect(all(companies.losing)).not.toMatch(/climb|grew|reached|earned/)
  })
  it('names missing years and says why a figure was left out', () => {
    expect(all(JSON.parse(text))).toContain('There are no accounts here for 2020–21.')
    expect(all(JSON.parse(text))).toContain('The unit may be wrong. We left this year out of the comparison.')
    expect(all(companies.noAccounts)).toContain('There are no accounts here, so revenue and profit are not known.')
    expect(all(companies.noAccounts)).not.toMatch(/₹|loss|earned/)
    expect(all(companies.revenueOnly)).toContain('The accounts give no usable profit figure.')
    expect(all(companies.revenueOnly)).toContain('In one filing, profit cannot be used.')
  })
  it('does not call an unusually large figure "just" that much', () => {
    const high = story(company(accounts('A', '2020-21', 100, 5), accounts('B', '2021-22', 110, 6), accounts('C', '2022-23', 120, 7, { unit: 'crores' }))).find((s) => s.id === 'doubt')!
    expect(high.says[1]).toBe('₹120 crore in 2022–23?')
  })
  it('says "this company" when the name is not one to read aloud', () => {
    for (const input of [companies.hostile, companies.long]) expect(story(input)[0]!.says[0]).toContain('this company')
  })
})

describe('the recording', () => {
  it('matches the bundled sample, by its bytes and its words', async () => {
    expect(saysTheSame(recorded, story(JSON.parse(text)))).toBe(true)
    expect(await trackFor(text, story(JSON.parse(text)))).toMatchObject({ cues })
    expect(RECORDED_FROM).toMatch(/^[0-9a-f]{64}$/)
  })
  it('is refused for any other bytes, even with the same company and words', async () => {
    expect(await trackFor(`${text} `, story(JSON.parse(text)))).toBeNull()
  })
  it('is refused when an amount, a scene or their order changes', () => {
    const other = JSON.parse(text)
    other.filings.at(-1).revenue = 999
    expect(saysTheSame(recorded, story(other))).toBe(false)
    const scenes = story(JSON.parse(text))
    expect(saysTheSame(recorded, scenes.slice(1))).toBe(false)
    expect(saysTheSame(recorded, [scenes[1]!, scenes[0]!, ...scenes.slice(2)])).toBe(false)
  })
  it('has cues in order, each line inside its scene', () => {
    recorded.forEach((c, i) => {
      if (i) expect(c.start).toBe(recorded[i - 1]!.end)
      c.texts.reduce((last, [at]) => { expect(at).toBeGreaterThan(last); expect(at).toBeLessThan(c.end); return at }, c.start - 0.001)
    })
    expect(recorded.at(-1)!.end).toBeLessThan(60)
  })
})

describe('the voice on the device', () => {
  const voice = (name: string, lang: string, localService: boolean) => ({ name, lang, localService, voiceURI: name, default: false }) as SpeechSynthesisVoice
  const cloud = voice('Cloud', 'en-IN', false), us = voice('US', 'en-US', true), india = voice('India', 'en_IN', true), hindi = voice('Hindi', 'hi-IN', true)
  it('puts natural voices first whatever their accent, and joke or robotic ones last', () => {
    const [natural, plain, compact, joke] = [voice('Ava (Premium)', 'en-US', true), voice('Hazel', 'en-GB', true), voice('eSpeak English India', 'en-IN', true), voice('Zarvox', 'en-US', true)]
    expect(localVoices([joke, compact, india, plain, natural, { ...cloud, name: 'Neerja Online (Natural)' }])).toEqual([natural, plain, india, compact])
    expect(localVoices([joke])).toEqual([joke])
  })
  it('is the one picked, for as long as the device has it', () => {
    pickVoice('US')
    expect(localVoice([india, us])).toBe(us)
    expect(localVoice([india])).toBe(india)
    // A voice that is not local cannot be picked, whatever is asked for.
    pickVoice('Cloud')
    expect(localVoice([cloud, us])).toBe(us)
    pickVoice(null)
  })
  it('is English and local, and never one that does not say it is local', () => {
    expect(localVoice([cloud, us, hindi, india])).toBe(india)
    expect(localVoice([cloud, us])).toBe(us)
    expect(localVoice([cloud, hindi, { ...us, localService: undefined } as unknown as SpeechSynthesisVoice])).toBeNull()
  })

  let voices: SpeechSynthesisVoice[], said: any[], cancelled: number, changed: Set<() => void>
  beforeEach(() => {
    vi.useFakeTimers()
    voices = [us]; said = []; cancelled = 0; changed = new Set()
    vi.stubGlobal('SpeechSynthesisUtterance', class { constructor(public text: string) {} })
    vi.stubGlobal('speechSynthesis', { getVoices: () => voices, speak: (u: any) => said.push(u), cancel: () => { cancelled++ }, addEventListener: (_: string, f: () => void) => changed.add(f), removeEventListener: (_: string, f: () => void) => changed.delete(f) })
  })
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })
  const calls = () => ({ onLine: vi.fn(), onDone: vi.fn(), onFail: vi.fn() })

  it('is waited for when it loads late, and given up when it does not come', async () => {
    voices = []
    const late = findVoice()
    voices = [us]
    changed.forEach((f) => f())
    expect(await late).toBe(us)
    expect(changed.size).toBe(0)
    voices = [cloud]
    const never = findVoice()
    await vi.advanceTimersByTimeAsync(2600)
    expect(await never).toBeNull()
    vi.stubGlobal('speechSynthesis', undefined)
    expect(await findVoice()).toBeNull()
  })
  it('says each line in turn, from where it is asked to, and then is done', () => {
    const c = calls()
    say(['One ₹1 lakh.', 'Two.', 'Three.'], 1, c)
    vi.advanceTimersByTime(60)
    expect(said.map((u) => [u.text, u.voice, u.lang])).toEqual([['Two.', us, 'en-US']])
    said[0].onstart(); said[0].onend(); said[1].onstart()
    expect(c.onLine.mock.calls).toEqual([[1], [2]])
    expect(c.onDone).not.toHaveBeenCalled()
    said[1].onend()
    expect(c.onDone).toHaveBeenCalledOnce()
    vi.advanceTimersByTime(60_000)
    expect(c.onFail).not.toHaveBeenCalled()
  })
  it('ignores everything that comes after it is stopped', () => {
    const c = calls(), s = say(['One.', 'Two.'], 0, c)
    vi.advanceTimersByTime(60)
    said[0].onstart()
    s.stop()
    said[0].onend(); said[0].onerror()
    vi.advanceTimersByTime(60_000)
    expect(said).toHaveLength(1)
    expect([c.onDone, c.onFail].map((f) => f.mock.calls.length)).toEqual([0, 0])
    expect(cancelled).toBeGreaterThan(0)
    const early = calls()
    say(['One.'], 0, { ...early, delay: 400 }).stop()
    vi.advanceTimersByTime(60_000)
    expect(said).toHaveLength(1)
  })
  it('asks once more when the first request is lost, and ignores anything late from it', () => {
    const c = calls()
    say(['One.', 'Two.'], 0, c)
    vi.advanceTimersByTime(5200)
    expect(said.map((u) => u.text)).toEqual(['One.', 'One.'])
    said[0].onstart?.(); said[0].onerror?.()
    expect([c.onLine, c.onFail].map((f) => f.mock.calls.length)).toEqual([0, 0])
    said[1].onstart(); said[1].onend(); said[2].onstart(); said[2].onend()
    expect(c.onLine.mock.calls).toEqual([[0], [1]])
    expect(c.onDone).toHaveBeenCalledOnce()
  })
  it('gives up after the second request, and only then', () => {
    const c = calls()
    say(['One.', 'Two.'], 0, c)
    vi.advanceTimersByTime(9000)
    expect(c.onFail).not.toHaveBeenCalled()
    vi.advanceTimersByTime(60_000)
    expect(c.onFail).toHaveBeenCalledOnce()
    expect(said).toHaveLength(2)
  })
  it.each([
    ['never ends', () => said[0].onstart()], ['reports an error', () => said[0].onerror()],
  ])('fails once when it %s', (_, happens) => {
    const c = calls()
    say(['One.', 'Two.'], 0, c)
    vi.advanceTimersByTime(60)
    happens()
    vi.advanceTimersByTime(60_000)
    expect(c.onFail).toHaveBeenCalledOnce()
    expect(said).toHaveLength(1)
  })
  it('fails, and uses no cloud voice instead, when the local one goes away', () => {
    const c = calls()
    say(['One.', 'Two.'], 0, c)
    vi.advanceTimersByTime(60)
    voices = [cloud]
    said[0].onstart(); said[0].onend()
    expect(said).toHaveLength(1)
    expect(c.onFail).toHaveBeenCalledOnce()
  })
})
