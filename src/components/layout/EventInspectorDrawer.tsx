import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  FolderPlus,
  GitBranch,
  GitCompare,
  Network,
  ShieldAlert,
  X,
} from 'lucide-react';
import { useActiveDataset, useBlackboxStore } from '../../store/useBlackboxStore';
import { formatDuration, formatTimestamp, severityTextClass } from '../../utils/format';

export const EventInspectorDrawer: React.FC = () => {
  const inspectorOpen = useBlackboxStore((s) => s.inspectorOpen);
  const setInspectorOpen = useBlackboxStore((s) => s.setInspectorOpen);
  const inspectorWidth = useBlackboxStore((s) => s.inspectorWidth);
  const setInspectorWidth = useBlackboxStore((s) => s.setInspectorWidth);
  const selectedEventId = useBlackboxStore((s) => s.selectedEventId);
  const compareEventId = useBlackboxStore((s) => s.compareEventId);
  const setCompareEvent = useBlackboxStore((s) => s.setCompareEvent);
  const selectTrace = useBlackboxStore((s) => s.selectTrace);
  const selectService = useBlackboxStore((s) => s.selectService);
  const investigations = useBlackboxStore((s) => s.investigations);
  const activeInvestigationId = useBlackboxStore((s) => s.activeInvestigationId);
  const toggleEventInInvestigation = useBlackboxStore((s) => s.toggleEventInInvestigation);
  const settings = useBlackboxStore((s) => s.settings);
  const dataset = useActiveDataset();

  const [tab, setTab] = useState<'parsed' | 'raw' | 'compare'>('parsed');
  const [copied, setCopied] = useState(false);
  const resizing = useRef(false);

  const event = dataset.events.find((e) => e.id === selectedEventId) || null;
  const compareEvent = dataset.events.find((e) => e.id === compareEventId) || null;
  const activeInv =
    investigations.find((i) => i.id === activeInvestigationId) || investigations[0] || null;

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      if (!resizing.current) return;
      const nextWidth = window.innerWidth - e.clientX;
      setInspectorWidth(nextWidth);
    };
    const onUp = () => {
      resizing.current = false;
      document.body.style.cursor = '';
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [setInspectorWidth]);

  if (!inspectorOpen || !event) return null;

  const isLinked = activeInv ? activeInv.selectedEventIds.includes(event.id) : false;

  const handleCopy = async () => {
    const payload = JSON.stringify(
      tab === 'raw' ? event.raw : { ...event, raw: undefined },
      null,
      2
    );
    try {
      await navigator.clipboard.writeText(payload);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  };

  return (
    <aside
      style={{ width: `${inspectorWidth}px` }}
      className="fixed lg:static right-0 top-12 bottom-0 max-w-[92vw] bg-[#0E1116] border-l border-[#232934] flex flex-col shrink-0 z-40 no-print"
    >
      {/* Drag Resize Handle */}
      <div
        onMouseDown={() => {
          resizing.current = true;
          document.body.style.cursor = 'col-resize';
        }}
        title="Drag to resize inspector"
        className="hidden lg:block absolute left-0 top-0 bottom-0 w-1 cursor-col-resize hover:bg-sky-500/60 transition-colors"
      />

      {/* Header */}
      <div className="px-4 py-3 border-b border-[#232934] flex items-center justify-between gap-2 bg-[#111419]">
        <div className="min-w-0">
          <div className="flex items-center gap-2 font-mono text-xs">
            <span className="text-[#ECEFF4] font-semibold">{event.id}</span>
            <span className="text-[#647084]">·</span>
            <span className={severityTextClass(event.level)}>{event.level}</span>
            <span className="text-[#647084]">·</span>
            <span className="text-[#9BA4B5] truncate">{event.service}</span>
          </div>
          <div className="text-[11px] font-mono text-[#7D889B] tabular-nums mt-0.5">
            {formatTimestamp(event.timestamp, settings.timezone, true)}
          </div>
        </div>
        <button
          type="button"
          onClick={() => setInspectorOpen(false)}
          className="p-1.5 text-[#7D889B] hover:text-[#ECEFF4] rounded-[3px] hover:bg-[#1C212A]"
          aria-label="Close event inspector"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Quick Cross-View Actions */}
      <div className="px-4 py-2 border-b border-[#232934] flex flex-wrap items-center gap-1.5 bg-[#0E1116]">
        {event.trace_id && (
          <button
            type="button"
            onClick={() => selectTrace(event.trace_id, true)}
            className="px-2 py-1 text-[11px] font-medium bg-[#161A21] hover:bg-[#1C212A] border border-[#232934] text-sky-400 rounded-[3px] flex items-center gap-1 whitespace-nowrap"
          >
            <GitBranch className="w-3 h-3" />
            Trace Waterfall
          </button>
        )}
        <button
          type="button"
          onClick={() => selectService(event.service, true)}
          className="px-2 py-1 text-[11px] font-medium bg-[#161A21] hover:bg-[#1C212A] border border-[#232934] text-[#ECEFF4] rounded-[3px] flex items-center gap-1 whitespace-nowrap"
        >
          <Network className="w-3 h-3 text-[#9BA4B5]" />
          Service Graph
        </button>
        {activeInv && (
          <button
            type="button"
            onClick={() => toggleEventInInvestigation(activeInv.id, event.id)}
            className={`px-2 py-1 text-[11px] font-medium border rounded-[3px] flex items-center gap-1 whitespace-nowrap ${
              isLinked
                ? 'bg-sky-500/15 border-sky-500/40 text-sky-300'
                : 'bg-[#161A21] hover:bg-[#1C212A] border-[#232934] text-[#ECEFF4]'
            }`}
          >
            <FolderPlus className="w-3 h-3" />
            {isLinked ? 'Linked to Incident' : 'Link to Investigation'}
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            setCompareEvent(event.id);
            setTab('compare');
          }}
          className="px-2 py-1 text-[11px] font-medium bg-[#161A21] hover:bg-[#1C212A] border border-[#232934] text-[#9BA4B5] hover:text-[#ECEFF4] rounded-[3px] flex items-center gap-1 whitespace-nowrap"
        >
          <GitCompare className="w-3 h-3" />
          Pin Compare
        </button>
        <button
          type="button"
          onClick={handleCopy}
          className="ml-auto px-2 py-1 text-[11px] font-medium bg-[#161A21] hover:bg-[#1C212A] border border-[#232934] text-[#9BA4B5] hover:text-[#ECEFF4] rounded-[3px] flex items-center gap-1 whitespace-nowrap"
        >
          {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>

      {/* Tabs */}
      <div className="px-4 border-b border-[#232934] flex items-center gap-4 text-xs">
        {(['parsed', 'raw', 'compare'] as const).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTab(t)}
            className={`py-2 border-b-2 transition-colors whitespace-nowrap ${
              tab === t
                ? 'border-sky-400 text-[#ECEFF4] font-medium'
                : 'border-transparent text-[#7D889B] hover:text-[#ECEFF4]'
            }`}
          >
            {t === 'parsed' ? 'Normalized Fields' : t === 'raw' ? 'Raw Payload' : 'Compare'}
          </button>
        ))}
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
        {event.redactedFields && event.redactedFields.length > 0 && (
          <div className="p-2.5 bg-[#161A21] border border-amber-500/30 rounded-[3px] flex items-start gap-2 text-[11px] text-amber-300">
            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              Sensitive credential patterns were redacted from: <span className="font-mono">{event.redactedFields.join(', ')}</span>.
            </div>
          </div>
        )}

        {tab === 'parsed' && (
          <>
            <div>
              <div className="text-[11px] text-[#7D889B] mb-1">Message</div>
              <div className="p-2.5 bg-[#111419] border border-[#232934] rounded-[3px] font-mono text-[12px] text-[#ECEFF4] leading-relaxed break-words">
                {event.message}
              </div>
            </div>

            <div className="divide-y divide-[#1C212A] border border-[#232934] rounded-[3px] bg-[#111419]">
              {[
                ['Event ID', event.id],
                ['Timestamp (UTC)', event.timestamp],
                ['Service', event.service],
                ['Severity', event.level],
                ['Trace ID', event.trace_id || 'Missing (untraceable)'],
                ['Request ID', event.request_id || '—'],
                ['Duration', formatDuration(event.duration_ms)],
                ['Source Row', `#${event.sourceIndex}`],
              ].map(([k, v]) => (
                <div key={k} className="px-3 py-2 flex items-center justify-between gap-3">
                  <span className="text-[#7D889B] shrink-0">{k}</span>
                  <span className="font-mono text-[#ECEFF4] tabular-nums text-right truncate">
                    {v}
                  </span>
                </div>
              ))}
            </div>

            <div>
              <div className="text-[11px] text-[#7D889B] mb-1">Structured Metadata</div>
              {Object.keys(event.metadata).length === 0 ? (
                <div className="p-2.5 bg-[#111419] border border-[#232934] rounded-[3px] text-[#647084]">
                  No additional metadata fields on this event.
                </div>
              ) : (
                <div className="divide-y divide-[#1C212A] border border-[#232934] rounded-[3px] bg-[#111419]">
                  {Object.entries(event.metadata).map(([k, v]) => (
                    <div key={k} className="px-3 py-2 flex items-start justify-between gap-3">
                      <span className="font-mono text-[#9BA4B5] shrink-0">{k}</span>
                      <span className="font-mono text-[#ECEFF4] text-right break-all">
                        {typeof v === 'object' ? JSON.stringify(v) : String(v)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        )}

        {tab === 'raw' && (
          <div>
            <div className="text-[11px] text-[#7D889B] mb-1.5">
              Preserved original event record (row #{event.sourceIndex})
            </div>
            <pre className="p-3 bg-[#0B0D10] border border-[#232934] rounded-[3px] font-mono text-[11px] text-[#D8DEE9] overflow-x-auto leading-relaxed">
              {JSON.stringify(event.raw, null, 2)}
            </pre>
          </div>
        )}

        {tab === 'compare' && (
          <div className="space-y-3">
            {!compareEvent ? (
              <div className="p-3 bg-[#111419] border border-[#232934] rounded-[3px] text-[#9BA4B5]">
                Click &ldquo;Pin Compare&rdquo; on an event, then select another event to inspect exact timestamp delta, latency diff, and metadata changes side-by-side.
              </div>
            ) : (
              <>
                <div className="flex items-center justify-between text-[11px] text-[#7D889B]">
                  <span>Pinned baseline: <span className="font-mono text-sky-400">{compareEvent.id}</span></span>
                  <button
                    type="button"
                    onClick={() => setCompareEvent(null)}
                    className="text-rose-400 hover:text-rose-300"
                  >
                    Clear pin
                  </button>
                </div>

                <div className="border border-[#232934] rounded-[3px] bg-[#111419] divide-y divide-[#1C212A] font-mono text-[11px]">
                  <div className="px-3 py-2 flex justify-between">
                    <span className="text-[#7D889B]">Time Delta</span>
                    <span className="text-[#ECEFF4] tabular-nums">
                      {event.timestampMs - compareEvent.timestampMs >= 0 ? '+' : ''}
                      {event.timestampMs - compareEvent.timestampMs} ms
                    </span>
                  </div>
                  <div className="px-3 py-2 flex justify-between">
                    <span className="text-[#7D889B]">Duration Diff</span>
                    <span className="text-[#ECEFF4] tabular-nums">
                      {event.duration_ms !== null && compareEvent.duration_ms !== null
                        ? `${event.duration_ms - compareEvent.duration_ms >= 0 ? '+' : ''}${event.duration_ms - compareEvent.duration_ms} ms`
                        : 'n/a'}
                    </span>
                  </div>
                  <div className="px-3 py-2 flex justify-between">
                    <span className="text-[#7D889B]">Service</span>
                    <span className={event.service === compareEvent.service ? 'text-[#9BA4B5]' : 'text-amber-400'}>
                      {compareEvent.service} → {event.service}
                    </span>
                  </div>
                  <div className="px-3 py-2 flex justify-between">
                    <span className="text-[#7D889B]">Severity</span>
                    <span className={event.level === compareEvent.level ? 'text-[#9BA4B5]' : 'text-rose-400'}>
                      {compareEvent.level} → {event.level}
                    </span>
                  </div>
                  <div className="px-3 py-2 flex justify-between">
                    <span className="text-[#7D889B]">Same Trace?</span>
                    <span className="text-[#ECEFF4]">
                      {event.trace_id && event.trace_id === compareEvent.trace_id ? `Yes (${event.trace_id})` : 'No'}
                    </span>
                  </div>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </aside>
  );
};
