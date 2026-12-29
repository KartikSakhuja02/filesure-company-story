import { readFileSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import App from '../src/App'
import { analyse } from '../src/pipeline'
import { accounts, company } from './helpers'

const page = (input: unknown) => renderToStaticMarkup(createElement(App, { result: analyse(input) }))
/** Text of the elements that carry a colour class. */
const coloured = (html: string, name: string) =>
  [...html.matchAll(/<(\w+)[^>]*class="([^"]*)"[^>]*>([^<]*)/g)].filter((m) => m[2]!.split(/\s+/).includes(name)).map((m) => m[3]!.trim()).filter(Boolean)

const real = page(JSON.parse(readFileSync('Filings/filings.json', 'utf8')))

describe('each colour has one meaning', () => {
  it('uses red for losses and nothing else', () => {
    expect([...new Set(coloured(real, 'text-loss'))].sort()).toEqual(['-11.4%', '-16.8%', '-₹22.6 lakh', '-₹3.1 lakh'])
  })
  it('does not colour a fall in revenue as a loss', () => {
    const html = page(company(accounts('A1', '2020-21', 200, 20), accounts('A2', '2021-22', 150, 15)))
    expect(html).toMatch(/-25(\.0)?%/)
    expect(coloured(html, 'text-loss')).toEqual([])
  })
  it('shows a doubtful value in the doubt colour', () => {
    expect(coloured(real, 'text-doubt')).toContain('₹8.91 lakh')
  })
  it('shows a headline loss in red', () => {
    const html = page(company(accounts('A1', '2020-21', 200, 20), accounts('A2', '2021-22', 210, -5)))
    expect(coloured(html, 'text-loss')).toContain('-₹5 lakh')
  })
})

it('gives every story point its evidence', () => {
  const story = real.slice(real.indexOf('id="story"'), real.indexOf('id="figures"'))
  const points = story.split('<h3').slice(1)
  expect(points).toHaveLength(5)
  for (const p of points) expect(p).toMatch(/aria-label="Open filing \w+"/)
})
