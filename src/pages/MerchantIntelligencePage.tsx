import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AlertTriangle } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { formatCurrency } from '../lib/formatters';
import type { AccountProfile } from '../lib/types';
import { PageHeader, RiskIndicator } from '../components/RiskIndicator';

interface MerchantsResponse {
  merchants: AccountProfile[];
  comparison: {
    customerCount: number;
    merchantCount: number;
    avgCustomerIncoming: number;
    avgMerchantIncoming: number;
    merchantOutgoingTotal: number;
  };
}

export function MerchantIntelligencePage() {
  const { dataVersion } = useAuth();
  const [data, setData] = useState<MerchantsResponse | null>(null);
  const [filter, setFilter] = useState<'ALL' | 'SUSPICIOUS'>('ALL');

  useEffect(() => {
    apiFetch<MerchantsResponse>('/api/merchants').then((res) => setData(res));
  }, [dataVersion]);

  const rows = (data?.merchants ?? []).filter((m) => filter === 'ALL' || m.merchantScore >= 40);
  const topRanking = (data?.merchants ?? []).slice(0, 10).map((m) => ({
    id: m.id,
    incoming: m.totalIncoming,
    avgTicket: m.avgIncoming,
    cv: m.amountCV,
  }));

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
        title="Merchant Intelligence"
        subtitle="Behavioural analytics across 30 merchant accounts (M*) highlighting abnormal payment variation, outlier spikes, and links to suspicious collection hubs."
        actions={
          <div className="inline-flex rounded-md border border-[#1F334D] bg-[#0B1626] p-0.5">
            <button
              onClick={() => setFilter('ALL')}
              className={`px-3 py-1.5 text-xs font-medium rounded-sm cursor-pointer ${
                filter === 'ALL' ? 'bg-[#06B6D4]/20 text-[#22D3EE]' : 'text-[#9BB0C9]'
              }`}
            >
              All Merchants ({data?.merchants.length ?? 0})
            </button>
            <button
              onClick={() => setFilter('SUSPICIOUS')}
              className={`px-3 py-1.5 text-xs font-medium rounded-sm cursor-pointer ${
                filter === 'SUSPICIOUS' ? 'bg-[#EF4444]/20 text-[#FCA5A5]' : 'text-[#9BB0C9]'
              }`}
            >
              Elevated Alerts
            </button>
          </div>
        }
      />

      {/* Customer vs Merchant structural note (aligned with Notebook 2) */}
      {data && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div className="bg-[#0B1626] border border-[#1F334D] rounded-md px-4 py-3.5">
            <div className="text-[11px] text-[#6E85A1]">Merchant Accounts (M*)</div>
            <div className="font-mono tabular-nums text-2xl font-semibold text-[#22D3EE] mt-1">
              {data.comparison.merchantCount}
            </div>
          </div>
          <div className="bg-[#0B1626] border border-[#1F334D] rounded-md px-4 py-3.5">
            <div className="text-[11px] text-[#6E85A1]">Customer Accounts (C*)</div>
            <div className="font-mono tabular-nums text-2xl font-semibold text-[#E6EEF8] mt-1">
              {data.comparison.customerCount}
            </div>
          </div>
          <div className="bg-[#0B1626] border border-[#1F334D] rounded-md px-4 py-3.5">
            <div className="text-[11px] text-[#6E85A1]">Avg Merchant Incoming</div>
            <div className="font-mono tabular-nums text-xl font-semibold text-[#E6EEF8] mt-1">
              {formatCurrency(data.comparison.avgMerchantIncoming, true)}
            </div>
          </div>
          <div className="bg-[#0B1626] border border-[#1F334D] rounded-md px-4 py-3.5">
            <div className="text-[11px] text-[#6E85A1]">Merchant Outgoing Count</div>
            <div className="font-mono tabular-nums text-2xl font-semibold text-[#34D399] mt-1">
              {data.comparison.merchantOutgoingTotal}
            </div>
            <div className="text-[10px] text-[#6E85A1]">Matches PaySim M* receive-only pattern</div>
          </div>
        </div>
      )}

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-[#0B1626] border border-[#1F334D] rounded-md p-5">
          <h2 className="text-sm font-semibold text-[#E6EEF8]">Top Merchants by Incoming Volume</h2>
          <p className="text-xs text-[#6E85A1] mt-0.5 mb-4">Cumulative received PAYMENT value</p>
          <div className="h-[250px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={topRanking} margin={{ top: 6, right: 12, left: 0, bottom: 16 }}>
                <CartesianGrid stroke="#1F334D" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="id" stroke="#6E85A1" fontSize={10} angle={-25} textAnchor="end" height={45} />
                <YAxis stroke="#6E85A1" fontSize={11} tickFormatter={(v) => formatCurrency(Number(v), true)} />
                <Tooltip contentStyle={tooltipStyle} formatter={(v: unknown) => formatCurrency(Number(v))} />
                <Bar dataKey="incoming" name="Total Incoming" fill="#06B6D4" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-[#0B1626] border border-[#1F334D] rounded-md p-5">
          <h2 className="text-sm font-semibold text-[#E6EEF8]">Payment Amount Variation (CV)</h2>
          <p className="text-xs text-[#6E85A1] mt-0.5 mb-4">
            Coefficient of variation (std dev ÷ mean) flags abrupt high-value spikes
          </p>
          <div className="h-[250px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={topRanking} margin={{ top: 6, right: 12, left: -12, bottom: 16 }}>
                <CartesianGrid stroke="#1F334D" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="id" stroke="#6E85A1" fontSize={10} angle={-25} textAnchor="end" height={45} />
                <YAxis stroke="#6E85A1" fontSize={11} />
                <Tooltip contentStyle={tooltipStyle} />
                <Bar dataKey="cv" name="Amount CV" fill="#F59E0B" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Merchant Ranking Table */}
      <div className="bg-[#0B1626] border border-[#1F334D] rounded-md overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#1F334D]">
          <h2 className="text-sm font-semibold text-[#E6EEF8]">Merchant Behavioural Profile Table</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="border-b border-[#1F334D] bg-[#07111F]/60 text-[#6E85A1] text-left">
                <th className="py-2.5 px-4 font-medium">Merchant ID</th>
                <th className="py-2.5 px-2 font-medium text-right">Incoming Txns</th>
                <th className="py-2.5 px-2 font-medium text-right">Unique Senders</th>
                <th className="py-2.5 px-2 font-medium text-right">Total Incoming</th>
                <th className="py-2.5 px-2 font-medium text-right">Avg Ticket</th>
                <th className="py-2.5 px-2 font-medium text-right">CV</th>
                <th className="py-2.5 px-2 font-medium">Risk</th>
                <th className="py-2.5 px-4 font-medium">Unusual Activity Indicators</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1F334D]">
              {rows.map((m) => (
                <tr key={m.id} className="hover:bg-[#101D2E] transition-colors">
                  <td className="py-2.5 px-4 font-mono whitespace-nowrap">
                    <Link to={`/accounts?id=${encodeURIComponent(m.id)}`} className="text-[#22D3EE] hover:underline">
                      {m.id}
                    </Link>
                    {m.isBlueNetwork && <span className="ml-1.5 text-[10px] text-[#3B82F6]">BLUE</span>}
                  </td>
                  <td className="py-2.5 px-2 text-right font-mono tabular-nums text-[#E6EEF8]">{m.incomingCount}</td>
                  <td className="py-2.5 px-2 text-right font-mono tabular-nums text-[#9BB0C9]">{m.uniqueSenders}</td>
                  <td className="py-2.5 px-2 text-right font-mono tabular-nums text-[#E6EEF8]">
                    {formatCurrency(m.totalIncoming)}
                  </td>
                  <td className="py-2.5 px-2 text-right font-mono tabular-nums text-[#9BB0C9]">
                    {formatCurrency(m.avgIncoming)}
                  </td>
                  <td className="py-2.5 px-2 text-right font-mono tabular-nums text-[#E6EEF8]">
                    {m.amountCV.toFixed(2)}
                  </td>
                  <td className="py-2.5 px-2">
                    <RiskIndicator level={m.riskLevel} score={m.merchantScore} compact />
                  </td>
                  <td className="py-2.5 px-4 text-[#D6E4F4] max-w-sm">
                    {m.merchantSignals.length > 0 ? (
                      <span className="inline-flex items-start gap-1.5">
                        <AlertTriangle className="w-3.5 h-3.5 text-[#FBBF24] shrink-0 mt-0.5" />
                        <span>{m.merchantSignals[0]}</span>
                      </span>
                    ) : (
                      <span className="text-[#6E85A1]">Within expected payment variance</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
