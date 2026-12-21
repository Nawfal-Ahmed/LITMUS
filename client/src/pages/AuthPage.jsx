import React, { useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { BookOpenCheck, GitBranch, ShieldCheck } from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo.jsx';
import { useAuth } from '../context/AuthContext.jsx';

export function AuthPage() {
  const { user, login, register } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [mode, setMode] = useState(location.pathname === '/register' ? 'register' : 'login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (user) {
    return <Navigate to="/" replace />;
  }

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      if (mode === 'register') {
        await register({ name, email, password });
      } else {
        await login({ email, password });
      }
      const next = location.state?.from?.pathname || '/';
      navigate(next, { replace: true });
    } catch (err) {
      setError(err.message || 'Authentication failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="grid min-h-screen bg-[#F0EFE0] lg:grid-cols-2">
      {/* Left heritage navy editorial panel */}
      <div className="relative hidden flex-col justify-between overflow-hidden bg-[#304B8E] p-12 text-[#F0EFE0] lg:flex">
        {/* Subtle geometric litmus bands accent */}
        <div className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full bg-[#4688BD]/35" />
        <div className="pointer-events-none absolute -bottom-28 right-12 h-72 w-72 rounded-full bg-[#83D7EA]/15" />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 flex h-2">
          <span className="flex-1 bg-[#F0EFE0]/90" />
          <span className="flex-1 bg-[#83D7EA]" />
          <span className="flex-1 bg-[#4688BD]" />
        </div>

        <div className="relative z-10">
          <BrandLogo size={36} subtitle="Project Interview Coach" inverted />
        </div>

        <div className="relative z-10 max-w-md space-y-6">
          <h1 className="font-display text-[34px] font-bold leading-[1.15] tracking-[-0.025em] text-[#FCFBF6]">
            Defend every line of your project with evidence.
          </h1>
          <p className="text-[14.5px] leading-relaxed text-[#DCE9F6]">
            Connect a public GitHub repository and upload your report. Litmus indexes your code and
            docs separately, tests your answers against the real implementation, and flags claims
            that do not match.
          </p>

          <div className="space-y-3.5 border-t border-white/15 pt-5 text-[13px] text-[#EFF5FB]">
            <div className="flex items-center gap-3">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#4688BD]/40 text-[#83D7EA]">
                <GitBranch className="h-4 w-4" />
              </span>
              <span>AST-parsed code &amp; heading-chunked reports</span>
            </div>
            <div className="flex items-center gap-3">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#4688BD]/40 text-[#83D7EA]">
                <BookOpenCheck className="h-4 w-4" />
              </span>
              <span>Mock interviews, rubric scoring &amp; claim checks</span>
            </div>
            <div className="flex items-center gap-3">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#4688BD]/40 text-[#83D7EA]">
                <ShieldCheck className="h-4 w-4" />
              </span>
              <span>Secret redaction &amp; strict per-user isolation</span>
            </div>
          </div>
        </div>

        <p className="relative z-10 text-xs font-medium tracking-wide text-[#B8D4EC]">
          Hybrid dense + BM25 retrieval · Verified line &amp; page citations
        </p>
      </div>

      {/* Right warm ivory form panel */}
      <div className="flex items-center justify-center px-6 py-12">
        <div className="w-full max-w-sm space-y-6 rounded-2xl border border-[#D9D7C2] bg-[#FCFBF6] p-8 shadow-lift">
          <div className="space-y-1.5">
            <div className="mb-5 lg:hidden">
              <BrandLogo size={32} subtitle="Interview Coach" />
            </div>
            <h2 className="font-display text-2xl font-bold tracking-[-0.02em] text-[#1A2744]">
              {mode === 'register' ? 'Create account' : 'Sign in'}
            </h2>
            <p className="text-[13px] text-[#5A6780]">
              {mode === 'register'
                ? 'Start indexing your repositories and reports.'
                : 'Continue preparing for your project interview.'}
            </p>
          </div>

          <div className="grid grid-cols-2 rounded-lg border border-[#D9D7C2] bg-[#F0EFE0] p-1">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError('');
              }}
              className={`rounded-md py-1.5 text-xs font-semibold transition ${
                mode === 'login'
                  ? 'bg-white text-[#304B8E] shadow-card'
                  : 'text-[#5A6780] hover:text-[#1A2744]'
              }`}
            >
              Sign in
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError('');
              }}
              className={`rounded-md py-1.5 text-xs font-semibold transition ${
                mode === 'register'
                  ? 'bg-white text-[#304B8E] shadow-card'
                  : 'text-[#5A6780] hover:text-[#1A2744]'
              }`}
            >
              Create account
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'register' && (
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#304B8E]">Name</label>
                <input
                  type="text"
                  required
                  minLength={2}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ada Lovelace"
                  className="w-full rounded-lg border border-[#D1CEB5] bg-white px-3 py-2.5 text-sm text-[#1A2744] placeholder-[#8A94A6] outline-none transition focus:border-[#4688BD] focus:ring-2 focus:ring-[#83D7EA]/40"
                />
              </div>
            )}

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[#304B8E]">Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full rounded-lg border border-[#D1CEB5] bg-white px-3 py-2.5 text-sm text-[#1A2744] placeholder-[#8A94A6] outline-none transition focus:border-[#4688BD] focus:ring-2 focus:ring-[#83D7EA]/40"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[#304B8E]">Password</label>
              <input
                type="password"
                required
                minLength={mode === 'register' ? 8 : 1}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={mode === 'register' ? 'At least 8 characters' : '••••••••'}
                className="w-full rounded-lg border border-[#D1CEB5] bg-white px-3 py-2.5 text-sm text-[#1A2744] placeholder-[#8A94A6] outline-none transition focus:border-[#4688BD] focus:ring-2 focus:ring-[#83D7EA]/40"
              />
            </div>

            {error && (
              <div className="rounded-lg border border-[#E9B7B4] bg-[#FCECEB] px-3 py-2 text-xs font-medium text-[#8E2A24]">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-lg bg-[#304B8E] px-4 py-2.5 text-sm font-semibold text-[#FCFBF6] shadow-card transition hover:bg-[#24396E] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting
                ? mode === 'register'
                  ? 'Creating account...'
                  : 'Signing in...'
                : mode === 'register'
                  ? 'Create account'
                  : 'Sign in'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
