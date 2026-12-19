// David's 90 (2026-12-13): who is holding the money. Card charged in the app or the payment link
// is always the company (the server enforces it). For cash, check, Zelle and a card run on the
// tech's own machine, pick Tech or Company; empty = the server's default (David 2026-12-19: a team
// member's money is the company's; a roster tech's, or a 1099 who charges on his own, is his).
// Same choice on Android.
import { Button } from './ui'

// David's 102: when the job came from a lead source, "Source" = the source took the money
// (their settlement report nets it). Shown only to people who may see the source.
export default function CollectedBy({ value, method, onChange, showSource = false }) {
  if (method === 'payment_link') return null
  return (
    <div>
      <p className="text-[12px] font-medium text-muted mb-1">Who collected the money</p>
      <div className={`grid ${showSource ? 'grid-cols-3' : 'grid-cols-2'} gap-2`}>
        {[['tech', 'Tech'], ['company', 'Company'], ...(showSource ? [['source', 'Source']] : [])].map(([v, l]) => (
          <Button key={v} type="button" variant={value === v ? 'primary' : 'outlined'} onClick={() => onChange(value === v ? '' : v)}>
            {value === v ? '✓ ' : ''}{l}
          </Button>
        ))}
      </div>
    </div>
  )
}
