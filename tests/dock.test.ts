import { describe, expect, it } from 'vitest'
import { cannotShareRoom, dockFor, scrollNeeded, sheetHeight, sideLine } from '../src/ui/dock'

const at = (viewport: number, left: number, right: number) => dockFor({ viewport, rem: 16, left, right })

describe('where the evidence opens', () => {
  it('prefers the right side', () => {
    expect(at(1440, 328, 930)).toEqual({ dock: 'right', width: 440 })
    expect(at(1200, 232, 800)).toEqual({ dock: 'right', width: 344 })
  })
  it('uses the left side for a claim on the right of the page', () => {
    expect(at(1440, 680, 1100).dock).toBe('left')
    expect(at(1200, 632, 1050).dock).toBe('left')
  })
  it('uses the bottom sheet when a claim leaves neither side free, and on narrow screens', () => {
    expect(at(1200, 24, 1100).dock).toBe('sheet')
    for (const w of [1199, 1024, 768, 390]) expect(at(w, 20, 200).dock).toBe('sheet')
  })
  it('never puts a side panel over the claim', () => {
    for (let viewport = 1200; viewport <= 2560; viewport += 40) for (let left = 0; left < viewport - 50; left += 50) for (let right = left + 50; right <= viewport; right += 50) {
      const { dock, width } = at(viewport, left, right)
      if (dock === 'right') expect(right).toBeLessThan(viewport - width)
      if (dock === 'left') expect(left).toBeGreaterThan(width)
    }
  })
})

describe('how tall the sheet is', () => {
  const sheet = (view: number, claim: number, safe = 0) => sheetHeight({ view, room: view - 145, claim, safe })
  it('takes just over half the screen beside a short claim', () => expect(sheet(844, 40)).toBe(472))
  it('gives a long claim the room it needs', () => expect(sheet(640, 250)).toBe(221))
  it('stays readable above the strip a phone keeps for itself', () => {
    expect(sheet(640, 400)).toBe(176)
    expect(sheet(640, 400, 34)).toBe(210)
  })
  it('never reaches the page header', () => {
    for (let view = 200; view <= 1024; view += 8) for (let claim = 20; claim <= 600; claim += 20) for (const safe of [0, 34]) {
      const height = sheet(view, claim, safe)
      expect(height).toBeLessThanOrEqual(view - 145)
      // Whenever the claim and the least sheet both fit, neither covers the other.
      if (claim + 24 + 176 + safe <= view - 145) expect(height + claim + 20).toBeLessThanOrEqual(view - 145)
    }
  })
})

describe('a claim and a sheet that cannot share the room', () => {
  it('is only ever the case when the least sheet would cover the claim', () => {
    for (let room = 200; room <= 900; room += 10) for (let claim = 20; claim <= 600; claim += 10) for (const safe of [0, 21, 34]) {
      const covered = sheetHeight({ view: room + 97, room, claim, safe }) + claim + 24 > room
      expect(cannotShareRoom({ room, claim, safe })).toBe(covered)
    }
  })
})

describe('scrolling to a claim', () => {
  it('leaves a visible claim where it is', () => expect(scrollNeeded({ top: 200, bottom: 260 }, 113, 400)).toBe(0))
  it('moves a covered claim only as far as needed', () => {
    expect(scrollNeeded({ top: 380, bottom: 440 }, 113, 400)).toBe(40)
    expect(scrollNeeded({ top: 90, bottom: 150 }, 113, 400)).toBe(-23)
  })
  it('shows the start of a claim that cannot fit', () => expect(scrollNeeded({ top: 150, bottom: 600 }, 113, 400)).toBe(37))
})

describe('the line to a side panel', () => {
  const claim = { left: 1000, right: 1010, top: 430, bottom: 460 }
  const line = (texts: Parameters<typeof sideLine>[0]['texts']) => sideLine({ claim, y: 463, dock: 'left', edge: 440, end: 420, texts })
  it('curves straight there when nothing is in the way', () => expect(line([])).toMatch(/^M1010 463 H992 C/))
  it('steps aside first when text above and below hems the claim in', () => {
    const texts = [{ left: 985, right: 1040, top: 400, bottom: 427 }, { left: 985, right: 1040, top: 469, bottom: 490 }, { left: 600, right: 800, top: 420, bottom: 560 }]
    const d = line(texts)
    expect(d).toMatch(/^M1010 463 H\d+ V\d+ H440 V420$/)
    const [, x, y] = d.match(/H(\d+) V(\d+)/)!.map(Number) as [number, number, number]
    expect(x).toBeLessThan(985)
    expect(y <= 417 || y >= 563).toBe(true)
  })
  it('is left out when every way is through other text', () => {
    expect(line([{ left: 300, right: 1100, top: 0, bottom: 900 }])).toBe('')
  })
  it('goes round a figure instead of through it', () => {
    expect(line([{ left: 670, right: 800, top: 430, bottom: 465 }])).toBe('M1010 463 H992 V468 H440 V420')
  })
})
