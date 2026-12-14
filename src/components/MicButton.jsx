// David's 80 (2026-12-13): speak and the words are typed into a notes field. Uses the browser's
// own speech recognition (no per-use cost, separate from AI form fill). The caller puts the new
// text at the TOP of what is already there; nothing is ever erased. Same button on Android.
// Voice to job (2026-12-14): `continuous` keeps listening through pauses until the button is
// tapped again (a whole job is spoken in one go; each finished sentence is handed over as it is
// heard); `autoStart` starts listening when shown. The notes mic (80) uses neither and is unchanged.
import { useEffect, useRef, useState } from 'react'
import { Mic, MicOff } from 'lucide-react'
import { Button } from './ui'

const SR = typeof window !== 'undefined' ? (window.SpeechRecognition || window.webkitSpeechRecognition) : null
export const speechSupported = !!SR

export function addOnTop(existing, spoken) {
  const t = String(spoken || '').trim()
  if (!t) return existing || ''
  return existing && String(existing).trim() ? `${t}\n${existing}` : t
}

export default function MicButton({ onText, label = 'Speak', continuous = false, autoStart = false, onListening }) {
  const [on, setOn] = useState(false)
  const rec = useRef(null)
  const wanted = useRef(false)
  useEffect(() => () => { wanted.current = false; try { rec.current?.stop() } catch { /* already stopped */ } }, [])
  useEffect(() => { onListening?.(on) }, [on]) // eslint-disable-line
  useEffect(() => { if (autoStart && SR) toggle() }, []) // eslint-disable-line
  if (!SR) return null   // this browser has no speech recognition: no button
  function start() {
    const r = new SR()
    r.lang = navigator.language || 'en-US'
    r.interimResults = false
    r.continuous = continuous
    r.onresult = (e) => {
      if (continuous) {
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const t = e.results[i].isFinal ? String(e.results[i][0]?.transcript || '').trim() : ''
          if (t) onText(t)
        }
      } else {
        const t = Array.from(e.results).map(x => x[0]?.transcript || '').join(' ')
        if (t.trim()) onText(t.trim())
      }
    }
    // A browser may end a continuous session on its own after a long pause: keep going until tapped.
    r.onend = () => {
      if (continuous && wanted.current) { try { start() } catch { setOn(false) } return }
      setOn(false)
    }
    r.onerror = (e) => { if (e?.error === 'no-speech' && continuous && wanted.current) return; wanted.current = false }
    rec.current = r
    r.start()
  }
  function toggle() {
    if (on) { wanted.current = false; try { rec.current?.stop() } catch { setOn(false) } return }
    wanted.current = true
    setOn(true)
    try { start() } catch { wanted.current = false; setOn(false) }
  }
  return (
    <Button type="button" variant="outlined" onClick={toggle} aria-label={on ? 'Stop listening' : label} aria-pressed={on} className="!px-2.5 min-w-[44px]">
      {on ? <MicOff size={18} /> : <Mic size={18} />}
    </Button>
  )
}
