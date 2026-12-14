import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FileText, GitBranch, ListFilter, Network, Search, StickyNote, X } from 'lucide-react';
import { useActiveDataset, useBlackboxStore } from '../../store/useBlackboxStore';
import { formatTimestamp, severityTextClass } from '../../utils/format';

export const GlobalSearchModal: React.FC = () => {
  const open = useBlackboxStore((s) => s.globalSearchOpen);
  const setOpen = useBlackboxStore((s) => s.setGlobalSearchOpen);
  const setActiveView = useBlackboxStore((s) => s.setActiveView);
  const selectEvent = useBlackboxStore((s) => s.selectEvent);
  const selectTrace = useBlackboxStore((s) => s.selectTrace);
  const selectService = useBlackboxStore((s) => s.selectService);
  const setActiveInvestigation = useBlackboxStore((s) => s.setActiveInvestigation);
  const investigations = useBlackboxStore((s) => s.investigations);
  const settings = useBlackboxStore((s) => s.settings);
  const dataset = useActiveDataset();

  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && open) setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, setOpen]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) {
      return {
        events: dataset.events.filter((e) => e.level === 'CRITICAL' || e.level === 'ERROR').slice(0, 5),
        traces: Array.from(new Set(dataset.events.map((e) => e.trace_id).filter(Boolean) as string[])).slice(0, 4),
        requests: [] as { requestId: string; eventId: string; service: string }[],
        services: Array.from(new Set(dataset.events.map((e) => e.service))).slice(0, 5),
        incidents: investigations.slice(0, 3),
        notes: [] as { investigationId: string; title: string; content: string }[],
      };
    }

    const events = dataset.events
      .filter(
        (e) =>
          e.message.toLowerCase().includes(q) ||
          e.id.toLowerCase().includes(q) ||
          e.service.toLowerCase().includes(q)
      )
      .slice(0, 8);

    const traces = Array.from(
      new Set(
        dataset.events
          .map((e) => e.trace_id)
          .filter((t): t is string => Boolean(t && t.toLowerCase().includes(q)))
      )
    ).slice(0, 6);

    const requests = dataset.events
      .filter((e) => e.request_id && e.request_id.toLowerCase().includes(q))
      .slice(0, 6)
      .map((e) => ({ requestId: e.request_id!, eventId: e.id, service: e.service }));

    const services = Array.from(new Set(dataset.events.map((e) => e.service)))
      .filter((s) => s.toLowerCase().includes(q))
      .slice(0, 6);

    const incidents = investigations
      .filter(
        (i) =>
          i.title.toLowerCase().includes(q) ||
          i.description.toLowerCase().includes(q) ||
          i.status.toLowerCase().includes(q)
      )
      .slice(0, 5);

    const notes: { investigationId: string; title: string; content: string }[] = [];
    for (const inv of investigations) {
      for (const n of inv.notes) {
        if (n.content.toLowerCase().includes(q)) {
          notes.push({ investigationId: inv.id, title: inv.title, content: n.content });
        }
      }
    }

    return { events, traces, requests, services, incidents, notes: notes.slice(0, 5) };
  }, [dataset.events, investigations, query]);

  if (!open) return null;

  const totalMatches =
    results.events.length +
    results.traces.length +
    results.requests.length +
    results.services.length +
    results.incidents.length +
    results.notes.length;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center pt-[10vh] px-4 bg-black/75 no-print">
      <div
        className="fixed inset-0"
        onClick={() => setOpen(false)}
        aria-hidden="true"
      />
      <div className="relative w-full max-w-2xl bg-[#111419] border border-[#2F3746] rounded-[4px] overflow-hidden shadow-2xl">
        <div className="flex items-center gap-2.5 px-3.5 h-11 border-b border-[#232934] bg-[#0E1116]">
          <Search className="w-4 h-4 text-sky-400 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search event messages, trace IDs, request IDs, services, incidents, or notes..."
            className="flex-1 bg-transparent text-sm text-[#ECEFF4] placeholder-[#647084] focus:outline-none"
          />
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="p-1 text-[#7D889B] hover:text-[#ECEFF4]"
            aria-label="Close global search"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-[65vh] overflow-y-auto divide-y divide-[#1C212A]">
          {totalMatches === 0 ? (
            <div className="py-12 text-center text-xs text-[#7D889B]">
              No matches found for &ldquo;{query}&rdquo; in active dataset &ldquo;{dataset.name}&rdquo;.
            </div>
          ) : (
            <>
              {results.services.length > 0 && (
                <div className="p-3">
                  <div className="text-[11px] font-medium text-[#7D889B] mb-1.5 flex items-center gap-1.5">
                    <Network className="w-3.5 h-3.5" />
                    Services ({results.services.length})
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1">
                    {results.services.map((svc) => (
                      <button
                        key={svc}
                        type="button"
                        onClick={() => {
                          selectService(svc, true);
                          setOpen(false);
                        }}
                        className="px-2.5 py-1.5 text-left text-xs font-mono text-[#ECEFF4] bg-[#0E1116] hover:bg-[#19202B] border border-[#232934] rounded-[3px] flex items-center justify-between"
                      >
                        <span className="truncate">{svc}</span>
                        <span className="text-[11px] text-[#647084]">Inspect Graph →</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {results.traces.length > 0 && (
                <div className="p-3">
                  <div className="text-[11px] font-medium text-[#7D889B] mb-1.5 flex items-center gap-1.5">
                    <GitBranch className="w-3.5 h-3.5" />
                    Trace IDs ({results.traces.length})
                  </div>
                  <div className="space-y-1">
                    {results.traces.map((tid) => (
                      <button
                        key={tid}
                        type="button"
                        onClick={() => {
                          selectTrace(tid, true);
                          setOpen(false);
                        }}
                        className="w-full px-2.5 py-1.5 text-left text-xs font-mono text-sky-400 hover:bg-[#19202B] rounded-[3px] flex items-center justify-between"
                      >
                        <span>{tid}</span>
                        <span className="text-[11px] text-[#7D889B]">Open Trace Waterfall →</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {results.requests.length > 0 && (
                <div className="p-3">
                  <div className="text-[11px] font-medium text-[#7D889B] mb-1.5">
                    Request IDs ({results.requests.length})
                  </div>
                  <div className="space-y-1">
                    {results.requests.map((r) => (
                      <button
                        key={`${r.requestId}-${r.eventId}`}
                        type="button"
                        onClick={() => {
                          setActiveView('explorer');
                          selectEvent(r.eventId, true);
                          setOpen(false);
                        }}
                        className="w-full px-2.5 py-1.5 text-left text-xs font-mono hover:bg-[#19202B] rounded-[3px] flex items-center justify-between"
                      >
                        <span className="text-[#ECEFF4]">{r.requestId}</span>
                        <span className="text-[11px] text-[#7D889B]">{r.service}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {results.events.length > 0 && (
                <div className="p-3">
                  <div className="text-[11px] font-medium text-[#7D889B] mb-1.5 flex items-center gap-1.5">
                    <ListFilter className="w-3.5 h-3.5" />
                    {query.trim() ? `Matching Events (${results.events.length})` : 'Recent Critical / Error Events'}
                  </div>
                  <div className="space-y-1">
                    {results.events.map((ev) => (
                      <button
                        key={ev.id}
                        type="button"
                        onClick={() => {
                          setActiveView('explorer');
                          selectEvent(ev.id, true);
                          setOpen(false);
                        }}
                        className="w-full px-2.5 py-1.5 text-left hover:bg-[#19202B] rounded-[3px] transition-colors"
                      >
                        <div className="flex items-center gap-2 text-[11px] font-mono tabular-nums">
                          <span className="text-[#7D889B]">{formatTimestamp(ev.timestamp, settings.timezone)}</span>
                          <span className={severityTextClass(ev.level)}>{ev.level}</span>
                          <span className="text-[#9BA4B5]">{ev.service}</span>
                          {ev.trace_id && <span className="text-sky-400/80 ml-auto">{ev.trace_id}</span>}
                        </div>
                        <div className="text-xs text-[#ECEFF4] truncate mt-0.5 font-mono">{ev.message}</div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {results.incidents.length > 0 && (
                <div className="p-3">
                  <div className="text-[11px] font-medium text-[#7D889B] mb-1.5 flex items-center gap-1.5">
                    <FileText className="w-3.5 h-3.5" />
                    Investigations &amp; Incidents ({results.incidents.length})
                  </div>
                  <div className="space-y-1">
                    {results.incidents.map((inv) => (
                      <button
                        key={inv.id}
                        type="button"
                        onClick={() => {
                          setActiveInvestigation(inv.id);
                          setActiveView('investigation');
                          setOpen(false);
                        }}
                        className="w-full px-2.5 py-1.5 text-left hover:bg-[#19202B] rounded-[3px]"
                      >
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-medium text-[#ECEFF4] truncate">{inv.title}</span>
                          <span className="font-mono text-[11px] text-[#9BA4B5] shrink-0">
                            {inv.severity} · {inv.status}
                          </span>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {results.notes.length > 0 && (
                <div className="p-3">
                  <div className="text-[11px] font-medium text-[#7D889B] mb-1.5 flex items-center gap-1.5">
                    <StickyNote className="w-3.5 h-3.5" />
                    Investigation Notes ({results.notes.length})
                  </div>
                  <div className="space-y-1">
                    {results.notes.map((n, i) => (
                      <button
                        key={i}
                        type="button"
                        onClick={() => {
                          setActiveInvestigation(n.investigationId);
                          setActiveView('investigation');
                          setOpen(false);
                        }}
                        className="w-full px-2.5 py-1.5 text-left hover:bg-[#19202B] rounded-[3px]"
                      >
                        <div className="text-[11px] text-sky-400">{n.title}</div>
                        <div className="text-xs text-[#9BA4B5] truncate">{n.content}</div>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
