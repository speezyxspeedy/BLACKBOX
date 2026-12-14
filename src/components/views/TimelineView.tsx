import React, { useMemo, useState } from 'react';
import {
  AlignJustify,
  ChevronDown,
  ChevronRight,
  GitBranch,
  Layers,
  Rows3,
  Search,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { sortEventsChronologically } from '../../engine/traceEngine';
import {
  ALL_SEVERITY_LEVELS,
  useActiveDataset,
  useBlackboxStore,
} from '../../store/useBlackboxStore';
import { NormalizedEvent, SeverityLevel } from '../../types/blackbox';
import {
  formatDuration,
  formatTimestamp,
  severityDotColor,
  severityTextClass,
} from '../../utils/format';

interface EventCluster {
  id: string;
  service: string;
  startMs: number;
  endMs: number;
  xPercent: number;
  events: NormalizedEvent[];
  maxSeverity: SeverityLevel;
}

const SEV_WEIGHT: Record<SeverityLevel, number> = {
  DEBUG: 0,
  INFO: 1,
  WARN: 2,
  ERROR: 3,
  CRITICAL: 4,
};

export const TimelineView: React.FC = () => {
  const dataset = useActiveDataset();
  const selectedEventId = useBlackboxStore((s) => s.selectedEventId);
  const selectEvent = useBlackboxStore((s) => s.selectEvent);
  const selectTrace = useBlackboxStore((s) => s.selectTrace);
  const settings = useBlackboxStore((s) => s.settings);

  const [orientation, setOrientation] = useState<'horizontal' | 'vertical'>('horizontal');
  const [groupByService, setGroupByService] = useState(true);
  const [zoom, setZoom] = useState(1);
  const [rangeStartPct, setRangeStartPct] = useState(0);
  const [rangeEndPct, setRangeEndPct] = useState(100);
  const [search, setSearch] = useState('');
  const [traceFilter, setTraceFilter] = useState('');
  const [selectedLevels, setSelectedLevels] = useState<SeverityLevel[]>([]);
  const [expandedClusterId, setExpandedClusterId] = useState<string | null>(null);
  const [expandedVerticalIds, setExpandedVerticalIds] = useState<Set<string>>(new Set());

  const chronological = useMemo(
    () => sortEventsChronologically(dataset.events),
    [dataset.events]
  );

  const allTraces = useMemo(
    () => Array.from(new Set(chronological.map((e) => e.trace_id).filter(Boolean) as string[])),
    [chronological]
  );

  const fullMinMs = chronological[0]?.timestampMs ?? 0;
  const fullMaxMs = chronological[chronological.length - 1]?.timestampMs ?? fullMinMs + 1000;
  const fullSpanMs = Math.max(1000, fullMaxMs - fullMinMs);

  const windowStartMs = fullMinMs + (fullSpanMs * rangeStartPct) / 100;
  const windowEndMs = fullMinMs + (fullSpanMs * rangeEndPct) / 100;
  const windowSpanMs = Math.max(1000, windowEndMs - windowStartMs);

  const filteredEvents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return chronological.filter((ev) => {
      if (ev.timestampMs < windowStartMs || ev.timestampMs > windowEndMs) return false;
      if (selectedLevels.length > 0 && !selectedLevels.includes(ev.level)) return false;
      if (traceFilter && ev.trace_id !== traceFilter) return false;
      if (q) {
        const text = `${ev.service} ${ev.message} ${ev.id} ${ev.trace_id || ''}`.toLowerCase();
        if (!text.includes(q)) return false;
      }
      return true;
    });
  }, [chronological, windowStartMs, windowEndMs, selectedLevels, traceFilter, search]);

  const lanes = useMemo(() => {
    if (!groupByService) {
      return [{ label: 'All Services', events: filteredEvents }];
    }
    const map = new Map<string, NormalizedEvent[]>();
    for (const ev of filteredEvents) {
      const list = map.get(ev.service) || [];
      list.push(ev);
      map.set(ev.service, list);
    }
    return Array.from(map.entries())
      .map(([label, events]) => ({ label, events }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [filteredEvents, groupByService]);

  // Cluster markers within ~1.4% / zoom visual proximity
  const clusterLaneEvents = (laneLabel: string, laneEvents: NormalizedEvent[]): EventCluster[] => {
    if (laneEvents.length === 0) return [];
    const thresholdMs = (windowSpanMs * 0.015) / zoom;
    const clusters: EventCluster[] = [];

    for (const ev of laneEvents) {
      const last = clusters[clusters.length - 1];
      if (last && ev.timestampMs - last.endMs <= thresholdMs) {
        last.events.push(ev);
        last.endMs = ev.timestampMs;
        if (SEV_WEIGHT[ev.level] > SEV_WEIGHT[last.maxSeverity]) {
          last.maxSeverity = ev.level;
        }
      } else {
        const pct = ((ev.timestampMs - windowStartMs) / windowSpanMs) * 100;
        clusters.push({
          id: `${laneLabel}-${ev.id}`,
          service: laneLabel,
          startMs: ev.timestampMs,
          endMs: ev.timestampMs,
          xPercent: Math.max(0.5, Math.min(99.5, pct)),
          events: [ev],
          maxSeverity: ev.level,
        });
      }
    }
    return clusters;
  };

  const expandedCluster = useMemo(() => {
    if (!expandedClusterId) return null;
    for (const lane of lanes) {
      const clusters = clusterLaneEvents(lane.label, lane.events);
      const found = clusters.find((c) => c.id === expandedClusterId);
      if (found) return found;
    }
    return null;
  }, [expandedClusterId, lanes, windowSpanMs, windowStartMs, zoom]);

  const ticks = useMemo(() => {
    const count = 6;
    return Array.from({ length: count + 1 }, (_, i) => {
      const ms = windowStartMs + (windowSpanMs * i) / count;
      return {
        pct: (i / count) * 100,
        label: formatTimestamp(new Date(ms).toISOString(), settings.timezone),
      };
    });
  }, [windowStartMs, windowSpanMs, settings.timezone]);

  const toggleLevel = (lvl: SeverityLevel) => {
    setSelectedLevels((prev) =>
      prev.includes(lvl) ? prev.filter((l) => l !== lvl) : [...prev, lvl]
    );
  };

  if (dataset.events.length === 0) {
    return (
      <div className="p-6 text-xs text-[#7D889B]">
        No events available in active dataset to reconstruct a chronological timeline.
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full min-h-0">
      {/* Timeline Controls Bar */}
      <div className="p-4 border-b border-[#232934] bg-[#111419] space-y-3 shrink-0">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-base font-semibold text-[#ECEFF4]">Event Timeline</h1>
            <p className="text-xs text-[#7D889B] font-mono tabular-nums">
              {filteredEvents.length} events · {formatTimestamp(new Date(windowStartMs).toISOString(), settings.timezone)} →{' '}
              {formatTimestamp(new Date(windowEndMs).toISOString(), settings.timezone)}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Orientation Segmented Switch */}
            <div className="flex items-center bg-[#0B0D10] border border-[#232934] rounded-[3px] p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setOrientation('horizontal')}
                className={`px-2.5 py-1 rounded-[2px] flex items-center gap-1 whitespace-nowrap ${
                  orientation === 'horizontal'
                    ? 'bg-[#1F2735] text-[#ECEFF4] font-medium'
                    : 'text-[#7D889B] hover:text-[#ECEFF4]'
                }`}
              >
                <Rows3 className="w-3.5 h-3.5" />
                Horizontal
              </button>
              <button
                type="button"
                onClick={() => setOrientation('vertical')}
                className={`px-2.5 py-1 rounded-[2px] flex items-center gap-1 whitespace-nowrap ${
                  orientation === 'vertical'
                    ? 'bg-[#1F2735] text-[#ECEFF4] font-medium'
                    : 'text-[#7D889B] hover:text-[#ECEFF4]'
                }`}
              >
                <AlignJustify className="w-3.5 h-3.5" />
                Vertical
              </button>
            </div>

            {orientation === 'horizontal' && (
              <>
                <button
                  type="button"
                  onClick={() => setGroupByService((g) => !g)}
                  className={`h-8 px-2.5 text-xs border rounded-[3px] flex items-center gap-1.5 whitespace-nowrap ${
                    groupByService
                      ? 'bg-sky-500/15 border-sky-500/40 text-sky-300'
                      : 'bg-[#161A21] border-[#232934] text-[#9BA4B5]'
                  }`}
                >
                  <Layers className="w-3.5 h-3.5" />
                  Group by Service
                </button>

                <div className="flex items-center bg-[#0B0D10] border border-[#232934] rounded-[3px]">
                  <button
                    type="button"
                    onClick={() => setZoom((z) => Math.max(1, z / 2))}
                    disabled={zoom <= 1}
                    className="p-1.5 text-[#9BA4B5] hover:text-[#ECEFF4] disabled:opacity-35"
                    aria-label="Zoom out timeline"
                  >
                    <ZoomOut className="w-3.5 h-3.5" />
                  </button>
                  <span className="px-2 font-mono text-[11px] text-[#ECEFF4] tabular-nums">
                    {zoom}x
                  </span>
                  <button
                    type="button"
                    onClick={() => setZoom((z) => Math.min(16, z * 2))}
                    disabled={zoom >= 16}
                    className="p-1.5 text-[#9BA4B5] hover:text-[#ECEFF4] disabled:opacity-35"
                    aria-label="Zoom in timeline"
                  >
                    <ZoomIn className="w-3.5 h-3.5" />
                  </button>
                </div>
              </>
            )}
          </div>
        </div>

        {/* Search, Trace Filter, Severity, Time Range Scrubber */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-3.5 h-3.5 text-[#647084] absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search within timeline..."
              className="w-full h-8 pl-8 pr-3 bg-[#0B0D10] border border-[#232934] rounded-[3px] text-xs font-mono text-[#ECEFF4] placeholder-[#647084] focus:outline-none focus:border-sky-400"
            />
          </div>

          <select
            value={traceFilter}
            onChange={(e) => setTraceFilter(e.target.value)}
            className="h-8 px-2.5 bg-[#0B0D10] border border-[#232934] rounded-[3px] text-xs font-mono text-[#ECEFF4] focus:outline-none focus:border-sky-400"
          >
            <option value="">All Traces ({allTraces.length})</option>
            {allTraces.map((tid) => (
              <option key={tid} value={tid}>
                {tid}
              </option>
            ))}
          </select>

          <div className="flex items-center bg-[#0B0D10] border border-[#232934] rounded-[3px] p-0.5">
            {ALL_SEVERITY_LEVELS.map((lvl) => {
              const active = selectedLevels.includes(lvl);
              return (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => toggleLevel(lvl)}
                  className={`px-2 py-1 text-[11px] font-mono rounded-[2px] whitespace-nowrap ${
                    active ? 'bg-[#1F2735] text-[#ECEFF4] font-semibold' : 'text-[#7D889B] hover:text-[#ECEFF4]'
                  }`}
                >
                  {lvl}
                </button>
              );
            })}
          </div>
        </div>

        {/* Time Range Selection Sliders */}
        <div className="flex flex-wrap items-center gap-4 text-[11px] font-mono text-[#7D889B]">
          <span className="shrink-0">Time Window:</span>
          <label className="flex items-center gap-2 flex-1 min-w-[160px]">
            <span>Start</span>
            <input
              type="range"
              min={0}
              max={Math.max(0, rangeEndPct - 5)}
              value={rangeStartPct}
              onChange={(e) => setRangeStartPct(Number(e.target.value))}
              className="flex-1 accent-sky-400"
            />
          </label>
          <label className="flex items-center gap-2 flex-1 min-w-[160px]">
            <span>End</span>
            <input
              type="range"
              min={Math.min(100, rangeStartPct + 5)}
              max={100}
              value={rangeEndPct}
              onChange={(e) => setRangeEndPct(Number(e.target.value))}
              className="flex-1 accent-sky-400"
            />
          </label>
          {(rangeStartPct > 0 || rangeEndPct < 100) && (
            <button
              type="button"
              onClick={() => {
                setRangeStartPct(0);
                setRangeEndPct(100);
              }}
              className="text-sky-400 hover:underline whitespace-nowrap"
            >
              Reset Window
            </button>
          )}
        </div>
      </div>

      {/* Main Timeline Body */}
      <div className="flex-1 overflow-auto bg-[#0B0D10] p-4">
        {filteredEvents.length === 0 ? (
          <div className="p-8 text-center text-xs text-[#7D889B]">
            No events fall inside this timeline filter and window.
          </div>
        ) : orientation === 'horizontal' ? (
          <div className="space-y-4">
            <div className="border border-[#232934] bg-[#111419] rounded-[4px] overflow-x-auto">
              <div style={{ minWidth: `${Math.max(760, 760 * zoom)}px` }}>
                {/* Axis Header */}
                <div className="flex border-b border-[#232934] bg-[#0E1116]">
                  <div className="w-44 shrink-0 px-3 py-2 text-[11px] font-medium text-[#7D889B] border-r border-[#232934]">
                    Service Track
                  </div>
                  <div className="relative flex-1 h-8">
                    {ticks.map((t, i) => (
                      <div
                        key={i}
                        style={{ left: `${t.pct}%` }}
                        className="absolute top-1.5 -translate-x-1/2 font-mono text-[10px] text-[#7D889B] tabular-nums whitespace-nowrap"
                      >
                        {t.label}
                      </div>
                    ))}
                  </div>
                </div>

                {/* Swimlanes */}
                <div className="divide-y divide-[#1C212A]">
                  {lanes.map((lane) => {
                    const clusters = clusterLaneEvents(lane.label, lane.events);
                    const laneErrors = lane.events.filter(
                      (e) => e.level === 'ERROR' || e.level === 'CRITICAL'
                    ).length;
                    return (
                      <div key={lane.label} className="flex items-stretch hover:bg-[#141820]">
                        <div className="w-44 shrink-0 px-3 py-3 border-r border-[#232934] flex flex-col justify-center">
                          <div className="font-mono text-xs text-[#ECEFF4] truncate">
                            {lane.label}
                          </div>
                          <div className="font-mono text-[10px] text-[#7D889B] tabular-nums mt-0.5">
                            {lane.events.length} evt{laneErrors > 0 ? ` · ${laneErrors} err` : ''}
                          </div>
                        </div>

                        <div className="relative flex-1 h-12">
                          {/* Subtle horizontal guide */}
                          <div className="absolute left-0 right-0 top-1/2 h-px bg-[#1C212A]" />

                          {clusters.map((cluster) => {
                            const isCluster = cluster.events.length > 1;
                            const containsSelected = cluster.events.some(
                              (e) => e.id === selectedEventId
                            );
                            const color = severityDotColor(cluster.maxSeverity);
                            return (
                              <button
                                key={cluster.id}
                                type="button"
                                style={{
                                  left: `${cluster.xPercent}%`,
                                  borderColor: containsSelected ? '#38BDF8' : color,
                                  backgroundColor: isCluster ? '#111419' : color,
                                }}
                                onClick={() => {
                                  if (isCluster) {
                                    setExpandedClusterId(
                                      expandedClusterId === cluster.id ? null : cluster.id
                                    );
                                    selectEvent(cluster.events[0].id, true);
                                  } else {
                                    setExpandedClusterId(null);
                                    selectEvent(cluster.events[0].id, true);
                                  }
                                }}
                                title={
                                  isCluster
                                    ? `${cluster.events.length} clustered events in ${cluster.service} (click to expand)`
                                    : `[${cluster.events[0].level}] ${cluster.events[0].message}`
                                }
                                className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 transition-transform hover:scale-125 focus-visible:outline focus-visible:outline-sky-400 ${
                                  isCluster
                                    ? 'min-w-[20px] h-5 px-1 rounded-[3px] border text-[10px] font-mono font-semibold text-[#ECEFF4] flex items-center justify-center z-10'
                                    : 'w-2.5 h-2.5 rounded-[2px] border'
                                } ${containsSelected ? 'ring-2 ring-sky-400/60 z-20' : ''}`}
                              >
                                {isCluster ? cluster.events.length : null}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Expanded Cluster Inspector */}
            {expandedCluster && (
              <div className="border border-[#2F3746] bg-[#111419] rounded-[4px] overflow-hidden">
                <div className="px-4 py-2.5 border-b border-[#232934] bg-[#161A21] flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#ECEFF4]">
                    Clustered Events in <span className="font-mono text-sky-400">{expandedCluster.service}</span> ({expandedCluster.events.length})
                  </span>
                  <button
                    type="button"
                    onClick={() => setExpandedClusterId(null)}
                    className="text-[#9BA4B5] hover:text-[#ECEFF4]"
                  >
                    Close Cluster
                  </button>
                </div>
                <div className="divide-y divide-[#1C212A] font-mono text-xs max-h-60 overflow-y-auto">
                  {expandedCluster.events.map((ev) => (
                    <button
                      key={ev.id}
                      type="button"
                      onClick={() => selectEvent(ev.id, true)}
                      className={`w-full text-left px-4 py-2 flex items-center gap-3 hover:bg-[#161A21] ${
                        ev.id === selectedEventId ? 'bg-[#192331]' : ''
                      }`}
                    >
                      <span className="text-[#7D889B] tabular-nums shrink-0">
                        {formatTimestamp(ev.timestamp, settings.timezone)}
                      </span>
                      <span className={`w-16 shrink-0 ${severityTextClass(ev.level)}`}>
                        {ev.level}
                      </span>
                      <span className="text-[#ECEFF4] truncate flex-1">{ev.message}</span>
                      <span className="text-[#9BA4B5] tabular-nums shrink-0">
                        {formatDuration(ev.duration_ms)}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : (
          /* Vertical Chronological Stream View */
          <div className="max-w-5xl mx-auto border border-[#232934] bg-[#111419] rounded-[4px] divide-y divide-[#1C212A]">
            {filteredEvents.map((ev, idx) => {
              const prev = idx > 0 ? filteredEvents[idx - 1] : null;
              const deltaMs = prev ? ev.timestampMs - prev.timestampMs : 0;
              const isSelected = ev.id === selectedEventId;
              const isExpanded = expandedVerticalIds.has(ev.id);

              return (
                <div
                  key={ev.id}
                  onClick={() => selectEvent(ev.id, true)}
                  className={`px-4 py-2.5 cursor-pointer transition-colors ${
                    isSelected ? 'bg-[#192331]' : 'hover:bg-[#151A22]'
                  }`}
                >
                  <div className="flex flex-wrap items-center gap-3 font-mono text-xs">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setExpandedVerticalIds((s) => {
                          const next = new Set(s);
                          if (next.has(ev.id)) next.delete(ev.id);
                          else next.add(ev.id);
                          return next;
                        });
                      }}
                      className="text-[#647084] hover:text-[#ECEFF4]"
                      aria-label="Expand vertical event details"
                    >
                      {isExpanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                    </button>
                    <span className="text-[#7D889B] tabular-nums">
                      {formatTimestamp(ev.timestamp, settings.timezone)}
                    </span>
                    {idx > 0 && (
                      <span className="text-[11px] text-[#647084] tabular-nums w-16">
                        +{deltaMs >= 1000 ? `${(deltaMs / 1000).toFixed(1)}s` : `${deltaMs}ms`}
                      </span>
                    )}
                    <span className={`w-16 ${severityTextClass(ev.level)}`}>{ev.level}</span>
                    <span className="text-[#D8DEE9] font-medium">{ev.service}</span>
                    {ev.trace_id && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          selectTrace(ev.trace_id, true);
                        }}
                        className="text-sky-400 hover:underline inline-flex items-center gap-1 ml-auto"
                      >
                        <GitBranch className="w-3 h-3" />
                        {ev.trace_id}
                      </button>
                    )}
                    <span className="text-[#9BA4B5] tabular-nums">{formatDuration(ev.duration_ms)}</span>
                  </div>
                  <div className="mt-1 pl-7 font-mono text-xs text-[#ECEFF4] break-words">
                    {ev.message}
                  </div>
                  {isExpanded && (
                    <pre className="mt-2 ml-7 p-2.5 bg-[#0B0D10] border border-[#232934] rounded-[3px] font-mono text-[11px] text-[#9BA4B5] overflow-x-auto">
                      {JSON.stringify(ev.metadata, null, 2)}
                    </pre>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
