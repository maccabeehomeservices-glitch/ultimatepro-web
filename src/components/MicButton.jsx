// David's 80 (2026-12-13): speak and the words are typed into a notes field. Uses the browser's
// own speech recognition (no per-use cost, separate from AI form fill). The caller puts the new
// text at the TOP of what is already there; nothing is ever erased. Same button on Android.
// Voice to job (2026-12-14): `continuous` keeps listening through pauses until the button is
// tapped again (a whole job is spoken in one go; each finished sentence is handed over as it is
// heard); `autoStart` starts listening when shown. The notes mic (80) uses neither and is unchanged.
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Mic, Square } from 'lucide-react'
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
  const btn = useRef(null)
  const [heard, setHeard] = useState('')   // words so far, shown in the small bar (David's 106)
  // David's mic fix (2026-12-15): every mic keeps listening through pauses until tapped. Without
  // `continuous` (notes, message box, voice items) everything said is handed over as ONE piece at
  // the end, so a note added "on top" still reads in order. `continuous` (Speak Job) still hands
  // over each finished sentence as it is heard.
  const gathered = useRef('')
  useEffect(() => () => { wanted.current = false; try { rec.current?.stop() } catch { /* already stopped */ } }, [])
  useEffect(() => { onListening?.(on) }, [on]) // eslint-disable-line
  useEffect(() => { if (autoStart && SR) toggle() }, []) // eslint-disable-line
  if (!SR) return null   // this browser has no speech recognition: no button
  function start() {
    const r = new SR()
    r.lang = navigator.language || 'en-US'
    r.interimResults = true
    r.continuous = true
    r.onresult = (e) => {
      let interim = ''
      for (let i = e.resultIndex; i < e.results.length; i++) if (!e.results[i].isFinal) interim += e.results[i][0]?.transcript || ''
      if (continuous) {
        setHeard(interim.trim())
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const t = e.results[i].isFinal ? String(e.results[i][0]?.transcript || '').trim() : ''
          if (t) onText(t)
        }
      } else {
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const t = e.results[i].isFinal ? String(e.results[i][0]?.transcript || '').trim() : ''
          if (t) gathered.current = gathered.current ? `${gathered.current} ${t}` : t
        }
        setHeard(`${gathered.current} ${interim}`.trim().slice(-160))
      }
    }
    // A browser may end a continuous session on its own after a long pause: keep going until tapped.
    r.onend = () => {
      if (wanted.current) { try { start() } catch { finish() } return }
      finish()
    }
    r.onerror = (e) => { if (e?.error === 'no-speech' && wanted.current) return; wanted.current = false }
    rec.current = r
    r.start()
  }
  function finish() {
    setOn(false); setHeard('')
    const all = gathered.current.trim(); gathered.current = ''
    if (all && !continuous) onText(all)
  }
  function toggle() {
    if (on) { wanted.current = false; try { rec.current?.stop() } catch { finish() } return }
    wanted.current = true
    gathered.current = ''
    setHeard('')
    setOn(true)
    try { start() } catch { wanted.current = false; setOn(false) }
  }
  return (
    <span ref={btn} className="inline-flex">
      <Button type="button" variant="outlined" onClick={toggle} aria-label={on ? 'Stop listening' : label} aria-pressed={on} className="!px-2.5 min-w-[44px]">
        {on ? <Square size={14} fill="currentColor" /> : <Mic size={18} />}
      </Button>
      {on && <ListeningBar anchor={btn} heard={heard} onStop={toggle} />}
    </span>
  )
}

// David's 106: our own small "listening" bar, not a big dialog. Sits just above the mic (below it
// when there is no room), stays inside the screen; tap it to stop. Same bar as Android.
function ListeningBar({ anchor, heard, onStop }) {
  const bar = useRef(null)
  const [pos, setPos] = useState(null)
  useLayoutEffect(() => {
    function place() {
      const a = anchor.current?.getBoundingClientRect(); const b = bar.current?.getBoundingClientRect()
      if (!a || !b) return
      const vw = window.innerWidth, edge = 8, gap = 8
      const left = Math.min(Math.max(edge, a.left + a.width / 2 - b.width / 2), Math.max(edge, vw - b.width - edge))
      const top = a.top - b.height - gap >= 0 ? a.top - b.height - gap : a.bottom + gap
      setPos({ left, top })
    }
    place()
    window.addEventListener('resize', place); window.addEventListener('scroll', place, true)
    return () => { window.removeEventListener('resize', place); window.removeEventListener('scroll', place, true) }
  }, [anchor, heard])
  return createPortal(
    <button type="button" ref={bar} onClick={onStop} data-testid="mic-listening"
      style={pos ? { left: pos.left, top: pos.top } : { left: 0, top: 0, visibility: 'hidden' }}
      className="fixed z-[1000] max-w-[280px] flex items-center gap-2.5 rounded-[20px] border border-brass-border bg-card text-ink shadow-lg px-3.5 py-2 text-left">
      <span className="relative flex h-3 w-3 shrink-0">
        <span className="absolute inline-flex h-full w-full rounded-full bg-red-500 opacity-60 animate-ping" />
        <span className="relative inline-flex h-3 w-3 rounded-full bg-red-600" />
      </span>
      <span className="min-w-0">
        <span className="block text-sm font-medium">Listening, tap to stop</span>
        {heard && <span className="block text-xs text-muted line-clamp-2">{heard}</span>}
      </span>
    </button>,
    document.body)
}
