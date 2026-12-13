// David's 81a/c (2026-12-13): edit a field in place; it saves when you leave the field (not while
// typing), shows the top toast, and goes back to the old value if the save fails. Unsaved text is
// also saved when leaving the screen; the browser warns before closing a tab with unsaved text.
// Notes fields get the mic (80): spoken text goes on top. Same behaviour on Android.
import { useEffect, useRef, useState } from 'react'
import MicButton, { addOnTop } from './MicButton'
import { useSaveToast } from './SaveToast'

const pending = new Set()   // fields with unsaved text on this page
if (typeof window !== 'undefined' && !window.__autosaveHooked) {
  window.__autosaveHooked = true
  window.addEventListener('beforeunload', (e) => { if (pending.size) { e.preventDefault(); e.returnValue = '' } })
}

export default function AutoSaveField({ label, toastLabel, value, onSave, multiline = false, mic = false, type = 'text', placeholder = '', disabled = false, display }) {
  const name = toastLabel || label || 'Field';
  const toast = useSaveToast()
  const [v, setV] = useState(value ?? '')
  const saved = useRef(value ?? '')
  const latest = useRef(v)
  latest.current = v
  useEffect(() => { setV(value ?? ''); saved.current = value ?? '' }, [value])
  const key = useRef(Symbol(label))

  async function commit(next = latest.current) {
    if (String(next) === String(saved.current)) { pending.delete(key.current); return }
    try {
      await onSave(next)
      saved.current = next
      pending.delete(key.current)
      toast(true, name, display ? display(next) : next)
    } catch {
      setV(saved.current)
      pending.delete(key.current)
      toast(false, name)
    }
  }
  // leaving the screen saves what was typed
  useEffect(() => () => { if (String(latest.current) !== String(saved.current)) commit(latest.current) }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const common = {
    value: v, disabled, placeholder,
    onChange: (e) => { setV(e.target.value); pending.add(key.current) },
    onBlur: () => commit(),
    className: 'w-full rounded-[11px] border border-hairline px-3 py-2 text-[16px] bg-card text-ink focus:outline-none focus:ring-2 focus:ring-blue disabled:opacity-60',
  }
  return (
    <div>
      {label && <label className="block text-[12px] font-medium text-muted mb-1">{label}</label>}
      <div className="flex gap-2 items-start">
        {multiline ? <textarea rows={4} {...common} /> : <input type={type} {...common} />}
        {mic && !disabled && <MicButton onText={(t) => { const next = addOnTop(latest.current, t); setV(next); commit(next) }} />}
      </div>
    </div>
  )
}
