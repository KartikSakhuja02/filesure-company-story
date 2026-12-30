import { Volume2, VolumeX } from 'lucide-react'

/** Turns the story's voice on or off. Off until someone asks for it. */
export const NarrationSwitch = ({ on, onTurn, compact }: { on: boolean; onTurn: (on: boolean) => void; compact?: boolean }) => (
  <button type="button" role="switch" aria-checked={on} aria-label="Narration" data-narration onClick={() => onTurn(!on)}
    className={compact ? `inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-2 rounded-sm px-2 text-data font-medium hover:bg-wash ${on ? 'text-evidence' : 'text-muted'}` : `button min-h-12 px-3 sm:px-4 ${on ? 'border-evidence text-evidence' : ''}`}>
    {on ? <Volume2 size={compact ? 20 : 18} aria-hidden /> : <VolumeX size={compact ? 20 : 18} aria-hidden />}
    <span className={compact ? 'max-md:hidden' : undefined}>Narration<span className="max-sm:hidden"> {on ? 'on' : 'off'}</span></span>
  </button>
)
