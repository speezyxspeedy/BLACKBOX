import React, { useEffect, useMemo, useState } from 'react';
import { AlertCircle, FolderPlus, GitBranch, Search } from 'lucide-react';
import { analyzeTraces } from '../../engine/traceEngine';
import { useActiveDataset, useBlackboxStore } from '../../store/useBlackboxStore';
import {
  formatDuration,
  formatTimestamp,
  severityDotColor,
  severityTextClass,
} from '../../utils/format';

export const TraceExplorerView: React.FC = () => {
  const dataset = useActiveDataset();
  const selectedTraceId = useBlackboxStore((s) => s.selectedTraceId);
  const selectTrace = useBlackboxStore((s) => s.selectTrace);
  const selectedEventId = useBlackboxStore((s) => s.selectedEventId);
  const selectEvent = useBlackboxStore((s) => s.selectEvent);
  const investigations = useBlackboxStore((s) => s.investigations);
  const activeInvestigationId = useBlackboxStore((s) => s.activeInvestigationId);
  const addEventsToInvestigation = useBlackboxStore((s) => s.addEventsToInvestigation);
  const settings = useBlackboxStore((s) => s.settings);

  const [search, setSearch] = useState('');
  const [errorsOnly, setErrorsOnly] = useState(false);

  const analysis = useMemo(() => analyzeTraces(dataset.events), [dataset.events]);

  const filteredTraces = useMemo(() => {
    const q = search.trim().toLowerCase();
    return analysis.traces.filter((t) => {
      if (errorsOnly && !t.hasErrors) return false;
      if (q) {
        const hay = `${t.traceId} ${t.services.join(' ')} ${t.requestIds.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [analysis.traces, search, errorsOnly]);

  useEffect(() => {
    if (!selectedTraceId && filteredTraces.length > 0) {
      const firstErr = filteredTraces.find((t) => t.hasErrors) || filteredTraces[0];
      selectTrace(firstErr.traceId, false);
    }
  }, [selectedTraceId, filteredTraces, selectTrace]);

  const activeTrace =
    analysis.traces.find((t) => t.traceId === selectedTraceId) || filteredTraces[0] || null;

  const activeInv =
    investigations.find((i) => i.id === activeInvestigationId) || investigations[0] || null;

  if (analysis.traces.length === 0) {
    return (
      <div className="p-6 max-w-3xl mx-auto">
        <div className="border border-amber-500/30 bg-[#111419] rounded-[4px] p-6 space-y-3">
          <div className="flex items-center gap-2 text-amber-400 font-semibold text-sm">
            <AlertCircle className="w-4 h-4" />
            Distributed Trace Reconstruction Unavailable
          </div>
          <p className="text-xs text-[#D8DEE9] leading-relaxed">
            None of the {dataset.events.length} events in &ldquo;{dataset.name}&rdquo; contain a populated <code className="font-mono text-sky-400">trace_id</code> field. Without a shared trace or correlation identifier across log entries, BLACKBOX cannot reliably reconstruct request lifecycles or service waterfalls and will not fabricate synthetic traces.
          </p>
          <p className="text-xs text-[#7D889B]">
            To enable Trace Explorer, map a correlation or trace column in Dataset Manager during import, or switch to a dataset containing <code className="font-mono">trace_id</code> metadata.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col lg:flex-row h-full min-h-0">
      {/* Left Column: Trace List */}
      <div className="w-full lg:w-[320px] xl:w-[360px] shrink-0 border-b lg:border-b-0 lg:border-r border-[#232934] bg-[#0E1116] flex flex-col max-h-[38vh] lg:max-h-none">
        <div className="p-3.5 border-b border-[#232934] space-y-2.5">
          <div className="flex items-center justify-between">
            <h1 className="text-sm font-semibold text-[#ECEFF4]">
              Traces ({filteredTraces.length})
            </h1>
            <span className="font-mono text-[11px] text-[#7D889B] tabular-nums">
              {analysis.coveragePercent}% coverage
            </span>
          </div>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#647084] absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search trace ID or service..."
              className="w-full h-8 pl-8 pr-2.5 bg-[#0B0D10] border border-[#232934] rounded-[3px] text-xs font-mono text-[#ECEFF4] placeholder-[#647084] focus:outline-none focus:border-sky-400"
            />
          </div>

          <label className="flex items-center gap-2 text-xs text-[#9BA4B5] cursor-pointer">
            <input
              type="checkbox"
              checked={errorsOnly}
              onChange={(e) => setErrorsOnly(e.target.checked)}
              className="accent-sky-400"
            />
            Show traces with errors only
          </label>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-[#1C212A]">
          {filteredTraces.map((tr) => {
            const active = activeTrace?.traceId === tr.traceId;
            return (
              <button
                key={tr.traceId}
                type="button"
                onClick={() => selectTrace(tr.traceId, false)}
                className={`w-full text-left px-3.5 py-2.5 transition-colors ${
                  active ? 'bg-[#192331]' : 'hover:bg-[#141820]'
                }`}
              >
                <div className="flex items-center justify-between gap-2 font-mono text-xs">
                  <span className="text-sky-400 font-medium truncate">{tr.traceId}</span>
                  <span
                    className={`tabular-nums shrink-0 ${
                      tr.totalDurationMs >= 1000 ? 'text-rose-400 font-semibold' : 'text-[#9BA4B5]'
                    }`}
                  >
                    {formatDuration(tr.totalDurationMs)}
                  </span>
                </div>
                <div className="mt-1 flex items-center justify-between gap-2 text-[11px] font-mono text-[#7D889B] tabular-nums">
                  <span className="truncate">{tr.rootService}</span>
                  <span className="shrink-0">
                    {tr.events.length} spans
                    {tr.errorCount > 0 && (
                      <span className="text-rose-400"> · {tr.errorCount} err</span>
                    )}
                    {tr.warnCount > 0 && (
                      <span className="text-amber-400"> · {tr.warnCount} warn</span>
                    )}
                  </span>
                </div>
              </button>
            );
          })}
        </div>

        {/* Missing Trace ID Transparency Footer */}
        {analysis.untracedEvents.length > 0 && (
          <div className="p-3 border-t border-[#232934] bg-[#111419] text-[11px] text-[#9BA4B5]">
            <span className="text-amber-400 font-mono font-medium">
              {analysis.untracedEvents.length} untraced event(s):
            </span>{' '}
            Missing <code className="font-mono">trace_id</code>; excluded from trace waterfalls because a reliable distributed trace cannot be reconstructed without it.
          </div>
        )}
      </div>

      {/* Right Main Panel: Trace Waterfall */}
      <div className="flex-1 overflow-auto bg-[#0B0D10] p-5 space-y-5">
        {!activeTrace ? (
          <div className="text-xs text-[#7D889B]">Select a trace to inspect its waterfall.</div>
        ) : (
          <>
            {/* Trace Header */}
            <div className="border border-[#232934] bg-[#111419] rounded-[4px] p-4 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 font-mono text-sm font-semibold text-[#ECEFF4]">
                    <GitBranch className="w-4 h-4 text-sky-400" />
                    <span>{activeTrace.traceId}</span>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-xs font-mono text-[#7D889B] tabular-nums">
                    <span>Start: {formatTimestamp(activeTrace.startTime, settings.timezone, true)}</span>
                    <span>·</span>
                    <span>Total: {formatDuration(activeTrace.totalDurationMs)}</span>
                    <span>·</span>
                    <span>{activeTrace.events.length} spans</span>
                    <span>·</span>
                    <span className={activeTrace.errorCount > 0 ? 'text-rose-400' : 'text-emerald-400'}>
                      {activeTrace.errorCount} errors
                    </span>
                    <span>·</span>
                    <span className={activeTrace.warnCount > 0 ? 'text-amber-400' : ''}>
                      {activeTrace.warnCount} warnings
                    </span>
                  </div>
                </div>

                {activeInv && (
                  <button
                    type="button"
                    onClick={() =>
                      addEventsToInvestigation(
                        activeInv.id,
                        activeTrace.events.map((e) => e.id)
                      )
                    }
                    className="px-3 py-1.5 text-xs font-medium bg-[#161A21] hover:bg-[#1C212A] border border-[#232934] text-sky-400 rounded-[3px] flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <FolderPlus className="w-3.5 h-3.5" />
                    Add Trace to Investigation
                  </button>
                )}
              </div>

              {/* Service Sequence */}
              <div className="pt-2 border-t border-[#1C212A] text-xs">
                <span className="text-[#7D889B] mr-2">Service sequence:</span>
                <span className="font-mono text-[#D8DEE9]">
                  {activeTrace.services.join(' → ')}
                </span>
              </div>
            </div>

            {/* Waterfall Timeline Visualization */}
            <section className="border border-[#232934] bg-[#111419] rounded-[4px] overflow-hidden">
              <div className="px-4 py-2.5 border-b border-[#232934] bg-[#0E1116] flex items-center justify-between text-xs">
                <span className="font-semibold text-[#ECEFF4]">Request Lifecycle Waterfall</span>
                <span className="font-mono text-[11px] text-[#7D889B] tabular-nums">
                  0ms → {formatDuration(activeTrace.totalDurationMs)}
                </span>
              </div>

              <div className="divide-y divide-[#1C212A]">
                {activeTrace.spans.map((span) => {
                  const ev = span.event;
                  const total = Math.max(1, activeTrace.totalDurationMs);
                  const leftPct = Math.min(98, (span.offsetMs / total) * 100);
                  const widthPct = Math.max(1.2, Math.min(100 - leftPct, (span.durationMs / total) * 100));
                  const barColor = severityDotColor(ev.level);
                  const isSelected = ev.id === selectedEventId;

                  return (
                    <div
                      key={ev.id}
                      onClick={() => selectEvent(ev.id, true)}
                      className={`grid grid-cols-1 md:grid-cols-12 items-center gap-2 px-4 py-2.5 cursor-pointer transition-colors ${
                        isSelected ? 'bg-[#192331]' : 'hover:bg-[#151A22]'
                      }`}
                    >
                      {/* Span label & hierarchy indent */}
                      <div className="md:col-span-5 min-w-0">
                        <div
                          style={{ paddingLeft: `${span.depth * 14}px` }}
                          className="flex items-center gap-2 font-mono text-xs"
                        >
                          <span className={`shrink-0 ${severityTextClass(ev.level)}`}>
                            {ev.level}
                          </span>
                          <span className="text-[#ECEFF4] font-medium truncate">{ev.service}</span>
                          {ev.request_id && (
                            <span className="text-[10px] text-[#647084] truncate">
                              {ev.request_id}
                            </span>
                          )}
                        </div>
                        <div
                          style={{ paddingLeft: `${span.depth * 14}px` }}
                          className="text-[11px] font-mono text-[#9BA4B5] truncate mt-0.5"
                        >
                          {ev.message}
                        </div>
                      </div>

                      {/* Waterfall bar */}
                      <div className="md:col-span-5">
                        <div className="relative h-5 bg-[#0B0D10] border border-[#1C212A] rounded-[2px]">
                          <div
                            style={{
                              left: `${leftPct}%`,
                              width: `${widthPct}%`,
                              backgroundColor: barColor,
                            }}
                            className="absolute top-1 bottom-1 rounded-[2px] opacity-90"
                          />
                        </div>
                      </div>

                      {/* Timing numbers */}
                      <div className="md:col-span-2 text-right font-mono text-[11px] tabular-nums">
                        <div className="text-[#ECEFF4]">{formatDuration(ev.duration_ms)}</div>
                        <div className="text-[#647084]">+{Math.round(span.offsetMs)}ms</div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Related Requests & Timestamps */}
            <section className="border border-[#232934] bg-[#111419] rounded-[4px] p-4 space-y-2">
              <h2 className="text-xs font-semibold text-[#ECEFF4]">
                Related Request IDs ({activeTrace.requestIds.length})
              </h2>
              {activeTrace.requestIds.length === 0 ? (
                <div className="text-xs text-[#7D889B]">
                  No request_id metadata attached to spans in this trace.
                </div>
              ) : (
                <div className="flex flex-wrap gap-x-4 gap-y-1 font-mono text-xs text-[#9BA4B5]">
                  {activeTrace.requestIds.map((rid) => (
                    <span key={rid}>{rid}</span>
                  ))}
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </div>
  );
};
