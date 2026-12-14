import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronRight,
  Download,
  FolderPlus,
  GitBranch,
  GitCompare,
  RotateCcw,
  Search,
} from 'lucide-react';
import { eventsToCsv, filterAndSortEvents } from '../../engine/parser';
import {
  ALL_SEVERITY_LEVELS,
  useActiveDataset,
  useBlackboxStore,
} from '../../store/useBlackboxStore';
import { SeverityLevel } from '../../types/blackbox';
import {
  downloadTextFile,
  formatDuration,
  formatTimestamp,
  severityTextClass,
} from '../../utils/format';

function highlightMatch(text: string, query: string): React.ReactNode {
  const q = query.trim();
  if (!q) return text;
  const idx = text.toLowerCase().indexOf(q.toLowerCase());
  if (idx === -1) return text;
  return (
    <>
      {text.slice(0, idx)}
      <mark className="bg-sky-500/30 text-sky-100 rounded-[2px] px-0.5">
        {text.slice(idx, idx + q.length)}
      </mark>
      {text.slice(idx + q.length)}
    </>
  );
}

export const EventExplorerView: React.FC = () => {
  const dataset = useActiveDataset();
  const filters = useBlackboxStore((s) => s.explorerFilters);
  const updateFilters = useBlackboxStore((s) => s.updateExplorerFilters);
  const resetFilters = useBlackboxStore((s) => s.resetExplorerFilters);
  const selectedEventId = useBlackboxStore((s) => s.selectedEventId);
  const selectEvent = useBlackboxStore((s) => s.selectEvent);
  const setCompareEvent = useBlackboxStore((s) => s.setCompareEvent);
  const selectTrace = useBlackboxStore((s) => s.selectTrace);
  const investigations = useBlackboxStore((s) => s.investigations);
  const activeInvestigationId = useBlackboxStore((s) => s.activeInvestigationId);
  const addEventsToInvestigation = useBlackboxStore((s) => s.addEventsToInvestigation);
  const settings = useBlackboxStore((s) => s.settings);

  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());
  const [checkedIds, setCheckedIds] = useState<Set<string>>(new Set());
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);

  const allServices = useMemo(
    () => Array.from(new Set(dataset.events.map((e) => e.service))).sort(),
    [dataset.events]
  );

  const filteredEvents = useMemo(
    () => filterAndSortEvents(dataset.events, filters),
    [dataset.events, filters]
  );

  const totalPages = Math.max(1, Math.ceil(filteredEvents.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageEvents = useMemo(
    () => filteredEvents.slice((safePage - 1) * pageSize, safePage * pageSize),
    [filteredEvents, safePage, pageSize]
  );

  const activeInv =
    investigations.find((i) => i.id === activeInvestigationId) || investigations[0] || null;

  const toggleLevel = (lvl: SeverityLevel) => {
    const next = filters.levels.includes(lvl)
      ? filters.levels.filter((l) => l !== lvl)
      : [...filters.levels, lvl];
    updateFilters({ levels: next });
    setPage(1);
  };

  const toggleService = (svc: string) => {
    const next = filters.services.includes(svc)
      ? filters.services.filter((s) => s !== svc)
      : [...filters.services, svc];
    updateFilters({ services: next });
    setPage(1);
  };

  const toggleExpand = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleCheck = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setCheckedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAllOnPage = () => {
    const allChecked = pageEvents.every((ev) => checkedIds.has(ev.id));
    setCheckedIds((prev) => {
      const next = new Set(prev);
      for (const ev of pageEvents) {
        if (allChecked) next.delete(ev.id);
        else next.add(ev.id);
      }
      return next;
    });
  };

  const handleSort = (col: 'timestamp' | 'service' | 'level' | 'duration_ms') => {
    if (filters.sortBy === col) {
      updateFilters({ sortDir: filters.sortDir === 'asc' ? 'desc' : 'asc' });
    } else {
      updateFilters({ sortBy: col, sortDir: col === 'duration_ms' ? 'desc' : 'asc' });
    }
  };

  const handleExport = (format: 'csv' | 'json') => {
    const targetEvents =
      checkedIds.size > 0
        ? filteredEvents.filter((e) => checkedIds.has(e.id))
        : filteredEvents;
    if (format === 'csv') {
      downloadTextFile(`blackbox-events-${dataset.id}.csv`, eventsToCsv(targetEvents), 'text/csv');
    } else {
      downloadTextFile(
        `blackbox-events-${dataset.id}.json`,
        JSON.stringify(targetEvents, null, 2),
        'application/json'
      );
    }
  };

  const handleBulkCompare = () => {
    const ids = Array.from(checkedIds);
    if (ids.length >= 2) {
      setCompareEvent(ids[0]);
      selectEvent(ids[1], true);
    }
  };

  return (
    <div className="flex flex-col h-full min-h-0">
      {/* Filter Toolbar */}
      <div className="p-4 border-b border-[#232934] bg-[#111419] space-y-3 shrink-0">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-3.5 h-3.5 text-[#647084] absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={filters.search}
              onChange={(e) => {
                updateFilters({ search: e.target.value });
                setPage(1);
              }}
              placeholder="Search message, service, request ID, or metadata..."
              className="w-full h-8 pl-8 pr-3 bg-[#0B0D10] border border-[#232934] rounded-[3px] text-xs font-mono text-[#ECEFF4] placeholder-[#647084] focus:outline-none focus:border-sky-400"
            />
          </div>

          <input
            type="text"
            value={filters.traceId}
            onChange={(e) => {
              updateFilters({ traceId: e.target.value });
              setPage(1);
            }}
            placeholder="Filter trace_id..."
            className="w-44 h-8 px-2.5 bg-[#0B0D10] border border-[#232934] rounded-[3px] text-xs font-mono text-[#ECEFF4] placeholder-[#647084] focus:outline-none focus:border-sky-400"
          />

          <input
            type="text"
            value={filters.startTime}
            onChange={(e) => {
              updateFilters({ startTime: e.target.value });
              setPage(1);
            }}
            placeholder="Start ISO (e.g. 2026-12-14T09:50Z)"
            className="w-52 h-8 px-2.5 bg-[#0B0D10] border border-[#232934] rounded-[3px] text-xs font-mono text-[#ECEFF4] placeholder-[#647084] focus:outline-none focus:border-sky-400"
          />

          <input
            type="text"
            value={filters.endTime}
            onChange={(e) => {
              updateFilters({ endTime: e.target.value });
              setPage(1);
            }}
            placeholder="End ISO (e.g. 2026-12-14T10:05Z)"
            className="w-52 h-8 px-2.5 bg-[#0B0D10] border border-[#232934] rounded-[3px] text-xs font-mono text-[#ECEFF4] placeholder-[#647084] focus:outline-none focus:border-sky-400"
          />

          <button
            type="button"
            onClick={() => {
              resetFilters();
              setPage(1);
            }}
            className="h-8 px-2.5 bg-[#161A21] hover:bg-[#1C212A] border border-[#232934] rounded-[3px] text-xs text-[#9BA4B5] hover:text-[#ECEFF4] flex items-center gap-1 whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset
          </button>
        </div>

        {/* Severity & Service Filter Controls */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center bg-[#0B0D10] border border-[#232934] rounded-[3px] p-0.5">
              {ALL_SEVERITY_LEVELS.map((lvl) => {
                const active = filters.levels.includes(lvl);
                return (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => toggleLevel(lvl)}
                    className={`px-2 py-1 text-[11px] font-mono rounded-[2px] transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-[#1F2735] text-[#ECEFF4] font-semibold'
                        : 'text-[#7D889B] hover:text-[#ECEFF4]'
                    }`}
                  >
                    {lvl}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-1">
              {allServices.map((svc) => {
                const active = filters.services.includes(svc);
                return (
                  <button
                    key={svc}
                    type="button"
                    onClick={() => toggleService(svc)}
                    className={`px-2 py-1 text-[11px] font-mono border rounded-[3px] transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-sky-500/15 border-sky-500/50 text-sky-300'
                        : 'bg-[#0E1116] border-[#232934] text-[#9BA4B5] hover:text-[#ECEFF4]'
                    }`}
                  >
                    {svc}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs">
            <span className="font-mono text-[#7D889B] tabular-nums">
              {filteredEvents.length} / {dataset.events.length} events
            </span>
            <button
              type="button"
              onClick={() => handleExport('csv')}
              className="px-2.5 py-1 bg-[#161A21] hover:bg-[#1C212A] border border-[#232934] rounded-[3px] text-[11px] text-[#ECEFF4] flex items-center gap-1 whitespace-nowrap"
            >
              <Download className="w-3 h-3" />
              CSV
            </button>
            <button
              type="button"
              onClick={() => handleExport('json')}
              className="px-2.5 py-1 bg-[#161A21] hover:bg-[#1C212A] border border-[#232934] rounded-[3px] text-[11px] text-[#ECEFF4] flex items-center gap-1 whitespace-nowrap"
            >
              <Download className="w-3 h-3" />
              JSON
            </button>
          </div>
        </div>

        {/* Multi-select Bulk Action Bar */}
        {checkedIds.size > 0 && (
          <div className="px-3 py-2 bg-[#161C26] border border-sky-500/30 rounded-[3px] flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-mono text-sky-300 tabular-nums">
              {checkedIds.size} event(s) selected
            </span>
            <div className="flex items-center gap-2">
              {activeInv && (
                <button
                  type="button"
                  onClick={() => {
                    addEventsToInvestigation(activeInv.id, Array.from(checkedIds));
                    setCheckedIds(new Set());
                  }}
                  className="px-2.5 py-1 bg-sky-500 hover:bg-sky-400 text-[#071018] font-semibold rounded-[3px] text-[11px] flex items-center gap-1"
                >
                  <FolderPlus className="w-3 h-3" />
                  Add to Active Investigation
                </button>
              )}
              {checkedIds.size === 2 && (
                <button
                  type="button"
                  onClick={handleBulkCompare}
                  className="px-2.5 py-1 bg-[#111419] border border-[#2F3746] text-[#ECEFF4] hover:bg-[#1C212A] rounded-[3px] text-[11px] flex items-center gap-1"
                >
                  <GitCompare className="w-3 h-3 text-sky-400" />
                  Compare 2 Events
                </button>
              )}
              <button
                type="button"
                onClick={() => setCheckedIds(new Set())}
                className="text-[11px] text-[#9BA4B5] hover:text-[#ECEFF4]"
              >
                Clear
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Dense Log Table */}
      <div className="flex-1 overflow-auto bg-[#0B0D10]">
        {pageEvents.length === 0 ? (
          <div className="p-10 text-center text-xs text-[#7D889B] space-y-2">
            <div>No events match the current filter criteria.</div>
            <button
              type="button"
              onClick={resetFilters}
              className="text-sky-400 hover:underline"
            >
              Reset all filters
            </button>
          </div>
        ) : (
          <table className="w-full text-left border-collapse text-xs">
            <thead className="sticky top-0 bg-[#0E1116] border-b border-[#232934] z-10 text-[11px] text-[#7D889B]">
              <tr>
                <th className="py-2 px-2.5 w-8">
                  <input
                    type="checkbox"
                    checked={pageEvents.length > 0 && pageEvents.every((ev) => checkedIds.has(ev.id))}
                    onChange={toggleSelectAllOnPage}
                    aria-label="Select all events on page"
                    className="accent-sky-400"
                  />
                </th>
                <th className="py-2 px-1 w-6" />
                <th className="py-2 px-2.5 font-medium whitespace-nowrap">
                  <button type="button" onClick={() => handleSort('timestamp')} className="inline-flex items-center gap-1 hover:text-[#ECEFF4]">
                    Timestamp
                    {filters.sortBy === 'timestamp' &&
                      (filters.sortDir === 'asc' ? <ArrowUp className="w-3 h-3" /> : <ArrowDown className="w-3 h-3" />)}
                  </button>
                </th>
                <th className="py-2 px-2.5 font-medium whitespace-nowrap">
                  <button type="button" onClick={() => handleSort('level')} className="inline-flex items-center gap-1 hover:text-[#ECEFF4]">
                    Level
                    {filters.sortBy === 'level' &&
                      (filters.sortDir === 'asc' ? <ArrowUp className="w-3 h-3" /> : <ArrowDown className="w-3 h-3" />)}
                  </button>
                </th>
                <th className="py-2 px-2.5 font-medium whitespace-nowrap">
                  <button type="button" onClick={() => handleSort('service')} className="inline-flex items-center gap-1 hover:text-[#ECEFF4]">
                    Service
                    {filters.sortBy === 'service' &&
                      (filters.sortDir === 'asc' ? <ArrowUp className="w-3 h-3" /> : <ArrowDown className="w-3 h-3" />)}
                  </button>
                </th>
                <th className="py-2 px-2.5 font-medium">Message</th>
                <th className="py-2 px-2.5 font-medium whitespace-nowrap">Trace ID</th>
                <th className="py-2 px-2.5 font-medium text-right whitespace-nowrap">
                  <button type="button" onClick={() => handleSort('duration_ms')} className="inline-flex items-center gap-1 hover:text-[#ECEFF4]">
                    Duration
                    {filters.sortBy === 'duration_ms' &&
                      (filters.sortDir === 'asc' ? <ArrowUp className="w-3 h-3" /> : <ArrowDown className="w-3 h-3" />)}
                  </button>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#161A21] font-mono">
              {pageEvents.map((ev) => {
                const isSelected = ev.id === selectedEventId;
                const isExpanded = expandedIds.has(ev.id);
                const rowPad = settings.compactRows ? 'py-1' : 'py-2';
                return (
                  <React.Fragment key={ev.id}>
                    <tr
                      onClick={() => selectEvent(ev.id, true)}
                      className={`cursor-pointer transition-colors ${
                        isSelected
                          ? 'bg-[#192331]'
                          : ev.level === 'CRITICAL'
                            ? 'bg-rose-500/[0.04] hover:bg-rose-500/[0.08]'
                            : 'hover:bg-[#13171E]'
                      }`}
                    >
                      <td className={`${rowPad} px-2.5`} onClick={(e) => toggleCheck(ev.id, e)}>
                        <input
                          type="checkbox"
                          checked={checkedIds.has(ev.id)}
                          onChange={() => {}}
                          className="accent-sky-400"
                          aria-label={`Select ${ev.id}`}
                        />
                      </td>
                      <td className={`${rowPad} px-1`}>
                        <button
                          type="button"
                          onClick={(e) => toggleExpand(ev.id, e)}
                          className="p-0.5 text-[#647084] hover:text-[#ECEFF4]"
                          aria-label="Toggle inline JSON"
                        >
                          {isExpanded ? (
                            <ChevronDown className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronRight className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </td>
                      <td className={`${rowPad} px-2.5 text-[#7D889B] whitespace-nowrap tabular-nums`}>
                        {formatTimestamp(ev.timestamp, settings.timezone)}
                      </td>
                      <td className={`${rowPad} px-2.5 whitespace-nowrap ${severityTextClass(ev.level)}`}>
                        {ev.level}
                      </td>
                      <td className={`${rowPad} px-2.5 text-[#D8DEE9] whitespace-nowrap`}>
                        {highlightMatch(ev.service, filters.search)}
                      </td>
                      <td className={`${rowPad} px-2.5 text-[#ECEFF4] max-w-[440px] truncate`}>
                        {highlightMatch(ev.message, filters.search)}
                      </td>
                      <td className={`${rowPad} px-2.5 whitespace-nowrap`}>
                        {ev.trace_id ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              selectTrace(ev.trace_id, true);
                            }}
                            className="inline-flex items-center gap-1 text-sky-400 hover:underline"
                          >
                            <GitBranch className="w-3 h-3" />
                            {ev.trace_id}
                          </button>
                        ) : (
                          <span className="text-[#4B5565]">—</span>
                        )}
                      </td>
                      <td
                        className={`${rowPad} px-2.5 text-right whitespace-nowrap tabular-nums ${
                          (ev.duration_ms ?? 0) >= 1000
                            ? 'text-rose-400 font-semibold'
                            : (ev.duration_ms ?? 0) >= 250
                              ? 'text-amber-400'
                              : 'text-[#9BA4B5]'
                        }`}
                      >
                        {formatDuration(ev.duration_ms)}
                      </td>
                    </tr>
                    {isExpanded && (
                      <tr className="bg-[#0E1116]">
                        <td colSpan={8} className="p-3 border-t border-[#1C212A]">
                          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 text-[11px]">
                            <div>
                              <div className="text-[#7D889B] font-sans mb-1">Full Message &amp; Metadata</div>
                              <div className="text-[#ECEFF4] mb-2 break-words">{ev.message}</div>
                              <pre className="p-2.5 bg-[#0B0D10] border border-[#232934] rounded-[3px] text-[#9BA4B5] overflow-x-auto">
                                {JSON.stringify(ev.metadata, null, 2)}
                              </pre>
                            </div>
                            <div>
                              <div className="text-[#7D889B] font-sans mb-1">Raw Original Record</div>
                              <pre className="p-2.5 bg-[#0B0D10] border border-[#232934] rounded-[3px] text-[#9BA4B5] overflow-x-auto">
                                {JSON.stringify(ev.raw, null, 2)}
                              </pre>
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {/* Pagination Footer */}
      <div className="px-4 py-2 border-t border-[#232934] bg-[#0E1116] flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
        <div className="flex items-center gap-2 text-[#7D889B] font-mono tabular-nums">
          <span>
            Showing {filteredEvents.length === 0 ? 0 : (safePage - 1) * pageSize + 1}–
            {Math.min(safePage * pageSize, filteredEvents.length)} of {filteredEvents.length}
          </span>
          <select
            value={pageSize}
            onChange={(e) => {
              setPageSize(Number(e.target.value));
              setPage(1);
            }}
            className="bg-[#111419] border border-[#232934] rounded-[3px] px-1.5 py-0.5 text-[#ECEFF4]"
          >
            {[25, 50, 100, 250].map((n) => (
              <option key={n} value={n}>
                {n}/page
              </option>
            ))}
          </select>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={safePage <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="px-2.5 py-1 bg-[#161A21] border border-[#232934] rounded-[3px] text-[#ECEFF4] disabled:opacity-35"
          >
            Previous
          </button>
          <span className="px-2 font-mono text-[#9BA4B5] tabular-nums">
            Page {safePage} / {totalPages}
          </span>
          <button
            type="button"
            disabled={safePage >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            className="px-2.5 py-1 bg-[#161A21] border border-[#232934] rounded-[3px] text-[#ECEFF4] disabled:opacity-35"
          >
            Next
          </button>
        </div>
      </div>
    </div>
  );
};
