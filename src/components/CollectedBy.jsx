// David's 90 (2026-12-13): who is holding the money. Card charged in the app or the payment link
// is always the company (the server enforces it). For cash, check, Zelle and a card run on the
// tech's own machine, pick Tech or Company; empty = the server's default (a tech recording = tech).
// Same choice on Android.
import { Button } from './ui'

export default function CollectedBy({ value, method, onChange }) {
  if (method === 'payment_link') return null
  return (
    <div>
      <p className="text-[12px] font-medium text-muted mb-1">Who collected the money</p>
      <div className="grid grid-cols-2 gap-2">
        {[['tech', 'Tech'], ['company', 'Company']].map(([v, l]) => (
          <Button key={v} type="button" variant={value === v ? 'primary' : 'outlined'} onClick={() => onChange(value === v ? '' : v)}>
            {value === v ? '✓ ' : ''}{l}
          </Button>
        ))}
      </div>
    </div>
  )
}
