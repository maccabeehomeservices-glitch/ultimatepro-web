import { useState, useEffect } from 'react'
import api, { leadsApi, formatDate, formatMoney } from '../lib/api'
import { useNavigate } from 'react-router-dom'
import Modal from '../components/ui/Modal'
import { Button } from '../components/ui'

const STATUSES = [
  { key: '', label: 'All' },
  { key: 'new', label: 'New' },
  { key: 'contacted', label: 'Contacted' },
  { key: 'qualified', label: 'Qualified' },
  { key: 'proposal', label: 'Proposal' },
  { key: 'won', label: 'Won' },
  { key: 'lost', label: 'Lost' },
]

export default function Leads() {
  const navigate = useNavigate()
  const [leads, setLeads] = useState([])
  const [loading, setLoading] = useState(true)
  const [filter, setFilter] = useState('')
  const [search, setSearch] = useState('')
  const [showForm, setShowForm] = useState(false)
  const [editingLead, setEditingLead] = useState(null)
  const [snack, setSnack] = useState(null)
  const [form, setForm] = useState({
    name: '', phone: '', email: '', company: '',
    source: '', status: 'new', value: '',
    notes: '', address: '',
  })

  async function fetchLeads() {
    setLoading(true)
    try {
      const params = {}
      if (filter) params.status = filter
      if (search) params.search = search
      const r = await leadsApi.list(params)
      setLeads(r.data?.leads || r.data || [])
    } catch { }
    finally { setLoading(false) }
  }

  useEffect(() => { fetchLeads() }, [filter])

  useEffect(() => {
    const t = setTimeout(() => fetchLeads(), 300)
    return () => clearTimeout(t)
  }, [search])

  function openAdd() {
    setEditingLead(null)
    setForm({
      name: '', phone: '', email: '', company: '',
      source: '', status: 'new', value: '', notes: '', address: '',
    })
    setShowForm(true)
  }

  function openEdit(lead) {
    setEditingLead(lead)
    setForm({
      name: lead.name || '',
      phone: lead.phone || '',
      email: lead.email || '',
      company: lead.company || '',
      source: lead.source || '',
      status: lead.status || 'new',
      value: lead.value || '',
      notes: lead.notes || '',
      address: lead.address || '',
    })
    setShowForm(true)
  }

  async function handleSave() {
    try {
      const body = {
        ...form,
        value: form.value ? Number(form.value) : null,
      }
      if (editingLead) {
        await leadsApi.update(editingLead.id, body)
        setSnack({ msg: 'Lead updated!', type: 'success' })
      } else {
        await leadsApi.create(body)
        setSnack({ msg: 'Lead created!', type: 'success' })
      }
      setShowForm(false)
      fetchLeads()
    } catch (err) {
      setSnack({ msg: err.response?.data?.error || 'Failed', type: 'error' })
    }
  }

  async function handleDelete(lead) {
    if (!confirm(`Delete lead "${lead.name}"?`)) return
    try {
      await leadsApi.delete(lead.id)
      setSnack({ msg: 'Lead deleted', type: 'success' })
      fetchLeads()
    } catch (err) {
      setSnack({ msg: err.response?.data?.error || 'Failed', type: 'error' })
    }
  }

  async function quickStatusChange(lead, newStatus) {
    try {
      await leadsApi.update(lead.id, { status: newStatus })
      fetchLeads()
    } catch { }
  }

  // QA#84: convert through the server first (creates the customer, marks the lead won, same
  // as Android), then open New Job with that customer picked.
  async function convertToJob(lead) {
    let customer = null;
    try {
      const r = await api.post(`/leads/${lead.id}/convert`);
      customer = r.data?.customer || null;
      fetchLeads();
    } catch (err) {
      // already converted (won) leads fall through to a plain prefilled New Job
      if (err?.response?.status !== 400) return;
    }
    navigate('/jobs/new', {
      state: {
        ...(customer ? { customer: { id: customer.id, name: [customer.first_name, customer.last_name].filter(Boolean).join(' ') } } : {}),
        parsedData: {
          customer_name: lead.name,
          phone: lead.phone,
          email: lead.email,
          address: lead.address,
          job_title: `Lead: ${lead.company || lead.name}`,
          job_description: lead.notes,
        }
      }
    })
  }

  function statusColor(s) {
    return ({
      new: 'bg-blue-100 text-blue-700',
      contacted: 'bg-indigo-100 text-indigo-700',
      qualified: 'bg-amber-100 text-amber-700',
      proposal: 'bg-purple-100 text-purple-700',
      won: 'bg-green-100 text-green-700',
      lost: 'bg-red-100 text-red-700',
    }[s] || 'bg-gray-100 text-muted')
  }

  return (
    <div className="max-w-4xl mx-auto p-4 pb-24">
      <div className="flex items-center justify-between mb-4">
        <h1 className="text-xl font-bold text-ink">Lead Pipeline</h1>
        <Button onClick={openAdd}>
          + New Lead
        </Button>
      </div>

      {/* Search */}
      <div className="relative mb-4">
        <input
          className="w-full border border-hairline rounded-xl px-4 py-3 pl-10 text-base focus:outline-none focus:ring-2 focus:ring-blue"
          placeholder="Search leads..."
          value={search}
          onChange={e => setSearch(e.target.value)}
        />
        <span className="absolute left-3 top-3.5 text-muted">🔍</span>
      </div>

      {/* Status filters */}
      <div className="flex gap-2 overflow-x-auto pb-3 mb-4 scrollbar-hide">
        {STATUSES.map(s => (
          <button key={s.key}
            onClick={() => setFilter(s.key)}
            className={`px-4 py-2 rounded-full text-sm font-medium whitespace-nowrap border transition-colors min-h-[44px] ${
              filter === s.key
                ? 'bg-blue text-white border-blue'
                : 'bg-card text-ink border-hairline'
            }`}
          >
            {s.label}
          </button>
        ))}
      </div>

      {/* Leads list */}
      {loading ? (
        <div className="flex justify-center py-20">
          <div className="animate-spin w-8 h-8 border-4 border-blue border-t-transparent rounded-full" />
        </div>
      ) : leads.length === 0 ? (
        <div className="text-center py-16 text-muted">
          <div className="text-4xl mb-3">📋</div>
          <p>No leads found</p>
        </div>
      ) : (
        <div className="space-y-3">
          {leads.map(lead => (
            <div key={lead.id} className="bg-card rounded-2xl shadow-sm border border-hairline p-4">
              <div className="flex items-start justify-between mb-2">
                <div className="flex-1 min-w-0">
                  <div className="font-semibold text-ink truncate">{lead.name}</div>
                  {lead.company && (
                    <div className="text-sm text-muted">{lead.company}</div>
                  )}
                </div>
                <span className={`px-2 py-1 rounded-full text-xs font-medium ml-2 ${statusColor(lead.status)}`}>
                  {lead.status}
                </span>
              </div>

              <div className="flex items-center gap-4 text-sm text-muted mb-3 flex-wrap">
                {lead.phone && <span>📱 {lead.phone}</span>}
                {lead.email && <span>✉️ {lead.email}</span>}
                {lead.value && (
                  <span className="text-green-600 font-medium">{formatMoney(lead.value)}</span>
                )}
              </div>

              {lead.notes && (
                <p className="text-sm text-muted mb-3 line-clamp-2">{lead.notes}</p>
              )}

              <div className="flex gap-2 flex-wrap">
                {lead.status !== 'won' && lead.status !== 'lost' && (
                  <>
                    {lead.status === 'new' && (
                      <Button variant="ghost" onClick={() => quickStatusChange(lead, 'contacted')}
                        className="text-indigo-600 hover:bg-indigo-50">
                        Mark Contacted
                      </Button>
                    )}
                    {lead.status === 'contacted' && (
                      <Button variant="ghost" onClick={() => quickStatusChange(lead, 'qualified')}
                        className="text-amber-600 hover:bg-amber-50">
                        Qualify
                      </Button>
                    )}
                    <Button variant="ghost" onClick={() => convertToJob(lead)}
                      className="text-green-600 hover:bg-green-50">
                      → Convert to Job
                    </Button>
                    <Button variant="ghost-danger" onClick={() => quickStatusChange(lead, 'lost')}>
                      Lost
                    </Button>
                  </>
                )}
                <Button variant="ghost-muted" onClick={() => openEdit(lead)}>
                  Edit
                </Button>
                <Button variant="ghost-danger" onClick={() => handleDelete(lead)}>
                  Delete
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Add/Edit Lead Modal */}
      <Modal
        isOpen={showForm}
        onClose={() => setShowForm(false)}
        title={editingLead ? 'Edit Lead' : 'New Lead'}
      >
        <div className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-ink mb-1">Name *</label>
            <input
              className="w-full border border-hairline rounded-xl px-4 py-3 text-base focus:outline-none focus:ring-2 focus:ring-blue"
              value={form.name}
              onChange={e => setForm(p => ({ ...p, name: e.target.value }))}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">Phone</label>
              <input type="tel"
                className="w-full border border-hairline rounded-xl px-3 py-2 text-base focus:outline-none focus:ring-2 focus:ring-blue"
                value={form.phone}
                onChange={e => setForm(p => ({ ...p, phone: e.target.value }))}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">Email</label>
              <input type="email"
                className="w-full border border-hairline rounded-xl px-3 py-2 text-base focus:outline-none focus:ring-2 focus:ring-blue"
                value={form.email}
                onChange={e => setForm(p => ({ ...p, email: e.target.value }))}
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">Company</label>
              <input
                className="w-full border border-hairline rounded-xl px-3 py-2 text-base focus:outline-none focus:ring-2 focus:ring-blue"
                value={form.company}
                onChange={e => setForm(p => ({ ...p, company: e.target.value }))}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">Estimated Value</label>
              <input type="number"
                className="w-full border border-hairline rounded-xl px-3 py-2 text-base focus:outline-none focus:ring-2 focus:ring-blue"
                value={form.value}
                onChange={e => setForm(p => ({ ...p, value: e.target.value }))}
                placeholder="0"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-ink mb-1">Source</label>
            <input
              className="w-full border border-hairline rounded-xl px-4 py-3 text-base focus:outline-none focus:ring-2 focus:ring-blue"
              value={form.source}
              onChange={e => setForm(p => ({ ...p, source: e.target.value }))}
              placeholder="Google Ads, Referral, Walk-in..."
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-ink mb-1">Address</label>
            <input
              className="w-full border border-hairline rounded-xl px-4 py-3 text-base focus:outline-none focus:ring-2 focus:ring-blue"
              value={form.address}
              onChange={e => setForm(p => ({ ...p, address: e.target.value }))}
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-ink mb-1">Status</label>
            <select
              className="w-full border border-hairline rounded-xl px-4 py-3 text-base focus:outline-none focus:ring-2 focus:ring-blue"
              value={form.status}
              onChange={e => setForm(p => ({ ...p, status: e.target.value }))}
            >
              {STATUSES.filter(s => s.key).map(s => (
                <option key={s.key} value={s.key}>{s.label}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-ink mb-1">Notes</label>
            <textarea
              className="w-full border border-hairline rounded-xl px-4 py-3 text-base min-h-[80px] focus:outline-none focus:ring-2 focus:ring-blue"
              value={form.notes}
              onChange={e => setForm(p => ({ ...p, notes: e.target.value }))}
            />
          </div>
          <div className="flex gap-3 pt-2">
            <Button variant="ghost-muted" onClick={() => setShowForm(false)} className="flex-1">
              Cancel
            </Button>
            <Button onClick={handleSave} className="flex-1">
              {editingLead ? 'Save' : 'Create Lead'}
            </Button>
          </div>
        </div>
      </Modal>

      {snack && (
        <div
          className={`fixed bottom-20 left-1/2 -translate-x-1/2 px-6 py-3 rounded-xl shadow-lg text-white text-sm z-50 ${snack.type === 'success' ? 'bg-green-600' : 'bg-red-600'}`}
          onClick={() => setSnack(null)}
        >
          {snack.msg}
        </div>
      )}
    </div>
  )
}
