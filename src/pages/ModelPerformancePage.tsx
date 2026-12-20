import { useEffect, useState } from 'react';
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
import { AlertTriangle, CheckCircle2, Info } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { formatPct } from '../lib/formatters';
import type { ExperimentSuite, ModelKey } from '../lib/types';
import { PageHeader } from '../components/RiskIndicator';

interface ModelMetricsResponse {
  activeModel: ModelKey;
  experiments: ExperimentSuite[];
  edaFacts: {
    totalAccounts: number;
    customerAccounts: number;
    merchantAccounts: number;
    fanInP99PerStep: number;
    fanInMaxPerStep: number;
    topObservedReceiver: { id: string; inDegree10k: number; inDegree83k: number; inDegree1_17m: number };
    typeDistribution1_17m: { type: string; count: number; fraud: number; fraudRatePct: number }[];
    drainPattern1_17m: { category: string; fraudPct: number; legitPct: number }[];
  };
}

export function ModelPerformancePage() {
  const { user, bumpDataVersion } = useAuth();
  const [payload, setPayload] = useState<ModelMetricsResponse | null>(null);
  const [suiteId, setSuiteId] = useState<string>('chronological_1_17m');
  const [selectedModelKey, setSelectedModelKey] = useState<string>('decision_tree');
  const [savingModel, setSavingModel] = useState(false);

  useEffect(() => {
    apiFetch<ModelMetricsResponse>('/api/model-metrics').then((res) => setPayload(res));
  }, []);

  const suite = payload?.experiments.find((e) => e.id === suiteId) ?? payload?.experiments[0];
  const focusedModel = suite?.models.find((m) => m.key === selectedModelKey) ?? suite?.models[0];

  const handleActivateModel = async (key: ModelKey) => {
    setSavingModel(true);
    try {
      await apiFetch('/api/admin/model', {
        method: 'POST',
        body: JSON.stringify({ activeModel: key }),
      });
      setPayload((prev) => (prev ? { ...prev, activeModel: key } : prev));
      bumpDataVersion();
    } finally {
      setSavingModel(false);
    }
  };

  const tooltipStyle = {
    backgroundColor: '#0B1626',
    border: '1px solid #1F334D',
    borderRadius: '6px',
    color: '#E6EEF8',
    fontSize: '12px',
  };

  const comparisonData = (suite?.models ?? [])
    .filter((m) => !m.isDiagnostic)
    .map((m) => ({
      name: m.name.replace(/ \(.*\)/, ''),
      Precision: Number((m.precision * 100).toFixed(2)),
      Recall: Number((m.recall * 100).toFixed(2)),
      F1: Number((m.f1 * 100).toFixed(2)),
      'PR-AUC': Number((m.prAuc * 100).toFixed(2)),
    }));

  const featureImpData =
    suite?.models.find((m) => m.featureImportances)?.featureImportances?.map((f) => ({
      feature: f.feature,
      importance: Number((f.importance * 100).toFixed(2)),
    })) ?? [];

  return (
    <div className="space-y-6 animate-fade-in">
      <PageHeader
        title="ML Model Performance & Notebook Benchmarks"
        subtitle="Exact experimentally measured metrics imported from the supplied PaySim notebooks (no synthetic or fabricated benchmark scores). Live app transaction scores remain clearly labelled as simulation mode."
        actions={
          <div className="inline-flex rounded-md border border-[#1F334D] bg-[#0B1626] p-0.5">
            {(payload?.experiments ?? []).map((exp) => (
              <button
                key={exp.id}
                onClick={() => {
                  setSuiteId(exp.id);
                  setSelectedModelKey(exp.models[0]?.key ?? 'decision_tree');
                }}
                className={`px-3 py-1.5 text-xs font-medium rounded-sm cursor-pointer transition-colors ${
                  suiteId === exp.id ? 'bg-[#06B6D4]/20 text-[#22D3EE]' : 'text-[#9BB0C9] hover:text-[#E6EEF8]'
                }`}
              >
                {exp.label}
              </button>
            ))}
          </div>
        }
      />

      {/* Experiment provenance note */}
      {suite && (
        <div className="bg-[#0B1626] border border-[#1F334D] rounded-md p-4 flex flex-col md:flex-row md:items-center justify-between gap-4 text-xs">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-[#E6EEF8] font-medium">
              <Info className="w-4 h-4 text-[#22D3EE] shrink-0" />
              <span>Source Notebook: <span className="font-mono text-[#22D3EE]">{suite.sourceNotebook}</span></span>
            </div>
            <p className="text-[#9BB0C9] leading-relaxed">{suite.datasetSummary}</p>
            <p className="text-[#6E85A1] leading-relaxed">{suite.splitStrategy}</p>
          </div>
          {suite.baselineAccuracy !== undefined && (
            <div className="shrink-0 text-right border-t md:border-t-0 md:border-l border-[#1F334D] pt-3 md:pt-0 md:pl-5">
              <div className="text-[11px] text-[#6E85A1]">Majority Baseline Acc.</div>
              <div className="font-mono tabular-nums text-lg font-semibold text-[#FBBF24]">
                {formatPct(suite.baselineAccuracy, 4)}
              </div>
              <div className="text-[11px] text-[#6E85A1]">Fraud rate {suite.fraudRatePct.toFixed(4)}%</div>
            </div>
          )}
        </div>
      )}

      {/* Model comparison table */}
      <div className="bg-[#0B1626] border border-[#1F334D] rounded-md overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="border-b border-[#1F334D] bg-[#07111F]/60 text-[#6E85A1] text-left">
                <th className="py-2.5 px-4 font-medium">Model</th>
                <th className="py-2.5 px-3 font-medium text-right">Accuracy</th>
                <th className="py-2.5 px-3 font-medium text-right">Precision</th>
                <th className="py-2.5 px-3 font-medium text-right">Recall</th>
                <th className="py-2.5 px-3 font-medium text-right">F1</th>
                <th className="py-2.5 px-3 font-medium text-right">ROC-AUC</th>
                <th className="py-2.5 px-3 font-medium text-right">PR-AUC</th>
                <th className="py-2.5 px-4 font-medium text-right">Demo Profile</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1F334D]">
              {(suite?.models ?? []).map((m) => {
                const isSelected = focusedModel?.key === m.key;
                const isActivatable = !m.isDiagnostic && (m.key === 'decision_tree' || m.key === 'random_forest' || m.key === 'logistic_regression');
                const isActive = payload?.activeModel === m.key;
                return (
                  <tr
                    key={m.key}
                    onClick={() => setSelectedModelKey(m.key)}
                    className={`cursor-pointer transition-colors ${isSelected ? 'bg-[#06B6D4]/8' : 'hover:bg-[#101D2E]'}`}
                  >
                    <td className="py-3 px-4">
                      <div className="font-medium text-[#E6EEF8] flex items-center gap-2">
                        <span>{m.name}</span>
                        {m.isDiagnostic && <AlertTriangle className="w-3.5 h-3.5 text-[#FBBF24]" />}
                      </div>
                      <div className="text-[11px] text-[#6E85A1] font-mono mt-0.5">{m.hyperparameters}</div>
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-[#E6EEF8]">{formatPct(m.accuracy, 4)}</td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-[#E6EEF8]">{formatPct(m.precision, 2)}</td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-[#E6EEF8]">{formatPct(m.recall, 2)}</td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-[#E6EEF8]">{formatPct(m.f1, 2)}</td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-[#9BB0C9]">
                      {m.rocAuc !== null ? m.rocAuc.toFixed(4) : 'Not measured'}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-[#22D3EE] font-medium">
                      {m.prAuc.toFixed(4)}
                    </td>
                    <td className="py-3 px-4 text-right" onClick={(e) => e.stopPropagation()}>
                      {isActivatable ? (
                        isActive ? (
                          <span className="inline-flex items-center gap-1 text-[#34D399] font-medium">
                            <CheckCircle2 className="w-3.5 h-3.5" /> Active
                          </span>
                        ) : user?.role === 'admin' ? (
                          <button
                            disabled={savingModel}
                            onClick={() => handleActivateModel(m.key as ModelKey)}
                            className="px-2.5 py-1 rounded border border-[#1F334D] bg-[#101D2E] hover:border-[#06B6D4] text-[#E6EEF8] text-[11px] cursor-pointer"
                          >
                            Use Profile
                          </button>
                        ) : (
                          <span className="text-[#6E85A1]">Admin only</span>
                        )
                      ) : (
                        <span className="text-[#FBBF24]">Diagnostic</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Charts + Confusion Matrix */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        <div className="xl:col-span-2 bg-[#0B1626] border border-[#1F334D] rounded-md p-5">
          <h2 className="text-sm font-semibold text-[#E6EEF8]">Precision, Recall, F1 &amp; PR-AUC Comparison (%)</h2>
          <p className="text-xs text-[#6E85A1] mt-0.5 mb-4">
            Excludes the diagnostic step-leakage collapse model for readable scale.
          </p>
          <div className="h-[260px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={comparisonData} margin={{ top: 6, right: 12, left: -10, bottom: 0 }}>
                <CartesianGrid stroke="#1F334D" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="name" stroke="#6E85A1" fontSize={11} tickLine={false} axisLine={false} />
                <YAxis stroke="#6E85A1" fontSize={11} tickLine={false} axisLine={false} domain={[0, 100]} />
                <Tooltip contentStyle={tooltipStyle} />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar dataKey="Precision" fill="#06B6D4" radius={[3, 3, 0, 0]} />
                <Bar dataKey="Recall" fill="#3B82F6" radius={[3, 3, 0, 0]} />
                <Bar dataKey="F1" fill="#10B981" radius={[3, 3, 0, 0]} />
                <Bar dataKey="PR-AUC" fill="#F59E0B" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Confusion Matrix */}
        <div className="bg-[#0B1626] border border-[#1F334D] rounded-md p-5">
          <h2 className="text-sm font-semibold text-[#E6EEF8]">Confusion Matrix</h2>
          <p className="text-xs text-[#6E85A1] mt-0.5 mb-4">{focusedModel?.name}</p>

          {focusedModel?.confusionMatrix ? (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2.5 text-center">
                <div className="rounded-md border border-[#10B981]/40 bg-[#10B981]/10 p-4">
                  <div className="text-[11px] text-[#6EE7B7]">True Negative (TN)</div>
                  <div className="font-mono tabular-nums text-xl font-semibold text-[#E6EEF8] mt-1">
                    {focusedModel.confusionMatrix[0][0].toLocaleString('en-US')}
                  </div>
                </div>
                <div className="rounded-md border border-[#F59E0B]/40 bg-[#F59E0B]/10 p-4">
                  <div className="text-[11px] text-[#FCD34D]">False Positive (FP)</div>
                  <div className="font-mono tabular-nums text-xl font-semibold text-[#E6EEF8] mt-1">
                    {focusedModel.confusionMatrix[0][1].toLocaleString('en-US')}
                  </div>
                </div>
                <div className="rounded-md border border-[#EF4444]/40 bg-[#EF4444]/10 p-4">
                  <div className="text-[11px] text-[#FCA5A5]">False Negative (FN)</div>
                  <div className="font-mono tabular-nums text-xl font-semibold text-[#E6EEF8] mt-1">
                    {focusedModel.confusionMatrix[1][0].toLocaleString('en-US')}
                  </div>
                </div>
                <div className="rounded-md border border-[#06B6D4]/50 bg-[#06B6D4]/12 p-4">
                  <div className="text-[11px] text-[#67E8F9]">True Positive (TP)</div>
                  <div className="font-mono tabular-nums text-xl font-semibold text-[#E6EEF8] mt-1">
                    {focusedModel.confusionMatrix[1][1].toLocaleString('en-US')}
                  </div>
                </div>
              </div>
              {focusedModel.notes && (
                <p className="text-xs text-[#FCD34D] bg-[#F59E0B]/8 border border-[#F59E0B]/30 rounded p-2.5 leading-relaxed">
                  {focusedModel.notes}
                </p>
              )}
            </div>
          ) : (
            <div className="py-12 text-center text-xs text-[#6E85A1]">
              Confusion matrix counts were not output in the supplied 83.5k notebook run. Switch to{' '}
              <strong className="text-[#9BB0C9]">1.17M Chronological Split</strong> to inspect exact test matrix counts.
            </div>
          )}
        </div>
      </div>

      {/* Feature Importance + Key Findings */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-[#0B1626] border border-[#1F334D] rounded-md p-5">
          <h2 className="text-sm font-semibold text-[#E6EEF8]">Feature Importance (Decision Tree, No Step)</h2>
          <p className="text-xs text-[#6E85A1] mt-0.5 mb-4">
            Measured on the 1.17M chronological pre-transaction experiment (muleguard.ipynb).
          </p>
          <div className="h-[240px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={featureImpData.length > 0 ? featureImpData : (payload?.experiments[0]?.models[0]?.featureImportances ?? []).map((f) => ({ feature: f.feature, importance: Number((f.importance * 100).toFixed(2)) }))}
                layout="vertical"
                margin={{ top: 0, right: 20, left: 20, bottom: 0 }}
              >
                <CartesianGrid stroke="#1F334D" strokeDasharray="3 3" horizontal={false} />
                <XAxis type="number" stroke="#6E85A1" fontSize={11} unit="%" />
                <YAxis type="category" dataKey="feature" stroke="#9BB0C9" fontSize={11} width={110} />
                <Tooltip contentStyle={tooltipStyle} formatter={(v: unknown) => `${v}%`} />
                <Bar dataKey="importance" name="Importance" fill="#06B6D4" radius={[0, 3, 3, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-[#0B1626] border border-[#1F334D] rounded-md p-5">
          <h2 className="text-sm font-semibold text-[#E6EEF8] mb-3">Key Experimental Findings</h2>
          <ul className="space-y-2.5 text-xs text-[#D6E4F4] leading-relaxed">
            {(suite?.findings ?? []).map((f, i) => (
              <li key={i} className="flex items-start gap-2.5">
                <span className="font-mono text-[#22D3EE] shrink-0">0{i + 1}</span>
                <span>{f}</span>
              </li>
            ))}
          </ul>

          {payload && (
            <div className="mt-5 pt-4 border-t border-[#1F334D] grid grid-cols-3 gap-3 text-xs">
              {payload.edaFacts.drainPattern1_17m.map((d) => (
                <div key={d.category}>
                  <div className="text-[11px] text-[#6E85A1]">{d.category} drain</div>
                  <div className="font-mono tabular-nums text-[#F87171] mt-0.5">{d.fraudPct}% fraud</div>
                  <div className="font-mono tabular-nums text-[#34D399]">{d.legitPct}% legit</div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
