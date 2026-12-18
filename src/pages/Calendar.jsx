import { useState, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { format, startOfMonth, endOfMonth, startOfWeek, endOfWeek, addDays, addMonths, subMonths, isSameMonth, isSameDay, parseISO } from 'date-fns';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { UpCalendar } from '../components/ui/icons';
import { useGet } from '../hooks/useApi';
import { Modal, LoadingSpinner, Badge } from '../components/ui';
import { statusColor } from '../lib/api';
import { formatInJobZone } from '../lib/timezone';

// David 2026-12-11 (QA#119): weeks start on Monday on every calendar, same as Android.
const DAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function buildCalendarDays(currentMonth) {
  const start = startOfWeek(startOfMonth(currentMonth), { weekStartsOn: 1 });
  const end = endOfWeek(endOfMonth(currentMonth), { weekStartsOn: 1 });
  const days = [];
  let day = start;
  while (day <= end) {
    days.push(day);
    day = addDays(day, 1);
  }
  return days;
}

export default function Calendar() {
  const navigate = useNavigate();
  const { canDo } = useAuth();
  const [currentMonth, setCurrentMonth] = useState(new Date());
  const [selectedDay, setSelectedDay] = useState(null);
  const touchStart = useRef(null);

  const from = format(startOfMonth(currentMonth), 'yyyy-MM-dd');
  const to = format(endOfMonth(currentMonth), 'yyyy-MM-dd');
  const { data, loading } = useGet(`/jobs?from=${from}&to=${to}&limit=200`, [from, to]);

  const schedules = data?.jobs || data?.schedules || (Array.isArray(data) ? data : []);

  function getJobsForDay(day) {
    return schedules.filter((s) => {
      const d = s.scheduled_start ? formatInJobZone(s.scheduled_start, s, 'yyyy-MM-dd')
        : s.scheduled_date || s.date || s.start_date;
      if (!d) return false;
      try { return isSameDay(parseISO(d), day); } catch { return false; }
    });
  }

  function handleTouchStart(e) {
    touchStart.current = e.touches[0].clientX;
  }

  function handleTouchEnd(e) {
    if (touchStart.current == null) return;
    const diff = touchStart.current - e.changedTouches[0].clientX;
    if (Math.abs(diff) > 50) {
      if (diff > 0) setCurrentMonth((m) => addMonths(m, 1));
      else setCurrentMonth((m) => subMonths(m, 1));
    }
    touchStart.current = null;
  }

  const days = buildCalendarDays(currentMonth);
  const selectedJobs = selectedDay ? getJobsForDay(selectedDay) : [];

  return (
    <div className="p-4 max-w-3xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between mb-4">
        <button onClick={() => setCurrentMonth((m) => subMonths(m, 1))} className="p-2 rounded-xl hover:bg-background min-h-[44px] min-w-[44px] flex items-center justify-center text-ink">
          <ChevronLeft size={20} />
        </button>
        <h2 className="text-lg font-bold text-ink">{format(currentMonth, 'MMMM yyyy')}</h2>
        <button onClick={() => setCurrentMonth((m) => addMonths(m, 1))} className="p-2 rounded-xl hover:bg-background min-h-[44px] min-w-[44px] flex items-center justify-center text-ink">
          <ChevronRight size={20} />
        </button>
      </div>

      {/* Day names */}
      <div className="grid grid-cols-7 mb-1">
        {DAY_NAMES.map((d) => (
          <div key={d} className="text-center text-xs font-medium text-muted py-1">{d}</div>
        ))}
      </div>

      {/* Calendar grid */}
      <div
        className="grid grid-cols-7 border border-hairline rounded-2xl overflow-hidden"
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
      >
        {days.map((day, i) => {
          const dayJobs = getJobsForDay(day);
          const isCurrentMonth = isSameMonth(day, currentMonth);
          const isSelected = selectedDay && isSameDay(day, selectedDay);
          const isToday = isSameDay(day, new Date());
          return (
            <button
              key={i}
              onClick={() => setSelectedDay(isSameDay(day, selectedDay) ? null : day)}
              className={`min-h-[52px] p-1.5 flex flex-col items-center border-r border-b border-hairline last:border-r-0 transition-colors ${
                isSelected ? 'bg-blue-50' : isToday ? 'bg-amber-50' : 'bg-card hover:bg-background'
              } ${!isCurrentMonth ? 'opacity-40' : ''}`}
            >
              <span className={`text-xs font-medium w-6 h-6 flex items-center justify-center rounded-full ${isToday ? 'bg-blue text-white' : 'text-ink'}`}>
                {format(day, 'd')}
              </span>
              {dayJobs.length > 0 && (
                <div className="flex gap-0.5 flex-wrap justify-center mt-0.5">
                  {dayJobs.slice(0, 3).map((job, idx) => (
                    <span key={idx} className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: statusColor(job.status) }} />
                  ))}
                </div>
              )}
            </button>
          );
        })}
      </div>

      {loading && <LoadingSpinner />}

      {/* Selected day modal */}
      <Modal
        isOpen={Boolean(selectedDay)}
        onClose={() => setSelectedDay(null)}
        title={selectedDay ? format(selectedDay, 'EEEE, MMMM d') : ''}
      >
        <div className="space-y-2">
          {selectedJobs.length === 0 ? (
            <div className="text-center py-6 text-muted">
              <UpCalendar size={32} className="mx-auto mb-2 opacity-50" />
              <p>No jobs scheduled for this day.</p>
            </div>
          ) : (
            selectedJobs.map((job) => (
              <div
                key={job.id || job._id}
                className="flex items-center gap-2 p-3 rounded-xl bg-background"
              >
                <button
                  onClick={() => { setSelectedDay(null); navigate(`/jobs/${job.id || job._id}`); }}
                  className="flex-1 text-left"
                >
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="font-medium text-ink text-sm">{job.title || job.job_title}</p>
                      <p className="text-xs text-muted">{([job.cust_first, job.cust_last].filter(Boolean).join(' ') || job.customer_name) || job.customer?.name}</p>
                      {/* P2.19: scheduled time / arrival window */}
                      {job.scheduled_start && (
                        <p className="text-xs text-blue font-medium">
                          {job.scheduled_end && job.scheduled_end !== job.scheduled_start
                            ? `${formatInJobZone(job.scheduled_start, job, 'h:mm a')} – ${formatInJobZone(job.scheduled_end, job, 'h:mm a')}`
                            : formatInJobZone(job.scheduled_start, job, 'h:mm a')}
                        </p>
                      )}
                    </div>
                    <Badge status={job.status} label={job.status?.replace(/_/g, ' ')} />
                  </div>
                </button>
                <button
                  onClick={() => { setSelectedDay(null); navigate(`/jobs/${job.id || job._id}/edit`); }}
                  className="text-xs text-blue font-medium px-2 py-1 rounded-lg hover:bg-blue-50 min-h-[36px] whitespace-nowrap"
                >
                  Edit
                </button>
              </div>
            ))
          )}
          {canDo('create_jobs') && <button
            onClick={() => {
              const dateStr = selectedDay ? format(selectedDay, 'yyyy-MM-dd') : '';
              setSelectedDay(null);
              navigate(`/jobs/new?date=${dateStr}`);
            }}
            className="w-full py-3 bg-blue text-white rounded-xl text-sm font-medium min-h-[44px] mt-2"
          >
            + New Job on This Day
          </button>}
        </div>
      </Modal>
    </div>
  );
}
