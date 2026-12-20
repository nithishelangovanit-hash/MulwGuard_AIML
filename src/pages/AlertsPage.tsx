import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Search, X } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { formatShortDate } from '../lib/formatters';
import type { AlertItem, AlertStatus } from '../lib/types';
import { PageHeader, RiskIndicator, StatusText } from '../components/RiskIndicator';

const ALERT_STATUSES: AlertStatus[] = ['Open', 'Under Review', 'Escalated', 'Cleared', 'False Positive'];

export function AlertsPage() {
  const { dataVersion, bumpDataVersion } = useAuth();
  const [alerts, setAlerts] = useState<AlertItem[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [riskFilter, setRiskFilter] = useState('ALL');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [noteText, setNoteText] = useState('');
  const [saving, setSaving] = useState(false);

  const loadAlerts = useCallback(() => {
    const params = new URLSearchParams({ search, status: statusFilter, risk: riskFilter });
    apiFetch<{ items: AlertItem[] }>(`/api/alerts?${params.toString()}`).then((res) => {
      setAlerts(res.items);
    });
  }, [search, statusFilter, riskFilter]);

  useEffect(() => {
    loadAlerts();
  }, [loadAlerts, dataVersion]);

  const selected = alerts.find((a) => a.id === selectedId) ?? null;

  const updateAlert = async (alertId: string, body: { status?: AlertStatus; note?: string }) => {
    setSaving(true);
    try {
      const res = await apiFetch<{ alert: AlertItem }>(`/api/alerts/${encodeURIComponent(alertId)}`, {
        method: 'PATCH',
        body: JSON.stringify(body),
      });
      setAlerts((prev) => prev.map((a) => (a.id === alertId ? res.alert : a)));
      setNoteText('');
      bumpDataVersion();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5 animate-fade-in">
      <PageHeader
        title="Alert Management"
        subtitle="Triage suspicious transaction, smurfing, merchant anomaly, and potential mule alerts. Record analyst notes, audit history, and false-positive dispositions."
      />

      {/* Filter toolbar */}
      <div className="bg-[#0B1626] border border-[#1F334D] rounded-md p-3.5 flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-3.5 h-3.5 text-[#6E85A1] absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search Alert ID, Account, Transaction, or summary..."
            className="w-full pl-8 pr-3 py-1.5 rounded bg-[#07111F] border border-[#1F334D] text-xs text-[#E6EEF8] placeholder-[#6E85A1] focus:outline-none focus:border-[#06B6D4]"
          />
        </div>
        <select
          value={riskFilter}
          onChange={(e) => setRiskFilter(e.target.value)}
          className="px-2.5 py-1.5 rounded bg-[#07111F] border border-[#1F334D] text-xs text-[#E6EEF8]"
        >
          <option value="ALL">All Risk Levels</option>
          <option value="HIGH">HIGH</option>
          <option value="MEDIUM">MEDIUM</option>
          <option value="LOW">LOW</option>
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-2.5 py-1.5 rounded bg-[#07111F] border border-[#1F334D] text-xs text-[#E6EEF8]"
        >
          <option value="ALL">All Statuses</option>
          {ALERT_STATUSES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        <span className="text-xs font-mono tabular-nums text-[#6E85A1] ml-auto">{alerts.length} alerts</span>
      </div>

      {/* Table */}
      <div className="bg-[#0B1626] border border-[#1F334D] rounded-md overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="border-b border-[#1F334D] bg-[#07111F]/60 text-[#6E85A1] text-left">
                <th className="py-2.5 px-4 font-medium">Alert ID</th>
                <th className="py-2.5 px-2 font-medium">Account</th>
                <th className="py-2.5 px-2 font-medium">Transaction</th>
                <th className="py-2.5 px-2 font-medium">Alert Type</th>
                <th className="py-2.5 px-2 font-medium">Risk</th>
                <th className="py-2.5 px-2 font-medium">Detected</th>
                <th className="py-2.5 px-4 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1F334D]">
              {alerts.map((a) => (
                <tr
                  key={a.id}
                  onClick={() => setSelectedId(a.id)}
                  className={`cursor-pointer transition-colors ${selectedId === a.id ? 'bg-[#06B6D4]/8' : 'hover:bg-[#101D2E]'}`}
                >
                  <td className="py-2.5 px-4 font-mono text-[#22D3EE] whitespace-nowrap">
                    {a.id}
                    {a.isBlueNetwork && <span className="ml-1.5 text-[10px] text-[#3B82F6]">BLUE</span>}
                  </td>
                  <td className="py-2.5 px-2 font-mono text-[#E6EEF8] whitespace-nowrap">{a.accountId}</td>
                  <td className="py-2.5 px-2 font-mono text-[#9BB0C9] whitespace-nowrap">{a.transactionId}</td>
                  <td className="py-2.5 px-2 text-[#D6E4F4] whitespace-nowrap">{a.alertType}</td>
                  <td className="py-2.5 px-2">
                    <RiskIndicator level={a.riskLevel} score={a.riskScore} compact />
                  </td>
                  <td className="py-2.5 px-2 font-mono tabular-nums text-[#9BB0C9] whitespace-nowrap">
                    {formatShortDate(a.timestamp)}
                  </td>
                  <td className="py-2.5 px-4">
                    <StatusText status={a.status} />
                  </td>
                </tr>
              ))}
              {alerts.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-[#6E85A1]">No alerts match current filters.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Alert Detail Drawer */}
      {selected && (
        <div className="fixed inset-0 z-50 flex justify-end bg-[#040B14]/75" onClick={() => setSelectedId(null)}>
          <aside
            className="w-full max-w-lg bg-[#0B1626] border-l border-[#1F334D] h-full overflow-y-auto p-6 space-y-5 animate-fade-in"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between pb-4 border-b border-[#1F334D]">
              <div>
                <div className="text-xs font-mono text-[#22D3EE]">{selected.id}</div>
                <h2 className="text-lg font-bold text-[#E6EEF8] mt-0.5">{selected.alertType}</h2>
                <div className="mt-1.5 flex items-center gap-3">
                  <RiskIndicator level={selected.riskLevel} score={selected.riskScore} />
                  <StatusText status={selected.status} />
                </div>
              </div>
              <button
                onClick={() => setSelectedId(null)}
                className="p-1.5 text-[#9BB0C9] hover:text-[#E6EEF8] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="text-xs space-y-2">
              <div className="flex justify-between">
                <span className="text-[#6E85A1]">Account</span>
                <Link to={`/accounts?id=${encodeURIComponent(selected.accountId)}`} className="font-mono text-[#22D3EE] hover:underline">
                  {selected.accountId}
                </Link>
              </div>
              <div className="flex justify-between">
                <span className="text-[#6E85A1]">Transaction ID</span>
                <span className="font-mono text-[#E6EEF8]">{selected.transactionId}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#6E85A1]">Detection Timestamp</span>
                <span className="font-mono text-[#9BB0C9]">{formatShortDate(selected.timestamp)}</span>
              </div>
              <p className="text-[#D6E4F4] pt-2 border-t border-[#1F334D] leading-relaxed">{selected.summary}</p>
            </div>

            {/* Assign Status */}
            <div className="space-y-2.5 pt-3 border-t border-[#1F334D]">
              <div className="text-xs font-semibold uppercase tracking-wider text-[#6E85A1]">Update Disposition</div>
              <div className="flex flex-wrap gap-2">
                {ALERT_STATUSES.map((st) => (
                  <button
                    key={st}
                    disabled={saving}
                    onClick={() => updateAlert(selected.id, { status: st })}
                    className={`px-2.5 py-1.5 rounded text-xs font-medium border cursor-pointer disabled:opacity-50 ${
                      selected.status === st
                        ? 'border-[#06B6D4] bg-[#06B6D4]/15 text-[#22D3EE]'
                        : 'border-[#1F334D] bg-[#101D2E] text-[#9BB0C9] hover:text-[#E6EEF8]'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
              <button
                disabled={saving}
                onClick={() => updateAlert(selected.id, { status: 'False Positive', note: 'Marked as false positive during analyst triage.' })}
                className="inline-flex items-center gap-1.5 text-xs text-[#34D399] hover:underline cursor-pointer pt-1"
              >
                <CheckCircle2 className="w-3.5 h-3.5" /> Quick-mark as False Positive
              </button>
            </div>

            {/* Analyst Notes */}
            <div className="space-y-2.5 pt-3 border-t border-[#1F334D]">
              <div className="text-xs font-semibold uppercase tracking-wider text-[#6E85A1]">Analyst Notes</div>
              <div className="flex gap-2">
                <input
                  value={noteText}
                  onChange={(e) => setNoteText(e.target.value)}
                  placeholder="Add review note..."
                  className="flex-1 px-3 py-1.5 rounded bg-[#07111F] border border-[#1F334D] text-xs text-[#E6EEF8] placeholder-[#6E85A1]"
                />
                <button
                  disabled={saving || !noteText.trim()}
                  onClick={() => updateAlert(selected.id, { note: noteText })}
                  className="px-3 py-1.5 rounded bg-[#06B6D4] text-[#04101B] font-semibold text-xs cursor-pointer disabled:opacity-40"
                >
                  Save
                </button>
              </div>
              <div className="space-y-2">
                {selected.notes.map((n) => (
                  <div key={n.id} className="text-xs bg-[#07111F] border border-[#1F334D] rounded p-2.5">
                    <div className="text-[11px] text-[#6E85A1]">{n.author} · {formatShortDate(n.timestamp)}</div>
                    <div className="text-[#D6E4F4] mt-1">{n.text}</div>
                  </div>
                ))}
                {selected.notes.length === 0 && (
                  <div className="text-xs text-[#6E85A1]">No analyst notes added yet.</div>
                )}
              </div>
            </div>

            {/* Alert History */}
            <div className="space-y-2 pt-3 border-t border-[#1F334D]">
              <div className="text-xs font-semibold uppercase tracking-wider text-[#6E85A1]">Audit History</div>
              <div className="space-y-1.5 text-[11px]">
                {selected.history.map((h, i) => (
                  <div key={i} className="flex items-start justify-between gap-2 text-[#9BB0C9]">
                    <span><strong className="text-[#D6E4F4]">{h.actor}</strong>: {h.action}</span>
                    <span className="font-mono text-[#6E85A1] shrink-0">{formatShortDate(h.timestamp)}</span>
                  </div>
                ))}
              </div>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
