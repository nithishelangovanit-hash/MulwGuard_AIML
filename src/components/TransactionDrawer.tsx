import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, FileDown, GitBranch, ShieldAlert, X } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { formatCurrency, formatShortDate } from '../lib/formatters';
import { downloadTransactionPdfReport } from '../lib/pdfReport';
import type { AccountProfile, InvestigationStatus, Transaction } from '../lib/types';
import { RiskIndicator, StatusText } from './RiskIndicator';

interface Props {
  transactionId: string | null;
  onClose: () => void;
  onUpdated?: () => void;
}

interface DetailResponse {
  transaction: Transaction;
  sender: AccountProfile | null;
  receiver: AccountProfile | null;
  related: Transaction[];
}

export function TransactionDrawer({ transactionId, onClose, onUpdated }: Props) {
  const { user, bumpDataVersion } = useAuth();
  const [data, setData] = useState<DetailResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!transactionId) {
      setData(null);
      return;
    }
    setLoading(true);
    setError(null);
    apiFetch<DetailResponse>(`/api/transactions/${encodeURIComponent(transactionId)}`)
      .then((res) => setData(res))
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load transaction'))
      .finally(() => setLoading(false));
  }, [transactionId]);

  if (!transactionId) return null;

  const updateStatus = async (status: InvestigationStatus) => {
    if (!data) return;
    setSaving(true);
    try {
      const res = await apiFetch<{ transaction: Transaction }>(
        `/api/transactions/${encodeURIComponent(data.transaction.id)}/status`,
        { method: 'PATCH', body: JSON.stringify({ status }) }
      );
      setData({ ...data, transaction: res.transaction });
      bumpDataVersion();
      onUpdated?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Status update failed');
    } finally {
      setSaving(false);
    }
  };

  const handleExportPdf = async () => {
    if (!data) return;
    try {
      const res = await apiFetch<{ report: { reportId: string } }>('/api/reports', {
        method: 'POST',
        body: JSON.stringify({ targetType: 'transaction', targetId: data.transaction.id }),
      });
      downloadTransactionPdfReport({
        reportId: res.report.reportId,
        generatedBy: user?.name ?? 'Analyst',
        transaction: data.transaction,
        sender: data.sender,
        receiver: data.receiver,
      });
    } catch {
      downloadTransactionPdfReport({
        reportId: `LOCAL-${data.transaction.id}`,
        generatedBy: user?.name ?? 'Analyst',
        transaction: data.transaction,
        sender: data.sender,
        receiver: data.receiver,
      });
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-[#040B14]/75 backdrop-blur-[2px]" onClick={onClose}>
      <aside
        className="w-full max-w-xl bg-[#0B1626] border-l border-[#1F334D] h-full overflow-y-auto flex flex-col animate-fade-in"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 z-10 flex items-center justify-between px-6 py-4 bg-[#0B1626]/95 border-b border-[#1F334D]">
          <div>
            <div className="text-xs font-medium text-[#22D3EE] uppercase tracking-wider">Transaction Investigation</div>
            <h2 className="text-lg font-mono font-semibold text-[#E6EEF8] mt-0.5">{transactionId}</h2>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-md text-[#9BB0C9] hover:text-[#E6EEF8] hover:bg-[#15253A] transition-colors cursor-pointer"
            aria-label="Close investigation panel"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-6 flex-1">
          {loading && <div className="text-sm text-[#9BB0C9] py-12 text-center">Loading transaction intelligence...</div>}
          {error && <div className="text-sm text-[#FCA5A5] border border-[#EF4444]/40 bg-[#EF4444]/10 rounded-md p-3">{error}</div>}

          {data && (
            <>
              {/* Top risk assessment */}
              <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-[#1F334D]">
                <div>
                  <div className="text-xs text-[#6E85A1]">Simulated ML Assessment</div>
                  <div className="flex items-center gap-3 mt-1">
                    <RiskIndicator level={data.transaction.riskLevel} score={data.transaction.riskScore} />
                    <span className="text-[#6E85A1]">·</span>
                    <span className="text-sm font-mono tabular-nums text-[#E6EEF8]">
                      {(data.transaction.mlProbability * 100).toFixed(1)}% probability
                    </span>
                  </div>
                  <div className="text-xs text-[#9BB0C9] mt-1">
                    Prediction: <strong className="text-[#E6EEF8]">{data.transaction.prediction}</strong> · Step {data.transaction.step} · {formatShortDate(data.transaction.timestamp)}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    onClick={handleExportPdf}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-[#1F334D] bg-[#101D2E] text-[#E6EEF8] hover:border-[#06B6D4] transition-colors cursor-pointer"
                  >
                    <FileDown className="w-3.5 h-3.5 text-[#22D3EE]" />
                    PDF Report
                  </button>
                </div>
              </div>

              {/* Balance movement */}
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[#6E85A1] mb-3">Balance Movement</h3>
                <div className="grid grid-cols-2 gap-4 text-sm border border-[#1F334D] rounded-md p-4 bg-[#07111F]">
                  <div>
                    <div className="text-xs text-[#6E85A1]">Sender</div>
                    <Link
                      to={`/accounts?id=${encodeURIComponent(data.transaction.nameOrig)}`}
                      onClick={onClose}
                      className="font-mono text-[#22D3EE] hover:underline text-xs mt-0.5 block"
                    >
                      {data.transaction.nameOrig}
                    </Link>
                    <div className="mt-2 font-mono tabular-nums text-xs text-[#9BB0C9]">
                      Old: <span className="text-[#E6EEF8]">{formatCurrency(data.transaction.oldbalanceOrg)}</span>
                    </div>
                    <div className="font-mono tabular-nums text-xs text-[#9BB0C9]">
                      New: <span className="text-[#E6EEF8]">{formatCurrency(data.transaction.newbalanceOrig)}</span>
                    </div>
                  </div>
                  <div className="border-l border-[#1F334D] pl-4">
                    <div className="text-xs text-[#6E85A1]">Receiver</div>
                    <Link
                      to={`/accounts?id=${encodeURIComponent(data.transaction.nameDest)}`}
                      onClick={onClose}
                      className="font-mono text-[#22D3EE] hover:underline text-xs mt-0.5 block"
                    >
                      {data.transaction.nameDest}
                    </Link>
                    <div className="mt-2 font-mono tabular-nums text-xs text-[#9BB0C9]">
                      Old: <span className="text-[#E6EEF8]">{formatCurrency(data.transaction.oldbalanceDest)}</span>
                    </div>
                    <div className="font-mono tabular-nums text-xs text-[#9BB0C9]">
                      New: <span className="text-[#E6EEF8]">{formatCurrency(data.transaction.newbalanceDest)}</span>
                    </div>
                  </div>
                  <div className="col-span-2 pt-3 border-t border-[#1F334D] flex items-center justify-between">
                    <span className="text-xs text-[#6E85A1]">Type / Amount</span>
                    <span className="font-mono tabular-nums text-sm font-semibold text-[#E6EEF8]">
                      {data.transaction.type} · {formatCurrency(data.transaction.amount)}
                    </span>
                  </div>
                </div>
              </div>

              {/* Contributing features */}
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[#6E85A1] mb-3">Contributing Model Features</h3>
                <div className="divide-y divide-[#1F334D] border border-[#1F334D] rounded-md bg-[#07111F]">
                  {data.transaction.contributingFeatures.map((feat, idx) => {
                    const widthPct = Math.min(100, Math.round(Math.abs(feat.impact) * 260));
                    const isPositive = feat.impact >= 0;
                    return (
                      <div key={idx} className="px-3.5 py-2.5 flex items-center gap-3 text-xs">
                        <span className="font-mono text-[#E6EEF8] w-40 shrink-0 truncate">{feat.feature}</span>
                        <span className="font-mono tabular-nums text-[#6E85A1] w-20 text-right shrink-0">{feat.value}</span>
                        <div className="flex-1 h-1.5 bg-[#15253A] rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full ${isPositive ? 'bg-[#EF4444]' : 'bg-[#10B981]'}`}
                            style={{ width: `${widthPct}%` }}
                          />
                        </div>
                        <span className={`font-mono tabular-nums w-12 text-right shrink-0 ${isPositive ? 'text-[#F87171]' : 'text-[#34D399]'}`}>
                          {isPositive ? '+' : ''}
                          {feat.impact.toFixed(2)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Explanations */}
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[#6E85A1] mb-2.5">
                  Explanation of Suspicious Behaviour
                </h3>
                <ul className="space-y-2 text-sm text-[#D6E4F4]">
                  {data.transaction.explanation.map((line, i) => (
                    <li key={i} className="flex items-start gap-2.5">
                      <ShieldAlert className="w-4 h-4 text-[#22D3EE] shrink-0 mt-0.5" />
                      <span>{line}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Investigation recommendation & status */}
              <div className="border-t border-[#1F334D] pt-5">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-[#6E85A1]">Investigation Status</h3>
                  <StatusText status={data.transaction.status} />
                </div>
                <div className="flex flex-wrap gap-2">
                  {(['Requires Review', 'Under Investigation', 'Escalated', 'Cleared'] as InvestigationStatus[]).map((st) => (
                    <button
                      key={st}
                      disabled={saving}
                      onClick={() => updateStatus(st)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors cursor-pointer disabled:opacity-50 ${
                        data.transaction.status === st
                          ? 'border-[#06B6D4] bg-[#06B6D4]/15 text-[#22D3EE]'
                          : 'border-[#1F334D] bg-[#101D2E] text-[#9BB0C9] hover:text-[#E6EEF8] hover:border-[#2C4666]'
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </div>
                <p className="text-xs text-[#6E85A1] mt-3 leading-relaxed">
                  Recommendation:{' '}
                  {data.transaction.riskLevel === 'HIGH'
                    ? 'Inspect both counterparties in Graph Intelligence and verify supporting origin balance history before any escalation.'
                    : data.transaction.riskLevel === 'MEDIUM'
                      ? 'Continue monitoring counterparties for repeat fragmented or pass-through activity.'
                      : 'Retain routine monitoring; no immediate manual intervention indicated.'}
                </p>
              </div>

              {/* Related accounts & links */}
              <div className="border-t border-[#1F334D] pt-5">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-[#6E85A1]">Related Transactions</h3>
                  <Link
                    to={`/graph?focus=${encodeURIComponent(data.transaction.nameOrig)}`}
                    onClick={onClose}
                    className="inline-flex items-center gap-1 text-xs text-[#22D3EE] hover:underline"
                  >
                    <GitBranch className="w-3.5 h-3.5" />
                    Explore Graph
                  </Link>
                </div>
                <div className="divide-y divide-[#1F334D] border border-[#1F334D] rounded-md bg-[#07111F]">
                  {data.related.slice(0, 5).map((rel) => (
                    <div key={rel.id} className="px-3.5 py-2 flex items-center justify-between text-xs gap-2">
                      <div className="min-w-0">
                        <span className="font-mono text-[#E6EEF8]">{rel.id}</span>
                        <span className="text-[#6E85A1] mx-1.5">·</span>
                        <span className="font-mono text-[#9BB0C9] truncate">{rel.nameOrig}</span>
                        <ArrowRight className="w-3 h-3 inline mx-1 text-[#6E85A1]" />
                        <span className="font-mono text-[#9BB0C9] truncate">{rel.nameDest}</span>
                      </div>
                      <span className="font-mono tabular-nums text-[#E6EEF8] shrink-0">{formatCurrency(rel.amount)}</span>
                    </div>
                  ))}
                  {data.related.length === 0 && (
                    <div className="px-3.5 py-4 text-xs text-[#6E85A1] text-center">No additional related records loaded.</div>
                  )}
                </div>
              </div>

              <p className="text-[11px] text-[#6E85A1] pt-2 border-t border-[#1F334D]">
                Decision-support notice: Automated scores are simulated demonstration outputs and do not establish criminal activity.
              </p>
            </>
          )}
        </div>
      </aside>
    </div>
  );
}
