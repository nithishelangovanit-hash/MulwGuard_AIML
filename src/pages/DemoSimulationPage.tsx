import '@xyflow/react/dist/style.css';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Background,
  Handle,
  MarkerType,
  Position,
  ReactFlow,
  type Edge,
  type Node,
  type NodeProps,
} from '@xyflow/react';
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Pause,
  Play,
  RotateCcw,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { formatCurrency } from '../lib/formatters';
import type { BlueScenarioStep, GraphEdgeData, GraphNodeData, Transaction } from '../lib/types';
import { PageHeader } from '../components/RiskIndicator';

interface ScenarioPayload {
  scenarioName: string;
  steps: BlueScenarioStep[];
  graph: { nodes: GraphNodeData[]; edges: GraphEdgeData[] };
  transactions: Transaction[];
}

function BlueNode({ data }: NodeProps) {
  const { id, role, active, isMerchant } = data as unknown as {
    id: string;
    role: string;
    active: boolean;
    isMerchant: boolean;
  };
  const borderColor =
    role === 'collection'
      ? '#EF4444'
      : role === 'receiver'
        ? '#F59E0B'
        : isMerchant
          ? '#3B82F6'
          : '#06B6D4';

  return (
    <div className="flex flex-col items-center">
      <Handle type="target" position={Position.Left} className="!bg-[#2C4666] !border-0 !w-1.5 !h-1.5" />
      <div
        className={`flex items-center justify-center font-mono text-[10px] font-semibold text-[#E6EEF8] transition-all duration-300 ${
          isMerchant ? 'rounded-md border-2 border-dashed w-11 h-11' : 'rounded-full border-2 w-11 h-11'
        }`}
        style={{
          borderColor: active ? borderColor : '#1F334D',
          backgroundColor: active ? `${borderColor}30` : '#0B1626',
          boxShadow: active ? `0 0 18px ${borderColor}66` : 'none',
          transform: active ? 'scale(1.08)' : 'scale(0.95)',
        }}
      >
        {role === 'collection' ? 'COL' : role === 'receiver' ? 'RCV' : isMerchant ? 'M' : id.slice(-2)}
      </div>
      <div className={`mt-1 text-[10px] font-mono ${active ? 'text-[#E6EEF8]' : 'text-[#6E85A1]'}`}>
        {id}
      </div>
      <Handle type="source" position={Position.Right} className="!bg-[#2C4666] !border-0 !w-1.5 !h-1.5" />
    </div>
  );
}

const blueNodeTypes = { blue: BlueNode };

export function DemoSimulationPage() {
  const { dataVersion } = useAuth();
  const [scenario, setScenario] = useState<ScenarioPayload | null>(null);
  const [stepIdx, setStepIdx] = useState(0);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    apiFetch<ScenarioPayload>('/api/demo/scenario').then((res) => setScenario(res));
  }, [dataVersion]);

  useEffect(() => {
    if (!playing || !scenario) return;
    if (stepIdx >= scenario.steps.length - 1) {
      setPlaying(false);
      return;
    }
    const timer = window.setTimeout(() => {
      setStepIdx((idx) => Math.min(scenario.steps.length - 1, idx + 1));
    }, 2400);
    return () => window.clearTimeout(timer);
  }, [playing, stepIdx, scenario]);

  const activeStep = scenario?.steps[stepIdx] ?? null;

  const { flowNodes, flowEdges } = useMemo(() => {
    if (!scenario || !activeStep) return { flowNodes: [], flowEdges: [] };
    const activeSet = new Set(activeStep.activeNodeIds);
    const activeEdgeKeys = new Set(activeStep.activeEdgePairs.map(([s, t]) => `${s}->${t}`));

    const feeders = scenario.graph.nodes.filter((n) => n.blueRole === 'connected_customer');
    const col = scenario.graph.nodes.find((n) => n.blueRole === 'collection');
    const merchants = scenario.graph.nodes.filter((n) => n.blueRole === 'merchant');
    const rcv = scenario.graph.nodes.find((n) => n.blueRole === 'receiver');

    const pos: Record<string, { x: number; y: number }> = {};
    feeders.forEach((f, i) => {
      pos[f.id] = { x: 40, y: 18 + i * 62 };
    });
    if (col) pos[col.id] = { x: 300, y: 230 };
    merchants.forEach((m, i) => {
      pos[m.id] = { x: 540, y: 90 + i * 270 };
    });
    if (rcv) pos[rcv.id] = { x: 560, y: 230 };

    const nodes: Node[] = scenario.graph.nodes.map((n) => ({
      id: n.id,
      type: 'blue',
      position: pos[n.id] ?? { x: 100, y: 100 },
      data: {
        id: n.id,
        role: n.blueRole ?? 'connected_customer',
        active: activeSet.has(n.id),
        isMerchant: n.kind === 'merchant',
      },
    }));

    const edges: Edge[] = scenario.graph.edges.map((e) => {
      const isLit = activeEdgeKeys.has(`${e.source}->${e.target}`);
      const color = isLit
        ? e.target === 'C-BLUE-RCV-01'
          ? '#EF4444'
          : e.target.startsWith('M-BLUE')
            ? '#3B82F6'
            : '#22D3EE'
        : '#1F334D';

      return {
        id: e.id,
        source: e.source,
        target: e.target,
        animated: isLit,
        style: {
          stroke: color,
          strokeWidth: isLit ? 2.6 : 1,
          opacity: isLit ? 1 : 0.35,
        },
        markerEnd: {
          type: MarkerType.ArrowClosed,
          color,
          width: 14,
          height: 14,
        },
      };
    });

    return { flowNodes: nodes, flowEdges: edges };
  }, [scenario, activeStep]);

  const stepTransactions = useMemo(() => {
    if (!scenario || !activeStep) return [];
    const ids = new Set(activeStep.transactionIds);
    return scenario.transactions.filter((t) => ids.has(t.id));
  }, [scenario, activeStep]);

  const handleReset = () => {
    setPlaying(false);
    setStepIdx(0);
  };

  return (
    <div className="space-y-5 animate-fade-in">
      <PageHeader
        title="PROJECT BLUE NETWORK — Interactive Simulation"
        subtitle="10-step animated walkthrough demonstrating coordinated smurfing, merchant layering, consolidation sweep, and rapid cash-out detection. All activity shown here is simulated."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => {
                if (stepIdx >= (scenario?.steps.length ?? 1) - 1) setStepIdx(0);
                setPlaying((p) => !p);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-[#06B6D4] hover:bg-[#22D3EE] text-[#04101B] font-semibold text-xs cursor-pointer"
            >
              {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              {playing ? 'Pause Demo' : 'Start Demo'}
            </button>
            <button
              onClick={() => {
                setPlaying(false);
                setStepIdx((i) => Math.max(0, i - 1));
              }}
              disabled={stepIdx === 0}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-[#1F334D] bg-[#0B1626] text-xs text-[#E6EEF8] disabled:opacity-40 cursor-pointer"
            >
              <ChevronLeft className="w-3.5 h-3.5" /> Previous
            </button>
            <button
              onClick={() => {
                setPlaying(false);
                setStepIdx((i) => Math.min((scenario?.steps.length ?? 1) - 1, i + 1));
              }}
              disabled={!scenario || stepIdx >= scenario.steps.length - 1}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-[#1F334D] bg-[#0B1626] text-xs text-[#E6EEF8] disabled:opacity-40 cursor-pointer"
            >
              Next <ChevronRight className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={handleReset}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-[#1F334D] bg-[#0B1626] text-xs text-[#9BB0C9] hover:text-[#E6EEF8] cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Reset Demo
            </button>
          </div>
        }
      />

      {/* Stepper strip */}
      <div className="grid grid-cols-5 sm:grid-cols-10 gap-1.5">
        {(scenario?.steps ?? []).map((st, idx) => (
          <button
            key={st.stepNumber}
            onClick={() => {
              setPlaying(false);
              setStepIdx(idx);
            }}
            className={`py-2 px-1 rounded text-center text-[11px] font-mono border transition-colors cursor-pointer ${
              idx === stepIdx
                ? 'border-[#06B6D4] bg-[#06B6D4]/20 text-[#22D3EE] font-semibold'
                : idx < stepIdx
                  ? 'border-[#1F334D] bg-[#101D2E] text-[#9BB0C9]'
                  : 'border-[#1F334D]/60 bg-[#0B1626] text-[#6E85A1]'
            }`}
          >
            S{st.stepNumber}
          </button>
        ))}
      </div>

      {/* Canvas + Step Story Panel */}
      <div className="grid grid-cols-1 xl:grid-cols-5 gap-4">
        <div className="xl:col-span-3 h-[520px] bg-[#07111F] border border-[#1F334D] rounded-md overflow-hidden relative">
          <div className="absolute top-3 left-3 z-10 text-[11px] font-mono text-[#FBBF24] bg-[#0B1626]/90 border border-[#F59E0B]/35 px-2.5 py-1 rounded">
            Simulated Scenario · 1 Collection · 8 Feeders · 2 Merchants · 1 Receiver
          </div>
          <ReactFlow
            nodes={flowNodes}
            edges={flowEdges}
            nodeTypes={blueNodeTypes}
            fitView
            nodesDraggable={false}
            zoomOnScroll={false}
            panOnDrag
          >
            <Background color="#1F334D" gap={26} size={1} />
          </ReactFlow>
        </div>

        <div className="xl:col-span-2 bg-[#0B1626] border border-[#1F334D] rounded-md p-5 flex flex-col justify-between space-y-4">
          {activeStep && (
            <>
              <div className="space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-mono text-[#22D3EE]">
                    STEP {activeStep.stepNumber} OF {scenario?.steps.length}
                  </span>
                  <span className="text-[#6E85A1]">{activeStep.phase}</span>
                </div>
                <h2 className="text-lg font-bold text-[#E6EEF8]">{activeStep.title}</h2>
                <p className="text-sm text-[#D6E4F4] leading-relaxed">{activeStep.description}</p>
                <p className="text-xs text-[#9BB0C9] border-t border-[#1F334D] pt-3 leading-relaxed">
                  {activeStep.analyticalNote}
                </p>

                {/* Escalating Risk Gauges */}
                <div className="grid grid-cols-2 gap-3 pt-2">
                  <div className="bg-[#07111F] border border-[#1F334D] rounded-md p-3">
                    <div className="text-[11px] text-[#6E85A1] font-mono">C-BLUE-COL-01</div>
                    <div className="font-mono tabular-nums text-xl font-semibold text-[#F87171] mt-1">
                      {activeStep.collectionRiskScore}/100
                    </div>
                    <div className="h-1.5 bg-[#15253A] rounded-full mt-2 overflow-hidden">
                      <div
                        className="h-full bg-[#EF4444] transition-all duration-500"
                        style={{ width: `${activeStep.collectionRiskScore}%` }}
                      />
                    </div>
                  </div>
                  <div className="bg-[#07111F] border border-[#1F334D] rounded-md p-3">
                    <div className="text-[11px] text-[#6E85A1] font-mono">C-BLUE-RCV-01</div>
                    <div className="font-mono tabular-nums text-xl font-semibold text-[#FBBF24] mt-1">
                      {activeStep.receiverRiskScore}/100
                    </div>
                    <div className="h-1.5 bg-[#15253A] rounded-full mt-2 overflow-hidden">
                      <div
                        className="h-full bg-[#F59E0B] transition-all duration-500"
                        style={{ width: `${activeStep.receiverRiskScore}%` }}
                      />
                    </div>
                  </div>
                </div>

                {/* Alerts triggered at this step */}
                {activeStep.alertsTriggered.length > 0 && (
                  <div className="space-y-1.5 pt-2">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-[#6E85A1]">
                      Alerts Triggered
                    </div>
                    {activeStep.alertsTriggered.map((alt, i) => (
                      <div
                        key={i}
                        className="flex items-center gap-2 text-xs text-[#FCA5A5] bg-[#EF4444]/10 border border-[#EF4444]/30 rounded px-2.5 py-1.5"
                      >
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        <span>{alt}</span>
                      </div>
                    ))}
                  </div>
                )}

                {/* Active transactions */}
                {stepTransactions.length > 0 && (
                  <div className="pt-2">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-[#6E85A1] mb-1.5">
                      Step Transactions
                    </div>
                    <div className="divide-y divide-[#1F334D] border border-[#1F334D] rounded bg-[#07111F] max-h-36 overflow-y-auto">
                      {stepTransactions.map((tx) => (
                        <div key={tx.id} className="px-2.5 py-1.5 flex items-center justify-between text-[11px] font-mono">
                          <span className="text-[#9BB0C9] truncate">
                            {tx.nameOrig} → {tx.nameDest}
                          </span>
                          <span className="text-[#E6EEF8] tabular-nums shrink-0 ml-2">
                            {formatCurrency(tx.amount)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="pt-3 border-t border-[#1F334D] flex items-center justify-between gap-2">
                <Link
                  to="/accounts?id=C-BLUE-COL-01"
                  className="inline-flex items-center gap-1 text-xs text-[#22D3EE] hover:underline"
                >
                  Investigate C-BLUE-COL-01 <ExternalLink className="w-3.5 h-3.5" />
                </Link>
                <Link
                  to="/reports?account=C-BLUE-COL-01"
                  className="text-xs text-[#9BB0C9] hover:text-[#E6EEF8]"
                >
                  Generate PDF
                </Link>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
