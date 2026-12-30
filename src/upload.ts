import { analyseText, type AnalysisResult } from './pipeline'

/** A filing takes about 200 bytes, so this is far more than the row limit needs. */
export const MAX_BYTES = 1_000_000
/** Every filing is drawn on the page several times. Beyond this, a phone would stall. */
export const MAX_ROWS = 500

const no = (error: string): AnalysisResult => ({ ok: false, error })

/** True when a value holds more than `left` levels. Filings need three. */
const deeperThan = (value: unknown, left: number): boolean =>
  typeof value === 'object' && value !== null && (left === 0 || Object.values(value).some((v) => deeperThan(v, left - 1)))

/**
 * Reads a chosen file and puts it through the same analysis as the sample. The size is checked before anything is read.
 * It always resolves: a file that cannot be used comes back with a reason, never as an exception.
 */
export async function readCompanyFile(file: Pick<File, 'size' | 'arrayBuffer'>): Promise<AnalysisResult> {
  if (file.size === 0) return no('The file is empty.')
  if (file.size > MAX_BYTES) return no(`The file is ${file.size < MAX_BYTES * 1.1 ? 'just over 1' : (file.size / 1e6).toFixed(1)} MB. The limit is ${MAX_BYTES / 1e6} MB.`)
  let bytes: ArrayBuffer, text: string
  try { bytes = await file.arrayBuffer() } catch { return no('The file could not be read. It may have been moved, or be open in another program. Choose it again.') }
  try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes) } catch { return no('The file is not plain text. Save it as JSON with UTF-8 encoding and try again.') }
  try {
    const result = analyseText(text)
    if (!result.ok) return result
    const rows = result.report.filings
    if (rows.length > MAX_ROWS) return no(`The file holds ${rows.length.toLocaleString('en-IN')} filings. The limit is ${MAX_ROWS.toLocaleString('en-IN')}.`)
    if (rows.some((f) => deeperThan(f.raw, 10))) return no('A filing holds values nested far deeper than the sample format allows.')
    return result
  } catch {
    return no('The file could not be analysed. Compare it with the sample file and try again.')
  }
}
