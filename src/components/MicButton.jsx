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

// 2026-12-19 (David: "make it work on any browser"): Stop always stops. Before, the button waited
// for the browser's "end" event; Edge sometimes never sends it after stop(), so the mic stayed on.
// Now Stop turns the button off at once, waits up to 1.5 s for the last words, then aborts and
// keeps what was heard. Events from an old session are ignored. Finished words are kept by result
// index, so Safari sending the same final twice adds nothing. iPhone Safari (David's partner,
// every iPhone browser runs on it) often never marks words final and ends late or never: the
// words heard so far are kept either way. A browser with no speech recognition
// (Firefox) shows the button and a plain message instead of nothing; a blocked mic says so.
const NO_SPEECH_MSG = 'Voice typing does not work in this browser. Use Chrome, Edge or Safari, or the mic on your keyboard.'
const ERROR_MSG = {
  'not-allowed': 'The microphone is blocked. Allow it for this site in the browser settings.',
  'service-not-allowed': 'Voice typing is turned off in this browser. Use Chrome, Edge or Safari, or the mic on your keyboard.',
  'audio-capture': 'No microphone was found.',
  network: 'Voice typing needs an internet connection.',
  'language-not-supported': 'Voice typing does not support this language here.',
}

export default function MicButton({ onText, label = 'Speak', continuous = false, autoStart = false, onListening }) {
  const [on, setOn] = useState(false)
  const [msg, setMsg] = useState('')
  const rec = useRef(null)
  const btn = useRef(null)
  const [heard, setHeard] = useState('')   // words so far, shown in the small bar (David's 106)
  // One listening session: survives the browser's own restarts after a pause.
  const ses = useRef(null)
  const textRef = useRef(onText); textRef.current = onText
  useEffect(() => () => { const s = ses.current; ses.current = null; if (s) clearTimeout(s.timer); const r = rec.current; rec.current = null; try { r?.abort() } catch { /* gone */ } }, [])
  useEffect(() => { onListening?.(on) }, [on]) // eslint-disable-line
  useEffect(() => { if (autoStart) toggle() }, []) // eslint-disable-line
  useEffect(() => { if (!msg) return; const t = setTimeout(() => setMsg(''), 6000); return () => clearTimeout(t) }, [msg])

  const sessionText = (s, withInterim) => [s.prior, s.finals.filter(Boolean).join(' '), withInterim ? s.interim : ''].map(x => String(x || '').trim()).filter(Boolean).join(' ')

  function start(s, restart) {
    const r = new SR()
    r.lang = navigator.language || 'en-US'
    r.interimResults = true
    r.continuous = true
    s.finals = []; s.sent = []; s.interim = ''
    r.onresult = (e) => {
      if (rec.current !== r || ses.current !== s) return
      let interim = ''
      for (let i = 0; i < e.results.length; i++) {
        const t = String(e.results[i][0]?.transcript || '').trim()
        if (e.results[i].isFinal) {
          s.finals[i] = t
          if (continuous && t && !s.sent[i]) { s.sent[i] = true; textRef.current?.(t) }
        } else interim += ' ' + t                       // every unfinished piece (iPhone keeps several)
      }
      s.interim = interim.trim()
      setHeard(continuous ? s.interim : sessionText(s, true).slice(-160))
    }
    r.onerror = (e) => {
      if (rec.current !== r || ses.current !== s) return
      const code = e?.error
      if (code === 'no-speech' || code === 'aborted') return
      s.wanted = false
      // A restart after a pause that the browser refuses (iOS Safari) just ends quietly.
      if (!(restart && code === 'not-allowed')) setMsg(ERROR_MSG[code] || 'Voice typing stopped. Try again.')
    }
    r.onend = () => {
      if (rec.current !== r || ses.current !== s) return
      // iPhone Safari often never marks words final: keep what was heard when it ends by itself.
      if (continuous && s.interim) textRef.current?.(s.interim)
      s.prior = sessionText(s, true); s.finals = []; s.interim = ''
      if (s.wanted) { try { start(s, true); return } catch { /* fall through */ } }
      done(s, false)
    }
    rec.current = r
    r.start()
  }
  function done(s, withInterim) {
    if (ses.current !== s || s.closed) return
    s.closed = true; clearTimeout(s.timer)
    const r = rec.current; rec.current = null
    if (withInterim) { try { r?.abort() } catch { /* gone */ } }
    ses.current = null
    setOn(false); setHeard('')
    const all = sessionText(s, withInterim)
    if (!continuous) { if (all) textRef.current?.(all) }
    else if (withInterim && s.interim) textRef.current?.(s.interim)
  }
  function stop() {
    const s = ses.current
    if (!s) { setOn(false); setHeard(''); return }
    s.wanted = false
    setOn(false); setHeard('')            // the button is off now, whatever the browser does
    try { rec.current?.stop() } catch { done(s, true); return }
    s.timer = setTimeout(() => done(s, true), 1500)
  }
  function toggle() {
    if (!SR) { setMsg(NO_SPEECH_MSG); return }
    if (on || ses.current?.wanted) { stop(); return }
    if (ses.current) done(ses.current, true)    // a stopping session still waiting for words
    const s = { wanted: true, prior: '', finals: [], sent: [], interim: '', closed: false, timer: null }
    ses.current = s
    setMsg(''); setHeard(''); setOn(true)
    try { start(s, false) } catch { ses.current = null; rec.current = null; setOn(false); setMsg('Voice typing could not start. Try again.') }
  }
  return (
    <span ref={btn} className="inline-flex">
      <Button type="button" variant="outlined" onClick={toggle} aria-label={on ? 'Stop listening' : label} aria-pressed={on} className="!px-2.5 min-w-[44px]">
        {on ? <Square size={14} fill="currentColor" /> : <Mic size={18} />}
      </Button>
      {on && <ListeningBar anchor={btn} heard={heard} onStop={toggle} />}
      {!on && msg && <ListeningBar anchor={btn} message={msg} onStop={() => setMsg('')} />}
    </span>
  )
}

// David's 106: our own small "listening" bar, not a big dialog. Sits just above the mic (below it
// when there is no room), stays inside the screen; tap it to stop. Same bar as Android.
function ListeningBar({ anchor, heard, onStop, message }) {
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
  }, [anchor, heard, message])
  return createPortal(
    <button type="button" ref={bar} onClick={onStop} data-testid={message ? 'mic-message' : 'mic-listening'} role={message ? 'status' : undefined}
      style={pos ? { left: pos.left, top: pos.top } : { left: 0, top: 0, visibility: 'hidden' }}
      className="fixed z-[1000] max-w-[280px] flex items-center gap-2.5 rounded-[20px] border border-brass-border bg-card text-ink shadow-lg px-3.5 py-2 text-left">
      {message ? <span className="block text-sm">{message}</span> : <>
      <span className="relative flex h-3 w-3 shrink-0">
        <span className="absolute inline-flex h-full w-full rounded-full bg-red-500 opacity-60 animate-ping" />
        <span className="relative inline-flex h-3 w-3 rounded-full bg-red-600" />
      </span>
      <span className="min-w-0">
        <span className="block text-sm font-medium">Listening, tap to stop</span>
        {heard && <span className="block text-xs text-muted line-clamp-2">{heard}</span>}
      </span></>}
    </button>,
    document.body)
}
