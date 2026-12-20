import '@xyflow/react/dist/style.css';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Background,
  Controls,
  Handle,
  MarkerType,
  MiniMap,
  Position,
  ReactFlow,
  type Edge,
  type Node,
  type NodeProps,
} from '@xyflow/react';
import { ArrowRight, ExternalLink, LocateFixed, Route, Search, Sparkles } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { formatCurrency, riskColorHex } from '../lib/formatters';
import type { GraphEdgeData, GraphNodeData } from '../lib/types';
import { PageHeader, RiskIndicator, StatusText } from '../components/RiskIndicator';

interface CustomNodePayload {
  raw: GraphNodeData;
  highlighted: boolean;
  dimmed: boolean;
  size: number;
  [key: string]: unknown;
}

function AccountGraphNode({ data }: NodeProps) {
  const payload = data as unknown as CustomNodePayload;
  const { raw, highlighted, dimmed, size } = payload;
  const color = riskColorHex(raw.riskLevel);
  const isMerchant = raw.kind === 'merchant';

  return (
    <div
      className="flex flex-col items-center transition-opacity duration-200"
      style={{ opacity: dimmed ? 0.25 : 1 }}
    >
      <Handle type="target" position={Position.Left} className="!bg-[#2C4666] !border-0 !w-1.5 !h-1.5" />
      <div
        className={`flex items-center justify-center font-mono text-[9px] font-semibold text-[#E6EEF8] select-none transition-transform ${
          isMerchant ? 'rounded-md rotate-0 border-2 border-dashed' : 'rounded-full border-2'
        }`}
        style={{
          width: size,
          height: size,
          backgroundColor: `${color}22`,
          borderColor: highlighted ? '#22D3EE' : color,
          boxShadow: highlighted ? '0 0 0 3px rgba(34,211,238,0.28)' : raw.riskLevel === 'HIGH' ? `0 0 14px ${color}33` : 'none',
        }}
      >
        {isMerchant ? 'M' : raw.riskScore}
      </div>
      <div className="mt-1 px-1 py-0.5 rounded text-[10px] font-mono text-[#D6E4F4] bg-[#07111F]/90 border border-[#1F334D]/60 whitespace-nowrap max-w-[110px] truncate">
        {raw.id}
      </div>
      <Handle type="source" position={Position.Right} className="!bg-[#2C4666] !border-0 !w-1.5 !h-1.5" />
    </div>
  );
}

const nodeTypes = { account: AccountGraphNode };

function computeLayout(nodes: GraphNodeData[], mode: 'blue' | 'suspicious' | 'all'): Record<string, { x: number; y: number }> {
  const positions: Record<string, { x: number; y: number }> = {};

  if (mode === 'blue') {
    const feeders = nodes.filter((n) => n.blueRole === 'connected_customer');
    const col = nodes.find((n) => n.blueRole === 'collection');
    const merchants = nodes.filter((n) => n.blueRole === 'merchant');
    const rcv = nodes.find((n) => n.blueRole === 'receiver');

    feeders.forEach((n, i) => {
      positions[n.id] = { x: 80, y: 40 + i * 74 };
    });
    if (col) positions[col.id] = { x: 410, y: 295 };
    merchants.forEach((m, i) => {
      positions[m.id] = { x: 700, y: 155 + i * 260 };
    });
    if (rcv) positions[rcv.id] = { x: 740, y: 295 };
    return positions;
  }

  // Deterministic radial / layered layout
  const hubs = nodes.filter((n) => n.riskLevel === 'HIGH' || n.blueRole === 'collection' || n.blueRole === 'receiver');
  const others = nodes.filter((n) => !hubs.includes(n));

  hubs.forEach((n, i) => {
    const angle = (i / Math.max(1, hubs.length)) * Math.PI * 2;
    const radius = hubs.length <= 3 ? 110 : 210;
    positions[n.id] = {
      x: 520 + Math.cos(angle) * radius,
      y: 340 + Math.sin(angle) * radius,
    };
  });

  others.forEach((n, i) => {
    const angle = (i / Math.max(1, others.length)) * Math.PI * 2 + 0.25;
    const ring = i % 2 === 0 ? 390 : 470;
    positions[n.id] = {
      x: 520 + Math.cos(angle) * ring,
      y: 340 + Math.sin(angle) * ring,
    };
  });

  return positions;
}

function findDirectedPath(edges: GraphEdgeData[], start: string, end: string): string[] | null {
  if (!start || !end || start === end) return null;
  const adj = new Map<string, string[]>();
  for (const e of edges) {
    if (!adj.has(e.source)) adj.set(e.source, []);
    adj.get(e.source)!.push(e.target);
  }
  const queue: string[][] = [[start]];
  const visited = new Set<string>([start]);
  while (queue.length > 0) {
    const path = queue.shift()!;
    const last = path[path.length - 1];
    for (const nxt of adj.get(last) ?? []) {
      if (nxt === end) return [...path, nxt];
      if (!visited.has(nxt) && path.length < 6) {
        visited.add(nxt);
        queue.push([...path, nxt]);
      }
    }
  }
  return null;
}

export function GraphIntelligencePage() {
  const { dataVersion } = useAuth();
  const [searchParams] = useSearchParams();
  const focusParam = searchParams.get('focus') ?? '';

  const [mode, setMode] = useState<'blue' | 'suspicious' | 'all'>(focusParam ? 'suspicious' : 'blue');
  const [rawNodes, setRawNodes] = useState<GraphNodeData[]>([]);
  const [rawEdges, setRawEdges] = useState<GraphEdgeData[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [highlightClusters, setHighlightClusters] = useState(false);
  const [pathStart, setPathStart] = useState('');
  const [pathEnd, setPathEnd] = useState('');
  const [foundPath, setFoundPath] = useState<string[] | null | undefined>(undefined);
  const [loading, setLoading] = useState(true);

  const loadGraph = useCallback((m: 'blue' | 'suspicious' | 'all', focus?: string) => {
    setLoading(true);
    const params = new URLSearchParams({ mode: m });
    if (focus) params.set('focus', focus);
    apiFetch<{ nodes: GraphNodeData[]; edges: GraphEdgeData[] }>(`/api/graph?${params.toString()}`)
      .then((res) => {
        setRawNodes(res.nodes);
        setRawEdges(res.edges);
        if (focus && res.nodes.some((n) => n.id === focus)) setSelectedId(focus);
        else if (m === 'blue') setSelectedId('C-BLUE-COL-01');
        else setSelectedId(res.nodes[0]?.id ?? null);
        setFoundPath(undefined);
      })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    loadGraph(mode, focusParam || undefined);
  }, [mode, focusParam, loadGraph, dataVersion]);

  const pathNodeSet = useMemo(() => new Set(foundPath ?? []), [foundPath]);
  const selectedNode = useMemo(() => rawNodes.find((n) => n.id === selectedId) ?? null, [rawNodes, selectedId]);

  const relatedIds = useMemo(() => {
    const s = new Set<string>();
    if (!selectedId) return s;
    s.add(selectedId);
    for (const e of rawEdges) {
      if (e.source === selectedId) s.add(e.target);
      if (e.target === selectedId) s.add(e.source);
    }
    return s;
  }, [rawEdges, selectedId]);

  const { flowNodes, flowEdges } = useMemo(() => {
    const layout = computeLayout(rawNodes, mode);
    const maxVol = Math.max(1, ...rawNodes.map((n) => n.totalVolume));

    const nodes: Node[] = rawNodes.map((n) => {
      const ratio = Math.sqrt(n.totalVolume / maxVol);
      const size = Math.round(34 + ratio * 24);
      const inSearch = searchQuery.trim() && n.id.toLowerCase().includes(searchQuery.trim().toLowerCase());
      const isCluster = highlightClusters && (n.isBlueNetwork || n.riskLevel === 'HIGH');
      const isPath = pathNodeSet.has(n.id);

      const dimmed = Boolean(
        (foundPath && foundPath.length > 0 && !isPath) ||
          (highlightClusters && !isCluster) ||
          (searchQuery.trim() && !inSearch) ||
          (!highlightClusters && !foundPath && !searchQuery.trim() && selectedId && !relatedIds.has(n.id))
      );

      return {
        id: n.id,
        type: 'account',
        position: layout[n.id] ?? { x: 100, y: 100 },
        data: {
          raw: n,
          highlighted: n.id === selectedId || isPath || Boolean(inSearch),
          dimmed,
          size,
        },
      };
    });

    const edges: Edge[] = rawEdges.map((e) => {
      const isSelectedEdge = selectedId && (e.source === selectedId || e.target === selectedId);
      const isPathEdge =
        foundPath &&
        foundPath.some((id, idx) => idx < foundPath.length - 1 && id === e.source && foundPath[idx + 1] === e.target);
      const stroke = isPathEdge
        ? '#22D3EE'
        : isSelectedEdge
          ? riskColorHex(e.maxRiskLevel)
          : e.maxRiskLevel === 'HIGH'
            ? '#EF444499'
            : '#2C4666';

      return {
        id: e.id,
        source: e.source,
        target: e.target,
        animated: Boolean(isPathEdge || (e.maxRiskLevel === 'HIGH' && mode === 'blue')),
        style: {
          stroke,
          strokeWidth: isPathEdge ? 3 : isSelectedEdge ? 2.2 : 1.3,
          opacity:
            foundPath && foundPath.length > 0
              ? isPathEdge
                ? 1
                : 0.14
              : selectedId && !isSelectedEdge
                ? 0.25
                : 0.85,
        },
        markerEnd: {
          type: MarkerType.ArrowClosed,
          color: stroke,
          width: 15,
          height: 15,
        },
      };
    });

    return { flowNodes: nodes, flowEdges: edges };
  }, [rawNodes, rawEdges, mode, selectedId, relatedIds, highlightClusters, searchQuery, foundPath]);

  const handleFindPath = () => {
    const res = findDirectedPath(rawEdges, pathStart, pathEnd);
    setFoundPath(res);
  };

  return (
    <div className="space-y-4 animate-fade-in">
      <PageHeader
        title="Graph Intelligence"
        subtitle="Explore directed transaction networks, inspect customer vs merchant topologies, trace multi-hop paths, and isolate suspicious fan-in clusters."
        actions={
          <div className="inline-flex rounded-md border border-[#1F334D] bg-[#0B1626] p-0.5">
            {[
              { id: 'blue', label: 'Project Blue' },
              { id: 'suspicious', label: 'Suspicious Clusters' },
              { id: 'all', label: 'Active Sample' },
            ].map((opt) => (
              <button
                key={opt.id}
                onClick={() => setMode(opt.id as 'blue' | 'suspicious' | 'all')}
                className={`px-3 py-1.5 text-xs font-medium rounded-sm cursor-pointer transition-colors ${
                  mode === opt.id ? 'bg-[#06B6D4]/20 text-[#22D3EE]' : 'text-[#9BB0C9] hover:text-[#E6EEF8]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        }
      />

      {/* Graph controls toolbar */}
      <div className="bg-[#0B1626] border border-[#1F334D] rounded-md p-3 flex flex-wrap items-center gap-3 text-xs">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-[#6E85A1] absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search node ID..."
            className="pl-8 pr-3 py-1.5 w-44 rounded bg-[#07111F] border border-[#1F334D] text-[#E6EEF8] placeholder-[#6E85A1] focus:outline-none focus:border-[#06B6D4]"
          />
        </div>

        <button
          onClick={() => setHighlightClusters((v) => !v)}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded border cursor-pointer transition-colors ${
            highlightClusters
              ? 'border-[#EF4444]/60 bg-[#EF4444]/15 text-[#FCA5A5]'
              : 'border-[#1F334D] bg-[#07111F] text-[#9BB0C9] hover:text-[#E6EEF8]'
          }`}
        >
          <Sparkles className="w-3.5 h-3.5" />
          Highlight Suspicious Clusters
        </button>

        <div className="flex flex-wrap items-center gap-1.5 ml-auto">
          <Route className="w-3.5 h-3.5 text-[#22D3EE]" />
          <select
            value={pathStart}
            onChange={(e) => setPathStart(e.target.value)}
            className="px-2 py-1.5 rounded bg-[#07111F] border border-[#1F334D] text-[#E6EEF8] font-mono text-[11px]"
          >
            <option value="">Origin node...</option>
            {rawNodes.map((n) => (
              <option key={n.id} value={n.id}>
                {n.id}
              </option>
            ))}
          </select>
          <ArrowRight className="w-3.5 h-3.5 text-[#6E85A1]" />
          <select
            value={pathEnd}
            onChange={(e) => setPathEnd(e.target.value)}
            className="px-2 py-1.5 rounded bg-[#07111F] border border-[#1F334D] text-[#E6EEF8] font-mono text-[11px]"
          >
            <option value="">Target node...</option>
            {rawNodes.map((n) => (
              <option key={n.id} value={n.id}>
                {n.id}
              </option>
            ))}
          </select>
          <button
            onClick={handleFindPath}
            disabled={!pathStart || !pathEnd}
            className="px-2.5 py-1.5 rounded bg-[#06B6D4] hover:bg-[#22D3EE] text-[#04101B] font-semibold text-[11px] cursor-pointer disabled:opacity-40"
          >
            Trace Path
          </button>
          {foundPath !== undefined && (
            <button
              onClick={() => setFoundPath(undefined)}
              className="text-[#9BB0C9] hover:text-[#E6EEF8] px-1.5 cursor-pointer"
            >
              Clear
            </button>
          )}
        </div>
      </div>

      {foundPath !== undefined && (
        <div className="text-xs px-3.5 py-2 rounded border border-[#1F334D] bg-[#0B1626] flex items-center gap-2">
          {foundPath ? (
            <>
              <span className="text-[#22D3EE] font-medium">Directed Path Found:</span>
              <span className="font-mono text-[#E6EEF8]">{foundPath.join(' → ')}</span>
            </>
          ) : (
            <span className="text-[#FBBF24]">No directed path found within 6 hops between selected accounts.</span>
          )}
        </div>
      )}

      {/* Main Graph Canvas + Right Inspection Panel */}
      <div className="grid grid-cols-1 xl:grid-cols-4 gap-4">
        <div className="xl:col-span-3 h-[580px] bg-[#07111F] border border-[#1F334D] rounded-md overflow-hidden relative">
          {loading && (
            <div className="absolute inset-0 z-10 flex items-center justify-center bg-[#07111F]/80 text-xs text-[#9BB0C9]">
              Computing transaction graph...
            </div>
          )}
          <ReactFlow
            nodes={flowNodes}
            edges={flowEdges}
            nodeTypes={nodeTypes}
            onNodeClick={(_e, node) => setSelectedId(node.id)}
            onPaneClick={() => setSelectedId(null)}
            fitView
            minZoom={0.25}
            maxZoom={2.2}
          >
            <Background color="#1F334D" gap={28} size={1} />
            <Controls />
            <MiniMap
              nodeColor={(n) => {
                const raw = (n.data as unknown as CustomNodePayload)?.raw;
                return raw ? riskColorHex(raw.riskLevel) : '#3B82F6';
              }}
              maskColor="rgba(7,17,31,0.75)"
            />
          </ReactFlow>

          {/* Compact Legend */}
          <div className="absolute bottom-3 left-14 z-10 bg-[#0B1626]/95 border border-[#1F334D] rounded-md px-3 py-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-[#9BB0C9]">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full border border-[#E6EEF8]" /> Customer (C*)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm border border-dashed border-[#E6EEF8]" /> Merchant (M*)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-[#EF4444]" /> High Risk
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-[#F59E0B]" /> Medium Risk
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-[#10B981]" /> Low Risk
            </span>
          </div>
        </div>

        {/* Inspection panel */}
        <div className="bg-[#0B1626] border border-[#1F334D] rounded-md p-5 flex flex-col">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#6E85A1] pb-3 border-b border-[#1F334D]">
            <LocateFixed className="w-3.5 h-3.5 text-[#22D3EE]" />
            Node Inspector
          </div>

          {selectedNode ? (
            <div className="mt-4 space-y-4 flex-1 text-xs">
              <div>
                <div className="font-mono text-base font-semibold text-[#E6EEF8]">{selectedNode.id}</div>
                <div className="text-[#9BB0C9] mt-0.5">
                  {selectedNode.kind === 'merchant' ? 'Merchant Account' : 'Customer Account'} · {selectedNode.roleTag}
                </div>
                <div className="flex items-center gap-3 mt-2">
                  <RiskIndicator level={selectedNode.riskLevel} score={selectedNode.riskScore} />
                  <StatusText status={selectedNode.status} />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 pt-3 border-t border-[#1F334D]">
                <div>
                  <div className="text-[11px] text-[#6E85A1]">Incoming Txns</div>
                  <div className="font-mono tabular-nums text-sm text-[#E6EEF8] mt-0.5">{selectedNode.incomingCount}</div>
                  <div className="font-mono tabular-nums text-[11px] text-[#9BB0C9]">
                    {formatCurrency(selectedNode.totalIncoming, true)}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-[#6E85A1]">Outgoing Txns</div>
                  <div className="font-mono tabular-nums text-sm text-[#E6EEF8] mt-0.5">{selectedNode.outgoingCount}</div>
                  <div className="font-mono tabular-nums text-[11px] text-[#9BB0C9]">
                    {formatCurrency(selectedNode.totalOutgoing, true)}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-[#6E85A1]">Unique Counterparties</div>
                  <div className="font-mono tabular-nums text-sm text-[#E6EEF8] mt-0.5">{selectedNode.uniqueCounterparties}</div>
                </div>
                <div>
                  <div className="text-[11px] text-[#6E85A1]">Total Activity</div>
                  <div className="font-mono tabular-nums text-sm text-[#E6EEF8] mt-0.5">{selectedNode.txCount} txns</div>
                </div>
              </div>

              <div className="pt-3 border-t border-[#1F334D]">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[#6E85A1] mb-2">
                  Graph Risk Indicators
                </div>
                {selectedNode.graphIndicators.length > 0 ? (
                  <ul className="space-y-1.5 text-[#D6E4F4] list-disc pl-4 leading-relaxed">
                    {selectedNode.graphIndicators.map((ind, i) => (
                      <li key={i}>{ind}</li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-[#6E85A1]">No structural anomalies flagged on this node.</p>
                )}
              </div>

              <div className="pt-3 mt-auto border-t border-[#1F334D] space-y-2">
                <Link
                  to={`/accounts?id=${encodeURIComponent(selectedNode.id)}`}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-md bg-[#06B6D4] hover:bg-[#22D3EE] text-[#04101B] font-semibold text-xs transition-colors"
                >
                  Open Account Investigation
                  <ExternalLink className="w-3.5 h-3.5" />
                </Link>
              </div>
            </div>
          ) : (
            <div className="py-12 text-center text-xs text-[#6E85A1]">
              Click any customer or merchant node in the canvas to inspect incoming/outgoing flows and risk indicators.
            </div>
          )}
        </div>
      </div>

      <p className="text-[11px] text-[#6E85A1]">
        Node size scales with transaction volume. Colours indicate simulated hybrid risk priority — visual connections
        alone do not establish illicit intent or criminal activity.
      </p>
    </div>
  );
}
