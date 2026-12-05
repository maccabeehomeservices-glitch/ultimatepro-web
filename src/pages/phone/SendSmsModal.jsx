// Send a one-off text: POST /phone/sms/send { to, body, customer_id? }.
// Android parity: PhoneViewModel.sendSms / CrmRepository.sendSms exist but NO Android
// screen calls them, so this modal is not mounted anywhere yet. Mount it where the
// owner decides, e.g.
//   <SendSmsModal isOpen={open} onClose={() => setOpen(false)} to={customer.phone} customerId={customer.id} />
//
// SENDS A REAL TEXT through Twilio. Two steps: compose, then confirm. Server requires jobs:full.
import { useState, useEffect } from 'react';
import { Modal, Button, Input } from '../../components/ui';
import { useSnackbar } from '../../components/ui/Snackbar';
import { useAuth } from '../../hooks/useAuth';
import { formatPhone } from '../../lib/api';
import { phoneExtraApi, phoneErrorMessage } from '../../lib/api-phone-extra';

export default function SendSmsModal({ isOpen, onClose, to = '', customerId = null, onSent }) {
  const { showSnack } = useSnackbar();
  const { can } = useAuth();
  const [number, setNumber] = useState(to);
  const [body, setBody] = useState('');
  const [step, setStep] = useState('compose'); // compose | confirm
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (isOpen) { setNumber(to || ''); setBody(''); setStep('compose'); }
  }, [isOpen, to]);

  const allowed = can('jobs', 'full');
  const canContinue = allowed && number.trim() && body.trim();

  function close() { if (!sending) onClose?.(); }

  async function send() {
    setSending(true);
    try {
      await phoneExtraApi.sendSms(number.trim(), body.trim(), customerId);
      showSnack('Text sent');
      onSent?.();
      onClose?.();
    } catch (err) {
      showSnack(phoneErrorMessage(err, 'Could not send text'), 'error');
    } finally {
      setSending(false);
    }
  }

  return (
    <Modal isOpen={isOpen} onClose={close} title={step === 'confirm' ? 'Send this text?' : 'Send Text'}>
      {step === 'compose' ? (
        <div className="space-y-3">
          {!allowed && (
            <p className="text-sm text-[#DC2626]">You need full Jobs access to send texts.</p>
          )}
          <Input label="To" type="tel" value={number} onChange={(e) => setNumber(e.target.value)}
            placeholder="Phone number" className="text-[16px]" />
          <div>
            <label className="block text-[12px] font-medium text-muted mb-1">Message</label>
            <textarea
              value={body}
              onChange={(e) => setBody(e.target.value)}
              rows={4}
              placeholder="Type a message..."
              className="w-full rounded-[11px] border border-hairline px-3 py-2.5 min-h-[88px] text-[16px] text-ink placeholder-muted bg-card focus:outline-none focus:ring-2 focus:ring-blue focus:border-transparent"
            />
          </div>
          <div className="flex gap-3">
            <Button variant="outlined" className="flex-1" onClick={close}>Cancel</Button>
            <Button className="flex-1" onClick={() => setStep('confirm')} disabled={!canContinue}>Review</Button>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <p className="text-sm text-ink">
            This sends a real text message to <span className="font-semibold">{formatPhone(number) || number}</span>:
          </p>
          <p className="text-sm text-muted bg-background rounded-[11px] p-3 whitespace-pre-wrap">{body}</p>
          <div className="flex gap-3">
            <Button variant="outlined" className="flex-1" onClick={() => setStep('compose')} disabled={sending}>Back</Button>
            <Button className="flex-1" onClick={send} loading={sending}>Send text</Button>
          </div>
        </div>
      )}
    </Modal>
  );
}
