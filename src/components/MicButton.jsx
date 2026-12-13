// David's 80 (2026-12-13): speak and the words are typed into a notes field. Uses the browser's
// own speech recognition (no per-use cost, separate from AI form fill). The caller puts the new
// text at the TOP of what is already there; nothing is ever erased. Same button on Android.
import { useEffect, useRef, useState } from 'react'
import { Mic, MicOff } from 'lucide-react'
import { Button } from './ui'

const SR = typeof window !== 'undefined' ? (window.SpeechRecognition || window.webkitSpeechRecognition) : null

export function addOnTop(existing, spoken) {
  const t = String(spoken || '').trim()
  if (!t) return existing || ''
  return existing && String(existing).trim() ? `${t}\n${existing}` : t
}

export default function MicButton({ onText, label = 'Speak' }) {
  const [on, setOn] = useState(false)
  const rec = useRef(null)
  useEffect(() => () => { try { rec.current?.stop() } catch {} }, [])
  if (!SR) return null   // this browser has no speech recognition: no button
  function toggle() {
    if (on) { try { rec.current?.stop() } catch {} ; return }
    const r = new SR()
    r.lang = navigator.language || 'en-US'
    r.interimResults = false
    r.continuous = false
    r.onresult = (e) => { const t = Array.from(e.results).map(x => x[0]?.transcript || '').join(' '); if (t.trim()) onText(t.trim()) }
    r.onend = () => setOn(false)
    r.onerror = () => setOn(false)
    rec.current = r
    setOn(true)
    try { r.start() } catch { setOn(false) }
  }
  return (
    <Button type="button" variant="outlined" onClick={toggle} aria-label={on ? 'Stop listening' : label} aria-pressed={on} className="!px-2.5 min-w-[44px]">
      {on ? <MicOff size={18} /> : <Mic size={18} />}
    </Button>
  )
}
