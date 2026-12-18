import { useEffect, useRef, useState } from 'react';
import { UpExport, UpChevronDown } from './ui/icons';
import { Button } from './ui';
import { useAuth } from '../hooks/useAuth';

/**
 * Export button with a PDF or CSV choice (David 2026-12-17: "PDF or CSV ... that you can pick from").
 * Hidden unless the person has the "Export (PDF / CSV)" switch; the server refuses it too.
 * onExport(format) receives 'pdf' or 'csv'. Android twin: ExportChoiceButton.
 */
export default function ExportChoice({ onExport, busy = false, label = 'Export' }) {
  const { canDo } = useAuth();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    const close = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);
  if (!canDo('export_data')) return null;
  const pick = (f) => { setOpen(false); onExport(f); };
  return (
    <div className="relative inline-block" ref={ref}>
      <Button type="button" variant="ghost" onClick={() => setOpen(o => !o)} disabled={busy}>
        <UpExport size={16} /> {busy ? 'Exporting...' : label} <UpChevronDown size={14} />
      </Button>
      {open && (
        <div className="absolute right-0 top-full mt-1 bg-card border border-hairline rounded-xl shadow-lg z-20 min-w-[160px] overflow-hidden">
          <Button type="button" variant="ghost" onClick={() => pick('pdf')} className="w-full justify-start text-left px-4 py-3">
            Download PDF
          </Button>
          <Button type="button" variant="ghost" onClick={() => pick('csv')} className="w-full justify-start text-left px-4 py-3 border-t border-hairline">
            Download CSV
          </Button>
        </div>
      )}
    </div>
  );
}
