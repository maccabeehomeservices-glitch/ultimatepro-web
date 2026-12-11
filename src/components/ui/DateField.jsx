// David 2026-12-11 (his 71 / QA#119): every calendar starts the week on MONDAY, so the
// weekend sits on the same line as its work week. The browser's native <input type="date">
// popup follows the browser locale (Sunday first in the US) and cannot be changed, so all
// date fields use this picker instead. Drop-in for <input type="date">: same value
// ("YYYY-MM-DD" or ""), onChange receives { target: { value } }, className styles the field.
import { useState } from 'react';
import { createPortal } from 'react-dom';
import {
  format, parseISO, isValid, startOfMonth, endOfMonth, startOfWeek, endOfWeek,
  addDays, addMonths, subMonths, isSameMonth, isSameDay,
} from 'date-fns';
import { ChevronLeft, ChevronRight, Calendar as CalendarIcon } from 'lucide-react';
import Button from './Button';

export const WEEK_STARTS_ON = 1; // Monday
export const WEEKDAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

const toDate = (v) => {
  if (!v) return null;
  const d = parseISO(String(v).slice(0, 10));
  return isValid(d) ? d : null;
};

export default function DateField({ value, onChange, className = '', placeholder = 'Select date', disabled = false, name }) {
  const [open, setOpen] = useState(false);
  const selected = toDate(value);
  const [month, setMonth] = useState(() => startOfMonth(selected || new Date()));

  const emit = (v) => onChange?.({ target: { value: v, name } });
  const openPicker = () => { if (disabled) return; setMonth(startOfMonth(selected || new Date())); setOpen(true); };
  const pick = (d) => { emit(format(d, 'yyyy-MM-dd')); setOpen(false); };

  const gridStart = startOfWeek(startOfMonth(month), { weekStartsOn: WEEK_STARTS_ON });
  const gridEnd = endOfWeek(endOfMonth(month), { weekStartsOn: WEEK_STARTS_ON });
  const days = [];
  for (let d = gridStart; d <= gridEnd; d = addDays(d, 1)) days.push(d);
  const today = new Date();

  return (
    <>
      <button
        type="button"
        name={name}
        disabled={disabled}
        onClick={openPicker}
        className={`${className} flex items-center justify-between gap-2 text-left bg-card disabled:opacity-60`}
      >
        <span className={selected ? 'text-ink' : 'text-muted'}>{selected ? format(selected, 'MMM d, yyyy') : placeholder}</span>
        <CalendarIcon size={16} className="text-muted flex-shrink-0" />
      </button>
      {open && createPortal(
        <div className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-black/40" onClick={() => setOpen(false)}>
          <div
            role="dialog"
            aria-label="Choose a date"
            className="w-full sm:w-[340px] bg-card rounded-t-2xl sm:rounded-2xl p-4 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-3">
              <Button variant="outlined" aria-label="Previous month" onClick={() => setMonth(subMonths(month, 1))} className="!px-3">
                <ChevronLeft size={18} />
              </Button>
              <p className="font-semibold text-ink">{format(month, 'MMMM yyyy')}</p>
              <Button variant="outlined" aria-label="Next month" onClick={() => setMonth(addMonths(month, 1))} className="!px-3">
                <ChevronRight size={18} />
              </Button>
            </div>
            <div className="grid grid-cols-7 text-center text-[11px] font-semibold text-muted mb-1">
              {WEEKDAY_LABELS.map((d) => <div key={d}>{d}</div>)}
            </div>
            <div className="grid grid-cols-7 gap-1">
              {days.map((d) => {
                const sel = selected && isSameDay(d, selected);
                const inMonth = isSameMonth(d, month);
                const isToday = isSameDay(d, today);
                return (
                  <button
                    type="button"
                    key={d.toISOString()}
                    onClick={() => pick(d)}
                    aria-label={format(d, 'EEEE, MMMM d, yyyy')}
                    className={`h-10 rounded-lg text-sm ${sel ? 'bg-blue text-white font-semibold' : isToday ? 'border border-blue text-ink' : inMonth ? 'text-ink hover:bg-background' : 'text-muted/60 hover:bg-background'}`}
                  >
                    {format(d, 'd')}
                  </button>
                );
              })}
            </div>
            <div className="flex justify-between mt-3 gap-2">
              <Button variant="outlined" onClick={() => pick(new Date())}>Today</Button>
              <div className="flex gap-2">
                {value ? (
                  <Button variant="outlined" onClick={() => { emit(''); setOpen(false); }}>Clear</Button>
                ) : null}
                <Button variant="outlined" onClick={() => setOpen(false)}>Cancel</Button>
              </div>
            </div>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
