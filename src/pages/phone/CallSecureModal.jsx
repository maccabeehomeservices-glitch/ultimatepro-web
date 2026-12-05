// Call Secure (number masking): POST /phone/mask { job_id }.
// Android parity: PhoneViewModel.activateCallSecure / CrmRepository.activateCallSecure
// exist but NO Android screen calls them, so this modal is not mounted anywhere yet.
// Mount it where the owner decides, e.g. on Job Detail:
//   <CallSecureModal isOpen={open} onClose={() => setOpen(false)} jobId={job.id} />
//
// SENDS TWO REAL TEXTS through Twilio (one to the assigned tech, one to the customer)
// and logs a masked call session. Confirm-only, there is nothing to fill in.
import { useState } from 'react';
import { Modal, Button } from '../../components/ui';
import { useSnackbar } from '../../components/ui/Snackbar';
import { formatPhone } from '../../lib/api';
import { phoneExtraApi, phoneErrorMessage } from '../../lib/api-phone-extra';

export default function CallSecureModal({ isOpen, onClose, jobId, onActivated }) {
  const { showSnack } = useSnackbar();
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState(null);

  function close() {
    if (sending) return;
    setResult(null);
    onClose?.();
  }

  async function activate() {
    if (!jobId) return;
    setSending(true);
    try {
      const res = await phoneExtraApi.activateCallSecure(jobId);
      setResult(res.data || {});
      showSnack(res.data?.message || 'Call Secure activated');
      onActivated?.(res.data);
    } catch (err) {
      showSnack(phoneErrorMessage(err, 'Could not activate Call Secure'), 'error');
    } finally {
      setSending(false);
    }
  }

  return (
    <Modal isOpen={isOpen} onClose={close} title={result ? 'Call Secure active' : 'Activate Call Secure?'}>
      {result ? (
        <div className="space-y-3">
          <p className="text-sm text-ink">{result.message || 'Both parties have been notified.'}</p>
          {result.proxy_number && (
            <p className="text-sm text-muted">Masked number: <span className="font-semibold text-ink">{formatPhone(result.proxy_number)}</span></p>
          )}
          <Button className="w-full" onClick={close}>Done</Button>
        </div>
      ) : (
        <div className="space-y-3">
          <p className="text-sm text-ink">
            This sends two real text messages: one to the assigned technician and one to the customer,
            each with a masked company number so neither side sees the other's real number.
          </p>
          <div className="flex gap-3">
            <Button variant="outlined" className="flex-1" onClick={close} disabled={sending}>Cancel</Button>
            <Button className="flex-1" onClick={activate} loading={sending} disabled={!jobId}>Send texts</Button>
          </div>
        </div>
      )}
    </Modal>
  );
}
