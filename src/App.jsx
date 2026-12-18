import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from './hooks/useAuth';
import { SnackbarProvider } from './components/ui/Snackbar';
import { SaveToastProvider } from './components/SaveToast';
import Layout from './components/Layout';
import ProtectedRoute from './components/ProtectedRoute';
import JobLink from './pages/JobLink';
import OfferAnswer from './pages/OfferAnswer';
import RosterPayPage from './pages/RosterPayPage';
import RequirePermission from './components/RequirePermission';
import ErrorBoundary from './components/ErrorBoundary';

import Login from './pages/Login';
import Register from './pages/Register';
import Dashboard from './pages/Dashboard';
import Jobs from './pages/Jobs';
import JobDetail from './pages/JobDetail';
import JobForm from './pages/JobForm';
import Customers from './pages/Customers';
import CustomerDetail from './pages/CustomerDetail';
import CustomerForm from './pages/CustomerForm';
import Calendar from './pages/Calendar';
import Estimates from './pages/Estimates';
import EstimateDetail from './pages/EstimateDetail';
import EstimateBuilder from './pages/EstimateBuilder';
import Invoices from './pages/Invoices';
import InvoiceDetail from './pages/InvoiceDetail';
import Payments from './pages/Payments';
import Phone from './pages/Phone';
import SmsThread from './pages/SmsThread';
import Reports from './pages/Reports';
import TeamReport from './pages/TeamReport';
import RosterReport from './pages/RosterReport';
import SourceReport from './pages/SourceReport';
import Payroll from './pages/Payroll';
import Pricebook from './pages/Pricebook';
import Network from './pages/Network';
import Inventory from './pages/Inventory';
import Reimbursements from './pages/payroll/Reimbursements';
import ProfitSimulator from './pages/payroll/ProfitSimulator';
import SecondChance from './pages/phone/SecondChance';
import LiveQueue from './pages/phone/LiveQueue';
import TruckStock from './pages/inventory/TruckStock';
import RestockRequests from './pages/inventory/RestockRequests';
import RestockRequestDetail from './pages/inventory/RestockRequestDetail';
import Settings from './pages/Settings';
import ImportWizard from './pages/ImportWizard';

import RosterTechs from './pages/settings/RosterTechs';
import MembershipPlans from './pages/settings/MembershipPlans';
import JobTypes from './pages/settings/JobTypes';
import JobSources from './pages/settings/JobSources';
import ReviewPlatforms from './pages/settings/ReviewPlatforms';
import OnlineBooking from './pages/settings/OnlineBooking';
import Notifications from './pages/settings/Notifications';
import CompanyProfile from './pages/settings/CompanyProfile';
import UserManagement from './pages/settings/UserManagement';
import CustomFields from './pages/settings/CustomFields';
import AutomationRules from './pages/settings/AutomationRules';
import Integrations from './pages/settings/Integrations';
import TaxSettings from './pages/settings/TaxSettings';
import PaymentMethods from './pages/settings/PaymentMethods';
import BillingAgreementTemplate from './pages/settings/BillingAgreementTemplate';
import Privacy from './pages/Privacy';
import Terms from './pages/Terms';
import Book from './pages/Book';
import VerbalConsent from './pages/VerbalConsent';
import TextingPages from './pages/TextingPages';
import Leads from './pages/Leads';
import LiveMap from './pages/LiveMap';
import Account from './pages/Account';
import NotificationsPage from './pages/Notifications';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 30000,
    },
  },
});

function Wrap({ children }) {
  return <ErrorBoundary>{children}</ErrorBoundary>;
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <SnackbarProvider>
        <SaveToastProvider>
          <BrowserRouter>
            <Routes>
              {/* Public routes */}
              <Route path="/login" element={<Login />} />
              <Route path="/register" element={<Register />} />
              {/* Permissions build: a roster tech's private one-job link (no login). */}
              <Route path="/j/:token" element={<JobLink />} />
              <Route path="/o/:token" element={<OfferAnswer />} />
              {/* David 2026-12-18: a roster tech's own report + Zelle pay page (no login). */}
              <Route path="/rr/:token" element={<RosterPayPage />} />
              <Route path="/privacy" element={<Privacy />} />
              <Route path="/terms" element={<Terms />} />
              <Route path="/book" element={<Book />} />
              <Route path="/verbal-consent" element={<VerbalConsent />} />
              <Route path="/texting/:slug/:page" element={<TextingPages />} />
              <Route path="/" element={<Navigate to="/dashboard" replace />} />

              {/* Protected routes */}
              <Route element={<ProtectedRoute />}>
                <Route path="/live-map" element={<Wrap><LiveMap /></Wrap>} />
                <Route path="/account" element={<Wrap><Account /></Wrap>} />
                <Route element={<Layout />}>
                  <Route path="/dashboard" element={<Wrap><Dashboard /></Wrap>} />
                  <Route path="/jobs" element={<Wrap><Jobs /></Wrap>} />
                  <Route path="/jobs/new" element={<Wrap><JobForm /></Wrap>} />
                  <Route path="/jobs/:id" element={<Wrap><JobDetail /></Wrap>} />
                  <Route path="/jobs/:id/edit" element={<Wrap><JobForm /></Wrap>} />
                  <Route path="/customers" element={<Wrap><Customers /></Wrap>} />
                  {/* Item 69: adding a customer needs customers 'Own only' or more, like the button. */}
                  <Route element={<RequirePermission section="customers" level="edit_self" />}>
                    <Route path="/customers/new" element={<Wrap><CustomerForm /></Wrap>} />
                  </Route>
                  <Route path="/customers/:id" element={<Wrap><CustomerDetail /></Wrap>} />
                  <Route path="/customers/:id/edit" element={<Wrap><CustomerForm /></Wrap>} />
                  <Route path="/calendar" element={<Wrap><Calendar /></Wrap>} />
                  <Route path="/estimates" element={<Wrap><Estimates /></Wrap>} />
                  <Route path="/estimates/new" element={<Wrap><EstimateBuilder /></Wrap>} />
                  <Route path="/estimates/:id" element={<Wrap><EstimateDetail /></Wrap>} />
                  <Route path="/estimates/:id/edit" element={<Wrap><EstimateBuilder /></Wrap>} />
                  <Route path="/invoices" element={<Wrap><Invoices /></Wrap>} />
                  {/* QA#149: New Invoice is a customer pick on the list (Android); old links still land there. */}
                  <Route path="/invoices/new" element={<Navigate to="/invoices" replace state={{ newInvoice: true }} />} />
                  <Route path="/invoices/:id" element={<Wrap><InvoiceDetail /></Wrap>} />
                  <Route element={<RequirePermission section="payments_refunds" />}>
                    <Route path="/payments" element={<Wrap><Payments /></Wrap>} />
                  </Route>
                  <Route path="/phone" element={<Wrap><Phone /></Wrap>} />
                  <Route path="/phone/second-chance" element={<Wrap><SecondChance /></Wrap>} />
                  <Route path="/phone/queue" element={<Wrap><LiveQueue /></Wrap>} />
                  <Route path="/phone/thread/:id" element={<Wrap><SmsThread /></Wrap>} />
                  <Route path="/phone/sms/:id" element={<Wrap><SmsThread /></Wrap>} />
                  {/* David's 102 D (item 13): a team member can open their OWN statement even with Reports = None. */}
                  <Route element={<RequirePermission section="reports" selfParam="userId" />}>
                    <Route path="/reports/team/:userId" element={<Wrap><TeamReport /></Wrap>} />
                  </Route>
                  <Route element={<RequirePermission section="reports" />}>
                    <Route path="/reports" element={<Wrap><Reports /></Wrap>} />
                    <Route path="/reports/roster/:rosterId" element={<Wrap><RosterReport /></Wrap>} />
                    <Route path="/reports/source/:sourceId" element={<Wrap><SourceReport /></Wrap>} />
                  </Route>
                  <Route element={<RequirePermission section="accounting_earnings" />}>
                    <Route path="/payroll" element={<Wrap><Payroll /></Wrap>} />
                    <Route path="/payroll/reimbursements" element={<Wrap><Reimbursements /></Wrap>} />
                    <Route path="/payroll/simulator" element={<Wrap><ProfitSimulator /></Wrap>} />
                  </Route>
                  <Route path="/pricebook" element={<Wrap><Pricebook /></Wrap>} />
                  {/* Permissions build: the Network screen needs a Partners switch (server enforces the same). */}
                  <Route element={<RequirePermission partners />}>
                    <Route path="/network" element={<Wrap><Network /></Wrap>} />
                  </Route>
                  <Route path="/inventory" element={<Wrap><Inventory /></Wrap>} />
                  <Route path="/inventory/trucks/:truckId" element={<Wrap><TruckStock /></Wrap>} />
                  <Route path="/inventory/restock-requests" element={<Wrap><RestockRequests /></Wrap>} />
                  <Route path="/inventory/restock-requests/:requestId" element={<Wrap><RestockRequestDetail /></Wrap>} />
                  <Route element={<RequirePermission section="team_settings" />}>
                    <Route path="/settings" element={<Wrap><Settings /></Wrap>} />
                    <Route path="/settings/technicians" element={<Wrap><RosterTechs /></Wrap>} />
                    <Route path="/settings/membership-plans" element={<Wrap><MembershipPlans /></Wrap>} />
                    <Route path="/settings/job-types" element={<Wrap><JobTypes /></Wrap>} />
                    <Route path="/settings/job-sources" element={<Wrap><JobSources /></Wrap>} />
                    <Route path="/settings/review-platforms" element={<Wrap><ReviewPlatforms /></Wrap>} />
                    <Route path="/settings/online-booking" element={<Wrap><OnlineBooking /></Wrap>} />
                    <Route path="/settings/notifications" element={<Wrap><Notifications /></Wrap>} />
                    <Route path="/settings/company" element={<Wrap><CompanyProfile /></Wrap>} />
                    <Route path="/settings/team" element={<Wrap><UserManagement /></Wrap>} />
                    <Route path="/settings/custom-fields" element={<Wrap><CustomFields /></Wrap>} />
                    <Route path="/settings/automation" element={<Wrap><AutomationRules /></Wrap>} />
                    <Route path="/settings/integrations" element={<Wrap><Integrations /></Wrap>} />
                    <Route path="/settings/tax" element={<Wrap><TaxSettings /></Wrap>} />
                    <Route path="/settings/payment-methods" element={<Wrap><PaymentMethods /></Wrap>} />
                    <Route path="/settings/billing-agreement" element={<Wrap><BillingAgreementTemplate /></Wrap>} />
                  </Route>
                  <Route path="/leads" element={<Wrap><Leads /></Wrap>} />
                  <Route path="/import" element={<Wrap><ImportWizard /></Wrap>} />
                  <Route path="/notifications" element={<Wrap><NotificationsPage /></Wrap>} />
                </Route>
              </Route>

              {/* 404 fallback */}
              <Route path="*" element={<Navigate to="/dashboard" replace />} />
            </Routes>
          </BrowserRouter>
        </SaveToastProvider>
        </SnackbarProvider>
      </AuthProvider>
    </QueryClientProvider>
  );
}
