// Roster technician private job link (David's permissions build, 2026-12-13).
// Opened from the job text: /j/<token>. No login; the token signs in for exactly this one job
// (backend utils/job-link-gate.js enforces it on every call). Everything here goes through the
// SAME routes as the logged-in apps and writes to the same job records, so the office sees it live.
// Never shown: job source, other jobs, customer list, reports, team, settings.
import { useEffect, useMemo, useRef, useState } from 'react'
import QueuedPhotoTile from '../components/QueuedPhotoTile'   // David 2026-12-22
import { addPhoto, registerSender, subscribe as subscribePhotos } from '../lib/photoQueue'
import { useParams } from 'react-router-dom'
import axios from 'axios'
import { format } from 'date-fns'
import { Card, Button, Input, Modal, LoadingSpinner, Badge, Toggle } from '../components/ui'

const FALLBACK_METHODS = [['cash', 'Cash'], ['check', 'Check'], ['credit_card', 'Card'], ['other', 'Other']]
const money = (v) => '$' + Number(v || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const when = (d) => { try { return format(new Date(d), 'EEE MMM d, h:mm a') } catch { return '' } }

export default function JobLink() {
  const { token } = useParams()
  const http = useMemo(() => axios.create({
    baseURL: (import.meta.env.VITE_API_URL || 'http://localhost:3000') + '/api',
    headers: { 'X-Job-Link': token },
  }), [token])

  const [info, setInfo] = useState(null)
  // David 2026-12-19: off = he charges through the company (roster profile); no Add tax for him.
  const canTax = info?.can?.change_tax !== false
  const [dead, setDead] = useState(null)
  const [job, setJob] = useState(null)
  const [customer, setCustomer] = useState(null)
  const [parts, setParts] = useState([])
  const [photos, setPhotos] = useState({ before_photo: [], after_photo: [] })
  const [estimates, setEstimates] = useState([])
  const [invoices, setInvoices] = useState([])
  const [events, setEvents] = useState(null)
  const [notes, setNotes] = useState('')
  const [toast, setToast] = useState(null)
  const [busy, setBusy] = useState(false)
  const [builder, setBuilder] = useState(null)      // { kind: 'estimate'|'invoice', items: [] }
  const [payFor, setPayFor] = useState(null)        // invoice
  const [payForm, setPayForm] = useState({ method: 'cash', amount: '' })
  const [partForm, setPartForm] = useState({ name: '', cost: '', provider: 'tech' })
  const [partChoices, setPartChoices] = useState(['tech', 'company'])   // David's 102 items 21/22
  const [pricebook, setPricebook] = useState([])
  const [pbSearch, setPbSearch] = useState('')
  // Item 101 (David 2026-12-14): one Close job flow. What he sold (price book or his own items),
  // Add tax (company area rule), then what he charged and who got the money. Same routes as the office.
  const [close, setClose] = useState(null)          // { step: 'items'|'pay', inv, items, taxOn, area, rate }
  const [closePay, setClosePay] = useState({ paid: true, who: 'tech', techMethod: 'cash', method: 'cash', amount: '' })
  // Send receipt: the office's flow (on-file contacts, add another, review request toggle).
  const [receipt, setReceipt] = useState(null)      // { inv, emails:[{value,checked}], phones:[...], newEmail, newPhone, review }
  // David's 91: the company's enabled methods (falls back to the basics)
  const [PAY_METHODS, setPayMethods] = useState(FALLBACK_METHODS)
  useEffect(() => { http.get('/company/payment-methods').then(r => { const m = (r.data?.methods || []).filter(x => x.enabled && x.key !== 'payment_link').map(x => [x.key, x.label]); if (m.length) setPayMethods(m) }).catch(() => {}) }, [http])

  useEffect(() => {
    if (!job?.id) return
    http.get(`/jobs/${job.id}/parts/options`).then(r => {
      const list = r.data?.providers?.length ? r.data.providers : ['tech', 'company']
      // Tech first on the link ("I paid"), when allowed.
      const ordered = [...list].sort((a, b) => (a === 'tech' ? -1 : b === 'tech' ? 1 : 0))
      setPartChoices(ordered); setPartForm(f => ({ ...f, provider: ordered.includes(f.provider) ? f.provider : ordered[0] }))
    }).catch(() => {})
  }, [http, job?.id])
  const say = (msg, ok = true) => { setToast({ msg, ok }); setTimeout(() => setToast(null), 3000) }
  const err = (e, fallback) => say(e?.response?.data?.error || fallback, false)

  async function loadAll(jobId) {
    const id = jobId || info?.job_id
    const j = (await http.get(`/jobs/${id}`)).data
    setJob(j); setNotes(j.notes || '')
    const [p, b, a, est, inv] = await Promise.all([
      http.get(`/jobs/${id}/parts`).catch(() => ({ data: [] })),
      http.get('/uploads', { params: { entity_type: 'job', entity_id: id, purpose: 'before_photo' } }).catch(() => null),
      http.get('/uploads', { params: { entity_type: 'job', entity_id: id, purpose: 'after_photo' } }).catch(() => null),
      http.get('/estimates', { params: { job_id: id } }).catch(() => ({ data: [] })),
      http.get('/invoices', { params: { job_id: id } }).catch(() => ({ data: [] })),
    ])
    // Customer details come with the job (cust_*): read only, and nothing about other jobs.
    setCustomer({ first_name: j.cust_first, last_name: j.cust_last, phone: j.cust_phone, phone2: j.cust_phone2, email: j.cust_email })
    setParts(p.data?.parts || p.data || [])
    const list = (r) => r.data?.uploads || r.data?.files || r.data || []
    if (b && a) setPhotos({ before_photo: list(b), after_photo: list(a) })   // David 2026-12-22: a failed reload keeps the photos shown
    setEstimates(est.data?.estimates || est.data || [])
    setInvoices(inv.data?.invoices || inv.data || [])
  }

  useEffect(() => {
    (async () => {
      try {
        const i = (await http.get('/job-link/info')).data
        setInfo(i)
        await loadAll(i.job_id)
        if (i.can?.job_history) http.get(`/jobs/${i.job_id}/events`).then(r => setEvents(r.data || [])).catch(() => setEvents([]))
      } catch (e) {
        setDead(e?.response?.data?.error || 'This job link is no longer active')
      }
    })()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token])

  async function act(fn, okMsg, failMsg) {
    setBusy(true)
    try { await fn(); say(okMsg); await loadAll() } catch (e) { err(e, failMsg) } finally { setBusy(false) }
  }

  async function saveNotes() {
    if ((job?.notes || '') === notes) return
    try { await http.put(`/jobs/${job.id}`, { notes }); say(`Notes saved`); setJob(j => ({ ...j, notes })) }
    catch (e) { setNotes(job?.notes || ''); err(e, 'Notes not saved') }
  }

  // David 2026-12-22: the photo is kept in this browser and uploads in the background (lib/photoQueue.js).
  const scope = `link:${token}`
  useEffect(() => registerSender(scope, ({ jobId, purpose, clientId, form }) =>
    http.post('/uploads', form, { timeout: 120000, params: { entity_type: 'job', entity_id: jobId, purpose, client_id: clientId } })), [http, scope])
  const [queued, setQueued] = useState([])
  const queuedCount = useRef(0)
  useEffect(() => subscribePhotos(all => setQueued(all.filter(p => p.scope === scope))), [scope])
  useEffect(() => {
    if (queued.length < queuedCount.current && job?.id) loadAll().catch(() => {})
    queuedCount.current = queued.length
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queued.length])
  async function uploadPhoto(purpose, file) {
    if (!file || !job?.id) return
    try { await addPhoto({ scope, jobId: job.id, purpose, file }) } catch { say('Could not keep the photo in this browser', false) }
  }

  async function openBuilder(kind) {
    setBuilder({ kind, items: [] })
    if (!pricebook.length) {
      try { const r = await http.get('/pricebook/items'); setPricebook(r.data?.items || r.data || []) } catch { }
    }
  }
  function addItem(pb) {
    setBuilder(b => ({ ...b, items: [...b.items, { name: pb.name, description: pb.description || '', quantity: 1, unit_price: Number(pb.unit_price || 0), item_type: pb.item_type || 'labor', pricebook_item_id: pb.id }] }))
  }
  async function saveBuilder() {
    const items = builder.items.filter(i => i.name.trim()).map(i => ({ ...i, quantity: Number(i.quantity) || 1, unit_price: Number(i.unit_price) || 0, total: (Number(i.quantity) || 1) * (Number(i.unit_price) || 0) }))
    if (!items.length) { say('Add at least one item', false); return }
    await act(() => http.post(builder.kind === 'estimate' ? '/estimates' : '/invoices', { customer_id: job.customer_id, job_id: job.id, line_items: items }),
      builder.kind === 'estimate' ? 'Estimate created' : 'Invoice created', 'Could not save')
    setBuilder(null)
  }

  const openInvoice = () => (invoices || []).find(i => !['paid', 'void'].includes(i.status) && !(Number(i.amount_paid) > 0))
  const toRow = (it) => ({ name: it.name || '', description: it.description || '', quantity: Number(it.quantity) || 1,
    unit_price: Number(it.unit_price) || 0, item_type: it.item_type === 'material' || it.item_type === 'part' ? 'material' : 'labor',
    ...(it.pricebook_item_id ? { pricebook_item_id: it.pricebook_item_id } : {}) })

  async function openClose() {
    let inv = openInvoice()
    if (inv) { try { inv = (await http.get(`/invoices/${inv.id}`)).data } catch { } }
    const paidInvs = (invoices || []).filter(i => Number(i.amount_paid) > 0)
    let area = null
    try { area = (await http.get('/company/tax-area', { params: { city: job.city || '', state: job.state || '' } })).data?.area || null } catch { }
    if (!pricebook.length) { try { const r = await http.get('/pricebook/items'); setPricebook(r.data?.items || r.data || []) } catch { } }
    setClosePay({ paid: true, who: 'tech', techMethod: 'cash', method: PAY_METHODS[0]?.[0] || 'cash', amount: inv ? String(inv.balance_due || '') : '' })
    // Nothing left to report (every invoice already paid): straight to closing.
    if (!inv && paidInvs.length) { setClose({ step: 'pay', inv: null, items: [], taxOn: false, area, rate: '' }); return }
    setClose({ step: 'items', inv: inv || null, items: (inv?.line_items || []).map(toRow), taxOn: !!inv?.tax_enabled, area,
      rate: inv?.tax_enabled && !area ? String(inv.tax_rate ?? '') : '' })
  }

  async function closeNext() {
    const items = close.items.filter(i => i.name.trim()).map(toRow)
    if (!items.length) { say('Add what you sold first', false); return }
    if (canTax && close.taxOn && !close.area && !(Number(close.rate) >= 0 && close.rate !== '')) { say('Type the tax rate', false); return }
    setBusy(true)
    try {
      let inv = close.inv
      inv = inv ? (await http.put(`/invoices/${inv.id}`, { line_items: items })).data
                : (await http.post('/invoices', { customer_id: job.customer_id, job_id: job.id, line_items: items })).data
      // David 2026-12-19: a tech who charges through the company never sets tax; the company's applies.
      if (canTax) inv = (await http.put(`/invoices/${inv.id}/tax`, close.taxOn
        ? { tax_enabled: true, tax_rate: close.area ? Number(close.area.rate) : Number(close.rate), tax_area_name: close.area?.name || null, tax_labor: close.area ? close.area.labor_taxable === true : false }
        : { tax_enabled: false })).data
      else inv = (await http.get(`/invoices/${inv.id}`)).data
      setClose(c => ({ ...c, step: 'pay', inv }))
      setClosePay(p => ({ ...p, amount: String(inv.balance_due ?? inv.total ?? '') }))
      await loadAll()
    } catch (e) { err(e, 'Could not save the items') } finally { setBusy(false) }
  }

  async function closeFinish() {
    const amt = Number(closePay.amount)
    if (close.inv && closePay.paid && !(amt > 0)) { say('Type the amount charged', false); return }
    setBusy(true)
    try {
      const paidNow = close.inv && closePay.paid && amt > 0
      if (paidNow) {
        // David item 101: "paid to me" = his own system; cash or card is his business, no company fee.
        await http.post(`/invoices/${close.inv.id}/payment`, closePay.who === 'tech'
          // David 2026-12-14: cash or card is for information; both are tech-collected (no company fee).
          ? { method: closePay.techMethod === 'credit_card' ? 'credit_card' : 'cash', amount: amt, collected_by: 'tech', notes: 'Collected by the technician on his own system' }
          : { method: closePay.method, amount: amt, collected_by: 'company' })
      }
      if (job.status !== 'completed') await http.post(`/jobs/${job.id}/complete`, { notes: notes || undefined })
      const inv = close.inv
      setClose(null); say(job.status === 'completed' ? 'Closing saved' : 'Job closed'); await loadAll()
      if (paidNow) openReceipt(inv)
    } catch (e) { err(e, 'Could not close the job'); await loadAll().catch(() => {}) } finally { setBusy(false) }
  }

  function openReceipt(inv) {
    const cust = customer || {}
    const emails = [cust.email].filter(Boolean).map(v => ({ value: v, checked: true }))
    const phones = [cust.phone, cust.phone2].filter(Boolean).map(v => ({ value: v, checked: true }))
    setReceipt({ inv, emails, phones, newEmail: '', newPhone: '', review: false })
  }
  async function sendReceipt() {
    const emails = receipt.emails.filter(e => e.checked).map(e => e.value)
    const phones = receipt.phones.filter(p => p.checked).map(p => p.value)
    if (!emails.length && !phones.length) { say('Pick at least one recipient', false); return }
    setBusy(true)
    try {
      await http.post(`/invoices/${receipt.inv.id}/send-receipt`, { emails, phones, send_email: emails.length > 0, send_sms: phones.length > 0, send_review_request: receipt.review })
      setReceipt(null); say('Receipt sent')
    } catch (e) { err(e, 'Receipt not sent') } finally { setBusy(false) }
  }

  if (dead) return (
    <Shell><Card><h1 className="text-lg font-semibold text-ink mb-2">Job link not active</h1><p className="text-sm text-muted">{dead}. Ask the office to send the job again.</p></Card></Shell>
  )
  if (!job) return <Shell><LoadingSpinner /></Shell>

  const done = job.status === 'completed'
  const cust = customer || {}
  const custName = [cust.first_name || job.cust_first, cust.last_name || job.cust_last].filter(Boolean).join(' ')
  const addr = [job.address, job.city, job.state, job.zip].filter(Boolean).join(', ')
  const shownPb = pricebook.filter(p => !pbSearch || String(p.name || '').toLowerCase().includes(pbSearch.toLowerCase())).slice(0, 30)

  return (
    <Shell company={info?.company}>
      {toast && <div className={`fixed top-4 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-xl shadow text-white text-sm ${toast.ok ? 'bg-green-600' : 'bg-red-600'}`}>{toast.msg}</div>}

      <Card>
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-xs text-muted">{job.job_number} · for {info?.tech_name}</p>
            <h1 className="text-lg font-semibold text-ink">{job.title || 'Job'}</h1>
            <p className="text-sm text-muted">{job.scheduled_start ? when(job.scheduled_start) : 'Not yet scheduled'}</p>
          </div>
          <Badge status={job.status} label={job.status?.replace(/_/g, ' ')} />
        </div>
        {!done && (
          <div className="grid grid-cols-3 gap-2 mt-3">
            <Button variant="outlined" disabled={busy} onClick={() => act(() => http.post(`/jobs/${job.id}/dispatch`, { tech_lat: 0, tech_lng: 0 }), 'On the way sent', 'Could not send')}>On the way</Button>
            <Button variant="outlined" disabled={busy} onClick={() => act(() => http.post(`/jobs/${job.id}/arrived`), 'Arrived', 'Could not update')}>Arrived</Button>
            <Button disabled={busy} onClick={openClose}>Close job</Button>
          </div>
        )}
        {done && !(invoices || []).some(i => Number(i.amount_paid) > 0) && (
          <Button className="w-full mt-3" disabled={busy} onClick={openClose}>Report what you charged</Button>
        )}
      </Card>

      <Card>
        <p className="text-xs font-semibold text-muted uppercase mb-2">Customer</p>
        <p className="text-sm font-medium text-ink">{custName || 'Customer'}</p>
        {addr && <a className="text-sm text-blue underline block min-h-[32px]" href={`https://maps.google.com/?q=${encodeURIComponent(addr)}`} target="_blank" rel="noreferrer">{addr}</a>}
        {[cust.phone, cust.phone2].filter(Boolean).map(p => <a key={p} className="text-sm text-blue block min-h-[32px]" href={`tel:${p}`}>{p}</a>)}
        {cust.email && <a className="text-sm text-blue block min-h-[32px]" href={`mailto:${cust.email}`}>{cust.email}</a>}
      </Card>

      <Card>
        <p className="text-xs font-semibold text-muted uppercase mb-2">Notes</p>
        <textarea className="w-full border border-hairline rounded-xl px-3 py-2 text-base bg-card text-ink min-h-[96px]"
          value={notes} onChange={e => setNotes(e.target.value)} onBlur={saveNotes} placeholder="Add notes" />
      </Card>

      <Card>
        <p className="text-xs font-semibold text-muted uppercase mb-2">Photos</p>
        {[['before_photo', 'Before'], ['after_photo', 'After']].map(([k, label]) => (
          <div key={k} className="mb-3">
            <div className="flex items-center justify-between mb-1">
              <span className="text-sm text-ink">{label}</span>
              <label className="inline-flex items-center justify-center px-3 min-h-[44px] rounded-xl border border-hairline text-sm text-ink cursor-pointer">
                Add photo<input type="file" accept="image/*" capture="environment" className="hidden" onChange={e => { uploadPhoto(k, e.target.files?.[0]); e.target.value = '' }} />
              </label>
            </div>
            <div className="flex flex-wrap gap-2">
              {(photos[k] || []).map(ph => <img key={ph.id || ph.url} src={ph.url || ph.secure_url} alt={label} className="w-20 h-20 object-cover rounded-lg border border-hairline" />)}
              {queued.filter(p => p.purpose === k && p.jobId === String(job?.id)).map(p => <div key={p.id} className="w-20"><QueuedPhotoTile item={p} /></div>)}
            </div>
          </div>
        ))}
      </Card>

      <Card>
        <p className="text-xs font-semibold text-muted uppercase mb-1">Parts</p>
        <p className="text-xs text-muted mb-2">Your own fees (for example card fees): add a part named "Fees" and tap I paid.</p>
        {(parts || []).map(p => (
          <div key={p.id} className="flex items-center justify-between text-sm py-1">
            <span className="text-ink">{p.name}{p.provider ? ` · paid by ${p.provider === 'tech' ? 'me' : 'company'}` : ''}</span>
            <span className="flex items-center gap-2">{money(p.cost)}
              <Button variant="outlined" disabled={busy} onClick={() => act(() => http.delete(`/jobs/${job.id}/parts/${p.id}`), 'Part removed', 'Could not remove')}>Remove</Button></span>
          </div>
        ))}
        <div className="grid grid-cols-2 gap-2 mt-2">
          <Input label="Part" value={partForm.name} onChange={e => setPartForm(f => ({ ...f, name: e.target.value }))} />
          <Input label="Cost $" type="number" value={partForm.cost} onChange={e => setPartForm(f => ({ ...f, cost: e.target.value }))} />
        </div>
        <div className="grid grid-cols-2 gap-2 mt-2">
          {[['tech', 'I paid'], ['company', 'Company paid']].filter(([v]) => partChoices.includes(v)).map(([v, l]) => (
            <Button key={v} variant={partForm.provider === v ? 'primary' : 'outlined'} onClick={() => setPartForm(f => ({ ...f, provider: v }))}>{partForm.provider === v ? '✓ ' : ''}{l}</Button>
          ))}
        </div>
        <Button className="w-full mt-2" disabled={busy || !partForm.name.trim()} onClick={async () => {
          await act(() => http.post(`/jobs/${job.id}/parts`, { name: partForm.name, cost: Number(partForm.cost) || 0, provider: partForm.provider }), 'Part added', 'Could not add the part')
          setPartForm({ name: '', cost: '', provider: partChoices[0] || 'tech' })
        }}>Add part</Button>
      </Card>

      <Card>
        <div className="flex items-center justify-between mb-2">
          <p className="text-xs font-semibold text-muted uppercase">Estimates</p>
          <Button variant="outlined" onClick={() => openBuilder('estimate')}>New estimate</Button>
        </div>
        {(estimates || []).map(e => (
          <div key={e.id} className="flex items-center justify-between gap-2 py-2 border-b border-hairline last:border-0">
            <div><p className="text-sm text-ink">{e.estimate_number} · {money(e.total)}</p><p className="text-xs text-muted">{e.status}</p></div>
            <div className="flex gap-2">
              <Button variant="outlined" disabled={busy} onClick={() => act(() => http.post(`/estimates/${e.id}/send`, { send_sms: true, send_email: true }), 'Estimate sent', 'Could not send')}>Send</Button>
              {e.status !== 'converted' && <Button variant="outlined" disabled={busy} onClick={() => act(() => http.post(`/estimates/${e.id}/convert-to-invoice`), 'Invoice made', 'Could not convert')}>To invoice</Button>}
            </div>
          </div>
        ))}
      </Card>

      <Card>
        <div className="flex items-center justify-between mb-2">
          <p className="text-xs font-semibold text-muted uppercase">Invoices</p>
          <Button variant="outlined" onClick={() => openBuilder('invoice')}>New invoice</Button>
        </div>
        {(invoices || []).map(i => (
          <div key={i.id} className="py-2 border-b border-hairline last:border-0">
            <div className="flex items-center justify-between"><p className="text-sm text-ink">{i.invoice_number} · {money(i.total)}</p><p className="text-xs text-muted">{i.status} · due {money(i.balance_due)}</p></div>
            <div className="flex flex-wrap gap-2 mt-2">
              <Button variant="outlined" disabled={busy} onClick={() => act(() => http.post(`/invoices/${i.id}/send`, { send_sms: true, send_email: true }), 'Invoice sent', 'Could not send')}>Send</Button>
              {Number(i.balance_due) > 0 && <Button disabled={busy} onClick={() => { setPayFor(i); setPayForm({ method: 'cash', amount: String(i.balance_due || '') }) }}>Collect payment</Button>}
              {Number(i.amount_paid) > 0 && <Button variant="outlined" disabled={busy} onClick={() => openReceipt(i)}>Send receipt</Button>}
            </div>
          </div>
        ))}
      </Card>

      {info?.can?.job_history && (
        <Card>
          <p className="text-xs font-semibold text-muted uppercase mb-2">Job history</p>
          {events === null ? <LoadingSpinner /> : events.length === 0 ? <p className="text-sm text-muted">Nothing yet</p> :
            events.map(e => <p key={e.id} className="text-xs text-muted py-1">{when(e.created_at)} · {e.kind.replace(/_/g, ' ')} {e.actor ? `· ${e.actor}` : ''}</p>)}
        </Card>
      )}

      <Modal isOpen={!!builder} onClose={() => setBuilder(null)} title={builder?.kind === 'estimate' ? 'New estimate' : 'New invoice'}>
        {builder && (
          <div className="space-y-3">
            {builder.items.map((it, idx) => (
              <div key={idx} className="border border-hairline rounded-xl p-2 space-y-2">
                <p className="text-sm text-ink">{it.name}</p>
                <div className="grid grid-cols-2 gap-2">
                  <Input label="Qty" type="number" value={String(it.quantity)} onChange={e => setBuilder(b => ({ ...b, items: b.items.map((x, i) => i === idx ? { ...x, quantity: e.target.value } : x) }))} />
                  <Input label="Price $" type="number" value={String(it.unit_price)} onChange={e => setBuilder(b => ({ ...b, items: b.items.map((x, i) => i === idx ? { ...x, unit_price: e.target.value } : x) }))} />
                </div>
                <Button variant="outlined" onClick={() => setBuilder(b => ({ ...b, items: b.items.filter((_, i) => i !== idx) }))}>Remove</Button>
              </div>
            ))}
            <OwnItem onAdd={it => setBuilder(b => ({ ...b, items: [...b.items, it] }))} />
            <Input label="Search the price book" value={pbSearch} onChange={e => setPbSearch(e.target.value)} />
            <div className="max-h-64 overflow-y-auto divide-y divide-hairline border border-hairline rounded-xl">
              {shownPb.map(p => (
                <button key={p.id} type="button" onClick={() => addItem(p)} className="w-full flex justify-between px-3 min-h-[44px] items-center text-sm text-ink text-left">
                  <span className="truncate">{p.name}</span><span>{money(p.unit_price)}</span>
                </button>
              ))}
              {!shownPb.length && <p className="text-sm text-muted p-3">No items</p>}
            </div>
            <p className="text-sm text-ink text-right">Total {money(builder.items.reduce((s, i) => s + (Number(i.quantity) || 1) * (Number(i.unit_price) || 0), 0))}</p>
            <div className="flex gap-2">
              <Button variant="outlined" className="flex-1" onClick={() => setBuilder(null)}>Cancel</Button>
              <Button className="flex-1" disabled={busy} onClick={saveBuilder}>Save</Button>
            </div>
          </div>
        )}
      </Modal>

      <Modal isOpen={!!close} onClose={() => setClose(null)} title={close?.step === 'pay' ? 'Close job · payment' : 'Close job · what you sold'}>
        {close?.step === 'items' && (
          <div className="space-y-3">
            {close.items.length === 0 && <p className="text-sm text-muted">No items yet. Pick from the price book or add your own.</p>}
            {close.items.map((it, idx) => (
              <div key={idx} className="border border-hairline rounded-xl p-2 space-y-2">
                <div className="flex justify-between gap-2"><p className="text-sm text-ink">{it.name}</p><p className="text-xs text-muted">{it.item_type === 'material' ? 'Part' : 'Labor'}</p></div>
                <div className="grid grid-cols-2 gap-2">
                  <Input label="Qty" type="number" value={String(it.quantity)} onChange={e => setClose(c => ({ ...c, items: c.items.map((x, i) => i === idx ? { ...x, quantity: e.target.value } : x) }))} />
                  <Input label="Price $" type="number" value={String(it.unit_price)} onChange={e => setClose(c => ({ ...c, items: c.items.map((x, i) => i === idx ? { ...x, unit_price: e.target.value } : x) }))} />
                </div>
                <Button variant="outlined" onClick={() => setClose(c => ({ ...c, items: c.items.filter((_, i) => i !== idx) }))}>Remove</Button>
              </div>
            ))}
            <OwnItem onAdd={it => setClose(c => ({ ...c, items: [...c.items, it] }))} />
            <Input label="Search the price book" value={pbSearch} onChange={e => setPbSearch(e.target.value)} />
            <div className="max-h-48 overflow-y-auto divide-y divide-hairline border border-hairline rounded-xl">
              {shownPb.map(p => (
                <button key={p.id} type="button" onClick={() => setClose(c => ({ ...c, items: [...c.items, toRow({ ...p, pricebook_item_id: p.id })] }))} className="w-full flex justify-between px-3 min-h-[44px] items-center text-sm text-ink text-left">
                  <span className="truncate">{p.name}</span><span>{money(p.unit_price)}</span>
                </button>
              ))}
              {!shownPb.length && <p className="text-sm text-muted p-3">No items</p>}
            </div>
            {canTax && <div className="border border-hairline rounded-xl p-3 space-y-2">
              <Toggle checked={close.taxOn} onChange={e => setClose(c => ({ ...c, taxOn: e.target.checked }))} label="Add tax" />
              {close.taxOn && (close.area
                ? <p className="text-sm text-muted">Tax, {close.area.name} {Number(close.area.rate)}%: parts{close.area.labor_taxable ? ' and labor' : ' only'}</p>
                : <Input label="Tax rate % (job city is outside the tax areas)" type="number" value={close.rate} onChange={e => setClose(c => ({ ...c, rate: e.target.value }))} />)}
            </div>}
            <p className="text-sm text-ink text-right">Before tax {money(close.items.reduce((s, i) => s + (Number(i.quantity) || 1) * (Number(i.unit_price) || 0), 0))}</p>
            <div className="flex gap-2">
              <Button variant="outlined" className="flex-1" onClick={() => setClose(null)}>Cancel</Button>
              <Button className="flex-1" disabled={busy} onClick={closeNext}>Next</Button>
            </div>
          </div>
        )}
        {close?.step === 'pay' && (
          <div className="space-y-3">
            {close.inv ? (
              <div className="border border-hairline rounded-xl p-3 text-sm text-ink space-y-1">
                <div className="flex justify-between"><span>{close.inv.invoice_number}</span><span /></div>
                <div className="flex justify-between"><span className="text-muted">Subtotal</span><span>{money(close.inv.subtotal)}</span></div>
                <div className="flex justify-between"><span className="text-muted">Tax{close.inv.tax_enabled ? ` ${Number(close.inv.tax_rate)}%` : ''}</span><span>{money(close.inv.tax_total)}</span></div>
                <div className="flex justify-between font-semibold"><span>Total</span><span>{money(close.inv.total)}</span></div>
              </div>
            ) : <p className="text-sm text-muted">Everything on this job is already paid.</p>}
            {close.inv && (
              <>
                <p className="text-sm font-medium text-ink">Did the customer pay?</p>
                <div className="grid grid-cols-2 gap-2">
                  {[[true, 'Paid'], [false, 'Not paid yet']].map(([v, l]) => <Button key={l} variant={closePay.paid === v ? 'primary' : 'outlined'} onClick={() => setClosePay(p => ({ ...p, paid: v }))}>{closePay.paid === v ? '✓ ' : ''}{l}</Button>)}
                </div>
                {closePay.paid && (
                  <>
                    <p className="text-sm font-medium text-ink">Who got the money?</p>
                    <div className="grid grid-cols-2 gap-2">
                      {[['tech', 'Me (my own system)'], ['company', 'The company']].map(([v, l]) => <Button key={v} variant={closePay.who === v ? 'primary' : 'outlined'} onClick={() => setClosePay(p => ({ ...p, who: v }))}>{closePay.who === v ? '✓ ' : ''}{l}</Button>)}
                    </div>
                    {closePay.who === 'company' ? (
                      <div className="grid grid-cols-3 gap-2">
                        {PAY_METHODS.map(([v, l]) => <Button key={v} variant={closePay.method === v ? 'primary' : 'outlined'} onClick={() => setClosePay(p => ({ ...p, method: v }))}>{closePay.method === v ? '✓ ' : ''}{l}</Button>)}
                      </div>
                    ) : (
                      <>
                        <div className="grid grid-cols-2 gap-2">
                          {[['cash', 'Cash'], ['credit_card', 'Card']].map(([v, l]) => <Button key={v} variant={closePay.techMethod === v ? 'primary' : 'outlined'} onClick={() => setClosePay(p => ({ ...p, techMethod: v }))}>{closePay.techMethod === v ? '✓ ' : ''}{l}</Button>)}
                        </div>
                        <p className="text-xs text-muted">Money you collected stays with you either way (no company card fee). Charged a card on your own system? Add your card fee in Parts as a part you paid, named "Fees".</p>
                      </>
                    )}
                    <Input label="Amount charged $" type="number" value={closePay.amount} onChange={e => setClosePay(p => ({ ...p, amount: e.target.value }))} />
                  </>
                )}
              </>
            )}
            {(parts || []).length > 0 && <p className="text-xs text-muted">Parts on this job: {money((parts || []).reduce((s, p) => s + Number(p.cost || 0), 0))} (Parts section).</p>}
            <div className="flex gap-2">
              {close.inv && <Button variant="outlined" className="flex-1" disabled={busy} onClick={() => setClose(c => ({ ...c, step: 'items', items: (c.inv?.line_items || []).map(toRow) }))}>Back</Button>}
              <Button className="flex-1" disabled={busy} onClick={closeFinish}>{job.status === 'completed' ? 'Save' : 'Close job'}</Button>
            </div>
          </div>
        )}
      </Modal>

      <Modal isOpen={!!receipt} onClose={() => !busy && setReceipt(null)} title="Send Receipt">
        {receipt && (
          <div className="space-y-4">
            {[['emails', 'Email Recipients', 'newEmail', 'Add email...', 'email', 'No emails on file.'], ['phones', 'SMS / Phone Recipients', 'newPhone', 'Add phone...', 'tel', 'No phones on file.']].map(([k, title, nk, ph, type, none]) => (
              <div key={k}>
                <p className="text-xs text-muted uppercase font-medium mb-2">{title}</p>
                {receipt[k].length === 0 && <p className="text-sm text-muted">{none}</p>}
                {receipt[k].map((entry, i) => (
                  <label key={i} className="flex items-center gap-2 py-1 min-h-[32px]">
                    <input type="checkbox" checked={entry.checked} onChange={e => setReceipt(r => ({ ...r, [k]: r[k].map((x, idx) => idx === i ? { ...x, checked: e.target.checked } : x) }))} />
                    <span className="text-sm text-ink">{entry.value}</span>
                  </label>
                ))}
                <div className="flex items-center gap-2 mt-2">
                  <input type={type} value={receipt[nk]} placeholder={ph} onChange={e => setReceipt(r => ({ ...r, [nk]: e.target.value }))}
                    className="flex-1 rounded-xl border border-hairline px-3 py-2 text-base min-h-[44px] bg-card text-ink" />
                  <Button variant="outlined" onClick={() => setReceipt(r => { const v = r[nk].trim(); if (!v || r[k].some(x => x.value === v)) return { ...r, [nk]: '' }; return { ...r, [k]: [...r[k], { value: v, checked: true }], [nk]: '' } })}>Add</Button>
                </div>
              </div>
            ))}
            <label className="flex items-center gap-2 pt-2 border-t border-hairline">
              <input type="checkbox" checked={receipt.review} onChange={e => setReceipt(r => ({ ...r, review: e.target.checked }))} />
              <span className="text-sm text-ink">Include review request link</span>
            </label>
            <div className="flex gap-2">
              <Button variant="outlined" className="flex-1" disabled={busy} onClick={() => setReceipt(null)}>Skip</Button>
              <Button className="flex-1" disabled={busy} onClick={sendReceipt}>Send Receipt</Button>
            </div>
          </div>
        )}
      </Modal>

      <Modal isOpen={!!payFor} onClose={() => setPayFor(null)} title={`Collect payment · ${payFor?.invoice_number || ''}`}>
        {payFor && (
          <div className="space-y-3">
            <div className="grid grid-cols-3 gap-2">
              {PAY_METHODS.map(([v, l]) => <Button key={v} variant={payForm.method === v ? 'primary' : 'outlined'} onClick={() => setPayForm(f => ({ ...f, method: v }))}>{payForm.method === v ? '✓ ' : ''}{l}</Button>)}
            </div>
            <Input label="Amount $" type="number" value={payForm.amount} onChange={e => setPayForm(f => ({ ...f, amount: e.target.value }))} />
            <div className="flex gap-2">
              <Button variant="outlined" className="flex-1" onClick={() => setPayFor(null)}>Cancel</Button>
              <Button className="flex-1" disabled={busy || !(Number(payForm.amount) > 0)} onClick={async () => {
                await act(() => http.post(`/invoices/${payFor.id}/payment`, { method: payForm.method, amount: Number(payForm.amount) }), 'Payment recorded', 'Payment not recorded')
                setPayFor(null)
              }}>Record payment</Button>
            </div>
          </div>
        )}
      </Modal>
    </Shell>
  )
}

// David item 101: the tech types his own item (not in the price book): name, labor or part, price.
function OwnItem({ onAdd }) {
  const [f, setF] = useState({ name: '', type: 'labor', price: '' })
  return (
    <div className="border border-hairline rounded-xl p-2 space-y-2">
      <p className="text-xs font-semibold text-muted uppercase">Add your own item</p>
      <Input label="Item" value={f.name} onChange={e => setF(x => ({ ...x, name: e.target.value }))} />
      <div className="grid grid-cols-3 gap-2">
        {[['labor', 'Labor'], ['material', 'Part']].map(([v, l]) => <Button key={v} variant={f.type === v ? 'primary' : 'outlined'} onClick={() => setF(x => ({ ...x, type: v }))}>{f.type === v ? '✓ ' : ''}{l}</Button>)}
        <Input label="Price $" type="number" value={f.price} onChange={e => setF(x => ({ ...x, price: e.target.value }))} />
      </div>
      <Button variant="outlined" className="w-full" disabled={!f.name.trim()} onClick={() => { onAdd({ name: f.name.trim(), description: '', quantity: 1, unit_price: Number(f.price) || 0, item_type: f.type }); setF({ name: '', type: 'labor', price: '' }) }}>Add item</Button>
    </div>
  )
}

function Shell({ company, children }) {
  return (
    <div className="min-h-screen bg-background">
      <div className="max-w-xl mx-auto p-4 space-y-3 pb-16">
        <div className="flex items-center gap-3 py-2">
          {company?.logo_url && <img src={company.logo_url} alt="" className="h-10 w-10 object-contain rounded-lg" />}
          <div>
            <p className="font-semibold text-ink">{company?.name || 'Job'}</p>
            {company?.phone && <a href={`tel:${company.phone}`} className="text-xs text-blue">Office {company.phone}</a>}
          </div>
        </div>
        {children}
      </div>
    </div>
  )
}
