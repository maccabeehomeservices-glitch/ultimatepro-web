import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { LoadingSpinner } from './ui';
import CompanyGate from './CompanyGate';

export default function ProtectedRoute({ children }) {
  const { isAuthenticated, loading } = useAuth();
  const { pathname, search } = useLocation();

  if (loading) {
    return <LoadingSpinner fullPage />;
  }

  if (!isAuthenticated) {
    // A link from an alert is kept: it opens after sign-in.
    return <Navigate to={/[?&]co=/.test(search) ? `/login?next=${encodeURIComponent(pathname + search)}` : '/login'} replace />;
  }

  return children || <CompanyGate />;
}
