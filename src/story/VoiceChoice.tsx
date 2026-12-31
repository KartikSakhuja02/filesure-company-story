import { AudioLines, Volume2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { deviceVoices, localVoice, pickVoice, say, type Speech } from './narration/voice'

const TRIAL = 'This is the voice that will tell the story in these filings.'

/** Which of the device's own voices reads the story, with a way to hear each. Offered only where there is a choice. */
export function VoiceChoice({ quiet, onOpen }: { quiet: boolean; onOpen: () => void }) {
  const [voices, setVoices] = useState(deviceVoices)
  const [uri, setUri] = useState(() => localVoice(voices)?.voiceURI)
  const [failed, setFailed] = useState(false)
  const trial = useRef<Speech | null>(null), box = useRef<HTMLDetailsElement>(null)
  const hush = () => { trial.current?.stop(); trial.current = null }
  // The story and a preview never speak together, and nothing speaks once the player has gone.
  useEffect(() => { if (quiet) { hush(); box.current!.open = false } }, [quiet])
  useEffect(() => hush, [])
  if (voices.length < 2) return null
  const listen = () => { hush(); setFailed(false); trial.current = say([TRIAL], 0, { onLine: () => {}, onDone: () => { trial.current = null }, onFail: () => { trial.current = null; setFailed(true) } }) }
  return (
    <details ref={box} data-voice-choice
      onToggle={(e) => { if (e.currentTarget.open) { onOpen(); setVoices(deviceVoices()) } else hush() }}
      onKeyDown={(e) => { if (e.key === 'Escape' && !box.current!.open) return; e.stopPropagation(); if (e.key === 'Escape') { e.preventDefault(); box.current!.open = false; box.current!.querySelector('summary')!.focus() } }}>
      <summary aria-label="Choose a voice" className="button min-h-11"><AudioLines size={18} aria-hidden /><span className="max-sm:hidden">Voice</span></summary>
      <div>
        <label htmlFor="story-voice" className="font-semibold">Voice on this device</label>
        <select id="story-voice" value={uri} onChange={(e) => { hush(); setFailed(false); pickVoice(e.target.value); setUri(e.target.value) }}>
          {voices.map((v) => <option key={v.voiceURI} value={v.voiceURI}>{v.name}</option>)}
        </select>
        <button type="button" onClick={listen} className="button min-h-11"><Volume2 size={18} aria-hidden />Preview</button>
        <p role="status">{failed ? 'This voice did not start. Try another.' : 'Nothing about the company leaves this device. Press Play to go on.'}</p>
      </div>
    </details>
  )
}
