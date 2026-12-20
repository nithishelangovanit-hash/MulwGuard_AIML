import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowRight, Shield, ShieldCheck, UserCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import type { UserRole } from '../lib/types';

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();

  const [role, setRole] = useState<UserRole>('admin');
  const [email, setEmail] = useState('demo@muleguard.ai');
  const [password, setPassword] = useState('MuleGuard@2026');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await login(email, password, role);
      navigate('/dashboard');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#07111F] text-[#E6EEF8] bg-soc-grid flex flex-col lg:flex-row">
      {/* Left branding & context column */}
      <div className="lg:w-1/2 p-8 sm:p-12 lg:p-16 flex flex-col justify-between border-b lg:border-b-0 lg:border-r border-[#1F334D] bg-[#07111F]/90">
        <div>
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-md bg-[#06B6D4]/15 border border-[#06B6D4]/50 flex items-center justify-center">
              <Shield className="w-5 h-5 text-[#22D3EE]" />
            </div>
            <div>
              <div className="font-display text-xl font-bold tracking-wide text-[#E6EEF8]">MULEGUARD</div>
              <div className="text-xs text-[#6E85A1]">Financial Fraud, Smurfing &amp; Money Mule Detection</div>
            </div>
          </div>

          <h1 className="mt-10 text-3xl sm:text-4xl font-bold text-[#E6EEF8] leading-tight max-w-xl">
            Investigate suspicious flows, smurfing clusters, and potential mule accounts in one console.
          </h1>
          <p className="mt-4 text-sm sm:text-base text-[#9BB0C9] max-w-lg leading-relaxed">
            An interactive decision-support workspace integrating simulated ML risk scoring, PaySim notebook
            benchmarks, directed transaction graph analytics, and merchant behavioural profiling.
          </p>
        </div>

        <div className="mt-10 pt-6 border-t border-[#1F334D] grid grid-cols-1 sm:grid-cols-3 gap-6 max-w-xl">
          <div>
            <div className="font-mono tabular-nums text-2xl font-semibold text-[#22D3EE]">5,000</div>
            <div className="text-xs text-[#6E85A1] mt-1">Synthetic Transactions</div>
          </div>
          <div>
            <div className="font-mono tabular-nums text-2xl font-semibold text-[#E6EEF8]">530</div>
            <div className="text-xs text-[#6E85A1] mt-1">500 Customers · 30 Merchants</div>
          </div>
          <div>
            <div className="font-mono tabular-nums text-2xl font-semibold text-[#E6EEF8]">1.17M</div>
            <div className="text-xs text-[#6E85A1] mt-1">PaySim Benchmark Rows</div>
          </div>
        </div>
      </div>

      {/* Right login panel */}
      <div className="lg:w-1/2 flex items-center justify-center p-6 sm:p-12">
        <div className="w-full max-w-md bg-[#0B1626] border border-[#1F334D] rounded-lg p-7 sm:p-8">
          <div className="mb-6">
            <h2 className="text-xl font-bold text-[#E6EEF8]">Sign in to Demonstration Workspace</h2>
            <p className="text-xs text-[#9BB0C9] mt-1.5 leading-relaxed">
              This environment runs simulated financial data for demonstration and decision-support evaluation. High
              risk scores indicate review priority, not criminal guilt.
            </p>
          </div>

          {/* Account type selector */}
          <div className="mb-5">
            <label className="block text-xs font-medium text-[#9BB0C9] mb-2">Workspace Role</label>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setRole('admin')}
                className={`flex items-center gap-2 px-3 py-2.5 rounded-md border text-left transition-colors cursor-pointer ${
                  role === 'admin'
                    ? 'border-[#06B6D4] bg-[#06B6D4]/12 text-[#E6EEF8]'
                    : 'border-[#1F334D] bg-[#101D2E] text-[#9BB0C9] hover:border-[#2C4666]'
                }`}
              >
                <ShieldCheck className={`w-4 h-4 shrink-0 ${role === 'admin' ? 'text-[#22D3EE]' : 'text-[#6E85A1]'}`} />
                <div>
                  <div className="text-xs font-semibold">Administrator</div>
                  <div className="text-[11px] text-[#6E85A1]">Full config &amp; reset</div>
                </div>
              </button>
              <button
                type="button"
                onClick={() => setRole('analyst')}
                className={`flex items-center gap-2 px-3 py-2.5 rounded-md border text-left transition-colors cursor-pointer ${
                  role === 'analyst'
                    ? 'border-[#06B6D4] bg-[#06B6D4]/12 text-[#E6EEF8]'
                    : 'border-[#1F334D] bg-[#101D2E] text-[#9BB0C9] hover:border-[#2C4666]'
                }`}
              >
                <UserCheck className={`w-4 h-4 shrink-0 ${role === 'analyst' ? 'text-[#22D3EE]' : 'text-[#6E85A1]'}`} />
                <div>
                  <div className="text-xs font-semibold">Financial Analyst</div>
                  <div className="text-[11px] text-[#6E85A1]">Investigate &amp; report</div>
                </div>
              </button>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="mg-email" className="block text-xs font-medium text-[#9BB0C9] mb-1.5">
                Email Address
              </label>
              <input
                id="mg-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3 py-2.5 rounded-md bg-[#07111F] border border-[#1F334D] text-sm text-[#E6EEF8] placeholder-[#6E85A1] focus:outline-none focus:border-[#06B6D4] font-mono"
                placeholder="demo@muleguard.ai"
              />
            </div>

            <div>
              <label htmlFor="mg-password" className="block text-xs font-medium text-[#9BB0C9] mb-1.5">
                Password
              </label>
              <input
                id="mg-password"
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full px-3 py-2.5 rounded-md bg-[#07111F] border border-[#1F334D] text-sm text-[#E6EEF8] placeholder-[#6E85A1] focus:outline-none focus:border-[#06B6D4] font-mono"
                placeholder="MuleGuard@2026"
              />
            </div>

            {error && (
              <div className="flex items-start gap-2 text-xs text-[#FCA5A5] border border-[#EF4444]/40 bg-[#EF4444]/10 rounded-md p-2.5">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 px-4 rounded-md bg-[#06B6D4] hover:bg-[#22D3EE] text-[#04101B] font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
            >
              {submitting ? 'Signing in...' : `Enter as ${role === 'admin' ? 'Administrator' : 'Financial Analyst'}`}
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          <div className="mt-6 pt-5 border-t border-[#1F334D] text-xs text-[#9BB0C9]">
            <div className="flex items-center justify-between mb-1.5">
              <span className="font-medium text-[#E6EEF8]">Demo Credentials</span>
              <button
                type="button"
                onClick={() => {
                  setEmail('demo@muleguard.ai');
                  setPassword('MuleGuard@2026');
                }}
                className="text-[#22D3EE] hover:underline cursor-pointer"
              >
                Auto-fill
              </button>
            </div>
            <div className="font-mono text-[11px] bg-[#07111F] border border-[#1F334D] rounded-md px-3 py-2 space-y-1 text-[#9BB0C9]">
              <div>
                Email: <span className="text-[#E6EEF8]">demo@muleguard.ai</span>
              </div>
              <div>
                Password: <span className="text-[#E6EEF8]">MuleGuard@2026</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
