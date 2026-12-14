import {
  DependencyGraphData,
  NormalizedEvent,
  ServiceEdgeMetrics,
  ServiceNodeMetrics,
  SeverityLevel,
} from '../types/blackbox';

function percentile(sortedValues: number[], p: number): number | null {
  if (sortedValues.length === 0) return null;
  const idx = Math.ceil((p / 100) * sortedValues.length) - 1;
  return sortedValues[Math.max(0, Math.min(idx, sortedValues.length - 1))];
}

export function buildDependencyGraph(
  events: NormalizedEvent[],
  severityFilter?: SeverityLevel[]
): DependencyGraphData {
  const scopedEvents =
    severityFilter && severityFilter.length > 0
      ? events.filter((e) => severityFilter.includes(e.level))
      : events;

  const nodeMap = new Map<
    string,
    {
      eventCount: number;
      errorCount: number;
      warnCount: number;
      latencies: number[];
      traceIds: Set<string>;
    }
  >();

  const ensureNode = (service: string) => {
    if (!nodeMap.has(service)) {
      nodeMap.set(service, {
        eventCount: 0,
        errorCount: 0,
        warnCount: 0,
        latencies: [],
        traceIds: new Set(),
      });
    }
    return nodeMap.get(service)!;
  };

  interface EdgeAcc {
    source: string;
    target: string;
    callCount: number;
    errorCount: number;
    latencies: number[];
    basis: 'metadata' | 'inferred_trace';
    basisDetail: string;
    sampleTraceIds: Set<string>;
  }

  const edgeMap = new Map<string, EdgeAcc>();

  const recordEdge = (
    source: string,
    target: string,
    basis: 'metadata' | 'inferred_trace',
    basisDetail: string,
    ev: NormalizedEvent
  ) => {
    if (!source || !target || source === target) return;
    ensureNode(source);
    ensureNode(target);
    const key = `${source}->${target}`;
    const existing = edgeMap.get(key);
    const isErr = ev.level === 'ERROR' || ev.level === 'CRITICAL';

    if (!existing) {
      edgeMap.set(key, {
        source,
        target,
        callCount: 1,
        errorCount: isErr ? 1 : 0,
        latencies: ev.duration_ms !== null ? [ev.duration_ms] : [],
        basis,
        basisDetail,
        sampleTraceIds: ev.trace_id ? new Set([ev.trace_id]) : new Set(),
      });
    } else {
      // Verified metadata always upgrades an inferred edge on the same pair
      if (basis === 'metadata' && existing.basis === 'inferred_trace') {
        existing.basis = 'metadata';
        existing.basisDetail = basisDetail;
      }
      existing.callCount++;
      if (isErr) existing.errorCount++;
      if (ev.duration_ms !== null) existing.latencies.push(ev.duration_ms);
      if (ev.trace_id) existing.sampleTraceIds.add(ev.trace_id);
    }
  };

  // Pass 1: Aggregate node stats & extract explicit metadata relationships
  const traces = new Map<string, NormalizedEvent[]>();

  for (const ev of scopedEvents) {
    const node = ensureNode(ev.service);
    node.eventCount++;
    if (ev.level === 'ERROR' || ev.level === 'CRITICAL') node.errorCount++;
    if (ev.level === 'WARN') node.warnCount++;
    if (ev.duration_ms !== null) node.latencies.push(ev.duration_ms);
    if (ev.trace_id) {
      node.traceIds.add(ev.trace_id);
      const list = traces.get(ev.trace_id) || [];
      list.push(ev);
      traces.set(ev.trace_id, list);
    }

    const meta = ev.metadata || {};
    const targetService =
      typeof meta.target_service === 'string'
        ? meta.target_service
        : typeof meta.downstream === 'string'
          ? meta.downstream
          : typeof meta.dependency === 'string'
            ? meta.dependency
            : null;
    const parentService =
      typeof meta.parent_service === 'string'
        ? meta.parent_service
        : typeof meta.caller_service === 'string'
          ? meta.caller_service
          : typeof meta.upstream === 'string'
            ? meta.upstream
            : null;

    if (targetService && targetService.trim()) {
      recordEdge(
        ev.service,
        targetService.trim(),
        'metadata',
        'Derived from explicit event metadata (target_service / downstream)',
        ev
      );
    }
    if (parentService && parentService.trim()) {
      recordEdge(
        parentService.trim(),
        ev.service,
        'metadata',
        'Derived from explicit event metadata (parent_service / caller_service)',
        ev
      );
    }
  }

  // Pass 2: Infer directional transitions strictly from trace sequences when no explicit edge already exists for that pair
  for (const [, traceEvents] of traces.entries()) {
    const sorted = [...traceEvents].sort(
      (a, b) => a.timestampMs - b.timestampMs || a.sourceIndex - b.sourceIndex
    );
    for (let i = 0; i < sorted.length - 1; i++) {
      const curr = sorted[i];
      const next = sorted[i + 1];
      if (curr.service !== next.service) {
        const key = `${curr.service}->${next.service}`;
        if (!edgeMap.has(key)) {
          recordEdge(
            curr.service,
            next.service,
            'inferred_trace',
            'Inferred from consecutive chronological service transitions sharing a trace_id',
            next
          );
        }
      }
    }
  }

  const nodes: ServiceNodeMetrics[] = Array.from(nodeMap.entries())
    .map(([service, stats]) => {
      const sortedLat = [...stats.latencies].sort((a, b) => a - b);
      const avgLatencyMs =
        sortedLat.length > 0
          ? Math.round((sortedLat.reduce((acc, v) => acc + v, 0) / sortedLat.length) * 10) / 10
          : null;
      return {
        service,
        eventCount: stats.eventCount,
        errorCount: stats.errorCount,
        warnCount: stats.warnCount,
        errorRate: stats.eventCount > 0 ? Math.round((stats.errorCount / stats.eventCount) * 1000) / 10 : 0,
        avgLatencyMs,
        p95LatencyMs: percentile(sortedLat, 95),
        maxLatencyMs: sortedLat.length > 0 ? sortedLat[sortedLat.length - 1] : null,
        traceIds: Array.from(stats.traceIds),
      };
    })
    .sort((a, b) => b.errorCount - a.errorCount || b.eventCount - a.eventCount);

  const edges: ServiceEdgeMetrics[] = Array.from(edgeMap.entries()).map(([id, acc]) => ({
    id,
    source: acc.source,
    target: acc.target,
    callCount: acc.callCount,
    errorCount: acc.errorCount,
    avgLatencyMs:
      acc.latencies.length > 0
        ? Math.round((acc.latencies.reduce((s, v) => s + v, 0) / acc.latencies.length) * 10) / 10
        : null,
    basis: acc.basis,
    basisDetail: acc.basisDetail,
    sampleTraceIds: Array.from(acc.sampleTraceIds).slice(0, 12),
  }));

  const hasVerifiedEdges = edges.some((e) => e.basis === 'metadata');
  const hasInferredEdges = edges.some((e) => e.basis === 'inferred_trace');

  let unconnectedReason: string | undefined;
  if (nodes.length > 1 && edges.length === 0) {
    unconnectedReason =
      'No service-to-service metadata (target_service, parent_service) or multi-service trace_id sequences were found in the filtered events. Nodes are displayed without fabricated edges.';
  }

  return {
    nodes,
    edges,
    hasVerifiedEdges,
    hasInferredEdges,
    unconnectedReason,
  };
}
