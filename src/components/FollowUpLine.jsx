// David 2026-12-24: the job's follow-up date and time, under Scheduled on Job Details. A button while
// there is none; then shown like Scheduled, with Change and Remove. The technician gets a reminder, the
// customer never does. It does not change the job's status. Same as Android ui/jobs/FollowUp.kt.
import { useState } from 'react';
import { Modal, Button } from './ui';
import DateField from './ui/DateField';
import TimeField from './ui/TimeField';
import { formatInJobZone } from '../lib/timezone';

const FIELD = 'w-full rounded-xl border border-hairline px-3 py-2.5 min-h-[44px] text-[16px] focus:outline-none focus:ring-2 focus:ring-blue bg-card';

export default function FollowUpLine({ job, onSave }) {
  const at = job.follow_up_at;
  const open = !['completed', 'cancelled', 'deleted'].includes(job.status);
  const [card, setCard] = useState(false);
  const [v, setV] = useState({ date: '', time: '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  if (!at && !open) return null;

  const show = () => {
    setV(at ? { date: formatInJobZone(at, job, 'yyyy-MM-dd'), time: formatInJobZone(at, job, 'HH:mm') } : { date: '', time: '' });
    setErr(''); setCard(true);
  };
  const pick = (part) => { setV(p => ({ ...p, ...part })); setErr(''); };
  const run = async (local) => {
    setBusy(true); setErr('');
    try { await onSave({ follow_up_local: local }); setCard(false); }
    catch (e) { setErr(e?.response?.data?.error || 'Could not save the follow-up.'); }
    finally { setBusy(false); }
  };
  const save = () => (v.date && v.time ? run(`${v.date}T${v.time}`) : setErr('Pick a date and a time.'));

  return (
    <div className="col-span-2">
      {at ? (
        <div className="flex items-center gap-2">
          <div className="flex-1 min-w-0">
            <p className="text-xs text-muted">Follow-up</p>
            <p className="text-sm text-ink" data-testid="followup-show">{formatInJobZone(at, job, 'EEE MMM d, h:mm a')}</p>
          </div>
          {open && <Button variant="ghost" size="sm" onClick={show} data-testid="followup-change">Change</Button>}
          <Button variant="ghost" size="sm" disabled={busy} onClick={() => run('')} data-testid="followup-remove">Remove</Button>
        </div>
      ) : <Button variant="outlined" className="w-full" onClick={show} data-testid="followup-add">Follow-up</Button>}
      {!card && err && <p className="text-sm text-red-600" role="alert">{err}</p>}
      <Modal isOpen={card} onClose={() => setCard(false)} title="Follow-up" size="sm"
        footer={<div className="flex gap-2 justify-end">
          <Button variant="ghost" onClick={() => setCard(false)} disabled={busy}>Cancel</Button>
          <Button onClick={save} disabled={busy} data-testid="followup-save">Save</Button>
        </div>}>
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium text-ink mb-1">Date</label>
              <DateField value={v.date} aria-label="Follow-up date" onChange={e => pick({ date: e.target.value })} className={FIELD} />
            </div>
            <div>
              <label className="block text-sm font-medium text-ink mb-1">Time</label>
              <TimeField value={v.time} testId="followup-time" aria-label="Follow-up time" onChange={e => pick({ time: e.target.value })} className={FIELD} />
            </div>
          </div>
          <p className="text-xs text-muted">We remind the technician, not the customer.</p>
          {err && <p className="text-sm text-red-600" role="alert">{err}</p>}
        </div>
      </Modal>
    </div>
  );
}
