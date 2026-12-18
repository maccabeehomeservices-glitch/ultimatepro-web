import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { Radio, RotateCcw, ChevronRight } from 'lucide-react';
import { UpMessage, UpRefresh } from '../components/ui/icons';
import { useGet } from '../hooks/useApi';
import { useAuth } from '../hooks/useAuth';
import { Card, Button, LoadingSpinner, EmptyState, Tabs } from '../components/ui';
import { formatPhone } from '../lib/api';
import { phoneExtraApi, secondChanceSummary, formatWhen } from '../lib/api-phone-extra';
import { CallLogTab, CsrStatsTab, NumbersTab } from './phone/PhoneTabs';

// Mirrors Android PhoneScreen (ui/phone/PhoneScreens.kt): tabs Call Log / Messages /
// CSR Stats / Numbers, a Live Queue action in the header, and the Second Chance banner.
const tabList = [
  { id: 'calls', label: 'Call Log' },
  { id: 'messages', label: 'Messages' },
  { id: 'csr', label: 'CSR Stats', all: true },
  { id: 'numbers', label: 'Numbers', all: true },
];

export default function Phone() {
  const navigate = useNavigate();
  // Without "All messages" a person sees only calls and texts on his own job tickets (server-side);
  // the company-wide tabs (CSR Stats, Numbers, Live Queue) are hidden, same as Android.
  const { canDo } = useAuth();
  const allComms = canDo('all_messages');
  const tabs = tabList.filter(t => !t.all || allComms);
  // Android opens on Call Log (tab 0).
  const [activeTab, setActiveTab] = useState('calls');

  const { data: convData, loading: convLoading, refetch: refetchConv } = useGet(
    activeTab === 'messages' ? '/sms/conversations' : null, [activeTab]
  );

  // Android load(): call logs + second chance + numbers together.
  const [calls, setCalls] = useState([]);
  const [numbers, setNumbers] = useState([]);
  const [scStats, setScStats] = useState(null);
  const [hubLoading, setHubLoading] = useState(true);
  const [csrKey, setCsrKey] = useState(0);

  // hubLoading starts true; handleRefresh sets it again before reloading.
  const loadHub = useCallback(async () => {
    const [logs, sc, nums] = await Promise.allSettled([
      phoneExtraApi.getCallLogs(),
      phoneExtraApi.getSecondChanceLeads('new'),
      phoneExtraApi.getPhoneNumbers(),
    ]);
    setCalls(logs.status === 'fulfilled' ? (logs.value.data?.calls || []) : []);
    setScStats(sc.status === 'fulfilled' ? (sc.value.data?.stats || null) : null);
    setNumbers(nums.status === 'fulfilled' && Array.isArray(nums.value.data) ? nums.value.data : []);
    setHubLoading(false);
  }, []);

  useEffect(() => { loadHub(); }, [loadHub]);

  const conversations = convData?.conversations || convData || [];

  // Auto-refresh conversations every 60 seconds
  useEffect(() => {
    if (activeTab !== 'messages') return;
    const interval = setInterval(() => refetchConv(), 60000);
    return () => clearInterval(interval);
  }, [activeTab]); // eslint-disable-line react-hooks/exhaustive-deps

  function handleRefresh() {
    setHubLoading(true);
    loadHub();
    if (activeTab === 'messages') refetchConv();
    if (activeTab === 'csr') setCsrKey((k) => k + 1);
  }

  const sc = secondChanceSummary(scStats);
  const refreshing = hubLoading || (activeTab === 'messages' && convLoading);

  return (
    <div className="p-4 max-w-3xl mx-auto">
      <div className="flex items-center justify-between gap-2 mb-4">
        <h1 className="text-xl font-bold text-ink">Phone System</h1>
        <div className="flex items-center gap-2">
          {allComms && <Button variant="outlined" onClick={() => navigate('/phone/queue')} aria-label="Live Queue">
            <Radio size={18} className="text-pearl-brass" />
            <span className="hidden sm:inline">Live Queue</span>
          </Button>}
          <Button variant="outlined" onClick={handleRefresh} loading={refreshing} aria-label="Refresh">
            {!refreshing && <UpRefresh size={18} className="text-pearl-brass" />}
            <span className="hidden sm:inline">Refresh</span>
          </Button>
        </div>
      </div>

      {/* Second Chance banner (Android shows it only when there are leads) */}
      {sc.total > 0 && (
        <Card onClick={() => navigate('/phone/second-chance')} className="mb-3 !bg-[#A9812E]/10">
          <div className="flex items-center gap-3 min-h-[44px]">
            <RotateCcw size={22} className="text-[#A9812E] flex-shrink-0" />
            <div className="flex-1 min-w-0">
              <p className="font-bold text-[#A9812E]">{sc.total} Second Chance Leads</p>
              <p className="text-xs text-muted">
                {sc.booked} booked{sc.recovery !== null ? ` • ${Math.round(sc.recovery)}% recovery` : ''}
              </p>
            </div>
            <ChevronRight size={20} className="text-[#A9812E] flex-shrink-0" />
          </div>
        </Card>
      )}

      <Tabs tabs={tabs} active={activeTab} onChange={setActiveTab} />

      <div className="mt-4">
        {activeTab === 'calls' && <CallLogTab calls={calls} loading={hubLoading} />}

        {activeTab === 'messages' && (
          convLoading ? <LoadingSpinner /> :
          (conversations || []).length === 0 ? (
            <EmptyState icon={UpMessage} title="No conversations" description="SMS conversations will appear here." />
          ) : (
            <div className="space-y-2">
              {(conversations || []).map((conv) => {
                const id = conv.id || conv._id || conv.conversation_id;
                const name = (conv.customer_name || '').trim()
                  || formatPhone(conv.customer_phone || conv.phone_number)
                  || 'Unknown';
                return (
                  <Card key={id} onClick={() => navigate(`/phone/thread/${id}`)}>
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-full bg-background flex items-center justify-center flex-shrink-0">
                        <UpMessage size={18} className="text-muted" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between">
                          <p className={`text-ink truncate ${conv.unread_count > 0 ? 'font-bold' : 'font-medium'}`}>{name}</p>
                          <p className="text-xs text-muted ml-2 flex-shrink-0">{formatWhen(conv.last_message_at || conv.updated_at)}</p>
                        </div>
                        <p className="text-sm text-muted truncate">{conv.last_message || ''}</p>
                      </div>
                      {conv.unread_count > 0 && (
                        <span className="bg-blue text-white text-xs rounded-full w-5 h-5 flex items-center justify-center font-medium flex-shrink-0">
                          {conv.unread_count}
                        </span>
                      )}
                    </div>
                  </Card>
                );
              })}
            </div>
          )
        )}

        {activeTab === 'csr' && <CsrStatsTab key={csrKey} active />}

        {activeTab === 'numbers' && <NumbersTab numbers={numbers} loading={hubLoading} />}
      </div>
    </div>
  );
}
