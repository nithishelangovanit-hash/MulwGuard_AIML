import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowUpRight, Search } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { formatCurrency, formatInt, formatShortDate } from '../lib/formatters';
import type { DashboardSummary, RiskConfig } from '../lib/types';
import { PageHeader, RiskIndicator, StatusText } from '../components/RiskIndicator';
import { TransactionDrawer } from '../components/TransactionDrawer';

const TX_TYPES = ['ALL', 'CASH_OUT', 'TRANSFER', 'CASH_IN', 'PAYMENT', 'DEBIT'];
const RISK_BANDS = ['ALL', 'HIGH', 'MEDIUM', 'LOW'];

export function DashboardPage() {
  const { dataVersion } = useAuth();
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [config, setConfig] = useState<RiskConfig | null>(null);
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [riskFilter, setRiskFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [selectedTxId, setSelectedTxId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    setError(null);
    const params = new URLSearchParams({ type: typeFilter, risk: riskFilter });
    if (search.trim()) params.set('search', search.trim());
    apiFetch<{ summary: DashboardSummary; riskConfig: RiskConfig }>(`/api/dashboard?${params.toString()}`)
      .then((res) => {
        setSummary(res.summary);
        setConfig(res.riskConfig);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load dashboard'))
      .finally(() => setLoading(false));
  }, [typeFilter, riskFilter, search, dataVersion]);

  const tooltipStyle = {
    backgroundColor: '#0B1626',
    border: '1px solid #1F334D',
    borderRadius: '6px',
    color: '#E6EEF8',
    fontSize: '12px',
  };

  return (
    <div className="space-y-6 animate-fade-in">
      <PageHeader
        title="Financial Intelligence Overview"
        subtitle="Consistent metrics derived from 5,000 simulated transactions across 500 customer accounts, 30 merchant accounts, and the Project Blue Network."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#6E85A1] absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter account or TXN..."
                className="pl-8 pr-3 py-1.5 w-44 sm:w-48 rounded-md bg-[#0B1626] border border-[#1F334D] text-xs text-[#E6EEF8] placeholder-[#6E85A1] focus:outline-none focus:border-[#06B6D4]"
              />
            </div>
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="px-2.5 py-1.5 rounded-md bg-[#0B1626] border border-[#1F334D] text-xs text-[#E6EEF8] focus:outline-none focus:border-[#06B6D4]"
              aria-label="Filter by transaction type"
            >
              {TX_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t === 'ALL' ? 'All Types' : t}
                </option>
              ))}
            </select>
            <select
              value={riskFilter}
              onChange={(e) => setRiskFilter(e.target.value)}
              className="px-2.5 py-1.5 rounded-md bg-[#0B1626] border border-[#1F334D] text-xs text-[#E6EEF8] focus:outline-none focus:border-[#06B6D4]"
              aria-label="Filter by risk category"
            >
              {RISK_BANDS.map((r) => (
                <option key={r} value={r}>
                  {r === 'ALL' ? 'All Risk Levels' : r}
                </option>
              ))}
            </select>
          </div>
        }
      />

      {error && (
        <div className="p-3 rounded-md border border-[#EF4444]/40 bg-[#EF4444]/10 text-xs text-[#FCA5A5]">{error}</div>
      )}

      {/* 6 KPI Strip */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3.5">
        {[
          { label: 'Total Transactions Analyzed', value: summary ? formatInt(summary.kpis.totalTransactions) : '—', accent: 'text-[#E6EEF8]' },
          { label: 'Fraudulent (Simulated GT)', value: summary ? formatInt(summary.kpis.fraudulentTransactions) : '—', accent: 'text-[#F87171]' },
          { label: 'Suspicious Accounts', value: summary ? formatInt(summary.kpis.suspiciousAccounts) : '—', accent: 'text-[#FBBF24]' },
          { label: 'Potential Mule Accounts', value: summary ? formatInt(summary.kpis.potentialMuleAccounts) : '—', accent: 'text-[#F87171]' },
          { label: 'High-Risk Transactions', value: summary ? formatInt(summary.kpis.highRiskTransactions) : '—', accent: 'text-[#22D3EE]' },
          { label: 'Overall Fraud Detection Rate', value: summary ? `${summary.kpis.fraudDetectionRate.toFixed(1)}%` : '—', accent: 'text-[#34D399]' },
        ].map((kpi) => (
          <div key={kpi.label} className="bg-[#0B1626] border border-[#1F334D] rounded-md px-4 py-3.5">
            <div className="text-[11px] font-medium text-[#6E85A1] leading-snug">{kpi.label}</div>
            <div className={`font-mono tabular-nums text-2xl font-semibold mt-2 ${kpi.accent} ${loading ? 'opacity-50' : ''}`}>
              {kpi.value}
            </div>
          </div>
        ))}
      </div>

      {config && (
        <div className="text-xs text-[#6E85A1] flex flex-wrap items-center gap-x-4 gap-y-1">
          <span>
            Active hybrid weights: ML {Math.round(config.mlWeight * 100)}% · Graph {Math.round(config.graphWeight * 100)}% · Merchant {Math.round(config.merchantWeight * 100)}%
          </span>
          <span>
            Thresholds: LOW 0–{config.lowThreshold} · MEDIUM {config.lowThreshold + 1}–{config.highThreshold - 1} · HIGH {config.highThreshold}–100
          </span>
        </div>
      )}

      {/* Charts Row 1: Activity Line + Fraud Donut */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        <div className="xl:col-span-2 bg-[#0B1626] border border-[#1F334D] rounded-md p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm font-semibold text-[#E6EEF8]">Transaction Activity</h2>
              <p className="text-xs text-[#6E85A1] mt-0.5">Legitimate vs suspicious volume across time steps 1–132</p>
            </div>
          </div>
          <div className="h-[260px]">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={summary?.activitySeries ?? []} margin={{ top: 6, right: 12, left: -12, bottom: 0 }}>
                <CartesianGrid stroke="#1F334D" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="bucket" stroke="#6E85A1" fontSize={11} tickLine={false} axisLine={false} />
                <YAxis stroke="#6E85A1" fontSize={11} tickLine={false} axisLine={false} />
                <Tooltip contentStyle={tooltipStyle} />
                <Legend wrapperStyle={{ fontSize: '12px', color: '#9BB0C9' }} />
                <Line type="monotone" dataKey="legitimate" name="Legitimate" stroke="#06B6D4" strokeWidth={2} dot={false} />
                <Line type="monotone" dataKey="suspicious" name="Suspicious" stroke="#EF4444" strokeWidth={2} dot={{ r: 2.5 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-[#0B1626] border border-[#1F334D] rounded-md p-5">
          <h2 className="text-sm font-semibold text-[#E6EEF8]">Fraud Distribution</h2>
          <p className="text-xs text-[#6E85A1] mt-0.5 mb-3">Simulated ground-truth class balance</p>
          <div className="h-[210px]">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={summary?.fraudDistribution ?? []}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={58}
                  outerRadius={82}
                  paddingAngle={2}
                  stroke="none"
                >
                  {(summary?.fraudDistribution ?? []).map((entry) => (
                    <Cell key={entry.name} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip contentStyle={tooltipStyle} formatter={(val: unknown) => formatInt(Number(val))} />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="space-y-2 mt-2 text-xs">
            {(summary?.fraudDistribution ?? []).map((entry) => (
              <div key={entry.name} className="flex items-center justify-between">
                <span className="flex items-center gap-2 text-[#9BB0C9]">
                  <span className="w-2.5 h-2.5 rounded-sm" style={{ backgroundColor: entry.color }} />
                  {entry.name}
                </span>
                <span className="font-mono tabular-nums text-[#E6EEF8]">{formatInt(entry.value)}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Charts Row 2: Risk Distribution + Type Analysis */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-[#0B1626] border border-[#1F334D] rounded-md p-5">
          <h2 className="text-sm font-semibold text-[#E6EEF8]">Risk Distribution</h2>
          <p className="text-xs text-[#6E85A1] mt-0.5 mb-4">Transactions bucketed into Green, Amber, and Red risk bands</p>
          <div className="h-[240px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={summary?.riskDistribution ?? []} margin={{ top: 6, right: 12, left: -12, bottom: 0 }}>
                <CartesianGrid stroke="#1F334D" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="level" stroke="#6E85A1" fontSize={11} tickLine={false} axisLine={false} />
                <YAxis stroke="#6E85A1" fontSize={11} tickLine={false} axisLine={false} />
                <Tooltip contentStyle={tooltipStyle} formatter={(val: unknown) => formatInt(Number(val))} />
                <Bar dataKey="count" name="Transactions" radius={[4, 4, 0, 0]} maxBarSize={68}>
                  {(summary?.riskDistribution ?? []).map((entry) => (
                    <Cell key={entry.level} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-[#0B1626] border border-[#1F334D] rounded-md p-5">
          <h2 className="text-sm font-semibold text-[#E6EEF8]">Transaction Type Analysis</h2>
          <p className="text-xs text-[#6E85A1] mt-0.5 mb-4">Volume across CASH_OUT, TRANSFER, CASH_IN, PAYMENT, and DEBIT</p>
          <div className="h-[240px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={summary?.typeAnalysis ?? []} margin={{ top: 6, right: 12, left: -12, bottom: 0 }}>
                <CartesianGrid stroke="#1F334D" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="type" stroke="#6E85A1" fontSize={11} tickLine={false} axisLine={false} />
                <YAxis stroke="#6E85A1" fontSize={11} tickLine={false} axisLine={false} />
                <Tooltip contentStyle={tooltipStyle} formatter={(val: unknown) => formatInt(Number(val))} />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar dataKey="total" name="Total" fill="#3B82F6" radius={[3, 3, 0, 0]} />
                <Bar dataKey="suspicious" name="Suspicious" fill="#EF4444" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Row 3: Suspicious Timeline + Top 10 High-Risk Accounts */}
      <div className="grid grid-cols-1 xl:grid-cols-5 gap-4">
        <div className="xl:col-span-2 bg-[#0B1626] border border-[#1F334D] rounded-md p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm font-semibold text-[#E6EEF8]">Suspicious Activity Timeline</h2>
              <p className="text-xs text-[#6E85A1] mt-0.5">Recent elevated-risk events</p>
            </div>
            <Link to="/transactions" className="text-xs text-[#22D3EE] hover:underline inline-flex items-center gap-0.5">
              View all <ArrowUpRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          <div className="divide-y divide-[#1F334D]">
            {(summary?.recentEvents ?? []).map((evt) => (
              <button
                key={evt.id}
                onClick={() => setSelectedTxId(evt.txId)}
                className="w-full text-left py-2.5 hover:bg-[#101D2E] -mx-2 px-2 rounded transition-colors cursor-pointer"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-mono text-xs text-[#22D3EE]">{evt.txId}</span>
                    <span className="text-xs text-[#6E85A1]">·</span>
                    <span className="text-xs text-[#9BB0C9] truncate">{evt.type}</span>
                  </div>
                  <RiskIndicator level={evt.riskLevel} score={evt.riskScore} compact />
                </div>
                <div className="text-xs text-[#D6E4F4] mt-1 line-clamp-1">{evt.summary}</div>
                <div className="text-[11px] text-[#6E85A1] mt-0.5 font-mono tabular-nums">
                  {evt.accountId} · {formatCurrency(evt.amount)} · {formatShortDate(evt.timestamp)}
                </div>
              </button>
            ))}
            {summary && summary.recentEvents.length === 0 && (
              <div className="py-8 text-center text-xs text-[#6E85A1]">No elevated-risk events match current filters.</div>
            )}
          </div>
        </div>

        <div className="xl:col-span-3 bg-[#0B1626] border border-[#1F334D] rounded-md p-5 overflow-hidden">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm font-semibold text-[#E6EEF8]">Top 10 High-Risk Accounts</h2>
              <p className="text-xs text-[#6E85A1] mt-0.5">Ranked by hybrid ML + Graph + Merchant risk score</p>
            </div>
            <Link to="/accounts" className="text-xs text-[#22D3EE] hover:underline inline-flex items-center gap-0.5">
              Investigate <ArrowUpRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          <div className="overflow-x-auto -mx-5 px-5">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="border-b border-[#1F334D] text-[#6E85A1] text-left">
                  <th className="py-2 pr-3 font-medium">Account</th>
                  <th className="py-2 px-2 font-medium">Classification</th>
                  <th className="py-2 px-2 font-medium text-right">ML / Graph / Merch</th>
                  <th className="py-2 px-2 font-medium text-right">Volume</th>
                  <th className="py-2 px-2 font-medium">Risk</th>
                  <th className="py-2 pl-2 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1F334D]">
                {(summary?.topHighRiskAccounts ?? []).map((acc) => (
                  <tr key={acc.id} className="hover:bg-[#101D2E] transition-colors">
                    <td className="py-2.5 pr-3">
                      <Link
                        to={`/accounts?id=${encodeURIComponent(acc.id)}`}
                        className="font-mono text-[#22D3EE] hover:underline"
                      >
                        {acc.id}
                      </Link>
                      <span className="text-[#6E85A1] ml-1.5 text-[11px]">{acc.kind === 'merchant' ? 'M' : 'C'}</span>
                    </td>
                    <td className="py-2.5 px-2 text-[#D6E4F4] whitespace-nowrap">{acc.roleTag}</td>
                    <td className="py-2.5 px-2 text-right font-mono tabular-nums text-[#9BB0C9] whitespace-nowrap">
                      {acc.mlScore} / {acc.graphScore} / {acc.merchantScore}
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono tabular-nums text-[#E6EEF8] whitespace-nowrap">
                      {formatCurrency(acc.totalVolume, true)}
                    </td>
                    <td className="py-2.5 px-2">
                      <RiskIndicator level={acc.riskLevel} score={acc.combinedRiskScore} compact />
                    </td>
                    <td className="py-2.5 pl-2">
                      <StatusText status={acc.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <TransactionDrawer transactionId={selectedTxId} onClose={() => setSelectedTxId(null)} />
    </div>
  );
}
