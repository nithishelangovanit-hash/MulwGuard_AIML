import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { FileDown, GitBranch, Search, ShieldAlert } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { formatCurrency, formatShortDate } from '../lib/formatters';
import { downloadAccountPdfReport } from '../lib/pdfReport';
import type { AccountProfile, AlertItem, InvestigationStatus, RiskConfig, Transaction } from '../lib/types';
import { PageHeader, RiskIndicator, StatusText } from '../components/RiskIndicator';
import { TransactionDrawer } from '../components/TransactionDrawer';

interface AccountDetailPayload {
  account: AccountProfile;
  transactions: Transaction[];
  totalTransactions: number;
  alerts: AlertItem[];
  riskConfig: RiskConfig;
}

const WORKFLOW_STATUSES: InvestigationStatus[] = [
  'Requires Review',
  'Under Investigation',
  'Cleared',
  'Escalated',
];

export function AccountInvestigationPage() {
  const { user, dataVersion, bumpDataVersion } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialId = searchParams.get('id') || 'C-BLUE-COL-01';

  const [accountList, setAccountList] = useState<AccountProfile[]>([]);
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState(initialId);
  const [detail, setDetail] = useState<AccountDetailPayload | null>(null);
  const [noteInput, setNoteInput] = useState('');
  const [saving, setSaving] = useState(false);
  const [txDrawerId, setTxDrawerId] = useState<string | null>(null);

  useEffect(() => {
    const paramId = searchParams.get('id');
    if (paramId && paramId !== selectedId) {
      setSelectedId(paramId);
    }
  }, [searchParams, selectedId]);

  useEffect(() => {
    apiFetch<{ items: AccountProfile[] }>(`/api/accounts?limit=60&search=${encodeURIComponent(search)}`).then((res) =>
      setAccountList(res.items)
    );
  }, [search, dataVersion]);

  const loadDetail = useCallback((id: string) => {
    apiFetch<AccountDetailPayload>(`/api/accounts/${encodeURIComponent(id)}`)
      .then((res) => setDetail(res))
      .catch(() => setDetail(null));
  }, []);

  useEffect(() => {
    if (selectedId) loadDetail(selectedId);
  }, [selectedId, loadDetail, dataVersion]);

  const pickAccount = (id: string) => {
    setSelectedId(id);
    setSearchParams({ id });
  };

  const handleStatusUpdate = async (status: InvestigationStatus) => {
    if (!detail) return;
    setSaving(true);
    try {
      const res = await apiFetch<{ account: AccountProfile }>(
        `/api/accounts/${encodeURIComponent(detail.account.id)}/status`,
        {
          method: 'PATCH',
          body: JSON.stringify({ status, note: noteInput }),
        }
      );
      setDetail({ ...detail, account: res.account });
      setNoteInput('');
      bumpDataVersion();
    } finally {
      setSaving(false);
    }
  };

  const handleDownloadPdf = async () => {
    if (!detail) return;
    try {
      const res = await apiFetch<{ report: { reportId: string } }>('/api/reports', {
        method: 'POST',
        body: JSON.stringify({ targetType: 'account', targetId: detail.account.id }),
      });
      downloadAccountPdfReport({
        reportId: res.report.reportId,
        generatedBy: user?.name ?? 'Analyst',
        account: detail.account,
        transactions: detail.transactions,
        riskConfig: detail.riskConfig,
      });
    } catch {
      downloadAccountPdfReport({
        reportId: `LOCAL-${detail.account.id}`,
        generatedBy: user?.name ?? 'Analyst',
        account: detail.account,
        transactions: detail.transactions,
        riskConfig: detail.riskConfig,
      });
    }
  };

  const typeChartData = detail
    ? Object.entries(detail.account.typeCounts).map(([type, count]) => ({ type, count }))
    : [];

  const acc = detail?.account;
  const cfg = detail?.riskConfig;

  return (
    <div className="space-y-5 animate-fade-in">
      <PageHeader
        title="Account Investigation"
        subtitle="Inspect full customer or merchant profiles, behavioural ratios, hybrid risk breakdowns, workflow status, and analyst notes."
        actions={
          acc && (
            <div className="flex items-center gap-2">
              <Link
                to={`/graph?focus=${encodeURIComponent(acc.id)}`}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[#1F334D] bg-[#0B1626] text-xs text-[#E6EEF8] hover:border-[#06B6D4]"
              >
                <GitBranch className="w-3.5 h-3.5 text-[#22D3EE]" /> Explore Graph
              </Link>
              <button
                onClick={handleDownloadPdf}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#06B6D4] hover:bg-[#22D3EE] text-[#04101B] font-semibold text-xs cursor-pointer"
              >
                <FileDown className="w-3.5 h-3.5" /> Export PDF Report
              </button>
            </div>
          )
        }
      />

      <div className="grid grid-cols-1 xl:grid-cols-4 gap-5">
        {/* Left Account Picker */}
        <div className="bg-[#0B1626] border border-[#1F334D] rounded-md flex flex-col max-h-[760px]">
          <div className="p-3 border-b border-[#1F334D]">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#6E85A1] absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search account ID..."
                className="w-full pl-8 pr-3 py-1.5 rounded bg-[#07111F] border border-[#1F334D] text-xs text-[#E6EEF8] placeholder-[#6E85A1] focus:outline-none focus:border-[#06B6D4]"
              />
            </div>
          </div>
          <div className="flex-1 overflow-y-auto divide-y divide-[#1F334D]">
            {accountList.map((item) => (
              <button
                key={item.id}
                onClick={() => pickAccount(item.id)}
                className={`w-full text-left px-3.5 py-2.5 transition-colors cursor-pointer ${
                  selectedId === item.id ? 'bg-[#06B6D4]/12' : 'hover:bg-[#101D2E]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs text-[#E6EEF8]">{item.id}</span>
                  <RiskIndicator level={item.riskLevel} score={item.combinedRiskScore} compact />
                </div>
                <div className="flex items-center justify-between mt-0.5 text-[11px] text-[#6E85A1]">
                  <span>{item.roleTag}</span>
                  <span>{item.kind === 'merchant' ? 'M*' : 'C*'}</span>
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Right Investigation Detail */}
        <div className="xl:col-span-3 space-y-5">
          {!acc ? (
            <div className="bg-[#0B1626] border border-[#1F334D] rounded-md py-16 text-center text-sm text-[#6E85A1]">
              Select an account from the list to begin investigation.
            </div>
          ) : (
            <>
              {/* Account Profile Header */}
              <div className="bg-[#0B1626] border border-[#1F334D] rounded-md p-5">
                <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-[#1F334D]">
                  <div>
                    <div className="flex items-center gap-2.5">
                      <h2 className="font-mono text-xl font-bold text-[#E6EEF8]">{acc.id}</h2>
                      <span className="text-xs text-[#9BB0C9]">{acc.kind === 'merchant' ? 'Merchant (M*)' : 'Customer (C*)'}</span>
                      {acc.isBlueNetwork && <span className="text-xs font-mono text-[#3B82F6]">PROJECT-BLUE</span>}
                    </div>
                    <div className="text-xs text-[#9BB0C9] mt-1">
                      {acc.label} · Classification: <strong className="text-[#E6EEF8]">{acc.roleTag}</strong>
                    </div>
                  </div>
                  <div className="text-right">
                    <RiskIndicator level={acc.riskLevel} score={acc.combinedRiskScore} />
                    <div className="mt-1">
                      <StatusText status={acc.status} />
                    </div>
                  </div>
                </div>

                {/* Hybrid Score Breakdown */}
                <div className="grid grid-cols-1 md:grid-cols-4 gap-4 pt-4">
                  {[
                    { label: 'Simulated ML Score', value: acc.mlScore, weight: cfg ? `${Math.round(cfg.mlWeight * 100)}%` : '50%', color: 'bg-[#06B6D4]' },
                    { label: 'Graph Intelligence', value: acc.graphScore, weight: cfg ? `${Math.round(cfg.graphWeight * 100)}%` : '30%', color: 'bg-[#3B82F6]' },
                    { label: 'Merchant Signals', value: acc.merchantScore, weight: cfg ? `${Math.round(cfg.merchantWeight * 100)}%` : '20%', color: 'bg-[#F59E0B]' },
                    { label: 'Combined Hybrid Score', value: acc.combinedRiskScore, weight: '100%', color: acc.riskLevel === 'HIGH' ? 'bg-[#EF4444]' : acc.riskLevel === 'MEDIUM' ? 'bg-[#F59E0B]' : 'bg-[#10B981]' },
                  ].map((item) => (
                    <div key={item.label} className="bg-[#07111F] border border-[#1F334D] rounded p-3">
                      <div className="flex items-center justify-between text-[11px] text-[#6E85A1]">
                        <span>{item.label}</span>
                        <span className="font-mono">{item.weight}</span>
                      </div>
                      <div className="font-mono tabular-nums text-xl font-semibold text-[#E6EEF8] mt-1">
                        {item.value}<span className="text-xs text-[#6E85A1]">/100</span>
                      </div>
                      <div className="h-1.5 bg-[#15253A] rounded-full mt-2 overflow-hidden">
                        <div className={`h-full rounded-full ${item.color}`} style={{ width: `${item.value}%` }} />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Behaviour Analysis + Type Distribution Chart */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="bg-[#0B1626] border border-[#1F334D] rounded-md p-5">
                  <h3 className="text-sm font-semibold text-[#E6EEF8] mb-3">Behaviour Analysis</h3>
                  <div className="grid grid-cols-2 gap-y-3.5 gap-x-4 text-xs">
                    <div>
                      <div className="text-[#6E85A1]">Incoming Count / Volume</div>
                      <div className="font-mono tabular-nums text-[#E6EEF8] mt-0.5">
                        {acc.incomingCount} txns · {formatCurrency(acc.totalIncoming)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[#6E85A1]">Outgoing Count / Volume</div>
                      <div className="font-mono tabular-nums text-[#E6EEF8] mt-0.5">
                        {acc.outgoingCount} txns · {formatCurrency(acc.totalOutgoing)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[#6E85A1]">Average Incoming Amount</div>
                      <div className="font-mono tabular-nums text-[#E6EEF8] mt-0.5">{formatCurrency(acc.avgIncoming)}</div>
                    </div>
                    <div>
                      <div className="text-[#6E85A1]">Average Outgoing Amount</div>
                      <div className="font-mono tabular-nums text-[#E6EEF8] mt-0.5">{formatCurrency(acc.avgOutgoing)}</div>
                    </div>
                    <div>
                      <div className="text-[#6E85A1]">In / Out Ratio</div>
                      <div className="font-mono tabular-nums text-[#E6EEF8] mt-0.5">
                        {acc.inOutRatio >= 99 ? 'Receive-only' : acc.inOutRatio.toFixed(2)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[#6E85A1]">Pass-Through Ratio</div>
                      <div className="font-mono tabular-nums text-[#FBBF24] mt-0.5">
                        {(acc.passThroughRatio * 100).toFixed(1)}%
                      </div>
                    </div>
                    <div>
                      <div className="text-[#6E85A1]">Unique Counterparties</div>
                      <div className="font-mono tabular-nums text-[#E6EEF8] mt-0.5">{acc.uniqueCounterparties}</div>
                    </div>
                    <div>
                      <div className="text-[#6E85A1]">Max Step Fan-In</div>
                      <div className="font-mono tabular-nums text-[#E6EEF8] mt-0.5">{acc.maxStepFanIn} senders</div>
                    </div>
                  </div>
                </div>

                <div className="bg-[#0B1626] border border-[#1F334D] rounded-md p-5">
                  <h3 className="text-sm font-semibold text-[#E6EEF8] mb-3">Transaction Type Distribution</h3>
                  <div className="h-[195px]">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={typeChartData} margin={{ top: 4, right: 10, left: -18, bottom: 0 }}>
                        <CartesianGrid stroke="#1F334D" strokeDasharray="3 3" vertical={false} />
                        <XAxis dataKey="type" stroke="#6E85A1" fontSize={10} />
                        <YAxis stroke="#6E85A1" fontSize={10} />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: '#0B1626',
                            border: '1px solid #1F334D',
                            borderRadius: '6px',
                            fontSize: '12px',
                          }}
                        />
                        <Bar dataKey="count" name="Count" fill="#06B6D4" radius={[3, 3, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>

              {/* Explanations + Workflow Controls */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="bg-[#0B1626] border border-[#1F334D] rounded-md p-5">
                  <h3 className="text-sm font-semibold text-[#E6EEF8] mb-3">Analytical Explanations</h3>
                  <ul className="space-y-2 text-xs text-[#D6E4F4] leading-relaxed">
                    {acc.explanation.map((line, i) => (
                      <li key={i} className="flex items-start gap-2">
                        <ShieldAlert className="w-4 h-4 text-[#22D3EE] shrink-0 mt-0.5" />
                        <span>{line}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="bg-[#0B1626] border border-[#1F334D] rounded-md p-5 space-y-3">
                  <h3 className="text-sm font-semibold text-[#E6EEF8]">Investigation Workflow</h3>
                  <textarea
                    rows={2}
                    value={noteInput}
                    onChange={(e) => setNoteInput(e.target.value)}
                    placeholder="Optional analyst note saved with status transition..."
                    className="w-full px-3 py-2 rounded bg-[#07111F] border border-[#1F334D] text-xs text-[#E6EEF8] placeholder-[#6E85A1] focus:outline-none focus:border-[#06B6D4]"
                  />
                  <div className="flex flex-wrap gap-2">
                    {WORKFLOW_STATUSES.map((st) => (
                      <button
                        key={st}
                        disabled={saving}
                        onClick={() => handleStatusUpdate(st)}
                        className={`px-3 py-1.5 rounded text-xs font-medium border cursor-pointer disabled:opacity-50 ${
                          acc.status === st
                            ? 'border-[#06B6D4] bg-[#06B6D4]/15 text-[#22D3EE]'
                            : 'border-[#1F334D] bg-[#101D2E] text-[#9BB0C9] hover:text-[#E6EEF8]'
                        }`}
                      >
                        {st}
                      </button>
                    ))}
                  </div>
                  {acc.notes.length > 0 && (
                    <div className="pt-2 border-t border-[#1F334D] space-y-2 max-h-32 overflow-y-auto">
                      {acc.notes.map((n) => (
                        <div key={n.id} className="text-[11px] bg-[#07111F] border border-[#1F334D] rounded p-2">
                          <div className="text-[#6E85A1]">
                            {n.author} · {formatShortDate(n.timestamp)}
                          </div>
                          <div className="text-[#D6E4F4] mt-0.5">{n.text}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Recent account transactions */}
              <div className="bg-[#0B1626] border border-[#1F334D] rounded-md overflow-hidden">
                <div className="px-5 py-3 border-b border-[#1F334D] flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-[#E6EEF8]">Account Transaction History</h3>
                  <span className="text-xs font-mono text-[#6E85A1]">{detail?.totalTransactions ?? 0} total</span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-[#1F334D] bg-[#07111F]/60 text-[#6E85A1] text-left">
                        <th className="py-2 px-4 font-medium">Txn ID</th>
                        <th className="py-2 px-2 font-medium">Direction</th>
                        <th className="py-2 px-2 font-medium">Counterparty</th>
                        <th className="py-2 px-2 font-medium">Type</th>
                        <th className="py-2 px-2 font-medium text-right">Amount</th>
                        <th className="py-2 px-4 font-medium">Risk</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#1F334D]">
                      {(detail?.transactions ?? []).slice(0, 15).map((tx) => {
                        const incoming = tx.nameDest === acc.id;
                        return (
                          <tr
                            key={tx.id}
                            onClick={() => setTxDrawerId(tx.id)}
                            className="hover:bg-[#101D2E] cursor-pointer"
                          >
                            <td className="py-2 px-4 font-mono text-[#22D3EE]">{tx.id}</td>
                            <td className="py-2 px-2 text-[#9BB0C9]">{incoming ? 'IN' : 'OUT'}</td>
                            <td className="py-2 px-2 font-mono text-[#D6E4F4]">{incoming ? tx.nameOrig : tx.nameDest}</td>
                            <td className="py-2 px-2 text-[#9BB0C9]">{tx.type}</td>
                            <td className="py-2 px-2 text-right font-mono tabular-nums text-[#E6EEF8]">
                              {formatCurrency(tx.amount)}
                            </td>
                            <td className="py-2 px-4">
                              <RiskIndicator level={tx.riskLevel} score={tx.riskScore} compact />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      <TransactionDrawer transactionId={txDrawerId} onClose={() => setTxDrawerId(null)} />
    </div>
  );
}
