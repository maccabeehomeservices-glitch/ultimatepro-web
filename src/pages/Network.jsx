import { useState } from 'react';
import { Copy, Handshake, Search } from 'lucide-react';
import { UpCheck } from '../components/ui/icons';
import { useGet, useMutation } from '../hooks/useApi';
import { Card, LoadingSpinner, EmptyState, Badge, Button, Input, Modal, Toggle } from '../components/ui';
import { useSnackbar } from '../components/ui/Snackbar';
import { networkApi, reportsApi } from '../lib/api';
import { useAuth } from '../hooks/useAuth';
import DateField from '../components/ui/DateField';

const SEARCH_TABS = [
  { id: 'phone', label: '📱 By Phone', type: 'tel', placeholder: '+1 (555) 000-0000' },
  { id: 'email', label: '✉️ By Email', type: 'email', placeholder: 'partner@company.com' },
  { id: 'ultimatecrm_id', label: '🔑 By UCM ID', type: 'text', placeholder: 'UCM ID...' },
];

export default function Network() {
  const { showSnack } = useSnackbar();
  const { company } = useAuth();
  const [copied, setCopied] = useState(false);
  const [ucmCopied, setUcmCopied] = useState(false);
  const [searchTab, setSearchTab] = useState('phone');
  const [searchInput, setSearchInput] = useState('');
  const [searchResults, setSearchResults] = useState(null);

  // Detail modal
  const [detailConn, setDetailConn] = useState(null);
  const [detailData, setDetailData] = useState(null);
  // QA#41: partner job permissions for the open connection (money / edits only).
  const [partnerPerms, setPartnerPerms] = useState(null);
  const [savingPerms, setSavingPerms] = useState(false);
  const [agreements, setAgreements] = useState([]);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailView, setDetailView] = useState('main'); // 'main' | 'propose' | 'report' | 'pause'

  // Propose form
  const [proposeSenderPct, setProposeSenderPct] = useState(70);
  const [proposeReviewTo, setProposeReviewTo] = useState('sender');
  const [proposeNotes, setProposeNotes] = useState('');
  const [proposing, setProposing] = useState(false);

  // Pause
  const [pausing, setPausing] = useState(false);

  // Report
  const today = new Date().toISOString().slice(0, 10);
  const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString().slice(0, 10);
  const [reportFrom, setReportFrom] = useState(monthStart);
  const [reportTo, setReportTo] = useState(today);
  const [reportData, setReportData] = useState(null);
  const [reportLoading, setReportLoading] = useState(false);

  // Agreement respond
  const [responding, setResponding] = useState(false);

  const { data: myIdData } = useGet('/network/my-id');
  const { data: connectionsData, loading, refetch: refetchConnections } = useGet('/network/connections');
  const { loading: searching } = useMutation();

  const ucmId = myIdData?.ultimatecrm_id || myIdData?.ucm_id || myIdData?.id || '';
  const connections = connectionsData?.connections || connectionsData || [];

  function handleCopy() {
    navigator.clipboard.writeText(ucmId).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }

  function copyPartnerUcm(id) {
    navigator.clipboard.writeText(id).then(() => {
      setUcmCopied(true);
      setTimeout(() => setUcmCopied(false), 2000);
    });
  }

  function handleTabChange(tab) {
    setSearchTab(tab);
    setSearchInput('');
    setSearchResults(null);
  }

  async function handleSearch() {
    if (!searchInput.trim()) return;
    try {
      const res = await networkApi.search(searchInput, searchTab);
      setSearchResults(res.data?.results || res.data || []);
    } catch {
      showSnack('Search failed', 'error');
    }
  }

  async function handleConnect(result) {
    try {
      await networkApi.invite(searchInput, searchTab);
      showSnack('Connection request sent!', 'success');
      setSearchResults(null);
      setSearchInput('');
      refetchConnections();
    } catch {
      showSnack('Failed to send request', 'error');
    }
  }

  async function openDetail(conn) {
    setDetailConn(conn);
    setPartnerPerms(conn.my_partner_permissions || { collect_payments: true, edit_details: false, cancel_job: false });
    setDetailView('main');
    setDetailData(null);
    setAgreements([]);
    setReportData(null);
    setDetailLoading(true);
    try {
      const [connRes, agreeRes] = await Promise.all([
        networkApi.getConnection(conn.id || conn._id),
        networkApi.getAgreements(conn.id || conn._id),
      ]);
      setDetailData(connRes.data?.connection || connRes.data);
      setAgreements(agreeRes.data?.agreements || agreeRes.data || []);
    } catch {
      showSnack('Failed to load connection details', 'error');
    } finally {
      setDetailLoading(false);
    }
  }

  async function togglePartnerPerm(key, value) {
    const id = conn?.id || conn?._id;
    const prev = partnerPerms;
    setPartnerPerms(p => ({ ...p, [key]: value }));
    setSavingPerms(true);
    try {
      const res = await networkApi.setPartnerPermissions(id, { [key]: value });
      setPartnerPerms(res.data?.my_partner_permissions || { ...prev, [key]: value });
      refetchConnections();
      showSnack('Partner permissions saved', 'success');
    } catch (err) {
      setPartnerPerms(prev);
      showSnack(err.response?.data?.error || 'Failed to save permissions', 'error');
    } finally { setSavingPerms(false); }
  }

  function closeDetail() {
    setDetailConn(null);
    setDetailData(null);
    setAgreements([]);
    setDetailView('main');
    setReportData(null);
    setProposeSenderPct(70);
    setProposeNotes('');
  }

  async function reloadDetail() {
    if (!detailConn) return;
    try {
      const [connRes, agreeRes] = await Promise.all([
        networkApi.getConnection(detailConn.id || detailConn._id),
        networkApi.getAgreements(detailConn.id || detailConn._id),
      ]);
      setDetailData(connRes.data?.connection || connRes.data);
      setAgreements(agreeRes.data?.agreements || agreeRes.data || []);
      refetchConnections();
    } catch {}
  }

  async function handlePropose() {
    const connId = detailConn?.id || detailConn?._id;
    const senderPct = Number(proposeSenderPct);
    const receiverPct = 100 - senderPct;
    setProposing(true);
    try {
      await networkApi.proposeAgreement(connId, senderPct, receiverPct, proposeReviewTo, proposeNotes);
      showSnack('Agreement proposal sent!', 'success');
      setDetailView('main');
      await reloadDetail();
    } catch (err) {
      showSnack(err.response?.data?.error || 'Failed to send proposal', 'error');
    } finally {
      setProposing(false);
    }
  }

  // QA#92: Counter a pending split, same as Android AgreementProposalSheet (the two % add to 100).
  const [counterFor, setCounterFor] = useState(null);
  const [counterForm, setCounterForm] = useState({ sender: '50', receiver: '50', notes: '' });
  function openCounter(a) {
    const s = Math.round(Number(a.sender_keeps_pct ?? 50));
    setCounterForm({ sender: String(s), receiver: String(100 - s), notes: '' });
    setCounterFor(a);
  }
  async function submitCounter() {
    setResponding(true);
    try {
      await networkApi.respondToAgreement(counterFor.id || counterFor._id, 'counter', {
        counter_sender_pct: Number(counterForm.sender), counter_receiver_pct: Number(counterForm.receiver),
        ...(counterForm.notes.trim() ? { counter_notes: counterForm.notes.trim() } : {}),
      });
      showSnack('Counter-proposal sent!', 'success');
      setCounterFor(null);
      await reloadDetail();
    } catch (err) {
      showSnack(err.response?.data?.error || 'Failed', 'error');
    } finally {
      setResponding(false);
    }
  }

  async function handleRespond(agreementId, action) {
    setResponding(true);
    try {
      await networkApi.respondToAgreement(agreementId, action);
      showSnack(action === 'accept' ? 'Agreement accepted!' : 'Agreement declined', 'success');
      await reloadDetail();
    } catch (err) {
      showSnack(err.response?.data?.error || 'Failed', 'error');
    } finally {
      setResponding(false);
    }
  }

  // Accept/decline an incoming connection request (recipient only; the server
  // also rejects the inviting party). Mirrors Android's respondConnection.
  async function handleRespondConnection(action) {
    const connId = detailConn?.id || detailConn?._id;
    setResponding(true);
    try {
      await networkApi.respond(connId, action);
      showSnack(action === 'accept' ? 'Connection accepted!' : 'Connection declined', 'success');
      await reloadDetail();
      refetchConnections();
    } catch (err) {
      showSnack(err.response?.data?.error || 'Failed', 'error');
    } finally {
      setResponding(false);
    }
  }

  async function handlePause() {
    const connId = detailConn?.id || detailConn?._id;
    setPausing(true);
    try {
      await networkApi.pause(connId);
      showSnack('Partnership paused', 'success');
      setDetailView('main');
      await reloadDetail();
    } catch (err) {
      showSnack(err.response?.data?.error || 'Failed to pause', 'error');
    } finally {
      setPausing(false);
    }
  }

  async function handleRunReport() {
    const connId = detailConn?.id || detailConn?._id;
    setReportLoading(true);
    try {
      // QA#53 / QA#96: the P2.34 settlement (/reports/partner), same source as the Reports page
      // and Android, mapped onto this panel's fields (the legacy report always read 0 here).
      const data = await reportsApi.getPartnerReport(connId, {
        from: reportFrom || undefined,
        to: reportTo || undefined,
      });
      const rows = [...(data?.we_sent || []), ...(data?.they_sent || [])];
      const sum = (k) => rows.reduce((t, r) => t + (Number(r[k]) || 0), 0);
      setReportData({
        total_jobs: data?.summary?.total_jobs ?? rows.length,
        sender_earnings: sum('our_profit'),
        receiver_earnings: sum('their_profit'),
        total_revenue: sum('total_sale'),
      });
    } catch (err) {
      showSnack(err.response?.data?.error || 'Failed to load report', 'error');
    } finally {
      setReportLoading(false);
    }
  }

  const activeTabConfig = SEARCH_TABS.find(t => t.id === searchTab);
  // QA#54: an agreement the partner accepted has status 'accepted' (server + Android); there is no 'active'.
  const activeAgreement = agreements.find(a => a.status === 'accepted');
  const pendingAgreement = agreements.find(a => a.status === 'pending');
  const conn = detailData || detailConn;
  const partnerUcmId = conn?.partner_ucm_id || conn?.ucm_id || conn?.ultimatecrm_id || '';

  return (
    <div className="p-4 max-w-3xl mx-auto">
      <h1 className="text-xl font-bold text-ink mb-4">Network</h1>

      {/* My UCM ID */}
      <Card className="mb-4">
        <p className="text-xs text-muted uppercase font-medium mb-2">Your UCM ID</p>
        <div className="flex items-center gap-3">
          <p className="font-mono font-bold text-lg text-ink flex-1">{ucmId || 'Loading...'}</p>
          <Button
            variant="ghost"
            onClick={handleCopy}
            disabled={!ucmId}
          >
            {copied ? <UpCheck size={16} /> : <Copy size={16} />}
            {copied ? 'Copied' : 'Copy'}
          </Button>
        </div>
        <p className="text-xs text-muted mt-1">Share your UCM ID to receive work from network partners.</p>
      </Card>

      {/* Find Contractor */}
      <Card className="mb-4">
        <p className="text-sm font-semibold text-ink mb-3">Find a Contractor</p>

        <div className="flex gap-1 bg-background rounded-xl p-1 mb-3">
          {SEARCH_TABS.map(tab => (
            <button
              key={tab.id}
              type="button"
              onClick={() => handleTabChange(tab.id)}
              className={`flex-1 py-2 px-1 rounded-lg text-xs font-semibold transition-colors min-h-[36px] ${
                searchTab === tab.id ? 'bg-card text-blue shadow-sm' : 'text-muted'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="space-y-3">
          <input
            type={activeTabConfig?.type}
            value={searchInput}
            onChange={e => setSearchInput(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && handleSearch()}
            placeholder={activeTabConfig?.placeholder}
            className="w-full rounded-xl border border-hairline px-3 py-2.5 text-sm min-h-[44px] focus:outline-none focus:ring-2 focus:ring-blue"
          />
          <Button onClick={handleSearch} loading={searching} className="w-full">
            <Search size={16} /> Search
          </Button>
        </div>

        {searchResults !== null && (
          <div className="mt-3">
            {searchResults.length === 0 ? (
              <p className="text-sm text-muted text-center py-2">No contractors found.</p>
            ) : (
              <div className="space-y-2">
                {searchResults.map((r) => (
                  <div key={r.id || r._id} className="flex items-center justify-between p-3 bg-background rounded-xl">
                    <div>
                      <p className="font-medium text-ink">{r.company_name || r.name}</p>
                      <p className="text-xs text-muted">{r.ucm_id}</p>
                    </div>
                    <Button size="sm" onClick={() => handleConnect(r)}>Connect</Button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </Card>

      {/* Connections */}
      <div>
        <h2 className="font-semibold text-ink mb-3">My Connections</h2>
        {loading ? (
          <LoadingSpinner />
        ) : connections.length === 0 ? (
          <EmptyState icon={Handshake} title="No connections" description="Connect with other contractors to grow your network." />
        ) : (
          <div className="space-y-2">
            {connections.map((c) => (
              <Card key={c.id || c._id} onClick={() => openDetail(c)}>
                <div className="flex items-center justify-between">
                  <div className="flex-1 min-w-0">
                    <p className="font-semibold text-ink">{c.company_name || c.partner_name || c.name}</p>
                    <p className="text-xs text-muted">{c.ucm_id || c.ultimatecrm_id || ''}</p>
                    {c.latest_agreement_status && (
                      <p className="text-xs text-muted mt-0.5">
                        Agreement: {c.latest_agreement_status}
                        {c.latest_sender_keeps_pct != null && ` · ${c.latest_sender_keeps_pct}% / ${c.latest_receiver_keeps_pct}%`}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge status={c.status} label={c.status || 'active'} />
                    <span className="text-muted text-lg">›</span>
                  </div>
                </div>
              </Card>
            ))}
          </div>
        )}
      </div>

      {/* Connection Detail Modal */}
      <Modal
        isOpen={Boolean(detailConn)}
        onClose={closeDetail}
        title={conn ? (conn.company_name || conn.partner_name || conn.name || 'Connection') : 'Connection Details'}
      >
        {detailLoading ? (
          <div className="flex justify-center py-10">
            <div className="animate-spin w-8 h-8 border-4 border-blue border-t-transparent rounded-full" />
          </div>
        ) : detailView === 'main' ? (
          <div className="space-y-4">
            {/* Partner Info */}
            <div>
              <p className="text-xs font-semibold text-blue uppercase tracking-wider mb-2">Partner Info</p>
              <div className="bg-background rounded-xl p-3 space-y-2">
                <p className="font-bold text-ink text-lg">{conn?.company_name || conn?.partner_name || conn?.name}</p>
                {partnerUcmId && (
                  <div className="flex items-center gap-2">
                    <p className="text-sm text-muted font-mono flex-1">{partnerUcmId}</p>
                    <Button
                      variant="ghost"
                      onClick={() => copyPartnerUcm(partnerUcmId)}
                    >
                      {ucmCopied ? <UpCheck size={14} /> : <Copy size={14} />}
                      {ucmCopied ? 'Copied' : 'Copy'}
                    </Button>
                  </div>
                )}
                {(conn?.city || conn?.state) && (
                  <p className="text-sm text-muted">📍 {[conn.city, conn.state].filter(Boolean).join(', ')}</p>
                )}
                <div className="flex items-center gap-2">
                  <Badge status={conn?.status} label={conn?.status || 'active'} />
                </div>
              </div>
            </div>

            {/* Pending invite — accept/decline (recipient only; server enforces non-inviter) */}
            {conn?.status === 'pending' && conn?.invited_by && conn?.invited_by !== company?.id && (
              <div>
                <p className="text-xs font-semibold text-blue uppercase tracking-wider mb-2">Connection Request</p>
                <div className="bg-amber-50 rounded-xl p-3 space-y-2 border border-amber-200">
                  <p className="text-sm text-ink">
                    {conn?.partner_name || conn?.company_name || 'This contractor'} invited you to connect.
                  </p>
                  <div className="flex gap-2">
                    <Button
                      onClick={() => handleRespondConnection('accept')}
                      disabled={responding}
                      className="flex-1"
                    >
                      {responding ? '...' : 'Accept'}
                    </Button>
                    <Button
                      variant="ghost-danger"
                      onClick={() => handleRespondConnection('decline')}
                      disabled={responding}
                      className="flex-1"
                    >
                      {responding ? '...' : 'Decline'}
                    </Button>
                  </div>
                </div>
              </div>
            )}

            {/* Revenue Split */}
            {activeAgreement && (
              <div>
                <p className="text-xs font-semibold text-blue uppercase tracking-wider mb-2">Revenue Split</p>
                <div className="bg-background rounded-xl p-3 space-y-2">
                  <div className="flex justify-between text-sm">
                    <span className="text-ink">You keep</span>
                    <span className="font-bold text-ink">{activeAgreement.sender_keeps_pct ?? activeAgreement.you_keep_pct ?? '—'}%</span>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span className="text-ink">Partner keeps</span>
                    <span className="font-bold text-ink">{activeAgreement.receiver_keeps_pct ?? activeAgreement.partner_keeps_pct ?? '—'}%</span>
                  </div>
                  {activeAgreement.review_goes_to && (
                    <div className="flex justify-between text-sm">
                      <span className="text-ink">Reviews go to</span>
                      <span className="font-medium text-ink capitalize">{activeAgreement.review_goes_to}</span>
                    </div>
                  )}
                  <div className="flex items-center gap-2 pt-1">
                    <Badge status="active" label="Active" />
                  </div>
                </div>
              </div>
            )}

            {/* Pending agreement — respond */}
            {pendingAgreement && (
              <div>
                <p className="text-xs font-semibold text-blue uppercase tracking-wider mb-2">Pending Agreement</p>
                <div className="bg-amber-50 rounded-xl p-3 space-y-2 border border-amber-200">
                  <div className="flex justify-between text-sm">
                    <span className="text-ink">Sender keeps</span>
                    <span className="font-bold">{pendingAgreement.sender_keeps_pct ?? '—'}%</span>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span className="text-ink">Receiver keeps</span>
                    <span className="font-bold">{pendingAgreement.receiver_keeps_pct ?? '—'}%</span>
                  </div>
                  {pendingAgreement.notes && (
                    <p className="text-xs text-muted italic">{pendingAgreement.notes}</p>
                  )}
                  <div className="flex gap-2 pt-1">
                    <Button
                      onClick={() => handleRespond(pendingAgreement.id || pendingAgreement._id, 'accept')}
                      disabled={responding}
                      className="flex-1"
                    >
                      {responding ? '...' : 'Accept'}
                    </Button>
                    <Button
                      variant="outlined"
                      onClick={() => openCounter(pendingAgreement)}
                      disabled={responding}
                      className="flex-1"
                    >
                      Counter
                    </Button>
                    <Button
                      variant="danger"
                      onClick={() => handleRespond(pendingAgreement.id || pendingAgreement._id, 'decline')}
                      disabled={responding}
                      className="flex-1"
                    >
                      {responding ? '...' : 'Decline'}
                    </Button>
                  </div>
                  <Modal isOpen={!!counterFor} onClose={() => setCounterFor(null)} title="Counter Proposal">
                    <div className="space-y-3">
                      <div className="flex gap-3">
                        <Input label="Sender keeps %" type="number" value={counterForm.sender}
                          onChange={e => { const v = e.target.value; const n = parseInt(v, 10); setCounterForm(f => ({ ...f, sender: v, receiver: Number.isFinite(n) && n >= 0 && n <= 100 ? String(100 - n) : f.receiver })); }} />
                        <Input label="Receiver keeps %" type="number" value={counterForm.receiver}
                          onChange={e => { const v = e.target.value; const n = parseInt(v, 10); setCounterForm(f => ({ ...f, receiver: v, sender: Number.isFinite(n) && n >= 0 && n <= 100 ? String(100 - n) : f.sender })); }} />
                      </div>
                      <Input label="Notes (optional)" value={counterForm.notes} onChange={e => setCounterForm(f => ({ ...f, notes: e.target.value }))} />
                      {Math.abs(Number(counterForm.sender) + Number(counterForm.receiver) - 100) > 0.01 && (
                        <p className="text-xs text-[#DC2626]">The two shares must add up to 100%.</p>
                      )}
                      <div className="flex gap-2 justify-end">
                        <Button variant="outlined" onClick={() => setCounterFor(null)}>Cancel</Button>
                        <Button loading={responding} disabled={Math.abs(Number(counterForm.sender) + Number(counterForm.receiver) - 100) > 0.01} onClick={submitCounter}>Send Counter</Button>
                      </div>
                    </div>
                  </Modal>
                </div>
              </div>
            )}

            {/* QA#41: partner job permissions (same toggles on Android) */}
            {partnerPerms && (
              <div>
                <p className="text-xs font-semibold text-blue uppercase tracking-wider mb-2">Partner Permissions</p>
                <div className="rounded-xl border border-hairline p-3 space-y-3">
                  <p className="text-xs text-muted">On jobs you send this partner. Notes, photos and job history are always allowed.</p>
                  {[['collect_payments', 'Collect payments'], ['edit_details', 'Edit job details'], ['cancel_job', 'Cancel the job']].map(([key, label]) => (
                    <Toggle key={key} label={label} checked={!!partnerPerms[key]} disabled={savingPerms}
                      onChange={(v) => togglePartnerPerm(key, typeof v === 'boolean' ? v : !partnerPerms[key])} />
                  ))}
                </div>
              </div>
            )}

            {/* Action buttons */}
            <div className="space-y-2 pt-2">
              {!activeAgreement && !pendingAgreement && (
                <Button
                  onClick={() => setDetailView('propose')}
                  className="w-full"
                >
                  📋 Propose Agreement
                </Button>
              )}
              <Button
                variant="ghost"
                onClick={() => { setReportData(null); setDetailView('report'); }}
                className="w-full"
              >
                📊 View Report
              </Button>
              {conn?.status !== 'paused' && (
                <Button
                  variant="ghost-danger"
                  onClick={() => setDetailView('pause')}
                  className="w-full"
                >
                  ⏸ Pause Partnership
                </Button>
              )}
            </div>
          </div>

        ) : detailView === 'propose' ? (
          <div className="space-y-4">
            <p className="text-xs font-semibold text-blue uppercase tracking-wider">Propose Agreement</p>

            <div>
              <label className="block text-xs font-semibold text-ink mb-1">Your percentage (you keep)</label>
              <input
                type="number"
                min={0}
                max={100}
                value={proposeSenderPct}
                onChange={e => setProposeSenderPct(Math.min(100, Math.max(0, Number(e.target.value))))}
                className="w-full border border-hairline rounded-xl px-4 py-3 text-base focus:outline-none focus:ring-2 focus:ring-blue"
              />
              <p className="text-xs text-muted mt-1">Partner keeps: {100 - Number(proposeSenderPct)}%</p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink mb-1">Reviews go to</label>
              <select
                value={proposeReviewTo}
                onChange={e => setProposeReviewTo(e.target.value)}
                className="w-full border border-hairline rounded-xl px-4 py-3 text-base focus:outline-none focus:ring-2 focus:ring-blue"
              >
                <option value="sender">Sender (you)</option>
                <option value="receiver">Receiver (partner)</option>
                <option value="both">Both</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink mb-1">Notes (optional)</label>
              <textarea
                value={proposeNotes}
                onChange={e => setProposeNotes(e.target.value)}
                className="w-full border border-hairline rounded-xl px-4 py-3 text-base min-h-[80px] focus:outline-none focus:ring-2 focus:ring-blue"
                placeholder="Any notes for the partner..."
              />
            </div>

            <div className="flex gap-3 pt-2">
              <Button
                variant="ghost-muted"
                onClick={() => setDetailView('main')}
                className="flex-1"
              >
                Cancel
              </Button>
              <Button
                onClick={handlePropose}
                disabled={proposing}
                className="flex-1"
              >
                {proposing ? 'Sending...' : 'Send Proposal'}
              </Button>
            </div>
          </div>

        ) : detailView === 'pause' ? (
          <div className="space-y-4">
            <p className="text-ink">
              Pause your partnership with <strong>{conn?.company_name || conn?.partner_name || conn?.name}</strong>?
              You can resume it at any time.
            </p>
            <div className="flex gap-3">
              <Button
                variant="ghost-muted"
                onClick={() => setDetailView('main')}
                className="flex-1"
              >
                Cancel
              </Button>
              <Button
                variant="danger"
                onClick={handlePause}
                disabled={pausing}
                className="flex-1"
              >
                {pausing ? 'Pausing...' : 'Pause Partnership'}
              </Button>
            </div>
          </div>

        ) : detailView === 'report' ? (
          <div className="space-y-4">
            <p className="text-xs font-semibold text-blue uppercase tracking-wider">Connection Report</p>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-ink mb-1">From</label>
                <DateField
                  value={reportFrom}
                  onChange={e => setReportFrom(e.target.value)}
                  className="w-full border border-hairline rounded-xl px-3 py-2 text-sm min-h-[44px] focus:outline-none focus:ring-2 focus:ring-blue"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-ink mb-1">To</label>
                <DateField
                  value={reportTo}
                  onChange={e => setReportTo(e.target.value)}
                  className="w-full border border-hairline rounded-xl px-3 py-2 text-sm min-h-[44px] focus:outline-none focus:ring-2 focus:ring-blue"
                />
              </div>
            </div>

            <Button
              onClick={handleRunReport}
              disabled={reportLoading}
              className="w-full"
            >
              {reportLoading ? 'Loading...' : 'Run Report'}
            </Button>

            {reportData && (
              <div className="bg-background rounded-xl p-4 space-y-3">
                <div className="flex justify-between text-sm">
                  <span className="text-ink">Total Jobs</span>
                  <span className="font-bold text-ink">{reportData.total_jobs ?? reportData.job_count ?? 0}</span>
                </div>
                {reportData.sender_earnings != null && (
                  <div className="flex justify-between text-sm">
                    <span className="text-ink">You earn</span>
                    <span className="font-bold text-green-600">
                      ${Number(reportData.sender_earnings).toLocaleString('en-US', { minimumFractionDigits: 2 })}
                    </span>
                  </div>
                )}
                {reportData.receiver_earnings != null && (
                  <div className="flex justify-between text-sm">
                    <span className="text-ink">Partner earns</span>
                    <span className="font-bold text-ink">
                      ${Number(reportData.receiver_earnings).toLocaleString('en-US', { minimumFractionDigits: 2 })}
                    </span>
                  </div>
                )}
                {reportData.total_revenue != null && (
                  <div className="flex justify-between text-sm border-t border-hairline pt-2">
                    <span className="text-ink font-semibold">Total Revenue</span>
                    <span className="font-bold text-ink">
                      ${Number(reportData.total_revenue).toLocaleString('en-US', { minimumFractionDigits: 2 })}
                    </span>
                  </div>
                )}
              </div>
            )}

            <Button
              variant="ghost-muted"
              onClick={() => setDetailView('main')}
              className="w-full"
            >
              Back
            </Button>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
