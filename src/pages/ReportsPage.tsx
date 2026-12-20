import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { FileDown, FileText } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { formatShortDate } from '../lib/formatters';
import {
  REPORT_DISCLAIMER,
  downloadAccountPdfReport,
  downloadTransactionPdfReport,
} from '../lib/pdfReport';
import type { AccountProfile, InvestigationReportRecord, RiskConfig, Transaction } from '../lib/types';
import { PageHeader, RiskIndicator, StatusText } from '../components/RiskIndicator';

export function ReportsPage() {
  const { user, dataVersion } = useAuth();
  const [searchParams] = useSearchParams();
  const initialAcc = searchParams.get('account') || 'C-BLUE-COL-01';

  const [targetType, setTargetType] = useState<'account' | 'transaction'>('account');
  const [targetId, setTargetId] = useState(initialAcc);
  const [accounts, setAccounts] = useState<AccountProfile[]>([]);
  const [sampleTxs, setSampleTxs] = useState<Transaction[]>([]);
  const [history, setHistory] = useState<InvestigationReportRecord[]>([]);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<{ items: AccountProfile[] }>('/api/accounts?limit=40').then((res) => setAccounts(res.items));
    apiFetch<{ items: Transaction[] }>('/api/transactions?risk=HIGH&pageSize=30').then((res) => setSampleTxs(res.items));
    apiFetch<{ items: InvestigationReportRecord[] }>('/api/reports').then((res) => setHistory(res.items));
  }, [dataVersion]);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setGenerating(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const reportRes = await apiFetch<{ report: InvestigationReportRecord }>('/api/reports', {
        method: 'POST',
        body: JSON.stringify({ targetType, targetId }),
      });

      if (targetType === 'account') {
        const detail = await apiFetch<{
          account: AccountProfile;
          transactions: Transaction[];
          riskConfig: RiskConfig;
        }>(`/api/accounts/${encodeURIComponent(targetId)}`);
        downloadAccountPdfReport({
          reportId: reportRes.report.reportId,
          generatedBy: user?.name ?? 'Analyst',
          account: detail.account,
          transactions: detail.transactions,
          riskConfig: detail.riskConfig,
        });
      } else {
        const detail = await apiFetch<{
          transaction: Transaction;
          sender: AccountProfile | null;
          receiver: AccountProfile | null;
        }>(`/api/transactions/${encodeURIComponent(targetId)}`);
        downloadTransactionPdfReport({
          reportId: reportRes.report.reportId,
          generatedBy: user?.name ?? 'Analyst',
          transaction: detail.transaction,
          sender: detail.sender,
          receiver: detail.receiver,
        });
      }

      setHistory((prev) => [reportRes.report, ...prev]);
      setSuccessMsg(`Downloaded PDF report ${reportRes.report.reportId} for ${targetId}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate PDF report');
    } finally {
      setGenerating(false);
    }
  };

  return (
    <div className="space-y-6 animate-fade-in">
      <PageHeader
        title="Analytical Investigation Reports"
        subtitle="Generate branded downloadable PDF investigation summaries containing hybrid risk scores, explanations, workflow status, recommended next steps, and mandatory decision-support disclaimers."
      />

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-5">
        <form onSubmit={handleGenerate} className="lg:col-span-2 bg-[#0B1626] border border-[#1F334D] rounded-md p-6 space-y-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#E6EEF8]">
            <FileText className="w-4 h-4 text-[#22D3EE]" />
            Generate PDF Report
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                setTargetType('account');
                setTargetId(accounts[0]?.id ?? 'C-BLUE-COL-01');
              }}
              className={`py-2 rounded text-xs font-medium border cursor-pointer ${
                targetType === 'account'
                  ? 'border-[#06B6D4] bg-[#06B6D4]/15 text-[#22D3EE]'
                  : 'border-[#1F334D] bg-[#07111F] text-[#9BB0C9]'
              }`}
            >
              Account Report
            </button>
            <button
              type="button"
              onClick={() => {
                setTargetType('transaction');
                setTargetId(sampleTxs[0]?.id ?? '');
              }}
              className={`py-2 rounded text-xs font-medium border cursor-pointer ${
                targetType === 'transaction'
                  ? 'border-[#06B6D4] bg-[#06B6D4]/15 text-[#22D3EE]'
                  : 'border-[#1F334D] bg-[#07111F] text-[#9BB0C9]'
              }`}
            >
              Transaction Report
            </button>
          </div>

          <div>
            <label className="block text-xs text-[#9BB0C9] mb-1.5">
              Select {targetType === 'account' ? 'Account ID' : 'Transaction ID'}
            </label>
            <select
              value={targetId}
              onChange={(e) => setTargetId(e.target.value)}
              className="w-full px-3 py-2 rounded bg-[#07111F] border border-[#1F334D] text-xs font-mono text-[#E6EEF8]"
            >
              {targetType === 'account'
                ? accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.id} — {a.roleTag} ({a.combinedRiskScore})
                    </option>
                  ))
                : sampleTxs.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.id} — {t.type} ({t.riskScore})
                    </option>
                  ))}
            </select>
          </div>

          <div className="p-3 rounded bg-[#07111F] border border-[#1F334D] text-[11px] text-[#9BB0C9] leading-relaxed">
            <strong className="text-[#E6EEF8] block mb-1">Included Mandatory Disclaimer</strong>
            &ldquo;{REPORT_DISCLAIMER}&rdquo;
          </div>

          {error && <div className="text-xs text-[#FCA5A5]">{error}</div>}
          {successMsg && <div className="text-xs text-[#34D399]">{successMsg}</div>}

          <button
            type="submit"
            disabled={generating || !targetId}
            className="w-full py-2.5 px-4 rounded-md bg-[#06B6D4] hover:bg-[#22D3EE] text-[#04101B] font-semibold text-xs inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
          >
            <FileDown className="w-4 h-4" />
            {generating ? 'Generating PDF...' : 'Generate & Download PDF'}
          </button>
        </form>

        <div className="lg:col-span-3 bg-[#0B1626] border border-[#1F334D] rounded-md overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#1F334D]">
            <h2 className="text-sm font-semibold text-[#E6EEF8]">Generated Report Log</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="border-b border-[#1F334D] bg-[#07111F]/60 text-[#6E85A1] text-left">
                  <th className="py-2.5 px-4 font-medium">Report ID</th>
                  <th className="py-2.5 px-2 font-medium">Target</th>
                  <th className="py-2.5 px-2 font-medium">Risk</th>
                  <th className="py-2.5 px-2 font-medium">Status</th>
                  <th className="py-2.5 px-4 font-medium">Generated</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1F334D]">
                {history.map((r) => (
                  <tr key={r.reportId} className="hover:bg-[#101D2E]">
                    <td className="py-2.5 px-4 font-mono text-[#22D3EE] whitespace-nowrap">{r.reportId}</td>
                    <td className="py-2.5 px-2 font-mono text-[#E6EEF8] whitespace-nowrap">
                      {r.targetId} <span className="text-[#6E85A1]">({r.targetType})</span>
                    </td>
                    <td className="py-2.5 px-2">
                      <RiskIndicator level={r.riskLevel} score={r.combinedRiskScore} compact />
                    </td>
                    <td className="py-2.5 px-2"><StatusText status={r.status} /></td>
                    <td className="py-2.5 px-4 font-mono text-[#9BB0C9] whitespace-nowrap">{formatShortDate(r.createdAt)}</td>
                  </tr>
                ))}
                {history.length === 0 && (
                  <tr>
                    <td colSpan={5} className="py-12 text-center text-[#6E85A1]">
                      No PDF reports generated in this session yet. Select an account or transaction on the left to export.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
