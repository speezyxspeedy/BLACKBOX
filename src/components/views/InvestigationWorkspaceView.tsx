import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Circle,
  FileText,
  GitBranch,
  GitCompare,
  Network,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { analyzeTraces } from '../../engine/traceEngine';
import { useActiveDataset, useBlackboxStore } from '../../store/useBlackboxStore';
import { Investigation, InvestigationStatus } from '../../types/blackbox';
import {
  formatDuration,
  formatTimestamp,
  severityTextClass,
  statusTextClass,
} from '../../utils/format';

const WORKFLOW_STEPS: { step: number; title: string; hint: string }[] = [
  { step: 1, title: 'Select incident or triggering error', hint: 'Anchor investigation on primary error event(s)' },
  { step: 2, title: 'Find related events', hint: 'Pull surrounding events from matching traces or window' },
  { step: 3, title: 'Inspect associated trace ID', hint: 'Trace end-to-end request lifecycle and spans' },
  { step: 4, title: 'Reconstruct event sequence', hint: 'Order chronological sequence and compare normal vs failing runs' },
  { step: 5, title: 'Identify related services', hint: 'Verify upstream callers and downstream bottlenecks' },
  { step: 6, title: 'Examine latency and failures', hint: 'Review duration spikes and repeated error signatures' },
  { step: 7, title: 'Record hypotheses, findings & notes', hint: 'Separate unverified hypotheses from verified evidence' },
  { step: 8, title: 'Generate incident report', hint: 'Export PDF, CSV, or print-friendly technical postmortem' },
];

const STATUSES: InvestigationStatus[] = ['Open', 'Investigating', 'Identified', 'Resolved'];

export const InvestigationWorkspaceView: React.FC = () => {
  const dataset = useActiveDataset();
  const investigations = useBlackboxStore((s) => s.investigations);
  const activeInvestigationId = useBlackboxStore((s) => s.activeInvestigationId);
  const setActiveInvestigation = useBlackboxStore((s) => s.setActiveInvestigation);
  const createInvestigation = useBlackboxStore((s) => s.createInvestigation);
  const deleteInvestigation = useBlackboxStore((s) => s.deleteInvestigation);
  const setInvestigationStatus = useBlackboxStore((s) => s.setInvestigationStatus);
  const toggleWorkflowStep = useBlackboxStore((s) => s.toggleWorkflowStep);
  const toggleEventInInvestigation = useBlackboxStore((s) => s.toggleEventInInvestigation);
  const addEventsToInvestigation = useBlackboxStore((s) => s.addEventsToInvestigation);
  const addInvestigationNote = useBlackboxStore((s) => s.addInvestigationNote);
  const addInvestigationHypothesis = useBlackboxStore((s) => s.addInvestigationHypothesis);
  const updateHypothesisStatus = useBlackboxStore((s) => s.updateHypothesisStatus);
  const addVerifiedFinding = useBlackboxStore((s) => s.addVerifiedFinding);
  const selectEvent = useBlackboxStore((s) => s.selectEvent);
  const selectTrace = useBlackboxStore((s) => s.selectTrace);
  const selectService = useBlackboxStore((s) => s.selectService);
  const setActiveView = useBlackboxStore((s) => s.setActiveView);
  const settings = useBlackboxStore((s) => s.settings);

  const [creating, setCreating] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newSev, setNewSev] = useState<Investigation['severity']>('SEV-2');

  const [workspaceTab, setWorkspaceTab] = useState<'sequence' | 'compare' | 'evidence'>('sequence');
  const [noteInput, setNoteInput] = useState('');
  const [hypStatement, setHypStatement] = useState('');
  const [hypEvidence, setHypEvidence] = useState('');
  const [findingInput, setFindingInput] = useState('');
  const [eventPickerSearch, setEventPickerSearch] = useState('');

  const [compareTraceA, setCompareTraceA] = useState('');
  const [compareTraceB, setCompareTraceB] = useState('');

  const activeInv =
    investigations.find((i) => i.id === activeInvestigationId) || investigations[0] || null;

  const traceAnalysis = useMemo(() => analyzeTraces(dataset.events), [dataset.events]);

  const linkedEvents = useMemo(() => {
    if (!activeInv) return [];
    const idSet = new Set(activeInv.selectedEventIds);
    return dataset.events
      .filter((e) => idSet.has(e.id))
      .sort((a, b) => a.timestampMs - b.timestampMs);
  }, [activeInv, dataset.events]);

  const candidateErrorEvents = useMemo(() => {
    const q = eventPickerSearch.trim().toLowerCase();
    return dataset.events
      .filter((e) => {
        if (q) {
          return (
            e.message.toLowerCase().includes(q) ||
            e.service.toLowerCase().includes(q) ||
            (e.trace_id || '').toLowerCase().includes(q)
          );
        }
        return e.level === 'CRITICAL' || e.level === 'ERROR' || e.level === 'WARN';
      })
      .slice(0, 30);
  }, [dataset.events, eventPickerSearch]);

  const latencyStats = useMemo(() => {
    const durs = linkedEvents.map((e) => e.duration_ms).filter((d): d is number => d !== null);
    if (durs.length === 0) return { avg: null, max: null, errors: 0 };
    return {
      avg: Math.round(durs.reduce((a, b) => a + b, 0) / durs.length),
      max: Math.max(...durs),
      errors: linkedEvents.filter((e) => e.level === 'ERROR' || e.level === 'CRITICAL').length,
    };
  }, [linkedEvents]);

  const defaultTraceA = compareTraceA || traceAnalysis.traces.find((t) => !t.hasErrors)?.traceId || '';
  const defaultTraceB = compareTraceB || traceAnalysis.traces.find((t) => t.hasErrors)?.traceId || '';
  const traceObjA = traceAnalysis.traces.find((t) => t.traceId === defaultTraceA) || null;
  const traceObjB = traceAnalysis.traces.find((t) => t.traceId === defaultTraceB) || null;

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    createInvestigation({
      title: newTitle,
      description: newDesc,
      severity: newSev,
    });
    setNewTitle('');
    setNewDesc('');
    setCreating(false);
  };

  const handlePullRelatedByTraces = () => {
    if (!activeInv) return;
    const currentTraces = new Set(
      linkedEvents.map((e) => e.trace_id).filter((t): t is string => Boolean(t))
    );
    if (currentTraces.size === 0) return;
    const relatedIds = dataset.events
      .filter((e) => e.trace_id && currentTraces.has(e.trace_id))
      .map((e) => e.id);
    addEventsToInvestigation(activeInv.id, relatedIds);
  };

  return (
    <div className="flex flex-col lg:flex-row h-full min-h-0">
      {/* Left Column: Saved Investigations */}
      <aside className="w-full lg:w-[290px] shrink-0 border-b lg:border-b-0 lg:border-r border-[#232934] bg-[#0E1116] flex flex-col max-h-[34vh] lg:max-h-none">
        <div className="p-3.5 border-b border-[#232934] flex items-center justify-between">
          <h1 className="text-sm font-semibold text-[#ECEFF4]">Investigations ({investigations.length})</h1>
          <button
            type="button"
            onClick={() => setCreating((c) => !c)}
            className="px-2 py-1 text-xs font-medium bg-sky-500 hover:bg-sky-400 text-[#071018] rounded-[3px] flex items-center gap-1 whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            New
          </button>
        </div>

        {creating && (
          <form onSubmit={handleCreate} className="p-3 border-b border-[#232934] bg-[#111419] space-y-2 text-xs">
            <input
              type="text"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="Investigation title..."
              required
              className="w-full h-8 px-2.5 bg-[#0B0D10] border border-[#232934] rounded-[3px] text-[#ECEFF4] focus:outline-none focus:border-sky-400"
            />
            <textarea
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
              placeholder="Initial symptom or incident scope..."
              rows={2}
              className="w-full p-2 bg-[#0B0D10] border border-[#232934] rounded-[3px] text-[#ECEFF4] focus:outline-none focus:border-sky-400 resize-none"
            />
            <div className="flex items-center justify-between gap-2">
              <select
                value={newSev}
                onChange={(e) => setNewSev(e.target.value as Investigation['severity'])}
                className="h-7 px-2 bg-[#0B0D10] border border-[#232934] rounded-[3px] font-mono text-[#ECEFF4]"
              >
                <option value="SEV-1">SEV-1</option>
                <option value="SEV-2">SEV-2</option>
                <option value="SEV-3">SEV-3</option>
                <option value="SEV-4">SEV-4</option>
              </select>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setCreating(false)}
                  className="px-2 py-1 text-[#9BA4B5] hover:text-[#ECEFF4]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-2.5 py-1 bg-sky-500 text-[#071018] font-semibold rounded-[3px]"
                >
                  Create
                </button>
              </div>
            </div>
          </form>
        )}

        <div className="flex-1 overflow-y-auto divide-y divide-[#1C212A]">
          {investigations.length === 0 ? (
            <div className="p-4 text-xs text-[#7D889B]">
              No investigations saved. Click &ldquo;New&rdquo; to start a guided incident investigation.
            </div>
          ) : (
            investigations.map((inv) => {
              const isSelected = activeInv?.id === inv.id;
              return (
                <div
                  key={inv.id}
                  onClick={() => setActiveInvestigation(inv.id)}
                  className={`p-3 cursor-pointer transition-colors ${
                    isSelected ? 'bg-[#192331]' : 'hover:bg-[#141820]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-xs font-medium text-[#ECEFF4] leading-snug">
                      {inv.title}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        deleteInvestigation(inv.id);
                      }}
                      className="p-0.5 text-[#647084] hover:text-rose-400 shrink-0"
                      aria-label="Delete investigation"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="mt-1.5 flex items-center gap-2 font-mono text-[11px] text-[#7D889B] tabular-nums">
                    <span>{inv.severity}</span>
                    <span>·</span>
                    <span className={statusTextClass(inv.status)}>{inv.status}</span>
                    <span>·</span>
                    <span>{inv.selectedEventIds.length} evt</span>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </aside>

      {/* Main Investigation Canvas */}
      <div className="flex-1 overflow-y-auto bg-[#0B0D10] p-5 space-y-5">
        {!activeInv ? (
          <div className="border border-[#232934] bg-[#111419] rounded-[4px] p-8 text-center space-y-3">
            <h2 className="text-sm font-semibold text-[#ECEFF4]">No active investigation selected</h2>
            <p className="text-xs text-[#9BA4B5]">
              Create an investigation to link logs, reconstruct traces, compare event sequences, record verified findings, and export an incident report.
            </p>
            <button
              type="button"
              onClick={() => setCreating(true)}
              className="px-3.5 py-1.5 bg-sky-500 text-[#071018] font-semibold text-xs rounded-[3px]"
            >
              Create Investigation
            </button>
          </div>
        ) : (
          <>
            {/* Investigation Header */}
            <div className="border border-[#232934] bg-[#111419] rounded-[4px] p-4 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 text-xs font-mono text-[#7D889B]">
                    <span>{activeInv.severity}</span>
                    <span>·</span>
                    <span>{activeInv.isDemo ? 'Demo Investigation' : 'Saved Investigation'}</span>
                    <span>·</span>
                    <span className="truncate">
                      {formatTimestamp(activeInv.startTime, settings.timezone)} → {formatTimestamp(activeInv.endTime, settings.timezone)}
                    </span>
                  </div>
                  <h2 className="text-lg font-semibold text-[#ECEFF4] mt-1">{activeInv.title}</h2>
                  {activeInv.description && (
                    <p className="text-xs text-[#9BA4B5] mt-1 leading-relaxed">{activeInv.description}</p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <select
                    value={activeInv.status}
                    onChange={(e) =>
                      setInvestigationStatus(activeInv.id, e.target.value as InvestigationStatus)
                    }
                    className="h-8 px-2.5 bg-[#0B0D10] border border-[#232934] rounded-[3px] text-xs font-mono text-[#ECEFF4]"
                  >
                    {STATUSES.map((st) => (
                      <option key={st} value={st}>
                        Status: {st}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => setActiveView('incidents')}
                    className="h-8 px-3 bg-sky-500 hover:bg-sky-400 text-[#071018] font-semibold text-xs rounded-[3px] flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    Generate Report
                  </button>
                </div>
              </div>

              {/* Metrics & Linked Services Strip */}
              <div className="pt-3 border-t border-[#1C212A] flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex flex-wrap items-center gap-4 font-mono tabular-nums text-[#9BA4B5]">
                  <span>Linked Events: <strong className="text-[#ECEFF4]">{linkedEvents.length}</strong></span>
                  <span>Errors: <strong className="text-rose-400">{latencyStats.errors}</strong></span>
                  <span>Avg Latency: <strong className="text-[#ECEFF4]">{formatDuration(latencyStats.avg)}</strong></span>
                  <span>Peak Latency: <strong className="text-amber-400">{formatDuration(latencyStats.max)}</strong></span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {activeInv.relatedServices.map((svc) => (
                    <button
                      key={svc}
                      type="button"
                      onClick={() => selectService(svc, true)}
                      className="px-2 py-0.5 bg-[#0E1116] hover:bg-[#19202B] border border-[#232934] rounded-[3px] font-mono text-[11px] text-sky-400 flex items-center gap-1"
                    >
                      <Network className="w-3 h-3" />
                      {svc}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* 8-Step Guided Investigation Workflow */}
            <section className="border border-[#232934] bg-[#111419] rounded-[4px] p-4">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-xs font-semibold text-[#ECEFF4]">
                  Guided Investigation Workflow ({activeInv.workflowStepCompleted.length} / 8 steps completed)
                </h3>
                <div className="flex items-center gap-2 text-xs">
                  <button
                    type="button"
                    onClick={handlePullRelatedByTraces}
                    className="px-2.5 py-1 bg-[#161A21] hover:bg-[#1C212A] border border-[#232934] rounded-[3px] text-[11px] text-sky-400 flex items-center gap-1"
                  >
                    <Sparkles className="w-3 h-3" />
                    Pull All Events Matching Linked Traces
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-2">
                {WORKFLOW_STEPS.map((s) => {
                  const done = activeInv.workflowStepCompleted.includes(s.step);
                  return (
                    <button
                      key={s.step}
                      type="button"
                      onClick={() => toggleWorkflowStep(activeInv.id, s.step)}
                      className={`p-2.5 text-left border rounded-[3px] transition-colors flex items-start gap-2 ${
                        done
                          ? 'bg-[#131D26] border-sky-500/35 text-[#ECEFF4]'
                          : 'bg-[#0E1116] border-[#232934] text-[#9BA4B5] hover:border-[#333C4D]'
                      }`}
                    >
                      {done ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-sky-400 shrink-0 mt-0.5" />
                      ) : (
                        <Circle className="w-3.5 h-3.5 text-[#4B5565] shrink-0 mt-0.5" />
                      )}
                      <div className="min-w-0">
                        <div className="text-[11px] font-medium leading-tight">
                          {s.step}. {s.title}
                        </div>
                        <div className="text-[10px] text-[#7D889B] mt-0.5 leading-snug">
                          {s.hint}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Sub-Workspace Tabs */}
            <div className="border-b border-[#232934] flex items-center gap-5 text-xs">
              {[
                { id: 'sequence', label: `Reconstructed Sequence (${linkedEvents.length})` },
                { id: 'compare', label: 'Compare Event Sequences' },
                {
                  id: 'evidence',
                  label: `Findings, Hypotheses & Notes (${activeInv.verifiedFindings.length + activeInv.hypotheses.length + activeInv.notes.length})`,
                },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setWorkspaceTab(t.id as typeof workspaceTab)}
                  className={`py-2.5 border-b-2 whitespace-nowrap transition-colors ${
                    workspaceTab === t.id
                      ? 'border-sky-400 text-[#ECEFF4] font-semibold'
                      : 'border-transparent text-[#7D889B] hover:text-[#ECEFF4]'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {/* Tab 1: Linked Event Sequence & Event Picker */}
            {workspaceTab === 'sequence' && (
              <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
                <div className="xl:col-span-8 border border-[#232934] bg-[#111419] rounded-[4px] overflow-hidden">
                  <div className="px-4 py-2.5 border-b border-[#232934] bg-[#0E1116] flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#ECEFF4]">Linked Incident Events</span>
                    <div className="flex items-center gap-2">
                      {activeInv.traceIds.slice(0, 3).map((tid) => (
                        <button
                          key={tid}
                          type="button"
                          onClick={() => selectTrace(tid, true)}
                          className="font-mono text-[11px] text-sky-400 hover:underline inline-flex items-center gap-1"
                        >
                          <GitBranch className="w-3 h-3" />
                          {tid}
                        </button>
                      ))}
                    </div>
                  </div>
                  {linkedEvents.length === 0 ? (
                    <div className="p-6 text-xs text-[#7D889B]">
                      No events linked yet. Select error/warning events from the picker on the right or from Event Explorer.
                    </div>
                  ) : (
                    <div className="overflow-x-auto max-h-[420px]">
                      <table className="w-full text-left border-collapse text-xs font-mono">
                        <thead className="sticky top-0 bg-[#0E1116] border-b border-[#232934] text-[11px] text-[#7D889B]">
                          <tr>
                            <th className="py-2 px-3">Time</th>
                            <th className="py-2 px-3">Level</th>
                            <th className="py-2 px-3">Service</th>
                            <th className="py-2 px-3">Message</th>
                            <th className="py-2 px-3 text-right">Dur</th>
                            <th className="py-2 px-2" />
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#1C212A]">
                          {linkedEvents.map((ev) => (
                            <tr
                              key={ev.id}
                              onClick={() => selectEvent(ev.id, true)}
                              className="hover:bg-[#161A21] cursor-pointer"
                            >
                              <td className="py-2 px-3 text-[#7D889B] whitespace-nowrap tabular-nums">
                                {formatTimestamp(ev.timestamp, settings.timezone)}
                              </td>
                              <td className={`py-2 px-3 whitespace-nowrap ${severityTextClass(ev.level)}`}>
                                {ev.level}
                              </td>
                              <td className="py-2 px-3 text-[#D8DEE9] whitespace-nowrap">{ev.service}</td>
                              <td className="py-2 px-3 text-[#ECEFF4] max-w-[300px] truncate">{ev.message}</td>
                              <td className="py-2 px-3 text-right text-[#9BA4B5] whitespace-nowrap tabular-nums">
                                {formatDuration(ev.duration_ms)}
                              </td>
                              <td className="py-2 px-2 text-right">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    toggleEventInInvestigation(activeInv.id, ev.id);
                                  }}
                                  className="text-[11px] text-[#647084] hover:text-rose-400"
                                >
                                  Remove
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                {/* Add Events from Dataset */}
                <div className="xl:col-span-4 border border-[#232934] bg-[#111419] rounded-[4px] flex flex-col max-h-[464px]">
                  <div className="p-3 border-b border-[#232934] bg-[#0E1116] space-y-2">
                    <div className="text-xs font-semibold text-[#ECEFF4]">Link Events from Dataset</div>
                    <input
                      type="text"
                      value={eventPickerSearch}
                      onChange={(e) => setEventPickerSearch(e.target.value)}
                      placeholder="Filter errors, service, or trace..."
                      className="w-full h-7 px-2 bg-[#0B0D10] border border-[#232934] rounded-[3px] text-xs font-mono text-[#ECEFF4] placeholder-[#647084] focus:outline-none focus:border-sky-400"
                    />
                  </div>
                  <div className="flex-1 overflow-y-auto divide-y divide-[#1C212A]">
                    {candidateErrorEvents.map((ev) => {
                      const linked = activeInv.selectedEventIds.includes(ev.id);
                      return (
                        <button
                          key={ev.id}
                          type="button"
                          onClick={() => toggleEventInInvestigation(activeInv.id, ev.id)}
                          className={`w-full text-left px-3 py-2 text-xs hover:bg-[#161A21] ${
                            linked ? 'bg-sky-500/10' : ''
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 font-mono text-[11px]">
                            <span className={severityTextClass(ev.level)}>{ev.level}</span>
                            <span className="text-[#9BA4B5] truncate">{ev.service}</span>
                            <span className={linked ? 'text-sky-400' : 'text-[#647084]'}>
                              {linked ? 'Linked' : '+ Link'}
                            </span>
                          </div>
                          <div className="font-mono text-[11px] text-[#D8DEE9] truncate mt-0.5">
                            {ev.message}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {/* Tab 2: Compare Event Sequences (Trace A vs Trace B) */}
            {workspaceTab === 'compare' && (
              <div className="border border-[#232934] bg-[#111419] rounded-[4px] p-4 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#ECEFF4]">
                    <GitCompare className="w-4 h-4 text-sky-400" />
                    Side-by-Side Trace Sequence Comparison
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
                    <select
                      value={defaultTraceA}
                      onChange={(e) => setCompareTraceA(e.target.value)}
                      className="h-8 px-2 bg-[#0B0D10] border border-[#232934] rounded-[3px] text-[#ECEFF4]"
                    >
                      <option value="">Baseline Trace A</option>
                      {traceAnalysis.traces.map((t) => (
                        <option key={t.traceId} value={t.traceId}>
                          {t.traceId} ({formatDuration(t.totalDurationMs)}, {t.errorCount} err)
                        </option>
                      ))}
                    </select>
                    <span className="text-[#647084]">vs</span>
                    <select
                      value={defaultTraceB}
                      onChange={(e) => setCompareTraceB(e.target.value)}
                      className="h-8 px-2 bg-[#0B0D10] border border-[#232934] rounded-[3px] text-[#ECEFF4]"
                    >
                      <option value="">Incident Trace B</option>
                      {traceAnalysis.traces.map((t) => (
                        <option key={t.traceId} value={t.traceId}>
                          {t.traceId} ({formatDuration(t.totalDurationMs)}, {t.errorCount} err)
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {!traceObjA || !traceObjB ? (
                  <div className="text-xs text-[#7D889B]">
                    At least two traces with valid trace_id values are required to compare event sequences side-by-side.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    {[
                      { label: 'Sequence A (Baseline)', tr: traceObjA },
                      { label: 'Sequence B (Target)', tr: traceObjB },
                    ].map(({ label, tr }) => (
                      <div key={label} className="border border-[#232934] bg-[#0E1116] rounded-[3px] overflow-hidden">
                        <div className="px-3 py-2 border-b border-[#232934] flex items-center justify-between text-xs font-mono">
                          <span className="text-[#ECEFF4] font-semibold">{label}: {tr.traceId}</span>
                          <span className={tr.errorCount > 0 ? 'text-rose-400' : 'text-emerald-400'}>
                            {formatDuration(tr.totalDurationMs)} · {tr.errorCount} err
                          </span>
                        </div>
                        <div className="divide-y divide-[#1C212A] font-mono text-[11px]">
                          {tr.spans.map((sp, i) => (
                            <div
                              key={sp.event.id}
                              onClick={() => selectEvent(sp.event.id, true)}
                              className="px-3 py-2 hover:bg-[#161A21] cursor-pointer flex items-start justify-between gap-2"
                            >
                              <div className="min-w-0">
                                <div className="flex items-center gap-2">
                                  <span className="text-[#647084]">{i + 1}.</span>
                                  <span className={severityTextClass(sp.event.level)}>{sp.event.level}</span>
                                  <span className="text-[#ECEFF4]">{sp.event.service}</span>
                                </div>
                                <div className="text-[#9BA4B5] truncate mt-0.5">{sp.event.message}</div>
                              </div>
                              <div className="text-right tabular-nums shrink-0 text-[#9BA4B5]">
                                <div>{formatDuration(sp.event.duration_ms)}</div>
                                <div className="text-[10px] text-[#647084]">+{Math.round(sp.offsetMs)}ms</div>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Tab 3: Findings, Hypotheses, and Notes */}
            {workspaceTab === 'evidence' && (
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                {/* Verified Findings */}
                <div className="border border-[#232934] bg-[#111419] rounded-[4px] p-4 space-y-3">
                  <div>
                    <h3 className="text-xs font-semibold text-emerald-400">
                      Verified Findings (Confirmed Evidence)
                    </h3>
                    <p className="text-[11px] text-[#7D889B]">
                      Only record conclusions directly substantiated by inspected logs, traces, or metrics.
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={findingInput}
                      onChange={(e) => setFindingInput(e.target.value)}
                      placeholder="Add confirmed technical finding..."
                      className="flex-1 h-8 px-2.5 bg-[#0B0D10] border border-[#232934] rounded-[3px] text-xs text-[#ECEFF4] focus:outline-none focus:border-emerald-400"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        addVerifiedFinding(activeInv.id, findingInput, activeInv.selectedEventIds.slice(0, 6));
                        setFindingInput('');
                      }}
                      className="px-3 h-8 bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-300 text-xs font-medium rounded-[3px] whitespace-nowrap"
                    >
                      Verify Finding
                    </button>
                  </div>
                  <div className="space-y-2">
                    {activeInv.verifiedFindings.map((f) => (
                      <div key={f.id} className="p-2.5 bg-[#0E1116] border border-[#232934] rounded-[3px] text-xs">
                        <div className="text-[#ECEFF4]">{f.summary}</div>
                        <div className="mt-1 font-mono text-[10px] text-[#7D889B]">
                          Verified by {f.verifiedBy} · {f.supportingEventIds.length} linked events
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Unverified Hypotheses */}
                <div className="border border-[#232934] bg-[#111419] rounded-[4px] p-4 space-y-3">
                  <div>
                    <h3 className="text-xs font-semibold text-amber-400">
                      Root-Cause Hypotheses (Unverified)
                    </h3>
                    <p className="text-[11px] text-[#7D889B]">
                      Kept strictly separate from verified findings in generated reports until promoted.
                    </p>
                  </div>
                  <div className="space-y-2">
                    <input
                      type="text"
                      value={hypStatement}
                      onChange={(e) => setHypStatement(e.target.value)}
                      placeholder="Proposed root-cause hypothesis..."
                      className="w-full h-8 px-2.5 bg-[#0B0D10] border border-[#232934] rounded-[3px] text-xs text-[#ECEFF4] focus:outline-none focus:border-amber-400"
                    />
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={hypEvidence}
                        onChange={(e) => setHypEvidence(e.target.value)}
                        placeholder="Evidence needed or observations..."
                        className="flex-1 h-8 px-2.5 bg-[#0B0D10] border border-[#232934] rounded-[3px] text-xs text-[#ECEFF4] focus:outline-none focus:border-amber-400"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          addInvestigationHypothesis(activeInv.id, hypStatement, hypEvidence);
                          setHypStatement('');
                          setHypEvidence('');
                        }}
                        className="px-3 h-8 bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 text-xs font-medium rounded-[3px] whitespace-nowrap"
                      >
                        Add Hypothesis
                      </button>
                    </div>
                  </div>
                  <div className="space-y-2">
                    {activeInv.hypotheses.map((h) => (
                      <div key={h.id} className="p-2.5 bg-[#0E1116] border border-[#232934] rounded-[3px] text-xs space-y-1.5">
                        <div className="flex items-start justify-between gap-2">
                          <span className="text-[#ECEFF4]">{h.statement}</span>
                          <span className="font-mono text-[10px] text-amber-400 uppercase shrink-0">
                            {h.status}
                          </span>
                        </div>
                        {h.evidenceSummary && (
                          <div className="text-[11px] text-[#9BA4B5]">{h.evidenceSummary}</div>
                        )}
                        {h.status !== 'promoted' && (
                          <div className="flex items-center gap-2 pt-1 text-[11px]">
                            <button
                              type="button"
                              onClick={() => updateHypothesisStatus(activeInv.id, h.id, 'promoted')}
                              className="text-emerald-400 hover:underline"
                            >
                              Promote to Verified Finding
                            </button>
                            <span className="text-[#4B5565]">·</span>
                            <button
                              type="button"
                              onClick={() => updateHypothesisStatus(activeInv.id, h.id, 'refuted')}
                              className="text-rose-400 hover:underline"
                            >
                              Mark Refuted
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                {/* Notes */}
                <div className="xl:col-span-2 border border-[#232934] bg-[#111419] rounded-[4px] p-4 space-y-3">
                  <h3 className="text-xs font-semibold text-[#ECEFF4]">Investigation Log Notes</h3>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={noteInput}
                      onChange={(e) => setNoteInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          addInvestigationNote(activeInv.id, noteInput);
                          setNoteInput('');
                        }
                      }}
                      placeholder="Add chronological observation or mitigation note..."
                      className="flex-1 h-8 px-2.5 bg-[#0B0D10] border border-[#232934] rounded-[3px] text-xs text-[#ECEFF4] focus:outline-none focus:border-sky-400"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        addInvestigationNote(activeInv.id, noteInput);
                        setNoteInput('');
                      }}
                      className="px-3 h-8 bg-[#161A21] hover:bg-[#1C212A] border border-[#232934] text-[#ECEFF4] text-xs font-medium rounded-[3px]"
                    >
                      Save Note
                    </button>
                  </div>
                  <div className="divide-y divide-[#1C212A]">
                    {activeInv.notes.map((n) => (
                      <div key={n.id} className="py-2.5 text-xs">
                        <div className="font-mono text-[11px] text-[#7D889B]">
                          {formatTimestamp(n.timestamp, settings.timezone, true)} · {n.author}
                        </div>
                        <p className="text-[#ECEFF4] mt-1">{n.content}</p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};
