import { useEffect, useState } from 'react';
import { Card, Toggle } from './ui';
import { useSnackbar } from './ui/Snackbar';
import { pushState, enablePush, disablePush, isIos } from '../lib/webPush';

// QA#146: "Turn on notifications on this device". Each browser or installed app is its own device.
const HELP = {
  unsupported: 'This browser cannot show notifications. Try Chrome, Edge or Firefox, or the UltimatePro app.',
  'not-configured': 'Notifications on the web are not set up yet. Use the UltimatePro app for now.',
  blocked: isIos()
    ? 'Notifications are blocked. Open iPhone Settings, Notifications, UltimatePro, and turn on Allow Notifications.'
    : 'Notifications are blocked for this site. Click the lock icon next to the address, set Notifications to Allow, then reload.',
};

export default function PushOnThisDevice() {
  const { showSnack } = useSnackbar();
  const [state, setState] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => { pushState().then(setState); }, []);

  async function toggle(on) {
    setBusy(true);
    try {
      const next = on ? await enablePush() : await disablePush();
      setState(next);
      if (on && next === 'on') showSnack('Notifications are on for this device', 'success');
      if (on && next !== 'on') showSnack('Notifications were not allowed', 'error');
    } catch {
      showSnack('Could not turn on notifications', 'error');
      setState(await pushState());
    } finally {
      setBusy(false);
    }
  }

  if (!state) return null;

  if (state === 'needs-home-screen') {
    return (
      <Card className="mb-4">
        <p className="font-medium text-ink">Get notifications on this iPhone</p>
        <ol className="text-sm text-muted mt-2 list-decimal pl-5 space-y-1">
          <li>Tap the Share button at the bottom of Safari.</li>
          <li>Tap Add to Home Screen, then Add.</li>
          <li>Open UltimatePro from the new Home Screen icon and sign in.</li>
          <li>Come back here and turn on notifications.</li>
        </ol>
      </Card>
    );
  }

  const usable = state === 'on' || state === 'off';
  return (
    <Card className="mb-4">
      <div className="flex items-center justify-between gap-3">
        <div className="flex-1 min-w-0">
          <p className="font-medium text-ink">Notifications on this device</p>
          <p className="text-sm text-muted">
            {usable ? 'Push alerts below come to this browser too.' : HELP[state]}
          </p>
        </div>
        {usable && (
          <Toggle checked={state === 'on'} disabled={busy} onChange={e => toggle(e.target.checked)} />
        )}
      </div>
    </Card>
  );
}
