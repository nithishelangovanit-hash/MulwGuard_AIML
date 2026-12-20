import { useCallback, useEffect, useState } from 'react';
import { ArrowUpDown, ChevronLeft, ChevronRight, FlaskConical, Search } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { formatCurrency, formatInt, formatShortDate } from '../lib/formatters';
import type { PredictResponse, Transaction, TransactionType } from '../lib/types';
import { PageHeader, RiskIndicator, StatusText } from '../components/RiskIndicator';
import { TransactionDrawer } from '../components/TransactionDrawer';

interface TxListResponse {
  items: Transaction[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export function TransactionsPage() {
  const { dataVersion } = useAuth();
  const [tab, setTab] = useState<'ledger' | 'analyzer'>('ledger');

  // Ledger state
  const [data, setData] = useState<TxListResponse | null>(null);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [riskFilter, setRiskFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [blueOnly, setBlueOnly] = useState(false);
  const [minStep, setMinStep] = useState(1);
  const [maxStep, setMaxStep] = useState(132);
  const [sortBy, setSortBy] = useState<'step' | 'amount' | 'risk'>('step');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [selectedTxId, setSelectedTxId] = useState<string | null>(null);

  // Live /api/predict analyzer state
  const [txIdInput, setTxIdInput] = useState('TXN-DEMO-001');
  const [txTypeInput, setTxTypeInput] = useState<TransactionType>('TRANSFER');
  const [amountInput, setAmountInput] = useState('245000');
  const [oldOrgInput, setOldOrgInput] = useState('245000');
  const [newOrgInput, setNewOrgInput] = useState('0');
  const [oldDestInput, setOldDestInput] = useState('0');
  const [newDestInput, setNewDestInput] = useState('0');
  const [predictRes, setPredictRes] = useState<PredictResponse | null>(null);
  const [predicting, setPredicting] = useState(false);
  const [predictErr, setPredictErr] = useState<string | null>(null);

  const loadTransactions = useCallback(() => {
    setLoading(true);
    const params = new URLSearchParams({
      search,
      type: typeFilter,
      risk: riskFilter,
      status: statusFilter,
      blueOnly: String(blueOnly),
      minStep: String(minStep),
      maxStep: String(maxStep),
      sortBy,
      sortDir,
      page: String(page),
      pageSize: '25',
    });
    apiFetch<TxListResponse>(`/api/transactions?${params.toString()}`)
      .then((res) => setData(res))
      .finally(() => setLoading(false));
  }, [search, typeFilter, riskFilter, statusFilter, blueOnly, minStep, maxStep, sortBy, sortDir, page]);

  useEffect(() => {
    loadTransactions();
  }, [loadTransactions, dataVersion]);

  const toggleSort = (col: 'step' | 'amount' | 'risk') => {
    if (sortBy === col) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else {
      setSortBy(col);
      setSortDir('desc');
    }
    setPage(1);
  };

  const runPredict = async (e: React.FormEvent) => {
    e.preventDefault();
    setPredicting(true);
    setPredictErr(null);
    try {
      const payload = {
        transaction_id: txIdInput,
        amount: Number(amountInput),
        oldbalanceOrg: Number(oldOrgInput),
        newbalanceOrig: Number(newOrgInput),
        oldbalanceDest: Number(oldDestInput),
        newbalanceDest: Number(newDestInput),
        type_CASH_IN: txTypeInput === 'CASH_IN' ? 1 : 0,
        type_CASH_OUT: txTypeInput === 'CASH_OUT' ? 1 : 0,
        type_DEBIT: txTypeInput === 'DEBIT' ? 1 : 0,
        type_PAYMENT: txTypeInput === 'PAYMENT' ? 1 : 0,
        type_TRANSFER: txTypeInput === 'TRANSFER' ? 1 : 0,
      };
      const res = await apiFetch<PredictResponse>('/api/predict', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setPredictRes(res);
    } catch (err) {
      setPredictErr(err instanceof Error ? err.message : 'Prediction failed');
    } finally {
      setPredicting(false);
    }
  };

  return (
    <div className="space-y-5 animate-fade-in">
      <PageHeader
        title="Transaction Intelligence"
        subtitle="Inspect simulated transactions, filter by PaySim channel or step window, open full investigation panels, or score custom transactions via POST /api/predict."
        actions={
          <div className="inline-flex rounded-md border border-[#1F334D] bg-[#0B1626] p-0.5">
            <button
              onClick={() => setTab('ledger')}
              className={`px-3 py-1.5 text-xs font-medium rounded-sm cursor-pointer transition-colors ${
                tab === 'ledger' ? 'bg-[#06B6D4]/20 text-[#22D3EE]' : 'text-[#9BB0C9] hover:text-[#E6EEF8]'
              }`}
            >
              Ledger Explorer
            </button>
            <button
              onClick={() => setTab('analyzer')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-sm cursor-pointer transition-colors ${
                tab === 'analyzer' ? 'bg-[#06B6D4]/20 text-[#22D3EE]' : 'text-[#9BB0C9] hover:text-[#E6EEF8]'
              }`}
            >
              <FlaskConical className="w-3.5 h-3.5" />
              Live /api/predict Tester
            </button>
          </div>
        }
      />

      {tab === 'ledger' ? (
        <>
          {/* Filters Bar */}
          <div className="bg-[#0B1626] border border-[#1F334D] rounded-md p-3.5 flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-3.5 h-3.5 text-[#6E85A1] absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Search Transaction ID or Account (e.g. C-BLUE-COL-01)..."
                className="w-full pl-8 pr-3 py-1.5 rounded-md bg-[#07111F] border border-[#1F334D] text-xs text-[#E6EEF8] placeholder-[#6E85A1] focus:outline-none focus:border-[#06B6D4]"
              />
            </div>

            <select
              value={typeFilter}
              onChange={(e) => {
                setTypeFilter(e.target.value);
                setPage(1);
              }}
              className="px-2.5 py-1.5 rounded-md bg-[#07111F] border border-[#1F334D] text-xs text-[#E6EEF8]"
            >
              {['ALL', 'CASH_OUT', 'TRANSFER', 'CASH_IN', 'PAYMENT', 'DEBIT'].map((t) => (
                <option key={t} value={t}>
                  {t === 'ALL' ? 'All Types' : t}
                </option>
              ))}
            </select>

            <select
              value={riskFilter}
              onChange={(e) => {
                setRiskFilter(e.target.value);
                setPage(1);
              }}
              className="px-2.5 py-1.5 rounded-md bg-[#07111F] border border-[#1F334D] text-xs text-[#E6EEF8]"
            >
              {['ALL', 'HIGH', 'MEDIUM', 'LOW'].map((r) => (
                <option key={r} value={r}>
                  {r === 'ALL' ? 'All Risk' : r}
                </option>
              ))}
            </select>

            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              className="px-2.5 py-1.5 rounded-md bg-[#07111F] border border-[#1F334D] text-xs text-[#E6EEF8]"
            >
              {['ALL', 'None', 'Requires Review', 'Under Investigation', 'Escalated', 'Cleared'].map((s) => (
                <option key={s} value={s}>
                  {s === 'ALL' ? 'All Statuses' : s}
                </option>
              ))}
            </select>

            <div className="flex items-center gap-1.5 text-xs text-[#9BB0C9]">
              <span>Steps</span>
              <input
                type="number"
                min={1}
                max={132}
                value={minStep}
                onChange={(e) => {
                  setMinStep(Math.max(1, Math.min(132, Number(e.target.value) || 1)));
                  setPage(1);
                }}
                className="w-14 px-2 py-1 rounded bg-[#07111F] border border-[#1F334D] text-[#E6EEF8] font-mono tabular-nums"
              />
              <span>–</span>
              <input
                type="number"
                min={1}
                max={132}
                value={maxStep}
                onChange={(e) => {
                  setMaxStep(Math.max(1, Math.min(132, Number(e.target.value) || 132)));
                  setPage(1);
                }}
                className="w-14 px-2 py-1 rounded bg-[#07111F] border border-[#1F334D] text-[#E6EEF8] font-mono tabular-nums"
              />
            </div>

            <label className="inline-flex items-center gap-1.5 text-xs text-[#9BB0C9] cursor-pointer ml-auto">
              <input
                type="checkbox"
                checked={blueOnly}
                onChange={(e) => {
                  setBlueOnly(e.target.checked);
                  setPage(1);
                }}
                className="accent-[#06B6D4]"
              />
              Project Blue only
            </label>
          </div>

          {/* Data Grid */}
          <div className="bg-[#0B1626] border border-[#1F334D] rounded-md overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="border-b border-[#1F334D] bg-[#07111F]/60 text-[#6E85A1] text-left">
                    <th className="py-2.5 px-3 font-medium">Transaction ID</th>
                    <th className="py-2.5 px-2 font-medium">
                      <button onClick={() => toggleSort('step')} className="inline-flex items-center gap-1 hover:text-[#E6EEF8] cursor-pointer">
                        Step / Time <ArrowUpDown className="w-3 h-3" />
                      </button>
                    </th>
                    <th className="py-2.5 px-2 font-medium">Sender</th>
                    <th className="py-2.5 px-2 font-medium">Receiver</th>
                    <th className="py-2.5 px-2 font-medium">Type</th>
                    <th className="py-2.5 px-2 font-medium text-right">
                      <button onClick={() => toggleSort('amount')} className="inline-flex items-center gap-1 hover:text-[#E6EEF8] cursor-pointer">
                        Amount <ArrowUpDown className="w-3 h-3" />
                      </button>
                    </th>
                    <th className="py-2.5 px-2 font-medium text-right">Sender Old Bal</th>
                    <th className="py-2.5 px-2 font-medium text-right">Receiver Old Bal</th>
                    <th className="py-2.5 px-2 font-medium text-right">ML Prob</th>
                    <th className="py-2.5 px-2 font-medium">
                      <button onClick={() => toggleSort('risk')} className="inline-flex items-center gap-1 hover:text-[#E6EEF8] cursor-pointer">
                        Risk <ArrowUpDown className="w-3 h-3" />
                      </button>
                    </th>
                    <th className="py-2.5 px-3 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1F334D]">
                  {loading && !data && (
                    <tr>
                      <td colSpan={11} className="py-12 text-center text-[#6E85A1]">
                        Loading transactions...
                      </td>
                    </tr>
                  )}
                  {(data?.items ?? []).map((tx) => (
                    <tr
                      key={tx.id}
                      onClick={() => setSelectedTxId(tx.id)}
                      className="hover:bg-[#101D2E] cursor-pointer transition-colors"
                    >
                      <td className="py-2.5 px-3 font-mono text-[#22D3EE] whitespace-nowrap">
                        {tx.id}
                        {tx.isBlueNetwork && <span className="ml-1.5 text-[10px] text-[#3B82F6]">BLUE</span>}
                      </td>
                      <td className="py-2.5 px-2 font-mono tabular-nums text-[#9BB0C9] whitespace-nowrap">
                        S{tx.step} · {formatShortDate(tx.timestamp)}
                      </td>
                      <td className="py-2.5 px-2 font-mono text-[#E6EEF8] whitespace-nowrap">{tx.nameOrig}</td>
                      <td className="py-2.5 px-2 font-mono text-[#D6E4F4] whitespace-nowrap">{tx.nameDest}</td>
                      <td className="py-2.5 px-2 text-[#9BB0C9] whitespace-nowrap">{tx.type}</td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums text-[#E6EEF8] whitespace-nowrap">
                        {formatCurrency(tx.amount)}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums text-[#9BB0C9] whitespace-nowrap">
                        {formatCurrency(tx.oldbalanceOrg)}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums text-[#9BB0C9] whitespace-nowrap">
                        {formatCurrency(tx.oldbalanceDest)}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums text-[#E6EEF8] whitespace-nowrap">
                        {(tx.mlProbability * 100).toFixed(1)}%
                      </td>
                      <td className="py-2.5 px-2">
                        <RiskIndicator level={tx.riskLevel} score={tx.riskScore} compact />
                      </td>
                      <td className="py-2.5 px-3">
                        <StatusText status={tx.status} />
                      </td>
                    </tr>
                  ))}
                  {data && data.items.length === 0 && (
                    <tr>
                      <td colSpan={11} className="py-12 text-center text-[#6E85A1]">
                        No transactions match the active filters.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* Pagination */}
            {data && (
              <div className="px-4 py-3 border-t border-[#1F334D] flex items-center justify-between text-xs text-[#9BB0C9]">
                <span className="font-mono tabular-nums">
                  Showing {(data.page - 1) * data.pageSize + (data.total > 0 ? 1 : 0)}–
                  {Math.min(data.page * data.pageSize, data.total)} of {formatInt(data.total)}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="p-1.5 rounded border border-[#1F334D] hover:border-[#2C4666] disabled:opacity-40 cursor-pointer"
                    aria-label="Previous page"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <span className="font-mono tabular-nums">
                    {data.page} / {data.totalPages}
                  </span>
                  <button
                    disabled={page >= data.totalPages}
                    onClick={() => setPage((p) => Math.min(data.totalPages, p + 1))}
                    className="p-1.5 rounded border border-[#1F334D] hover:border-[#2C4666] disabled:opacity-40 cursor-pointer"
                    aria-label="Next page"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}
          </div>
        </>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <form onSubmit={runPredict} className="bg-[#0B1626] border border-[#1F334D] rounded-md p-6 space-y-4">
            <div>
              <h2 className="text-base font-semibold text-[#E6EEF8]">Simulate PaySim Scoring Request</h2>
              <p className="text-xs text-[#6E85A1] mt-1">
                Sends exact PaySim features to <span className="font-mono text-[#22D3EE]">POST /api/predict</span> using
                the clearly labelled heuristic simulation engine.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3.5 text-xs">
              <div>
                <label className="block text-[#9BB0C9] mb-1">Transaction ID</label>
                <input
                  value={txIdInput}
                  onChange={(e) => setTxIdInput(e.target.value)}
                  className="w-full px-3 py-2 rounded bg-[#07111F] border border-[#1F334D] font-mono text-[#E6EEF8]"
                />
              </div>
              <div>
                <label className="block text-[#9BB0C9] mb-1">Transaction Type</label>
                <select
                  value={txTypeInput}
                  onChange={(e) => setTxTypeInput(e.target.value as TransactionType)}
                  className="w-full px-3 py-2 rounded bg-[#07111F] border border-[#1F334D] text-[#E6EEF8]"
                >
                  {['TRANSFER', 'CASH_OUT', 'PAYMENT', 'CASH_IN', 'DEBIT'].map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
              <div className="col-span-2">
                <label className="block text-[#9BB0C9] mb-1">Amount</label>
                <input
                  type="number"
                  step="any"
                  value={amountInput}
                  onChange={(e) => setAmountInput(e.target.value)}
                  className="w-full px-3 py-2 rounded bg-[#07111F] border border-[#1F334D] font-mono tabular-nums text-[#E6EEF8]"
                />
              </div>
              <div>
                <label className="block text-[#9BB0C9] mb-1">oldbalanceOrg</label>
                <input
                  type="number"
                  step="any"
                  value={oldOrgInput}
                  onChange={(e) => setOldOrgInput(e.target.value)}
                  className="w-full px-3 py-2 rounded bg-[#07111F] border border-[#1F334D] font-mono tabular-nums text-[#E6EEF8]"
                />
              </div>
              <div>
                <label className="block text-[#9BB0C9] mb-1">newbalanceOrig</label>
                <input
                  type="number"
                  step="any"
                  value={newOrgInput}
                  onChange={(e) => setNewOrgInput(e.target.value)}
                  className="w-full px-3 py-2 rounded bg-[#07111F] border border-[#1F334D] font-mono tabular-nums text-[#E6EEF8]"
                />
              </div>
              <div>
                <label className="block text-[#9BB0C9] mb-1">oldbalanceDest</label>
                <input
                  type="number"
                  step="any"
                  value={oldDestInput}
                  onChange={(e) => setOldDestInput(e.target.value)}
                  className="w-full px-3 py-2 rounded bg-[#07111F] border border-[#1F334D] font-mono tabular-nums text-[#E6EEF8]"
                />
              </div>
              <div>
                <label className="block text-[#9BB0C9] mb-1">newbalanceDest</label>
                <input
                  type="number"
                  step="any"
                  value={newDestInput}
                  onChange={(e) => setNewDestInput(e.target.value)}
                  className="w-full px-3 py-2 rounded bg-[#07111F] border border-[#1F334D] font-mono tabular-nums text-[#E6EEF8]"
                />
              </div>
            </div>

            {predictErr && <div className="text-xs text-[#FCA5A5]">{predictErr}</div>}

            <div className="flex flex-wrap gap-2 pt-2">
              <button
                type="submit"
                disabled={predicting}
                className="px-4 py-2 rounded-md bg-[#06B6D4] hover:bg-[#22D3EE] text-[#04101B] font-semibold text-xs cursor-pointer disabled:opacity-60"
              >
                {predicting ? 'Scoring...' : 'Score Transaction'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setTxTypeInput('PAYMENT');
                  setAmountInput('148.50');
                  setOldOrgInput('6420.00');
                  setNewOrgInput('6271.50');
                  setOldDestInput('12500.00');
                  setNewDestInput('12648.50');
                }}
                className="px-3 py-2 rounded-md border border-[#1F334D] bg-[#101D2E] text-[#9BB0C9] hover:text-[#E6EEF8] text-xs cursor-pointer"
              >
                Load Routine Payment
              </button>
              <button
                type="button"
                onClick={() => {
                  setTxTypeInput('TRANSFER');
                  setAmountInput('245000');
                  setOldOrgInput('245000');
                  setNewOrgInput('0');
                  setOldDestInput('0');
                  setNewDestInput('0');
                }}
                className="px-3 py-2 rounded-md border border-[#1F334D] bg-[#101D2E] text-[#9BB0C9] hover:text-[#E6EEF8] text-xs cursor-pointer"
              >
                Load Exact-Drain Transfer
              </button>
            </div>
          </form>

          <div className="bg-[#0B1626] border border-[#1F334D] rounded-md p-6">
            <h2 className="text-base font-semibold text-[#E6EEF8] mb-1">API Prediction Response</h2>
            <p className="text-xs text-[#6E85A1] mb-4">Simulated decision-support output — not a trained model inference claim.</p>

            {predictRes ? (
              <div className="space-y-4">
                <div className="flex items-center justify-between pb-3 border-b border-[#1F334D]">
                  <RiskIndicator level={predictRes.risk_level} score={predictRes.risk_score} />
                  <span className="font-mono tabular-nums text-sm text-[#E6EEF8]">
                    {(predictRes.fraud_probability * 100).toFixed(1)}% prob · {predictRes.prediction}
                  </span>
                </div>
                <ul className="space-y-1.5 text-xs text-[#D6E4F4] list-disc pl-4">
                  {predictRes.explanation.map((line, i) => (
                    <li key={i}>{line}</li>
                  ))}
                </ul>
                <pre className="p-3.5 rounded-md bg-[#07111F] border border-[#1F334D] text-[11px] font-mono text-[#9BB0C9] overflow-x-auto">
{JSON.stringify(
  {
    transaction_id: predictRes.transaction_id,
    fraud_probability: predictRes.fraud_probability,
    risk_level: predictRes.risk_level,
    prediction: predictRes.prediction,
    explanation: predictRes.explanation,
  },
  null,
  2
)}
                </pre>
              </div>
            ) : (
              <div className="py-16 text-center text-xs text-[#6E85A1]">
                Submit parameters on the left to inspect the live JSON response from <span className="font-mono">/api/predict</span>.
              </div>
            )}
          </div>
        </div>
      )}

      <TransactionDrawer
        transactionId={selectedTxId}
        onClose={() => setSelectedTxId(null)}
        onUpdated={loadTransactions}
      />
    </div>
  );
}
