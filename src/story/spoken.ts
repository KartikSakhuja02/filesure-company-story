/**
 * Turns the words of a narrated line into words a voice reads naturally: figures, Indian amounts, financial years and dates
 * are written out, so no voice has to guess at "₹96.4 lakh" or "2017–18".
 */
const ONES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen']
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety']
const under100 = (n: number): string => (n < 20 ? ONES[n]! : `${TENS[Math.floor(n / 10)]}${n % 10 ? `-${ONES[n % 10]}` : ''}`)

/** A whole number in the Indian system: "eight lakh ninety-one thousand". */
export function inWords(n: number): string {
  for (const [size, name] of [[1e7, 'crore'], [1e5, 'lakh'], [1e3, 'thousand'], [100, 'hundred']] as const) {
    if (n < size) continue
    const rest = n % size
    return `${inWords(Math.floor(n / size))} ${name}${rest ? `${rest < 100 ? ' and' : ''} ${inWords(rest)}` : ''}`
  }
  return under100(n)
}
/** "96.4" is "ninety-six point four". Digits after the point are read one by one. */
const figure = (text: string) => {
  const [whole = '0', part] = text.replace(/,/g, '').split('.')
  // Beyond this a number is read digit by digit, rather than wrongly.
  const said = whole.length > 15 ? [...whole].map((d) => ONES[+d]).join(' ') : inWords(+whole)
  return part ? `${said} point ${[...part].map((d) => ONES[+d]).join(' ')}` : said
}
/** "twenty sixteen", "two thousand and five", "nineteen ninety-nine" */
export function yearInWords(y: number): string {
  const [front, back] = [Math.floor(y / 100), y % 100]
  if (y >= 2000 && y < 2010) return `two thousand${back ? ` and ${ONES[back]}` : ''}`
  return `${under100(front)} ${back === 0 ? 'hundred' : back < 10 ? `oh ${ONES[back]}` : under100(back)}`
}
const MONTHS: Record<string, string> = { Jan: 'January', Feb: 'February', Mar: 'March', Apr: 'April', Jun: 'June', Jul: 'July', Aug: 'August', Sep: 'September', Oct: 'October', Nov: 'November', Dec: 'December' }

/** What the voice is given. Anything it might take for markup, or read out as a symbol, is gone. */
export function spoken(text: string): string {
  return text
    .replace(/-₹/g, 'minus ₹')
    .replace(/₹([\d,]+(?:\.\d+)?)(?: (lakh|crore))?/g, (_, n: string, scale?: string) => `${figure(n)} ${scale ? `${scale} ` : ''}${n === '1' && !scale ? 'rupee' : 'rupees'}`)
    .replace(/\b(\d{4})[–-](\d{2})\b/g, (_, a: string) => { const next = +a + 1; return `${yearInWords(+a)} ${next % 100 === 0 ? yearInWords(next) : next % 100 < 10 ? `oh ${ONES[next % 100]}` : under100(next % 100)}` })
    .replace(/\b(\d{1,2}) ([A-Z][a-z]{2}) (?=\d{4}\b)/g, (_, d: string, m: string) => `${d} ${MONTHS[m] ?? m} `)
    .replace(/\b(1[5-9]|20)\d{2}\b(?![,.]?\d)/g, (y) => yearInWords(+y))
    .replace(/(\d[\d,]*(?:\.\d+)?)%/g, (_, n: string) => `${figure(n)} percent`)
    .replace(/\d[\d,]*(?:\.\d+)?/g, figure)
    .replace(/&/g, ' and ')
    .replace(/[<>{}[\]|\\/"“”*_#=~^`]/g, ' ')
    .replace(/\s+/g, ' ').trim()
}

/** Roughly how long a line takes to say, in seconds. Only the progress bar relies on it. The voice sets the real pace. */
export const secondsToSay = (text: string) => spoken(text).split(/[\s-]+/).length / 2.6 + 0.35
