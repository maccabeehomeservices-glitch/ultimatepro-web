import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { loginErrorMessage } from '../lib/auth';
import { Button, Input, Card } from '../components/ui';
import { CompanyList } from '../components/CompanySwitcher';
import { switchCompany } from '../lib/session';

export default function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  // One login, several companies: with two or more, choose which one to open.
  const [choose, setChoose] = useState(null);     // { companies, currentId }
  const [opening, setOpening] = useState(null);
  const [params] = useSearchParams();
  const next = /^\/(?!\/)/.test(params.get('next') || '') ? params.get('next') : null;

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const data = await login(email, password);
      if (next) navigate(next);                    // from an alert: that link knows its company
      else if (data.companies?.length > 1) setChoose({ companies: data.companies, currentId: data.company.id });
      else navigate('/dashboard');
    } catch (err) {
      setError(loginErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  async function open(c) {
    if (c.id === choose.currentId) { navigate('/dashboard'); return; }
    setOpening(c.id);
    setError('');
    try { await switchCompany(c.id); }
    catch (err) { setOpening(null); setError(err?.response?.data?.error || 'Could not open that company. Please try again.'); }
  }

  if (choose) {
    return (
      <div className="min-h-dvh bg-background flex flex-col items-center justify-center px-4 py-8">
        <div className="w-full max-w-md">
          <div className="text-center mb-6">
            <h1 className="text-2xl font-bold text-ink">Choose a company</h1>
            <p className="text-muted mt-2">You can switch later from the company name at the top.</p>
          </div>
          <Card>
            {error && <p role="alert" className="mb-3 text-sm text-red-600">{error}</p>}
            <CompanyList companies={choose.companies} busyId={opening} onPick={open} />
          </Card>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-dvh bg-background flex flex-col items-center justify-center px-4 py-8">
      <div className="w-full max-w-md">
        {/* Logo */}
        <div className="text-center mb-8">
          <h1 className="text-3xl font-bold text-ink">UltimatePro</h1>
          <p className="text-muted mt-2">Sign in to your account</p>
        </div>

        <Card>
          <form onSubmit={handleSubmit} className="space-y-4">
            {error && (
              <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-xl text-sm">
                {error}
              </div>
            )}
            <Input
              label="Email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              autoComplete="email"
              required
            />
            <Input
              label="Password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              autoComplete="current-password"
              required
            />
            <Button
              type="submit"
              loading={loading}
              disabled={loading}
              className="w-full"
            >
              Sign In
            </Button>
          </form>
        </Card>

        <p className="text-center text-sm text-muted mt-6">
          Don't have an account?{' '}
          <Link to="/register" className="text-blue font-medium hover:underline">
            Create one
          </Link>
        </p>

        <p className="text-center text-sm text-muted mt-3">
          Need service?{' '}
          <Link to="/book" className="text-blue font-medium underline hover:text-blue-ink">
            Request a service call
          </Link>
        </p>
      </div>
    </div>
  );
}
