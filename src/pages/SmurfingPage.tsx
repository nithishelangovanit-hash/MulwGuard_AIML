import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowUpRight, GitBranch } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { formatCurrency } from '../lib/formatters';
import type { AccountProfile, Transaction } from '../lib/types';
import { PageHeader, RiskIndicator } from '../components/RiskIndicator';

interface SmurfEntry {
  account: AccountProfile;
  timeline: { step: number; incoming: number; outgoing: number; count: number }[];
  sampleTransactions: Transaction[];
}

export function SmurfingPage() {
  const { dataVersion } = useAuth();
  const [items, setItems] = useState<SmurfEntry[]>([]);
  const [benchmark, setBenchmark] = useState(4.0);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    apiFetch<{ items: SmurfEntry[]; fanInBenchmarkP99: number }>('/api/smurfing')
      .then((res) => {
        setItems(res.items);
        setBenchmark(res.fanInBenchmarkP99);
        setSelectedId((prev) => prev && res.items.some((i) => i.account.id === prev) ? prev : res.items[0]?.account.id ?? null);
      })
      .finally(() => setLoading(false));
  }, [dataVersion]);

  const focused = items.find((i) => i.account.id === selectedId) ?? items[0];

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
        title="Smurfing & Structuring Detection"
        subtitle={`Identifies accounts showing multiple fragmented incoming deposits, rapid consolidation sweeps, and fan-in exceeding the PaySim benchmark 99th percentile (${benchmark} unique senders/step).`}
      />

      {/* Focused Smurfing Account Timeline */}
      {focused && (
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
          <div className="xl:col-span-2 bg-[#0B1626] border border-[#1F334D] rounded-md p-5">
            <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
              <div>
                <div className="text-xs text-[#22D3EE] font-mono">{focused.account.id}</div>
                <h2 className="text-base font-semibold text-[#E6EEF8] mt-0.5">
                  Collection &amp; Redistribution Timeline
                </h2>
                <p className="text-xs text-[#6E85A1] mt-0.5">
                  Incoming deposits vs outbound transfers grouped by step hour
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Link
                  to={`/graph?focus=${encodeURIComponent(focused.account.id)}`}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded border border-[#1F334D] bg-[#101D2E] text-xs text-[#E6EEF8] hover:border-[#06B6D4]"
                >
                  <GitBranch className="w-3.5 h-3.5 text-[#22D3EE]" /> Graph
                </Link>
                <Link
                  to={`/accounts?id=${encodeURIComponent(focused.account.id)}`}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-[#06B6D4] hover:bg-[#22D3EE] text-[#04101B] text-xs font-semibold"
                >
                  Open Investigation <ArrowUpRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            </div>

            <div className="h-[250px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={focused.timeline} margin={{ top: 6, right: 12, left: 0, bottom: 0 }}>
                  <CartesianGrid stroke="#1F334D" strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="step" stroke="#6E85A1" fontSize={11} tickFormatter={(v) => `S${v}`} />
                  <YAxis stroke="#6E85A1" fontSize={11} tickFormatter={(v) => formatCurrency(Number(v), true)} />
                  <Tooltip contentStyle={tooltipStyle} formatter={(v: unknown) => formatCurrency(Number(v))} />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Bar dataKey="incoming" name="Incoming Collected" fill="#06B6D4" radius={[3, 3, 0, 0]} />
                  <Bar dataKey="outgoing" name="Outgoing Redistributed" fill="#EF4444" radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="bg-[#0B1626] border border-[#1F334D] rounded-md p-5 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-[#1F334D]">
              <div>
                <div className="text-[11px] text-[#6E85A1]">Smurfing Risk Score</div>
                <div className="font-mono tabular-nums text-2xl font-semibold text-[#F87171]">
                  {focused.account.smurfingScore}/100
                </div>
              </div>
              <RiskIndicator level={focused.account.riskLevel} score={focused.account.combinedRiskScore} />
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <div className="text-[#6E85A1]">Incoming Collected</div>
                <div className="font-mono tabular-nums text-[#E6EEF8] mt-0.5">
                  {formatCurrency(focused.account.totalIncoming)}
                </div>
                <div className="text-[11px] text-[#9BB0C9]">{focused.account.incomingCount} txns</div>
              </div>
              <div>
                <div className="text-[#6E85A1]">Outgoing Transferred</div>
                <div className="font-mono tabular-nums text-[#E6EEF8] mt-0.5">
                  {formatCurrency(focused.account.totalOutgoing)}
                </div>
                <div className="text-[11px] text-[#9BB0C9]">{focused.account.outgoingCount} txns</div>
              </div>
              <div>
                <div className="text-[#6E85A1]">Unique Counterparties</div>
                <div className="font-mono tabular-nums text-[#E6EEF8] mt-0.5">{focused.account.uniqueCounterparties}</div>
              </div>
              <div>
                <div className="text-[#6E85A1]">Max Step Fan-In</div>
                <div className="font-mono tabular-nums text-[#FBBF24] mt-0.5">{focused.account.maxStepFanIn} senders</div>
              </div>
            </div>

            <div className="pt-3 border-t border-[#1F334D]">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[#6E85A1] mb-2">
                Detected Behavioural Indicators
              </div>
              <ul className="space-y-1.5 text-xs text-[#D6E4F4] list-disc pl-4">
                {focused.account.smurfingSignals.map((sig, i) => (
                  <li key={i}>{sig}</li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}

      {/* Ranked Table */}
      <div className="bg-[#0B1626] border border-[#1F334D] rounded-md overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#1F334D] flex items-center justify-between">
          <h2 className="text-sm font-semibold text-[#E6EEF8]">Flagged Potential Smurfing Accounts</h2>
          <span className="text-xs text-[#6E85A1] font-mono tabular-nums">{items.length} candidates</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="border-b border-[#1F334D] bg-[#07111F]/60 text-[#6E85A1] text-left">
                <th className="py-2.5 px-4 font-medium">Account</th>
                <th className="py-2.5 px-2 font-medium text-right">In / Out Count</th>
                <th className="py-2.5 px-2 font-medium text-right">Collected Amount</th>
                <th className="py-2.5 px-2 font-medium text-right">Transferred Amount</th>
                <th className="py-2.5 px-2 font-medium text-right">Unique Senders</th>
                <th className="py-2.5 px-2 font-medium text-right">Max Fan-In</th>
                <th className="py-2.5 px-2 font-medium text-right">Smurfing Score</th>
                <th className="py-2.5 px-4 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1F334D]">
              {loading && (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-[#6E85A1]">Analyzing structuring clusters...</td>
                </tr>
              )}
              {items.map((item) => {
                const a = item.account;
                const active = focused?.account.id === a.id;
                return (
                  <tr
                    key={a.id}
                    onClick={() => setSelectedId(a.id)}
                    className={`cursor-pointer transition-colors ${active ? 'bg-[#06B6D4]/8' : 'hover:bg-[#101D2E]'}`}
                  >
                    <td className="py-2.5 px-4 font-mono text-[#22D3EE] whitespace-nowrap">
                      {a.id}
                      {a.isBlueNetwork && <span className="ml-1.5 text-[10px] text-[#3B82F6]">BLUE</span>}
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono tabular-nums text-[#D6E4F4]">
                      {a.incomingCount} / {a.outgoingCount}
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono tabular-nums text-[#E6EEF8]">
                      {formatCurrency(a.totalIncoming)}
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono tabular-nums text-[#E6EEF8]">
                      {formatCurrency(a.totalOutgoing)}
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono tabular-nums text-[#9BB0C9]">{a.uniqueSenders}</td>
                    <td className="py-2.5 px-2 text-right font-mono tabular-nums text-[#FBBF24]">{a.maxStepFanIn}</td>
                    <td className="py-2.5 px-2 text-right font-mono tabular-nums font-semibold text-[#F87171]">
                      {a.smurfingScore}
                    </td>
                    <td className="py-2.5 px-4 text-right" onClick={(e) => e.stopPropagation()}>
                      <Link
                        to={`/accounts?id=${encodeURIComponent(a.id)}`}
                        className="text-[#22D3EE] hover:underline font-medium"
                      >
                        Investigate
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
