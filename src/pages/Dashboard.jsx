import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useGet } from '../hooks/useApi';
import { useAuth } from '../hooks/useAuth';
import { useSnackbar } from '../components/ui/Snackbar';
import { Card, Badge, LoadingSpinner, EmptyState, Modal, Button } from '../components/ui';
import api, { timesheetsApi, jobsApi, statusColor, statusLabel } from '../lib/api';
import { DollarSign, ChevronRight, Mic, CheckCircle2, Play, Percent, Map as MapIcon } from 'lucide-react';
import { UpRefresh, UpPasteTicket, UpJobs, UpPhone } from '../components/ui/icons';
import MyOffersBanner from '../components/MyOffersBanner';
import FitText, { useFitGroup } from '../components/ui/FitText';
import MicButton, { speechSupported } from '../components/MicButton';

const MAPS_KEY = 'AIzaSyDtSGWBuiTFR5BbomG8ZFNYeiwUszkJiNQ';

function formatCurrency(amount) {
  if (amount == null) return '$0.00';
  return '$' + Number(amount).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function useGoogleMaps() {
  const [ready, setReady] = useState(!!window.google?.maps);
  useEffect(() => {
    if (window.google?.maps) { setReady(true); return; }
    const id = 'gmap-script';
    if (!document.getElementById(id)) {
      const cb = '__gmaps_cb_' + Date.now();
      window[cb] = () => { setReady(true); delete window[cb]; };
      const s = document.createElement('script');
      s.id = id;
      s.src = `https://maps.googleapis.com/maps/api/js?key=${MAPS_KEY}&callback=${cb}`;
      s.async = true;
      document.head.appendChild(s);
    }
  }, []);
  return ready;
}

function JobMap({ jobs, techs }) {
  const navigate = useNavigate();
  const mapRef = useRef(null);
  const mapInstance = useRef(null);
  const markersRef = useRef([]);

  useEffect(() => {
    if (!mapRef.current || !window.google?.maps) return;
    if (!mapInstance.current) {
      mapInstance.current = new window.google.maps.Map(mapRef.current, {
        zoom: 10,
        center: { lat: 36.8529, lng: -75.9780 }, // same default as Android
        disableDefaultUI: true,
        zoomControl: true,
        styles: [{ featureType: 'poi', elementType: 'labels', stylers: [{ visibility: 'off' }] }],
      });
    }

    // Clear old markers
    markersRef.current.forEach(m => m.setMap(null));
    markersRef.current = [];

    const bounds = new window.google.maps.LatLngBounds();
    let placed = 0;

    function placeJobMarker(job, pos) {
      const color = statusColor(job.status);
      const mismatch = job.address_verified === false || !!job.pin_approx;
      const customerName = `${job.cust_first || ''} ${job.cust_last || ''}`.trim() || 'No customer';
      const marker = new window.google.maps.Marker({
        position: pos,
        map: mapInstance.current,
        title: job.title || job.job_title || 'Job',
        icon: {
          path: window.google.maps.SymbolPath.CIRCLE,
          scale: 8,
          fillColor: color,
          fillOpacity: 1,
          strokeColor: mismatch ? '#F59E0B' : '#fff',
          strokeWeight: mismatch ? 3 : 2,
        },
      });
      marker.addListener('click', () => {
        const iw = new window.google.maps.InfoWindow({
          content: `
            <div style="min-width:180px;font-family:system-ui;padding:4px">
              <div style="font-weight:700;font-size:13px">${job.job_number || ''}</div>
              <div style="font-size:12px;margin:2px 0">${job.title || job.job_title || 'Untitled'}</div>
              <div style="font-size:11px;color:#666">${customerName}</div>
              <div style="display:inline-block;padding:2px 6px;border-radius:10px;font-size:10px;font-weight:600;color:white;background:${color};margin-top:4px">
                ${statusLabel(job.status)}
              </div>
              ${job.pin_approx ? '<div style="font-size:10px;color:#D97706;margin-top:4px" data-testid="pin-approx">Approximate: on the street, not the house</div>' : mismatch ? '<div style="font-size:10px;color:#D97706;margin-top:4px">⚠️ Address may be inaccurate</div>' : ''}
              <div style="margin-top:6px">
                <a href="/jobs/${job.id || job._id}" style="color:#1A73E8;font-size:11px;font-weight:600;text-decoration:none">Open Job →</a>
              </div>
            </div>`
        });
        iw.open(mapInstance.current, marker);
      });
      markersRef.current.push(marker);
      bounds.extend(pos);
      placed++;
      if (placed === 1) mapInstance.current.setCenter(pos);
    }

    // David 2026-12-23: every job with a pin, at its stored pin. The server sets pins from the job's
    // address (no lookups here: a guess from part of an address put pins in the wrong place).
    jobs.forEach(job => {
      if (job.lat == null || job.lng == null) return;
      placeJobMarker(job, { lat: parseFloat(job.lat), lng: parseFloat(job.lng) });
    });

    // Tech markers (from GPS live) — always use stored coords
    techs.forEach(tech => {
      if (!tech.lat || !tech.lng) return;
      const pos = { lat: Number(tech.lat), lng: Number(tech.lng) };
      const name = `${tech.first_name || ''} ${tech.last_name || ''}`.trim() || tech.name || 'Tech';
      const marker = new window.google.maps.Marker({
        position: pos,
        map: mapInstance.current,
        title: name,
        icon: {
          path: window.google.maps.SymbolPath.CIRCLE,
          scale: 10,
          fillColor: '#34A853',
          fillOpacity: 1,
          strokeColor: '#fff',
          strokeWeight: 2,
        },
      });
      markersRef.current.push(marker);
    });
  }, [jobs, techs]);

  // Handle SPA navigation from InfoWindow links
  useEffect(() => {
    function handleClick(e) {
      const link = e.target.closest('a[href^="/jobs/"]');
      if (link) {
        e.preventDefault();
        navigate(link.getAttribute('href'));
      }
    }
    document.addEventListener('click', handleClick);
    return () => document.removeEventListener('click', handleClick);
  }, [navigate]);

  return (
    <div
      ref={mapRef}
      className="w-full rounded-2xl overflow-hidden border border-hairline"
      style={{ height: 'clamp(300px, 40vw, 400px)' }}
    />
  );
}

export default function Dashboard() {
  const { user, canDo } = useAuth();
  const navigate = useNavigate();
  const { showSnack } = useSnackbar();
  const [pasteModal, setPasteModal] = useState(false);
  const kpiValues = useFitGroup();   // the stat card numbers end up one size
  const kpiTitles = useFitGroup();   // and so do their labels
  const [pasteText, setPasteText] = useState('');
  const [pasteLoading, setPasteLoading] = useState(false);
  const [pasteError, setPasteError] = useState(null);
  // Voice to job: the same Paste Ticket box and route, filled by speaking (browser speech to text).
  const [pasteVoice, setPasteVoice] = useState(false);
  const [listening, setListening] = useState(false);
  const mapsReady = useGoogleMaps();

  const [refreshing, setRefreshing] = useState(false);
  const [clockedIn, setClockedIn] = useState(false);
  const [clockLoading, setClockLoading] = useState(false);

  const { data: dashData, loading: dashLoading, refetch: refetchDash } = useGet('/reports/dashboard');
  const { data: jobsData, loading: jobsLoading, refetch: refetchJobs } = useGet(
    '/jobs?status=scheduled,en_route,in_progress,unscheduled,follow_up&page=1&limit=50'
  );
  // David 2026-12-23: the map = active jobs with a pin (the server sets pins from the address);
  // its label is the server's count, the same number Android shows.
  const { data: mapData, refetch: refetchMap } = useGet(
    '/jobs?status=scheduled,en_route,in_progress,unscheduled,follow_up&has_pin=true&page=1&limit=500'
  );
  // David 2026-12-23: "N jobs need an address fix" under the map: active jobs with no pin.
  const { data: fixData, refetch: refetchFix } = useGet(
    '/jobs?status=scheduled,en_route,in_progress,unscheduled,follow_up&has_pin=false&page=1&limit=500'
  );
  const [showFix, setShowFix] = useState(false);
  const { data: gpsData, refetch: refetchGps } = useGet('/gps/live');
  const { data: dueSoonData, refetch: refetchDueSoon } = useGet('/memberships/due-soon');

  useEffect(() => {
    timesheetsApi.getStatus()
      .then(r => setClockedIn(r.data?.clocked_in || false))
      .catch(() => {});
  }, []);

  // Auto-refresh every 60 seconds
  useEffect(() => {
    const interval = setInterval(() => {
      refetchDash(); refetchJobs(); refetchMap(); refetchFix(); refetchGps(); refetchDueSoon();
    }, 60000);
    return () => clearInterval(interval);
  }, []);

  // Pre-fill paste textarea from clipboard when modal opens (desktop convenience).
  // Mobile / permission-denied silently no-ops, user pastes manually.
  useEffect(() => {
    if (pasteModal && !pasteVoice) {
      navigator.clipboard?.readText?.()
        .then(text => { if (text) setPasteText(text); })
        .catch(() => {});
    }
  }, [pasteModal]);

  function handleRefresh() {
    setRefreshing(true);
    refetchDash(); refetchJobs(); refetchMap(); refetchFix(); refetchGps(); refetchDueSoon();
    setTimeout(() => setRefreshing(false), 1500);
  }

  // QA#114: clocking out asks first, same as Android ("Clock out now?").
  const [confirmClockOut, setConfirmClockOut] = useState(false);
  async function toggleClock() {
    if (clockedIn && !confirmClockOut) { setConfirmClockOut(true); return; }
    setConfirmClockOut(false);
    setClockLoading(true);
    try {
      if (clockedIn) {
        await timesheetsApi.clockOut();
        setClockedIn(false);
        showSnack('Clocked out!', 'success');
      } else {
        await timesheetsApi.clockIn();
        setClockedIn(true);
        showSnack('Clocked in!', 'success');
      }
    } catch (err) {
      showSnack(err.response?.data?.error || 'Failed', 'error');
    } finally {
      setClockLoading(false);
    }
  }

  const raw = dashData || {};
  // /reports/dashboard returns:
  //   revenue: { total_collected, today, this_month, last_month, payment_count }
  //   jobs:    { total, completed, cancelled, in_progress, scheduled, completion_rate_pct }
  //   calls:   { total_calls, inbound, outbound, missed, avg_duration_sec }
  //   second_chance: { total, booked, recovery_rate_pct }
  // No invoices block today; the "Open Invoices" card has been replaced
  // with completion rate (which the endpoint already returns).
  const monthRevenue    = raw?.revenue?.this_month || raw?.revenue?.total_collected || 0;
  // David 2026-12-23: Jobs Today = the jobs on today's list in the Jobs tab; Completed and
  // Completion Rate = this month (from the 1st), like Reports. Server: reports/dashboard "home".
  const home            = raw?.home;
  const jobsToday       = home ? home.jobs_today : (raw?.jobs?.total || 0);
  const completedMonth  = home ? home.completed_this_month : (raw?.jobs?.completed || 0);
  const ratePct         = home ? home.completion_rate_this_month_pct : raw?.jobs?.completion_rate_pct;
  const completionRate  = `${ratePct == null ? 0 : Number(ratePct) % 1 === 0 ? Number(ratePct) : Number(ratePct).toFixed(1)}%`;
  // David 2026-12-23: jobs being worked on right now (no date window); older servers: the old field.
  const inProgress      = raw?.home?.in_progress_now ?? raw?.jobs?.in_progress ?? 0;
  const missedCalls     = raw?.calls?.missed || 0;
  const secondChance    = raw?.second_chance?.total || 0;

  const activeJobs  = jobsData?.jobs  || (Array.isArray(jobsData) ? jobsData : []);
  const mapJobs     = mapData?.jobs || [];
  const mapCount    = Number(mapData?.total ?? mapJobs.length);
  const fixJobs     = fixData?.jobs || [];
  const fixCount    = Number(fixData?.pagination?.total ?? fixData?.total ?? fixJobs.length);
  // QA#115: /gps/live lists every active technician; "active" here = has a ping in the last
  // 5 minutes (lat/lng present), same as Android.
  const activeTechs = (gpsData?.techs  || gpsData?.technicians || (Array.isArray(gpsData) ? gpsData : []))
    .filter(t => t.lat != null && t.lng != null);
  const dueSoon     = dueSoonData?.memberships || (Array.isArray(dueSoonData) ? dueSoonData : []);

  async function handleParseTicket() {
    if (!pasteText.trim()) return;
    setPasteLoading(true);
    setPasteError(null);
    try {
      const res = await jobsApi.parseTicket(pasteText);
      const parsed = res.data?.job || res.data || {};
      const phoneList = Array.isArray(parsed.phone_numbers) ? parsed.phone_numbers : [];
      const hasAnyData =
        ['job_title', 'job_description', 'leftover_notes', 'customer_name', 'phone', 'email', 'address', 'city']
          .some(k => parsed[k] !== null && parsed[k] !== undefined && String(parsed[k]).trim() !== '')
        || phoneList.some(p => p && String(p).trim() !== '');
      if (!hasAnyData) {
        setPasteError("Couldn't extract any job details from the text. Please paste a clearer ticket.");
        return;
      }
      setPasteModal(false);
      setPasteText('');
      navigate('/jobs/new', { state: { parsedData: parsed } });
    } catch (err) {
      setPasteError(err?.response?.data?.error || 'Failed to parse ticket');
    } finally {
      setPasteLoading(false);
    }
  }

  function handlePasteTicket() {
    setPasteText('');
    setPasteError(null);
    setPasteVoice(false);
    setPasteModal(true);
  }

  function handleVoiceJob() {
    setPasteText('');
    setPasteError(null);
    setPasteVoice(true);
    setPasteModal(true);
  }

  return (
    <div className="p-4 space-y-6 max-w-5xl mx-auto pb-24">
      {/* David's 84: auto dispatch offers for this person / company */}
      <MyOffersBanner />
      {/* Greeting */}
      <div className="flex items-center justify-between">
        <div className="min-w-0 flex-1">
          <FitText as="h2" className="text-xl font-bold text-ink">
            Hello, {user?.first_name || 'there'} 👋
          </FitText>
          <FitText className="text-muted text-sm">{raw?.scope === 'own' ? 'Your numbers and your jobs.' : "Here's what's happening today."}</FitText>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={toggleClock}
            disabled={clockLoading}
            className={`w-10 h-10 rounded-full flex items-center justify-center transition-colors text-base disabled:opacity-50 ${
              clockedIn ? 'bg-blue text-white' : 'bg-hairline text-muted'
            }`}
            title={clockedIn ? 'Clock Out' : 'Clock In'}
          >
            🕐
          </button>
          <button
            onClick={handleRefresh}
            className="p-2 rounded-xl hover:bg-background min-h-[44px] min-w-[44px] flex items-center justify-center text-muted"
          >
            <UpRefresh size={20} className={refreshing ? 'animate-spin' : ''} />
          </button>
        </div>
      </div>

      {/* 2nd Chance banner */}
      {secondChance > 0 && (
        <button
          onClick={() => navigate('/phone')}
          className="w-full bg-orange-50 border border-orange-200 rounded-2xl px-4 py-3 flex items-center justify-between text-left"
        >
          <div>
            <p className="font-semibold text-orange-800 text-sm">{secondChance} 2nd Chance Lead{secondChance !== 1 ? 's' : ''}</p>
            <p className="text-xs text-orange-600">Follow up with missed callers who called more than once</p>
          </div>
          <ChevronRight size={18} className="text-orange-500 flex-shrink-0" />
        </button>
      )}

      {/* Stats cards */}
      {dashLoading ? (
        <LoadingSpinner />
      ) : (
        // David 2026-12-23: the same six cards as Android, same order and names; small, 3 per row on a
        // phone too, so the map sits right under them. Desktop keeps its size (md: classes).
        // At most 3 per row; a column is never narrower than 4.8rem, so only very large phone text on a
        // small phone drops to 2 per row instead of cutting a word. Normal and larger text keep 3.
        <div data-testid="home-cards" className="grid grid-cols-[repeat(auto-fit,minmax(max(4.8rem,calc((100%_-_1rem)/3)),1fr))] md:grid-cols-3 gap-2 md:gap-3">
          {[
            { label: 'Revenue', value: raw?.money_hidden ? 'Hidden' : formatCurrency(monthRevenue), icon: DollarSign, bg: 'bg-green-50', fg: 'text-green-600' },
            { label: 'Jobs Today', value: jobsToday, icon: UpJobs, bg: 'bg-blue-50', fg: 'text-blue' },
            { label: 'Completed', value: completedMonth, icon: CheckCircle2, bg: 'bg-emerald-50', fg: 'text-emerald-600' },
            { label: 'In Progress', value: inProgress, icon: Play, bg: 'bg-orange-50', fg: 'text-orange-500' },
            { label: 'Missed Calls', value: missedCalls, icon: UpPhone, bg: 'bg-red-50', fg: 'text-red-500', to: '/phone' },
            { label: 'Completion Rate', value: completionRate, icon: Percent, bg: 'bg-amber-50', fg: 'text-amber-600' },
          ].map(({ label, value, icon: Icon, bg, fg, to }) => (
            <Card key={label} onClick={to ? () => navigate(to) : undefined} className="!p-3 md:!p-4">
              <div className="flex flex-col gap-0.5 md:gap-1 min-w-0">
                <div className={`p-1.5 md:p-2 ${bg} rounded-lg w-fit`}>
                  <Icon size={16} className={fg} />
                </div>
                <FitText group={kpiValues} minScale={0.4} className="text-lg md:text-2xl font-bold text-ink mt-1">{value}</FitText>
                <FitText group={kpiTitles} className="text-xs text-muted">{label}</FitText>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Memberships due soon */}
      {dueSoon.length > 0 && (
        <div>
          <div className="flex items-center justify-between mb-3">
            <h3 className="font-semibold text-ink">Memberships Due Soon</h3>
            <Button variant="outlined" onClick={() => navigate('/settings/membership-plans')}>
              View all
            </Button>
          </div>
          <Card>
            <div className="divide-y divide-hairline">
              {dueSoon.slice(0, 3).map((m, i) => (
                <button
                  key={m.id || m._id || i}
                  onClick={() => navigate(`/customers/${m.customer_id}`)}
                  className="w-full flex items-center justify-between py-3 first:pt-0 last:pb-0 text-left"
                >
                  <div>
                    <p className="text-sm font-medium text-ink">{`${m.first_name || ''} ${m.last_name || ''}`.trim() || 'No customer'}</p>
                    <p className="text-xs text-muted">{m.plan_name || 'Membership'}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-xs font-semibold text-amber-600">
                      {m.next_job_date ? new Date(m.next_job_date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : '-'}
                    </p>
                    <ChevronRight size={14} className="text-muted ml-auto mt-0.5" />
                  </div>
                </button>
              ))}
            </div>
          </Card>
        </div>
      )}

      {/* Map: always shown, like Android (David 2026-12-17: a tech's Home had no map). It holds the
          active jobs he can see: his own, or every job with "See all jobs". David 2026-12-23: right
          under the cards like Android, and one way to the full map, the map icon on the map. */}
      {mapsReady && (
        <div className="relative" data-testid="home-map">
          <JobMap jobs={mapJobs} techs={activeTechs} />
          {mapCount > 0 && (
            <span data-testid="map-count" className="absolute top-2 left-2 rounded-lg bg-card/90 px-2 py-1 text-sm font-medium text-ink pointer-events-none">
              {mapCount} active job{mapCount !== 1 ? 's' : ''}
            </span>
          )}
          <Button variant="outlined" onClick={() => navigate('/live-map')} aria-label="Full map" title="Full map"
            className="!absolute top-1 right-1 !px-3">
            <MapIcon size={20} aria-hidden="true" />
          </Button>
        </div>
      )}
      {mapsReady && fixCount > 0 && (
        <button type="button" onClick={() => setShowFix(true)} data-testid="address-fix-line"
          className="-mt-3 text-left text-sm font-medium text-orange-700 underline underline-offset-2 min-h-[44px]">
          {fixCount} job{fixCount !== 1 ? 's need' : ' needs'} an address fix
        </button>
      )}
      <Modal isOpen={showFix} onClose={() => setShowFix(false)} title="Jobs that need an address fix">
        <p className="text-sm text-muted mb-3">These active jobs are not on the map. Fix the address and the pin appears.</p>
        <div className="divide-y divide-hairline" data-testid="address-fix-list">
          {fixJobs.map(j => (
            <button key={j.id} type="button" onClick={() => { setShowFix(false); navigate(`/jobs/${j.id}`); }}
              className="w-full text-left py-3 min-h-[44px]">
              <div className="font-semibold text-ink">{j.job_number}{j.cust_first || j.cust_last ? ` · ${[j.cust_first, j.cust_last].filter(Boolean).join(' ')}` : ''}</div>
              <div className="text-sm text-muted">{[j.address, j.city, j.state, j.zip].filter(Boolean).join(', ') || 'No address'}</div>
              <div className="text-xs text-orange-700">{j.address_issue === 'incomplete' ? 'Address is missing a part (street, city or ZIP)' : 'Address not found'}</div>
            </button>
          ))}
        </div>
      </Modal>

      {/* Active Techs */}
      {activeTechs.length > 0 && (
        <div>
          <h3 className="font-semibold text-ink mb-3">Active Techs</h3>
          <div className="flex gap-3 overflow-x-auto pb-2">
            {activeTechs.map((tech, i) => {
              const name = `${tech.first_name || ''} ${tech.last_name || ''}`.trim() || tech.name || 'Tech';
              return (
                <div key={tech.id || tech._id || i} className="flex-shrink-0 bg-card rounded-2xl shadow px-4 py-3 min-w-[140px]">
                  <div className="w-8 h-8 rounded-full bg-blue text-white flex items-center justify-center text-sm font-semibold mb-2">
                    {name[0]?.toUpperCase() || '?'}
                  </div>
                  <p className="font-medium text-sm text-ink truncate">{name}</p>
                  {tech.current_job_title && <p className="text-xs text-muted truncate">{tech.current_job_title}</p>}
                  {tech.last_updated && <p className="text-xs text-gray-300 mt-0.5">Updated {tech.last_updated}</p>}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Active Jobs */}
      <div>
        <div className="flex items-center justify-between mb-3">
          <h3 className="font-semibold text-ink">Active Jobs</h3>
          <Button variant="outlined" onClick={() => navigate('/jobs')}>
            View all
          </Button>
        </div>
        {jobsLoading ? (
          <LoadingSpinner />
        ) : activeJobs.length === 0 ? (
          <EmptyState
            icon={UpJobs}
            title="No active jobs"
            description="Jobs that are scheduled or in progress will appear here."
          />
        ) : (
          <div className="space-y-2">
            {activeJobs.map((job) => (
              <Card key={job.id || job._id} onClick={() => navigate(`/jobs/${job.id || job._id}`)}>
                <div className="flex items-start justify-between gap-3">
                  <div className="flex-1 min-w-0">
                    <p className="font-medium text-ink truncate">
                      {job.title || job.job_title || 'Untitled Job'}
                    </p>
                    <p className="text-sm text-muted truncate">
                      {`${job.cust_first || ''} ${job.cust_last || ''}`.trim() || 'No customer'}
                    </p>
                    {(job.address || job.service_address) && (
                      <p className="text-xs text-muted truncate mt-0.5">
                        {job.address || job.service_address}
                      </p>
                    )}
                  </div>
                  <Badge status={job.status} label={job.status?.replace(/_/g, ' ')} />
                </div>
              </Card>
            ))}
          </div>
        )}
      </div>

      {/* Paste Ticket FAB: only with "Can create new jobs" (the server refuses it too) */}
      {canDo('create_jobs') && <div className="fixed bottom-20 md:bottom-6 right-4 md:right-6 z-10 flex gap-2">
        {speechSupported && (
          <Button onClick={handleVoiceJob} className="shadow-lg" aria-label="Speak a job">
            <Mic size={20} /><span className="hidden sm:inline">Speak Job</span>
          </Button>
        )}
        <Button onClick={handlePasteTicket} className="shadow-lg">
          <UpPasteTicket size={20} /><span className="hidden sm:inline">Paste Ticket</span>
        </Button>
      </div>}

      {/* Paste Ticket Modal */}
      <Modal isOpen={confirmClockOut} onClose={() => setConfirmClockOut(false)} title="Clock Out">
        <p className="text-ink mb-4">Clock out now?</p>
        <div className="flex gap-2 justify-end">
          <Button variant="outlined" onClick={() => setConfirmClockOut(false)}>Cancel</Button>
          <Button variant="danger" loading={clockLoading} onClick={toggleClock}>Clock Out</Button>
        </div>
      </Modal>
      <Modal
        isOpen={pasteModal}
        onClose={() => { if (!pasteLoading) { setPasteModal(false); setPasteText(''); setPasteError(null); } }}
        title={pasteVoice ? 'Speak the Job' : 'Paste Job Ticket'}
        footer={
          <>
            <Button variant="outlined" disabled={pasteLoading} onClick={() => { setPasteModal(false); setPasteText(''); setPasteError(null); }}>Cancel</Button>
            <Button loading={pasteLoading} disabled={!pasteText.trim()} onClick={handleParseTicket}>{pasteVoice ? 'Fill Job' : 'Parse with AI'}</Button>
          </>
        }
      >
        <div className="space-y-3">
          {pasteVoice ? (
            <div className="flex items-center gap-3">
              <MicButton continuous autoStart label="Speak the job" onListening={setListening}
                onText={t => setPasteText(prev => (prev.trim() ? `${prev.trim()} ${t}` : t))} />
              <p className="text-sm text-muted">{listening
                ? 'Listening. Say the customer, address, phone, the job, notes and the appointment. Tap the mic when done.'
                : 'Tap the mic to speak, or type below.'}</p>
            </div>
          ) : (
            <p className="text-sm text-muted">Paste any job ticket, email, or work order. AI will extract job details automatically.</p>
          )}
          <textarea
            value={pasteText}
            onChange={e => setPasteText(e.target.value)}
            rows={8}
            placeholder={pasteVoice ? 'Your words show here. You can fix them before Fill Job.' : 'Paste any job ticket text here, emails, screenshots OCR, etc.'}
            className="w-full rounded-xl border border-hairline px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue resize-none"
            autoFocus
          />
          {pasteError && (
            <p className="text-sm text-red-600">{pasteError}</p>
          )}
        </div>
      </Modal>
    </div>
  );
}
