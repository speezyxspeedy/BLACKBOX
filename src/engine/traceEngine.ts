import { NormalizedEvent, TraceSpan, TraceSummary } from '../types/blackbox';

export interface TraceAnalysisResult {
  traces: TraceSummary[];
  untracedEvents: NormalizedEvent[];
  coveragePercent: number;
}

export function analyzeTraces(events: NormalizedEvent[]): TraceAnalysisResult {
  const grouped = new Map<string, NormalizedEvent[]>();
  const untracedEvents: NormalizedEvent[] = [];

  for (const ev of events) {
    if (!ev.trace_id || ev.trace_id.trim() === '') {
      untracedEvents.push(ev);
      continue;
    }
    const list = grouped.get(ev.trace_id) || [];
    list.push(ev);
    grouped.set(ev.trace_id, list);
  }

  const traces: TraceSummary[] = [];

  for (const [traceId, traceEvents] of grouped.entries()) {
    const sorted = [...traceEvents].sort(
      (a, b) => a.timestampMs - b.timestampMs || a.sourceIndex - b.sourceIndex
    );

    const startMs = sorted[0].timestampMs;
    let maxEndMs = startMs;

    for (const ev of sorted) {
      const spanEnd = ev.timestampMs + (ev.duration_ms ?? 0);
      if (spanEnd > maxEndMs) maxEndMs = spanEnd;
    }

    const totalDurationMs = Math.max(maxEndMs - startMs, sorted[0].duration_ms ?? 1);

    // Determine depth based on service transitions or parent_service metadata
    const serviceDepth = new Map<string, number>();
    let currentMaxDepth = 0;

    const spans: TraceSpan[] = sorted.map((ev, idx) => {
      let depth = 0;
      const parentService =
        typeof ev.metadata.parent_service === 'string'
          ? ev.metadata.parent_service
          : typeof ev.metadata.caller_service === 'string'
            ? ev.metadata.caller_service
            : null;

      if (idx === 0) {
        serviceDepth.set(ev.service, 0);
        depth = 0;
      } else if (parentService && serviceDepth.has(parentService)) {
        depth = serviceDepth.get(parentService)! + 1;
        serviceDepth.set(ev.service, depth);
      } else if (serviceDepth.has(ev.service)) {
        depth = serviceDepth.get(ev.service)!;
      } else {
        currentMaxDepth = Math.min(currentMaxDepth + 1, 5);
        depth = currentMaxDepth;
        serviceDepth.set(ev.service, depth);
      }

      return {
        event: ev,
        offsetMs: Math.max(0, ev.timestampMs - startMs),
        durationMs: ev.duration_ms ?? 1,
        depth,
      };
    });

    const services = Array.from(new Set(sorted.map((e) => e.service)));
    const requestIds = Array.from(
      new Set(sorted.map((e) => e.request_id).filter((r): r is string => Boolean(r)))
    );
    const errorCount = sorted.filter((e) => e.level === 'ERROR' || e.level === 'CRITICAL').length;
    const warnCount = sorted.filter((e) => e.level === 'WARN').length;

    traces.push({
      traceId,
      events: sorted,
      spans,
      services,
      startTime: sorted[0].timestamp,
      endTime: new Date(maxEndMs).toISOString(),
      startMs,
      endMs: maxEndMs,
      totalDurationMs,
      errorCount,
      warnCount,
      requestIds,
      rootService: sorted[0].service,
      hasErrors: errorCount > 0,
    });
  }

  traces.sort((a, b) => b.startMs - a.startMs);

  const tracedCount = events.length - untracedEvents.length;
  const coveragePercent = events.length > 0 ? Math.round((tracedCount / events.length) * 1000) / 10 : 0;

  return {
    traces,
    untracedEvents,
    coveragePercent,
  };
}

export function sortEventsChronologically(events: NormalizedEvent[]): NormalizedEvent[] {
  return [...events].sort((a, b) => a.timestampMs - b.timestampMs || a.sourceIndex - b.sourceIndex);
}
