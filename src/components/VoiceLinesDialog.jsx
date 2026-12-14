import { useEffect, useState } from 'react';
import { Button, Modal } from './ui';
import MicButton from './MicButton';
import api from '../lib/api';

// Voice to estimate / invoice (David 2026-12-14). The browser's own speech to text writes the words;
// "Make lines" sends them to POST /ai/voice-lines, which matches the company price book and returns
// a DRAFT { lines, tax, notes, usage }. Nothing is saved here: the screen adds the lines and the
// person reviews and saves. An Ailot feature with a free monthly allowance (shown here).

export default function VoiceLinesDialog({ isOpen, onClose, docType = 'estimate', onLines }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [usage, setUsage] = useState(null);

  useEffect(() => {
    if (!isOpen) return;
    setText(''); setError(''); setBusy(false);
    api.get('/ai/usage').then(r => setUsage(r.data?.voice_estimate || null)).catch(() => setUsage(null));
  }, [isOpen]);

  async function makeLines() {
    if (!text.trim()) return;
    setBusy(true); setError('');
    try {
      const r = (await api.post('/ai/voice-lines', { text: text.trim(), doc_type: docType })).data;
      setUsage(r.usage || null);
      onLines(r);
    } catch (err) {
      const d = err?.response?.data;
      if (d?.usage) setUsage(d.usage);
      setError(d?.error || 'Could not make the lines. Please try again.');
    } finally { setBusy(false); }
  }

  const left = usage == null ? null
    : usage.addon ? 'Voice add-on is on'
    : `${usage.remaining} of ${usage.free} free voice ${docType === 'invoice' ? 'invoices' : 'estimates'} left this month`;

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Speak the Items"
      footer={<>
        <Button variant="outlined" onClick={onClose}>Cancel</Button>
        <Button onClick={makeLines} loading={busy} disabled={!text.trim() || busy}>Make lines</Button>
      </>}>
      <div className="space-y-3">
        <p className="text-sm text-muted">Say each item, how many, and a price if it is different. You can also say a discount, "add tax" or "no tax", and notes for the customer.</p>
        <div className="flex gap-2 items-start">
          <textarea value={text} onChange={e => setText(e.target.value)} rows={5}
            placeholder="Your words show here. You can fix them before Make lines."
            className="w-full rounded-xl border border-hairline px-3 py-2.5 text-[16px] focus:outline-none focus:ring-2 focus:ring-blue resize-none" />
          {isOpen && <MicButton continuous autoStart label="Speak" onText={t => setText(p => (p.trim() ? `${p.trim()} ${t}` : t))} />}
        </div>
        {left && <p className="text-xs text-muted">{left}</p>}
        {error && <p className="text-sm text-red-600">{error}</p>}
      </div>
    </Modal>
  );
}
