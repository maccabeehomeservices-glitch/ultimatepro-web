// David's 81b (2026-12-13): after each save a small toast at the TOP: green check + field name +
// new value ("Address saved: 2 Test St", long text cut with ...). Fades by itself. On failure a red
// toast (the field goes back to its old value). Same on Android.
import { createContext, useCallback, useContext, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check, X } from 'lucide-react'

const Ctx = createContext(null)
const cut = (v, n = 40) => { const s = String(v ?? '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '...' : s }

export function SaveToastProvider({ children }) {
  const [items, setItems] = useState([])
  const push = useCallback((ok, field, value) => {
    const id = Date.now() + Math.random()
    const text = ok ? `${field} saved${value !== undefined && value !== null && String(value).trim() !== '' ? `: ${cut(value)}` : ''}` : `${field} not saved`
    setItems(xs => [...xs.slice(-2), { id, ok, text }])
    setTimeout(() => setItems(xs => xs.filter(x => x.id !== id)), 2600)
  }, [])
  return (
    <Ctx.Provider value={push}>
      {children}
      {createPortal(
        <div className="fixed top-3 left-1/2 -translate-x-1/2 z-[100] flex flex-col items-center gap-2 pointer-events-none">
          {items.map(t => (
            <div key={t.id} role="status" className={`flex items-center gap-2 px-3 py-2 rounded-xl shadow text-sm bg-card border ${t.ok ? 'border-green-600 text-ink' : 'border-red-600 text-red-700'} transition-opacity`}>
              {t.ok ? <Check size={16} className="text-green-700" /> : <X size={16} className="text-red-600" />}<span>{t.text}</span>
            </div>
          ))}
        </div>, document.body)}
    </Ctx.Provider>
  )
}

export function useSaveToast() {
  const push = useContext(Ctx)
  return push || (() => {})
}
