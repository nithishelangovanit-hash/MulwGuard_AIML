import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { RotateCcw, Save, ShieldAlert } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { formatShortDate } from '../lib/formatters';
import type { ModelKey, RiskConfig } from '../lib/types';
import { PageHeader, RiskIndicator, StatusText } from '../components/RiskIndicator';

interface AdminOverview {
  riskConfig: RiskConfig;
  systemStats: {
    transactions: number;
    customers: number;
    merchants: number;
    alertsTotal: number;
    alertsOpen: number;
    reportsGenerated: number;
    storageEngine: string;
    apiFramework: string;
  };
  investigationRecords: {
    id: string;
    kind: string;
    roleTag: string;
    combinedRiskScore: number;
    riskLevel: 'LOW' | 'MEDIUM' | 'HIGH';
    status: string;
    lastUpdated: string | null;
  }[];
  auditLog: { timestamp: string; actor: string; action: string; target: string }[];
}

export function AdminPage() {
  const { user, dataVersion, bumpDataVersion, resetDemo } = useAuth();
  const [data, setData] = useState<AdminOverview | null>(null);
  const [mlW, setMlW] = useState(50);
  const [graphW, setGraphW] = useState(30);
  const [merchW, setMerchW] = useState(20);
  const [lowT, setLowT] = useState(40);
  const [highT, setHighT] = useState(80);
  const [activeModel, setActiveModel] = useState<ModelKey>('decision_tree');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<AdminOverview>('/api/admin/overview').then((res) => {
      setData(res);
      setMlW(Math.round(res.riskConfig.mlWeight * 100));
      setGraphW(Math.round(res.riskConfig.graphWeight * 100));
      setMerchW(Math.round(res.riskConfig.merchantWeight * 100));
      setLowT(res.riskConfig.lowThreshold);
      setHighT(res.riskConfig.highThreshold);
      setActiveModel(res.riskConfig.activeModel);
    });
  }, [dataVersion]);

  if (user?.role !== 'admin') {
    return (
      <div className="bg-[#0B1626] border border-[#1F334D] rounded-md p-10 text-center space-y-3">
        <ShieldAlert className="w-8 h-8 text-[#FBBF24] mx-auto" />
        <h2 className="text-lg font-bold text-[#E6EEF8]">Administrator Access Required</h2>
        <p className="text-sm text-[#9BB0C9] max-w-md mx-auto">
          You are currently signed in with the Financial Analyst role. Sign out and re-enter as Administrator to
          configure hybrid risk weights, thresholds, and demo datasets.
        </p>
      </div>
    );
  }

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    setErrMsg(null);
    try {
      await apiFetch('/api/admin/config', {
        method: 'PUT',
        body: JSON.stringify({
          mlWeight: mlW,
          graphWeight: graphW,
          merchantWeight: merchW,
          lowThreshold: lowT,
          highThreshold: highT,
          activeModel,
        }),
      });
      bumpDataVersion();
      setFeedback('Hybrid weights and thresholds saved. All account and alert risk levels recalculated.');
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Unable to save configuration');
    } finally {
      setSaving(false);
    }
  };

  const handleResetDemo = async () => {
    await resetDemo();
    setFeedback('Demonstration dataset and scoring weights reset to baseline defaults.');
  };

  const weightSum = mlW + graphW + merchW;

  return (
    <div className="space-y-6 animate-fade-in">
      <PageHeader
        title="Platform Administration"
        subtitle="Manage hybrid risk weights, classification thresholds, scoring profile selection, investigation records, and demonstration data resets."
        actions={
          <button
            onClick={handleResetDemo}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[#EF4444]/40 bg-[#EF4444]/10 text-[#FCA5A5] hover:bg-[#EF4444]/20 text-xs font-medium cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" /> Reset Demonstration Data
          </button>
        }
      />

      {/* System stats */}
      {data && (
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3.5">
          {[
            { label: 'Transactions', val: data.systemStats.transactions.toLocaleString('en-US') },
            { label: 'Customer Accounts', val: data.systemStats.customers.toLocaleString('en-US') },
            { label: 'Merchant Accounts', val: data.systemStats.merchants.toLocaleString('en-US') },
            { label: 'Total Alerts', val: data.systemStats.alertsTotal.toLocaleString('en-US') },
            { label: 'Open Alerts', val: data.systemStats.alertsOpen.toLocaleString('en-US') },
            { label: 'PDF Reports Logged', val: data.systemStats.reportsGenerated.toLocaleString('en-US') },
          ].map((s) => (
            <div key={s.label} className="bg-[#0B1626] border border-[#1F334D] rounded-md px-4 py-3">
              <div className="text-[11px] text-[#6E85A1]">{s.label}</div>
              <div className="font-mono tabular-nums text-xl font-semibold text-[#E6EEF8] mt-1">{s.val}</div>
            </div>
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        {/* Configurable Hybrid Scoring */}
        <form onSubmit={handleSaveConfig} className="bg-[#0B1626] border border-[#1F334D] rounded-md p-6 space-y-5">
          <div>
            <h2 className="text-base font-semibold text-[#E6EEF8]">Hybrid Risk Scoring &amp; Thresholds</h2>
            <p className="text-xs text-[#6E85A1] mt-1">
              Default demonstration weights: ML 50% · Graph 30% · Merchant 20%. Normalized automatically on save.
            </p>
          </div>

          <div className="space-y-3 text-xs">
            <div className="flex items-center justify-between gap-4">
              <label className="text-[#D6E4F4] w-40">ML Fraud Engine (%)</label>
              <input type="range" min={0} max={100} value={mlW} onChange={(e) => setMlW(Number(e.target.value))} className="flex-1 accent-[#06B6D4]" />
              <span className="font-mono tabular-nums w-12 text-right text-[#E6EEF8]">{mlW}%</span>
            </div>
            <div className="flex items-center justify-between gap-4">
              <label className="text-[#D6E4F4] w-40">Graph Intelligence (%)</label>
              <input type="range" min={0} max={100} value={graphW} onChange={(e) => setGraphW(Number(e.target.value))} className="flex-1 accent-[#3B82F6]" />
              <span className="font-mono tabular-nums w-12 text-right text-[#E6EEF8]">{graphW}%</span>
            </div>
            <div className="flex items-center justify-between gap-4">
              <label className="text-[#D6E4F4] w-40">Merchant Signals (%)</label>
              <input type="range" min={0} max={100} value={merchW} onChange={(e) => setMerchW(Number(e.target.value))} className="flex-1 accent-[#F59E0B]" />
              <span className="font-mono tabular-nums w-12 text-right text-[#E6EEF8]">{merchW}%</span>
            </div>
            <div className={`text-[11px] font-mono ${weightSum === 100 ? 'text-[#34D399]' : 'text-[#FBBF24]'}`}>
              Total weight input: {weightSum}% {weightSum !== 100 ? '(will normalize to 100%)' : ''}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4 pt-3 border-t border-[#1F334D] text-xs">
            <div>
              <label className="block text-[#9BB0C9] mb-1">LOW Risk Max (0 – X)</label>
              <input
                type="number"
                min={5}
                max={80}
                value={lowT}
                onChange={(e) => setLowT(Number(e.target.value))}
                className="w-full px-3 py-2 rounded bg-[#07111F] border border-[#1F334D] font-mono tabular-nums text-[#E6EEF8]"
              />
            </div>
            <div>
              <label className="block text-[#9BB0C9] mb-1">HIGH Risk Min (Y – 100)</label>
              <input
                type="number"
                min={20}
                max={99}
                value={highT}
                onChange={(e) => setHighT(Number(e.target.value))}
                className="w-full px-3 py-2 rounded bg-[#07111F] border border-[#1F334D] font-mono tabular-nums text-[#E6EEF8]"
              />
            </div>
          </div>

          <div className="text-xs">
            <label className="block text-[#9BB0C9] mb-1">Simulation Scoring Profile</label>
            <select
              value={activeModel}
              onChange={(e) => setActiveModel(e.target.value as ModelKey)}
              className="w-full px-3 py-2 rounded bg-[#07111F] border border-[#1F334D] text-[#E6EEF8]"
            >
              <option value="decision_tree">Decision Tree (Pre-Txn Simulation Profile)</option>
              <option value="random_forest">Random Forest (High-Precision Simulation Profile)</option>
              <option value="logistic_regression">Logistic Regression (High-Recall Simulation Profile)</option>
            </select>
          </div>

          {errMsg && <div className="text-xs text-[#FCA5A5]">{errMsg}</div>}
          {feedback && <div className="text-xs text-[#34D399]">{feedback}</div>}

          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-md bg-[#06B6D4] hover:bg-[#22D3EE] text-[#04101B] font-semibold text-xs cursor-pointer disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            {saving ? 'Saving...' : 'Apply & Recalculate Risks'}
          </button>
        </form>

        {/* Architecture & Audit Log */}
        <div className="bg-[#0B1626] border border-[#1F334D] rounded-md p-6 flex flex-col gap-5">
          <div>
            <h2 className="text-base font-semibold text-[#E6EEF8] mb-2">Backend Architecture Readiness</h2>
            <div className="text-xs text-[#9BB0C9] space-y-1.5 bg-[#07111F] border border-[#1F334D] rounded p-3">
              <div><strong className="text-[#E6EEF8]">Data Layer:</strong> {data?.systemStats.storageEngine}</div>
              <div><strong className="text-[#E6EEF8]">API Surface:</strong> {data?.systemStats.apiFramework}</div>
              <div><strong className="text-[#E6EEF8]">Endpoints:</strong> <span className="font-mono text-[#22D3EE]">/api/predict, /api/analyze, /api/model-metrics, /api/model-information</span></div>
            </div>
          </div>

          <div className="flex-1">
            <h2 className="text-sm font-semibold text-[#E6EEF8] mb-2.5">Recent Audit Log</h2>
            <div className="divide-y divide-[#1F334D] border border-[#1F334D] rounded bg-[#07111F] max-h-64 overflow-y-auto">
              {(data?.auditLog ?? []).map((entry, idx) => (
                <div key={idx} className="px-3 py-2 text-[11px] flex items-start justify-between gap-3">
                  <div>
                    <span className="text-[#E6EEF8] font-medium">{entry.actor}</span>{' '}
                    <span className="text-[#9BB0C9]">{entry.action}</span>
                  </div>
                  <span className="font-mono text-[#6E85A1] shrink-0">{formatShortDate(entry.timestamp)}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Investigation Records */}
      <div className="bg-[#0B1626] border border-[#1F334D] rounded-md overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#1F334D]">
          <h2 className="text-sm font-semibold text-[#E6EEF8]">Active Investigation Records</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="border-b border-[#1F334D] bg-[#07111F]/60 text-[#6E85A1] text-left">
                <th className="py-2.5 px-4 font-medium">Account</th>
                <th className="py-2.5 px-2 font-medium">Classification</th>
                <th className="py-2.5 px-2 font-medium">Risk</th>
                <th className="py-2.5 px-2 font-medium">Status</th>
                <th className="py-2.5 px-4 font-medium">Updated</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1F334D]">
              {(data?.investigationRecords ?? []).map((rec) => (
                <tr key={rec.id} className="hover:bg-[#101D2E]">
                  <td className="py-2.5 px-4 font-mono">
                    <Link to={`/accounts?id=${encodeURIComponent(rec.id)}`} className="text-[#22D3EE] hover:underline">
                      {rec.id}
                    </Link>
                  </td>
                  <td className="py-2.5 px-2 text-[#D6E4F4]">{rec.roleTag}</td>
                  <td className="py-2.5 px-2">
                    <RiskIndicator level={rec.riskLevel} score={rec.combinedRiskScore} compact />
                  </td>
                  <td className="py-2.5 px-2"><StatusText status={rec.status} /></td>
                  <td className="py-2.5 px-4 font-mono text-[#9BB0C9]">
                    {rec.lastUpdated ? formatShortDate(rec.lastUpdated) : '—'}
                  </td>
                </tr>
              ))}
              {data && data.investigationRecords.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-[#6E85A1]">
                    No accounts have been transitioned to Under Investigation, Escalated, or Cleared yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
