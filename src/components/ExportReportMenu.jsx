import { useEffect, useRef, useState } from 'react';
import { UpExport, UpChevronDown } from './ui/icons';
import { useSnackbar } from './ui/Snackbar';
import { Button } from './ui';
import { useAuth } from '../hooks/useAuth';

// P2.10: fall back to localhost (matches src/lib/api.js), not a hardcoded prod URL,
// so staging/self-host builds never leak to prod for report-export downloads.
const BACKEND_URL =
  import.meta.env.VITE_API_URL || 'http://localhost:3000';

/**
 * PDF / CSV / HTML export menu for actor-report screens.
 *
 * Uses fetch + Authorization header + blob URL so the backend GET handler's
 * JWT-only auth keeps working. Avoids putting the token in a query string
 * (auth middleware only reads `Authorization: Bearer ...`).
 *
 * Props:
 *  - actorType: 'tech' | 'roster' | 'source' | 'self' | 'partner'
 *  - actorId  : UUID; ignored when actorType === 'self'
 *  - period   : { from, to }
 */
export default function ExportReportMenu({ actorType, actorId, period }) {
  const { showSnack } = useSnackbar();
  const { canDo } = useAuth();
  const [open, setOpen] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const menuRef = useRef(null);

  useEffect(() => {
    function handleClickOutside(e) {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  function buildUrl(format) {
    const base =
      actorType === 'self'
        ? `${BACKEND_URL}/api/reports/self`
        : `${BACKEND_URL}/api/reports/${actorType}/${actorId}`;
    const params = new URLSearchParams({
      format,
      from: period.from,
      to: period.to,
    });
    return `${base}?${params.toString()}`;
  }

  function extFor(format) {
    if (format === 'pdf')  return 'pdf';
    if (format === 'csv')  return 'csv';
    return 'html';
  }

  async function download(format) {
    setOpen(false);
    if (downloading) return;
    setDownloading(true);
    try {
      const token = localStorage.getItem('up_token');
      const res = await fetch(buildUrl(format), {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const txt = await res.text().catch(() => '');
        throw new Error(`HTTP ${res.status}: ${txt.slice(0, 120) || res.statusText}`);
      }
      const blob = await res.blob();
      const blobUrl = URL.createObjectURL(blob);

      if (format === 'html') {
        // Inline view in new tab
        window.open(blobUrl, '_blank', 'noopener');
        // Browser holds the URL alive until the new tab loads
        setTimeout(() => URL.revokeObjectURL(blobUrl), 60_000);
      } else {
        const a = document.createElement('a');
        a.href = blobUrl;
        a.download = `${actorType}-report-${period.from}-to-${period.to}.${extFor(format)}`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(blobUrl);
      }
    } catch (err) {
      showSnack(`Export failed: ${err.message}`, 'error');
    } finally {
      setDownloading(false);
    }
  }

  // Hidden without the "Export (PDF / CSV)" switch; the server refuses it too.
  if (!canDo('export_data')) return null;
  return (
    <div className="relative" ref={menuRef}>
      <Button
        type="button"
        variant="ghost"
        onClick={() => setOpen((o) => !o)}
        disabled={downloading}
      >
        <UpExport size={16} />
        {downloading ? 'Exporting…' : 'Export'}
        <UpChevronDown size={14} />
      </Button>

      {open && (
        <div className="absolute right-0 top-full mt-1 bg-card border border-hairline rounded-xl shadow-lg z-20 min-w-[160px] overflow-hidden">
          <Button
            type="button"
            variant="ghost"
            onClick={() => download('pdf')}
            className="w-full justify-start text-left px-4 py-3"
          >
            Download PDF
          </Button>
          <Button
            type="button"
            variant="ghost"
            onClick={() => download('csv')}
            className="w-full justify-start text-left px-4 py-3 border-t border-hairline"
          >
            Download CSV
          </Button>
          <Button
            type="button"
            variant="ghost"
            onClick={() => download('html')}
            className="w-full justify-start text-left px-4 py-3 border-t border-hairline"
          >
            View HTML
          </Button>
        </div>
      )}
    </div>
  );
}
