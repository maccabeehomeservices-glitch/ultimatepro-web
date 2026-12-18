import { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { UpBack, UpSend } from '../components/ui/icons';
import { useGet, useMutation } from '../hooks/useApi';
import { LoadingSpinner } from '../components/ui';
import { useSnackbar } from '../components/ui/Snackbar';
import { format } from 'date-fns';
import MicButton from '../components/MicButton';

// David's 105: on a phone the screen sits between the top bar (48px) and the bottom menu (56px);
// it used to be a full screen tall, so the text box was under the bottom menu. When the keyboard
// opens (the visible area shrinks) the box rides up with it; the bottom menu is under the keyboard then.
function usePhoneThreadHeight() {
  const calc = () => {
    if (typeof window === 'undefined' || window.innerWidth >= 768) return null;
    const vv = window.visualViewport;
    const h = vv ? vv.height : window.innerHeight;
    const keyboard = window.innerHeight - h > 120;
    return Math.max(200, h - 48 - (keyboard ? 0 : 56));
  };
  const [height, setHeight] = useState(calc);
  useEffect(() => {
    const on = () => setHeight(calc());
    const vv = window.visualViewport;
    vv?.addEventListener('resize', on); window.addEventListener('resize', on);
    return () => { vv?.removeEventListener('resize', on); window.removeEventListener('resize', on); };
  }, []);
  return height;
}

export default function SmsThread() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { showSnack } = useSnackbar();
  const [body, setBody] = useState('');
  const bottomRef = useRef(null);
  const phoneHeight = usePhoneThreadHeight();

  const { data, loading, refetch } = useGet(`/sms/conversations/${id}/messages`, [id]);
  const { mutate, loading: sending } = useMutation();

  const messages = data?.messages || data || [];
  const conversation = data?.conversation || {};

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  async function handleSend(e) {
    e.preventDefault();
    if (!body.trim()) return;
    try {
      await mutate('post', `/sms/conversations/${id}/send`, { message: body });
      setBody('');
      refetch();
    } catch {
      showSnack('Failed to send message', 'error');
    }
  }

  function formatTime(ts) {
    if (!ts) return '';
    try { return format(new Date(ts), 'h:mm a'); } catch { return ''; }
  }

  return (
    <div className="flex flex-col h-dvh" style={phoneHeight ? { height: `${phoneHeight}px` } : undefined}>
      {/* Header */}
      <div className="flex items-center gap-3 px-4 py-3 bg-card border-b border-hairline flex-shrink-0">
        <button onClick={() => navigate(-1)} className="p-2 rounded-xl hover:bg-background min-h-[44px] min-w-[44px] flex items-center justify-center text-ink">
          <UpBack size={20} />
        </button>
        <div>
          <p className="font-semibold text-ink">{conversation.customer_name || conversation.phone_number || 'Conversation'}</p>
          {conversation.phone_number && <p className="text-xs text-muted">{conversation.phone_number}</p>}
        </div>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3 bg-background">
        {loading && <LoadingSpinner />}
        {messages.map((msg, i) => {
          const isOutbound = msg.direction === 'outbound' || msg.type === 'outbound';
          return (
            <div key={msg.id || i} className={`flex ${isOutbound ? 'justify-end' : 'justify-start'}`}>
              <div className={`max-w-[75%] rounded-2xl px-4 py-2.5 ${isOutbound ? 'bg-blue text-white rounded-br-sm' : 'bg-card text-ink shadow rounded-bl-sm'}`}>
                <p className="text-sm">{msg.body || msg.message}</p>
                <p className={`text-[10px] mt-1 ${isOutbound ? 'text-blue-200' : 'text-muted'}`}>{formatTime(msg.created_at || msg.date)}{isOutbound && ['failed', 'undelivered'].includes(msg.status) && <span className="ml-1 font-semibold text-white"> · Not sent</span>}</p>
              </div>
            </div>
          );
        })}
        <div ref={bottomRef} />
      </div>

      {/* Input */}
      <form onSubmit={handleSend} className="flex-shrink-0 flex items-center gap-2 px-4 py-3 bg-card border-t border-hairline" style={{ paddingBottom: phoneHeight ? '12px' : 'calc(env(safe-area-inset-bottom) + 12px)' }}>
        <input
          type="text"
          value={body}
          onChange={(e) => setBody(e.target.value)}
          onFocus={() => setTimeout(() => bottomRef.current?.scrollIntoView({ block: 'end' }), 300)}
          placeholder="Type a message..."
          className="flex-1 min-w-0 rounded-full border border-hairline px-4 py-2.5 text-base focus:outline-none focus:ring-2 focus:ring-blue min-h-[44px]"
        />
        <MicButton label="Speak your message" onText={(t) => setBody(b => (b.trim() ? `${b.trimEnd()} ${t}` : t))} />
        <button
          type="submit"
          disabled={sending || !body.trim()}
          className="w-11 h-11 bg-[#A9812E] text-pearl rounded-full flex items-center justify-center disabled:opacity-50 hover:bg-[#8A6A3B] transition-colors flex-shrink-0"
        >
          <UpSend size={18} />
        </button>
      </form>
    </div>
  );
}
