// David 2026-12-22: the quick schedule change on Job Details (no Edit screen) picks the date, the start
// time AND the arrival-window end, in 15-minute steps, exactly like New Job / Edit. Same as Android
// ui/jobs/JobInPlace.kt ScheduleChangeDialog. Times are the job's own wall clock; the server reads
// them in the job's zone. No end time clears the old end.
import { useEffect, useState } from 'react';
import { Modal, Button } from './ui';
import DateField from './ui/DateField';
import TimeField, { timeMinutes } from './ui/TimeField';

const FIELD = 'w-full rounded-xl border border-hairline px-3 py-2.5 min-h-[44px] text-[16px] focus:outline-none focus:ring-2 focus:ring-blue bg-card';

// value: { date: 'YYYY-MM-DD', start: 'HH:mm', end: 'HH:mm' | '' }
export default function ScheduleChangeModal({ isOpen, onClose, initial, onSave }) {
  const [v, setV] = useState(initial);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (isOpen) { setV(initial); setErr(''); } }, [isOpen]);   // eslint-disable-line react-hooks/exhaustive-deps

  const save = async () => {
    if (!v.date || !v.start) { setErr('Pick a date and a start time.'); return; }
    if (v.end && timeMinutes(v.end) <= timeMinutes(v.start)) { setErr('The arrival window end must be after the start time.'); return; }
    setBusy(true); setErr('');
    try {
      await onSave({ scheduled_local: `${v.date}T${v.start}`, scheduled_end_local: v.end ? `${v.date}T${v.end}` : null });
      onClose();
    } catch (e) { setErr(e?.response?.data?.error || 'Could not save the schedule.'); }
    finally { setBusy(false); }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Change schedule" size="sm"
      footer={<div className="flex gap-2 justify-end">
        <Button variant="ghost" onClick={onClose} disabled={busy}>Cancel</Button>
        <Button onClick={save} disabled={busy} data-testid="sched-save">Save</Button>
      </div>}>
      <div className="space-y-3">
        <div>
          <label className="block text-sm font-medium text-ink mb-1">Date</label>
          <DateField value={v.date} onChange={e => setV(p => ({ ...p, date: e.target.value }))} className={FIELD} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-sm font-medium text-ink mb-1">Time</label>
            <TimeField value={v.start} testId="sched-start" aria-label="Time" onChange={e => setV(p => ({ ...p, start: e.target.value }))} className={FIELD} />
          </div>
          <div>
            <label className="block text-sm font-medium text-ink mb-1">Arrival window end</label>
            <TimeField value={v.end} testId="sched-end" aria-label="Arrival window end" placeholder="No end time" disabled={!v.start}
              onChange={e => setV(p => ({ ...p, end: e.target.value }))} className={`${FIELD} disabled:bg-background disabled:text-muted`} />
          </div>
        </div>
        <p className="text-xs text-muted">Gives the customer an arrival window (e.g. 2:00 PM – 4:00 PM) instead of an exact time.</p>
        {err && <p className="text-sm text-red-600" role="alert">{err}</p>}
      </div>
    </Modal>
  );
}
