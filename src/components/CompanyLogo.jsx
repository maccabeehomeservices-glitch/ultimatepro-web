// The company's logo, or its initials in a colored circle. Same colors and initials as Android
// (ui/components/CompanyLogo.kt) and the web alerts (public/firebase-messaging-sw.js).
import { useState } from 'react'

const COLORS = ['#1565C0', '#2E7D32', '#C62828', '#6A1B9A', '#B45309', '#00838F', '#AD1457', '#5D4037']

export function companyInitials(name) {
  const w = String(name || '').trim().split(/\s+/).filter(p => /^[\p{L}\p{N}]/u.test(p))
  if (!w.length) return '?'
  return ((w[0][0] || '') + (w.length > 1 ? w[1][0] : '')).toUpperCase()
}
export function companyColor(name) {
  let h = 0
  for (const ch of String(name || '')) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return COLORS[h % COLORS.length]
}

export default function CompanyLogo({ company, size = 28 }) {
  const [broken, setBroken] = useState(null)
  const box = { width: size, height: size }
  if (company?.logo_url && broken !== company.logo_url) {
    return <img src={company.logo_url} alt="" onError={() => setBroken(company.logo_url)} style={box}
      className="rounded-lg object-contain bg-white flex-shrink-0" data-testid="company-logo" />
  }
  return (
    <span style={{ ...box, background: companyColor(company?.name), fontSize: size * 0.4 }} data-testid="company-initials" aria-hidden="true"
      className="rounded-full text-white font-semibold flex items-center justify-center flex-shrink-0 leading-none">
      {companyInitials(company?.name)}
    </span>
  )
}
