import { useState, useEffect } from 'react';
import { NavLink } from 'react-router-dom';
// Fable up-* icons where a family equivalent exists; lucide kept elsewhere (redesign-only).
import {
  UpDashboard, UpJobs, UpCustomers, UpPhone, UpMore, UpBell, UpCalendar, UpEstimate, UpCard,
} from './ui/icons';
import {
  UserCircle,
  Receipt,
  BarChart2,
  CreditCard,
  BookOpen,
  Handshake,
  Truck,
  Settings,
  X,
  ClipboardList,
  LogOut,
} from 'lucide-react';
import { notificationsApi } from '../lib/api';
import { useAuth } from '../hooks/useAuth';
import Button from './ui/Button';
import FitText, { useFitGroup } from './ui/FitText';

const mainItems = [
  { to: '/dashboard', icon: UpDashboard, label: 'Home' },
  { to: '/jobs', icon: UpJobs, label: 'Jobs' },
  { to: '/customers', icon: UpCustomers, label: 'Customers' },
];

// section-gated items mirror the Sidebar (P2.1h): hide from users the backend would 403.
const moreItems = [
  { to: '/phone', icon: UpPhone, label: 'Phone' },
  { to: '/leads', icon: ClipboardList, label: 'Leads', allJobs: true },
  { to: '/calendar', icon: UpCalendar, label: 'Calendar' },
  { to: '/estimates', icon: UpEstimate, label: 'Estimates' },
  { to: '/invoices', icon: Receipt, label: 'Invoices' },
  { to: '/payments', icon: UpCard, label: 'Payments', section: 'payments_refunds' },
  { to: '/reports', icon: BarChart2, label: 'Reports', section: 'reports' },
  { to: '/payroll', icon: CreditCard, label: 'Payroll', section: 'accounting_earnings' },
  { to: '/pricebook', icon: BookOpen, label: 'Pricebook' },
  { to: '/network', icon: Handshake, label: 'Network', partners: true },
  { to: '/inventory', icon: Truck, label: 'Inventory' },
  { to: '/settings', icon: Settings, label: 'Settings', section: 'team_settings' },
  { to: '/account', icon: UserCircle, label: 'My Account' },   // QA#126: everyone
];

export default function BottomNav() {
  const { can, canPartners, seesAllJobs, logout } = useAuth();
  const [showMore, setShowMore] = useState(false);
  const tabLabels = useFitGroup();   // David 2026-12-23: the menu words end up one size
  // David 2026-12-14: phones had no way to sign out (only the desktop sidebar had it). Same as
  // Android: More, Sign Out (red), then "Sign Out?" to confirm.
  const [askSignOut, setAskSignOut] = useState(false);
  const visibleMoreItems = moreItems.filter(item => (item.partners ? canPartners() : item.allJobs ? seesAllJobs() : (!item.section || can(item.section, 'view'))));
  const [unreadCount, setUnreadCount] = useState(0);

  useEffect(() => {
    const fetchCount = () => notificationsApi.getUnreadCount()
      .then(r => setUnreadCount(r.data?.unread_count || 0))
      .catch(() => {});
    fetchCount();
    const interval = setInterval(fetchCount, 30000);
    return () => clearInterval(interval);
  }, []);

  return (
    <>
      {/* More sheet */}
      {showMore && (
        <div className="fixed inset-0 z-40">
          <div className="absolute inset-0 bg-black/40" onClick={() => setShowMore(false)} />
          <div style={{ bottom: 'calc(56px + env(safe-area-inset-bottom, 0px))' }} className="absolute left-0 right-0 bg-card rounded-t-2xl shadow-xl p-4 pb-6 z-50">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-semibold text-ink">More</h3>
              <button
                onClick={() => setShowMore(false)}
                className="p-2 rounded-lg text-muted hover:bg-background min-h-[44px] min-w-[44px] flex items-center justify-center"
              >
                <X size={20} />
              </button>
            </div>
            <div className="grid grid-cols-4 gap-y-4 gap-x-2">
              {visibleMoreItems.map(({ to, icon: Icon, label }) => (
                <NavLink
                  key={to}
                  to={to}
                  onClick={() => setShowMore(false)}
                  className={({ isActive }) =>
                    `flex flex-col items-center gap-1 p-2 rounded-xl min-h-[64px] justify-center text-center transition-colors ${
                      isActive ? 'text-blue bg-blue-50' : 'text-muted hover:bg-background'
                    }`
                  }
                >
                  <Icon size={22} />
                  <span className="text-xs font-medium leading-tight">{label}</span>
                </NavLink>
              ))}
            </div>
            <Button variant="danger" className="mt-4 w-full" onClick={() => { setShowMore(false); setAskSignOut(true); }}>
              <LogOut size={18} /> Sign Out
            </Button>
          </div>
        </div>
      )}

      {askSignOut && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center">
          <div className="absolute inset-0 bg-black/40" onClick={() => setAskSignOut(false)} />
          <div role="dialog" aria-label="Sign Out?" className="relative w-full sm:max-w-sm bg-card rounded-t-2xl sm:rounded-2xl shadow-xl p-5 pb-8 sm:pb-5">
            <h3 className="font-semibold text-ink text-lg">Sign Out?</h3>
            <p className="text-sm text-muted mt-1">You will be signed out of UltimatePro.</p>
            <div className="mt-5 grid grid-cols-2 gap-2">
              <Button variant="outlined" className="w-full" onClick={() => setAskSignOut(false)}>Cancel</Button>
              <Button variant="danger" className="w-full" onClick={() => { setAskSignOut(false); logout(); }}>Sign Out</Button>
            </div>
          </div>
        </div>
      )}

      {/* Bottom nav bar */}
      {/* David 2026-12-17 (Fold7, DuckDuckGo): labels were cut off. The bar was a fixed 56px with the
          gesture-bar inset as padding INSIDE it, so the inset ate the label row. The bar now grows by
          the inset and the 56px row stays whole. */}
      <div className="fixed bottom-0 left-0 right-0 bg-card border-t border-hairline flex items-stretch z-30 md:hidden" style={{ height: 'calc(56px + env(safe-area-inset-bottom, 0px))', paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}>
        {mainItems.map(({ to, icon: Icon, label }) => (
          <NavLink
            key={to}
            to={to}
            className={({ isActive }) =>
              `flex-1 min-w-0 px-0.5 flex flex-col items-center justify-center gap-0.5 h-full text-center transition-colors ${
                isActive ? 'text-blue' : 'text-muted'
              }`
            }
          >
            <Icon size={22} />
            <FitText as="span" group={tabLabels} className="w-full text-[10px] leading-[14px] font-medium">{label}</FitText>
          </NavLink>
        ))}
        <NavLink
          to="/notifications"
          className={({ isActive }) =>
            `flex-1 min-w-0 px-0.5 flex flex-col items-center justify-center gap-0.5 h-full text-center transition-colors ${
              isActive ? 'text-blue' : 'text-muted'
            }`
          }
        >
          <div className="relative">
            <UpBell size={22} />
            {unreadCount > 0 && (
              <span className="absolute -top-1.5 -right-2 bg-red-500 text-white text-[10px] font-bold rounded-full w-4 h-4 flex items-center justify-center">
                {unreadCount > 99 ? '!' : unreadCount}
              </span>
            )}
          </div>
          <FitText as="span" group={tabLabels} className="w-full text-[10px] leading-[14px] font-medium">Alerts</FitText>
        </NavLink>
        <button
          onClick={() => setShowMore(!showMore)}
          className={`flex-1 min-w-0 px-0.5 flex flex-col items-center justify-center gap-0.5 h-full text-center transition-colors ${showMore ? 'text-blue' : 'text-muted'}`}
        >
          <UpMore size={22} />
          <FitText as="span" group={tabLabels} className="w-full text-[10px] leading-[14px] font-medium">More</FitText>
        </button>
      </div>
    </>
  );
}
