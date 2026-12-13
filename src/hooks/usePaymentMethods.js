// David's 91 (2026-12-13): ONE payment method list. The owner turns methods on/off and adds
// custom ones in Settings, Payment Methods; every payment screen shows only the enabled ones.
// Same list on Android (GET /company/payment-methods).
import { useEffect, useState } from 'react'
import api from '../lib/api'

const FALLBACK = [
  { key: 'cash', label: 'Cash', enabled: true },
  { key: 'check', label: 'Check', enabled: true },
  { key: 'credit_card', label: 'Card', enabled: true },
  { key: 'other', label: 'Other', enabled: true },
]
let cache = null
let cardCache = null

export function methodLabel(methods, key) {
  return (methods || []).find(m => m.key === key)?.label || (key ? key.replace(/_/g, ' ') : 'Payment')
}

export default function usePaymentMethods() {
  const [methods, setMethods] = useState(cache || FALLBACK)
  // card_ready: this company has its own card (ScanPay) account; card buttons stay hidden without it.
  const [cardReady, setCardReady] = useState(cardCache ?? false)
  useEffect(() => {
    let alive = true
    api.get('/company/payment-methods').then(r => { cache = r.data?.methods || FALLBACK; cardCache = r.data?.card_ready === true; if (alive) { setMethods(cache); setCardReady(cardCache) } }).catch(() => {})
    return () => { alive = false }
  }, [])
  const enabled = methods.filter(m => m.enabled)
  // Select-ready options ({ value, label }); card in the app (payment_link) is charged through ScanPay, not recorded by hand.
  const options = enabled.filter(m => m.key !== 'payment_link').map(m => ({ value: m.key, label: m.label }))
  return { methods, enabled, options, cardReady, refresh: () => { cache = null; cardCache = null } }
}
