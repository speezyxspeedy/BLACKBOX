import React, { useEffect, useMemo, useState } from 'react';
import {
  Background,
  Controls,
  Edge,
  Handle,
  MarkerType,
  MiniMap,
  Node,
  NodeProps,
  Position,
  ReactFlow,
  useEdgesState,
  useNodesState,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { AlertCircle, GitBranch, ListFilter, Search, X } from 'lucide-react';
import { buildDependencyGraph } from '../../engine/dependencyEngine';
import { analyzeTraces } from '../../engine/traceEngine';
import {
  ALL_SEVERITY_LEVELS,
  useActiveDataset,
  useBlackboxStore,
} from '../../store/useBlackboxStore';
import { ServiceNodeMetrics, SeverityLevel } from '../../types/blackbox';
import { formatDuration } from '../../utils/format';

interface ServiceNodeData extends Record<string, unknown> {
  metrics: ServiceNodeMetrics;
  highlighted: boolean;
  dimmed: boolean;
  onTracePath: boolean;
}

const ServiceCustomNode: React.FC<NodeProps<Node<ServiceNodeData>>> = ({ data }) => {
  const { metrics, highlighted, dimmed, onTracePath } = data;
  const hasErrors = metrics.errorCount > 0;
  const borderClass = onTracePath
    ? 'border-sky-400 ring-1 ring-sky-400/50'
    : highlighted
      ? 'border-[#ECEFF4]'
      : hasErrors
        ? 'border-rose-500/60'
        : 'border-[#2F3746]';

  return (
    <div
      className={`w-[210px] bg-[#111419] border rounded-[4px] px-3 py-2.5 transition-opacity ${borderClass} ${
        dimmed ? 'opacity-30' : 'opacity-100'
      }`}
    >
      <Handle type="target" position={Position.Left} className="!w-2 !h-2 !bg-[#475569] !border-0" />
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-xs font-semibold text-[#ECEFF4] truncate">
          {metrics.service}
        </span>
        <span
          className={`font-mono text-[10px] tabular-nums shrink-0 ${
            metrics.errorRate >= 20
              ? 'text-rose-400 font-semibold'
              : metrics.errorRate > 0
                ? 'text-amber-400'
                : 'text-emerald-400'
          }`}
        >
          {metrics.errorRate}% err
        </span>
      </div>

      <div className="mt-2 grid grid-cols-3 gap-1 font-mono text-[10px] tabular-nums text-[#7D889B] border-t border-[#1C212A] pt-1.5">
        <div>
          <div className="text-[#647084]">Events</div>
          <div className="text-[#ECEFF4]">{metrics.eventCount}</div>
        </div>
        <div>
          <div className="text-[#647084]">Errors</div>
          <div className={metrics.errorCount > 0 ? 'text-rose-400' : 'text-[#ECEFF4]'}>
            {metrics.errorCount}
          </div>
        </div>
        <div className="text-right">
          <div className="text-[#647084]">Avg Lat</div>
          <div className="text-[#ECEFF4]">{formatDuration(metrics.avgLatencyMs)}</div>
        </div>
      </div>
      <Handle type="source" position={Position.Right} className="!w-2 !h-2 !bg-[#475569] !border-0" />
    </div>
  );
};

const nodeTypes = { serviceNode: ServiceCustomNode };

function computeLayeredPositions(
  services: ServiceNodeMetrics[],
  edges: { source: string; target: string }[]
): Map<string, { x: number; y: number }> {
  const inDegree = new Map<string, number>();
  const outgoing = new Map<string, string[]>();
  for (const s of services) {
    inDegree.set(s.service, 0);
    outgoing.set(s.service, []);
  }
  for (const e of edges) {
    if (outgoing.has(e.source) && inDegree.has(e.target)) {
      outgoing.get(e.source)!.push(e.target);
      inDegree.set(e.target, (inDegree.get(e.target) || 0) + 1);
    }
  }

  const level = new Map<string, number>();
  const queue: string[] = [];
  for (const [svc, deg] of inDegree.entries()) {
    if (deg === 0) {
      level.set(svc, 0);
      queue.push(svc);
    }
  }
  if (queue.length === 0 && services.length > 0) {
    level.set(services[0].service, 0);
    queue.push(services[0].service);
  }

  const visited = new Set<string>(queue);
  while (queue.length > 0) {
    const curr = queue.shift()!;
    const currLv = level.get(curr) ?? 0;
    for (const next of outgoing.get(curr) || []) {
      const nextLv = Math.max(level.get(next) ?? 0, currLv + 1);
      if (nextLv <= 5) level.set(next, nextLv);
      if (!visited.has(next)) {
        visited.add(next);
        queue.push(next);
      }
    }
  }

  for (const s of services) {
    if (!level.has(s.service)) level.set(s.service, 0);
  }

  const byCol = new Map<number, string[]>();
  for (const s of services) {
    const col = level.get(s.service) ?? 0;
    const list = byCol.get(col) || [];
    list.push(s.service);
    byCol.set(col, list);
  }

  const positions = new Map<string, { x: number; y: number }>();
  for (const [col, list] of byCol.entries()) {
    list.forEach((svc, rowIdx) => {
      positions.set(svc, {
        x: 60 + col * 290,
        y: 60 + rowIdx * 135,
      });
    });
  }
  return positions;
}

export const DependencyGraphView: React.FC = () => {
  const dataset = useActiveDataset();
  const selectedService = useBlackboxStore((s) => s.selectedService);
  const selectService = useBlackboxStore((s) => s.selectService);
  const updateExplorerFilters = useBlackboxStore((s) => s.updateExplorerFilters);
  const setActiveView = useBlackboxStore((s) => s.setActiveView);
  const selectTrace = useBlackboxStore((s) => s.selectTrace);

  const [severityFilter, setSeverityFilter] = useState<SeverityLevel[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [showInferred, setShowInferred] = useState(true);
  const [activeTracePathId, setActiveTracePathId] = useState<string>('');

  const graph = useMemo(
    () => buildDependencyGraph(dataset.events, severityFilter),
    [dataset.events, severityFilter]
  );

  const traces = useMemo(() => analyzeTraces(dataset.events).traces, [dataset.events]);

  const visibleEdges = useMemo(
    () => (showInferred ? graph.edges : graph.edges.filter((e) => e.basis === 'metadata')),
    [graph.edges, showInferred]
  );

  const tracePathInfo = useMemo(() => {
    if (!activeTracePathId) return { services: new Set<string>(), edgeKeys: new Set<string>() };
    const tr = traces.find((t) => t.traceId === activeTracePathId);
    if (!tr) return { services: new Set<string>(), edgeKeys: new Set<string>() };
    const services = new Set(tr.services);
    const edgeKeys = new Set<string>();
    for (let i = 0; i < tr.events.length - 1; i++) {
      const a = tr.events[i].service;
      const b = tr.events[i + 1].service;
      if (a !== b) edgeKeys.add(`${a}->${b}`);
    }
    for (const ev of tr.events) {
      if (typeof ev.metadata.target_service === 'string') {
        edgeKeys.add(`${ev.service}->${ev.metadata.target_service}`);
      }
      if (typeof ev.metadata.parent_service === 'string') {
        edgeKeys.add(`${ev.metadata.parent_service}->${ev.service}`);
      }
    }
    return { services, edgeKeys };
  }, [activeTracePathId, traces]);

  const connectedToSelected = useMemo(() => {
    if (!selectedService) return null;
    const set = new Set<string>([selectedService]);
    for (const e of visibleEdges) {
      if (e.source === selectedService) set.add(e.target);
      if (e.target === selectedService) set.add(e.source);
    }
    return set;
  }, [selectedService, visibleEdges]);

  const initialPositions = useMemo(
    () => computeLayeredPositions(graph.nodes, visibleEdges),
    [graph.nodes, visibleEdges]
  );

  const computedNodes: Node<ServiceNodeData>[] = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return graph.nodes.map((m) => {
      const pos = initialPositions.get(m.service) || { x: 80, y: 80 };
      const matchesSearch = !q || m.service.toLowerCase().includes(q);
      const onTracePath = activeTracePathId ? tracePathInfo.services.has(m.service) : false;
      const isConnected = connectedToSelected ? connectedToSelected.has(m.service) : true;
      const dimmed =
        (!matchesSearch && Boolean(q)) ||
        (Boolean(activeTracePathId) && !onTracePath) ||
        (Boolean(selectedService) && !activeTracePathId && !isConnected);

      return {
        id: m.service,
        type: 'serviceNode',
        position: pos,
        data: {
          metrics: m,
          highlighted: m.service === selectedService,
          dimmed,
          onTracePath,
        },
      };
    });
  }, [graph.nodes, initialPositions, searchQuery, activeTracePathId, tracePathInfo, connectedToSelected, selectedService]);

  const computedEdges: Edge[] = useMemo(() => {
    return visibleEdges.map((e) => {
      const isInferred = e.basis === 'inferred_trace';
      const onTrace = activeTracePathId ? tracePathInfo.edgeKeys.has(e.id) : false;
      const touchesSelected =
        selectedService ? e.source === selectedService || e.target === selectedService : true;
      const dimmed =
        (Boolean(activeTracePathId) && !onTrace) ||
        (Boolean(selectedService) && !activeTracePathId && !touchesSelected);

      const strokeColor = onTrace
        ? '#38BDF8'
        : e.errorCount > 0
          ? '#F43F5E'
          : isInferred
            ? '#F59E0B'
            : '#64748B';

      const latencyPart = e.avgLatencyMs !== null ? ` · ${Math.round(e.avgLatencyMs)}ms` : '';
      const label = `${e.callCount}x${latencyPart}${isInferred ? ' (inferred)' : ''}`;

      return {
        id: e.id,
        source: e.source,
        target: e.target,
        type: 'smoothstep',
        animated: onTrace,
        label,
        labelStyle: {
          fill: dimmed ? '#475569' : '#D8DEE9',
          fontSize: 10,
          fontFamily: 'IBM Plex Mono',
        },
        labelBgStyle: {
          fill: '#0E1116',
          fillOpacity: 0.92,
        },
        style: {
          stroke: strokeColor,
          strokeWidth: onTrace ? 2.4 : e.errorCount > 0 ? 1.8 : 1.3,
          strokeDasharray: isInferred ? '5 4' : undefined,
          opacity: dimmed ? 0.2 : 0.95,
        },
        markerEnd: {
          type: MarkerType.ArrowClosed,
          color: strokeColor,
          width: 15,
          height: 15,
        },
      };
    });
  }, [visibleEdges, activeTracePathId, tracePathInfo, selectedService]);

  const [nodes, setNodes, onNodesChange] = useNodesState(computedNodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState(computedEdges);

  useEffect(() => {
    setNodes((prev) => {
      const posMap = new Map(prev.map((n) => [n.id, n.position]));
      return computedNodes.map((n) => ({
        ...n,
        position: posMap.get(n.id) || n.position,
      }));
    });
  }, [computedNodes, setNodes]);

  useEffect(() => {
    setEdges(computedEdges);
  }, [computedEdges, setEdges]);

  const selectedMetrics = graph.nodes.find((n) => n.service === selectedService) || null;
  const selectedUpstream = visibleEdges.filter((e) => e.target === selectedService);
  const selectedDownstream = visibleEdges.filter((e) => e.source === selectedService);

  const toggleSeverity = (lvl: SeverityLevel) => {
    setSeverityFilter((prev) =>
      prev.includes(lvl) ? prev.filter((l) => l !== lvl) : [...prev, lvl]
    );
  };

  return (
    <div className="flex flex-col h-full min-h-0">
      {/* Toolbar */}
      <div className="p-4 border-b border-[#232934] bg-[#111419] space-y-2.5 shrink-0">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-base font-semibold text-[#ECEFF4]">Service Dependency Graph</h1>
            <div className="text-xs text-[#7D889B] flex flex-wrap items-center gap-3 mt-0.5 font-mono">
              <span>{graph.nodes.length} services</span>
              <span>·</span>
              <span>{visibleEdges.length} connections</span>
              <span>·</span>
              <span className="text-[#9BA4B5]">Solid = Metadata Verified</span>
              <span>·</span>
              <span className="text-amber-400">Dashed = Inferred via Trace Sequence</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#647084] absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search service..."
                className="w-44 h-8 pl-8 pr-2.5 bg-[#0B0D10] border border-[#232934] rounded-[3px] text-xs font-mono text-[#ECEFF4] placeholder-[#647084] focus:outline-none focus:border-sky-400"
              />
            </div>

            <select
              value={activeTracePathId}
              onChange={(e) => setActiveTracePathId(e.target.value)}
              className="h-8 px-2.5 bg-[#0B0D10] border border-[#232934] rounded-[3px] text-xs font-mono text-[#ECEFF4] focus:outline-none focus:border-sky-400 max-w-[210px]"
            >
              <option value="">Trace Request Path (none)</option>
              {traces.map((t) => (
                <option key={t.traceId} value={t.traceId}>
                  {t.traceId} ({t.errorCount > 0 ? `${t.errorCount} err` : 'ok'})
                </option>
              ))}
            </select>

            <label className="flex items-center gap-1.5 text-xs text-[#9BA4B5] cursor-pointer px-2">
              <input
                type="checkbox"
                checked={showInferred}
                onChange={(e) => setShowInferred(e.target.checked)}
                className="accent-amber-400"
              />
              Show inferred edges
            </label>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] text-[#7D889B]">Severity filter:</span>
          <div className="flex items-center bg-[#0B0D10] border border-[#232934] rounded-[3px] p-0.5">
            {ALL_SEVERITY_LEVELS.map((lvl) => {
              const active = severityFilter.includes(lvl);
              return (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => toggleSeverity(lvl)}
                  className={`px-2 py-0.5 text-[11px] font-mono rounded-[2px] ${
                    active ? 'bg-[#1F2735] text-[#ECEFF4] font-semibold' : 'text-[#7D889B] hover:text-[#ECEFF4]'
                  }`}
                >
                  {lvl}
                </button>
              );
            })}
          </div>
          {severityFilter.length > 0 && (
            <button
              type="button"
              onClick={() => setSeverityFilter([])}
              className="text-[11px] text-sky-400 hover:underline"
            >
              Clear
            </button>
          )}
        </div>
      </div>

      {/* Unconnected / No-Edges Integrity Banner */}
      {graph.unconnectedReason && (
        <div className="px-4 py-2.5 bg-[#161A21] border-b border-amber-500/30 flex items-center gap-2 text-xs text-amber-300 shrink-0">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{graph.unconnectedReason}</span>
        </div>
      )}

      {/* Main Canvas + Service Details Side Panel */}
      <div className="flex-1 flex min-h-0 relative">
        <div className="flex-1 min-h-[460px]">
          <ReactFlow
            nodes={nodes}
            edges={edges}
            nodeTypes={nodeTypes}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onNodeClick={(_, node) => selectService(node.id, false)}
            onPaneClick={() => selectService(null, false)}
            fitView
            fitViewOptions={{ padding: 0.2 }}
            minZoom={0.25}
            maxZoom={2}
          >
            <Background color="#1C212A" gap={20} size={1} />
            <Controls />
            <MiniMap
              nodeColor={(n) => {
                const d = n.data as ServiceNodeData | undefined;
                if (d?.metrics?.errorCount && d.metrics.errorCount > 0) return '#F43F5E';
                return '#38BDF8';
              }}
              maskColor="rgba(11, 13, 16, 0.72)"
            />
          </ReactFlow>
        </div>

        {/* Service Details Side Panel */}
        {selectedMetrics && (
          <aside className="w-80 border-l border-[#232934] bg-[#0E1116] p-4 overflow-y-auto shrink-0 space-y-4 text-xs">
            <div className="flex items-start justify-between gap-2 border-b border-[#232934] pb-3">
              <div>
                <div className="text-[11px] text-[#7D889B]">Selected Service</div>
                <div className="font-mono text-sm font-semibold text-[#ECEFF4] mt-0.5">
                  {selectedMetrics.service}
                </div>
              </div>
              <button
                type="button"
                onClick={() => selectService(null, false)}
                className="p-1 text-[#7D889B] hover:text-[#ECEFF4]"
                aria-label="Close service panel"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2 font-mono tabular-nums">
              <div className="p-2.5 bg-[#111419] border border-[#232934] rounded-[3px]">
                <div className="text-[10px] text-[#7D889B]">Events</div>
                <div className="text-sm font-semibold text-[#ECEFF4] mt-0.5">
                  {selectedMetrics.eventCount}
                </div>
              </div>
              <div className="p-2.5 bg-[#111419] border border-[#232934] rounded-[3px]">
                <div className="text-[10px] text-[#7D889B]">Error Rate</div>
                <div className={`text-sm font-semibold mt-0.5 ${selectedMetrics.errorRate > 0 ? 'text-rose-400' : 'text-emerald-400'}`}>
                  {selectedMetrics.errorRate}%
                </div>
              </div>
              <div className="p-2.5 bg-[#111419] border border-[#232934] rounded-[3px]">
                <div className="text-[10px] text-[#7D889B]">Avg Latency</div>
                <div className="text-sm font-semibold text-[#ECEFF4] mt-0.5">
                  {formatDuration(selectedMetrics.avgLatencyMs)}
                </div>
              </div>
              <div className="p-2.5 bg-[#111419] border border-[#232934] rounded-[3px]">
                <div className="text-[10px] text-[#7D889B]">P95 Latency</div>
                <div className="text-sm font-semibold text-[#ECEFF4] mt-0.5">
                  {formatDuration(selectedMetrics.p95LatencyMs)}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                updateExplorerFilters({ services: [selectedMetrics.service] });
                setActiveView('explorer');
              }}
              className="w-full py-1.5 px-3 bg-[#161A21] hover:bg-[#1C212A] border border-[#232934] rounded-[3px] text-sky-400 font-medium flex items-center justify-center gap-1.5"
            >
              <ListFilter className="w-3.5 h-3.5" />
              Filter Logs for {selectedMetrics.service}
            </button>

            <div>
              <div className="text-[11px] font-semibold text-[#9BA4B5] mb-1.5">
                Upstream Callers ({selectedUpstream.length})
              </div>
              {selectedUpstream.length === 0 ? (
                <div className="text-[11px] text-[#647084]">No observed upstream callers.</div>
              ) : (
                <div className="space-y-1.5">
                  {selectedUpstream.map((e) => (
                    <div
                      key={e.id}
                      className="p-2 bg-[#111419] border border-[#232934] rounded-[3px] font-mono text-[11px]"
                    >
                      <div className="flex justify-between">
                        <button
                          type="button"
                          onClick={() => selectService(e.source, false)}
                          className="text-sky-400 hover:underline"
                        >
                          {e.source}
                        </button>
                        <span className="text-[#9BA4B5]">{e.callCount} calls</span>
                      </div>
                      <div className="text-[10px] text-[#7D889B] mt-0.5">
                        {e.basis === 'metadata' ? 'Metadata Verified' : 'Inferred (Trace Sequence)'} · {formatDuration(e.avgLatencyMs)}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div>
              <div className="text-[11px] font-semibold text-[#9BA4B5] mb-1.5">
                Downstream Dependencies ({selectedDownstream.length})
              </div>
              {selectedDownstream.length === 0 ? (
                <div className="text-[11px] text-[#647084]">No observed downstream calls.</div>
              ) : (
                <div className="space-y-1.5">
                  {selectedDownstream.map((e) => (
                    <div
                      key={e.id}
                      className="p-2 bg-[#111419] border border-[#232934] rounded-[3px] font-mono text-[11px]"
                    >
                      <div className="flex justify-between">
                        <button
                          type="button"
                          onClick={() => selectService(e.target, false)}
                          className="text-sky-400 hover:underline"
                        >
                          {e.target}
                        </button>
                        <span className={e.errorCount > 0 ? 'text-rose-400' : 'text-[#9BA4B5]'}>
                          {e.callCount} calls{e.errorCount > 0 ? ` (${e.errorCount} err)` : ''}
                        </span>
                      </div>
                      <div className="text-[10px] text-[#7D889B] mt-0.5">
                        {e.basis === 'metadata' ? 'Metadata Verified' : 'Inferred (Trace Sequence)'} · {formatDuration(e.avgLatencyMs)}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {selectedMetrics.traceIds.length > 0 && (
              <div>
                <div className="text-[11px] font-semibold text-[#9BA4B5] mb-1.5">
                  Associated Traces ({selectedMetrics.traceIds.length})
                </div>
                <div className="space-y-1 max-h-36 overflow-y-auto">
                  {selectedMetrics.traceIds.slice(0, 10).map((tid) => (
                    <button
                      key={tid}
                      type="button"
                      onClick={() => selectTrace(tid, true)}
                      className="w-full text-left px-2 py-1 bg-[#111419] hover:bg-[#161A21] border border-[#232934] rounded-[3px] font-mono text-[11px] text-sky-400 flex items-center gap-1.5"
                    >
                      <GitBranch className="w-3 h-3" />
                      {tid}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </aside>
        )}
      </div>
    </div>
  );
};
