import React, { useMemo, useState } from 'react';
import {
  CheckSquare,
  Download,
  FileDown,
  Plus,
  Printer,
  Square,
} from 'lucide-react';
import { detectAnomalies } from '../../engine/anomalyEngine';
import {
  buildIncidentReportModel,
  downloadIncidentPdf,
  exportReportCsv,
} from '../../engine/reportGenerator';
import { useActiveDataset, useBlackboxStore } from '../../store/useBlackboxStore';
import { Investigation, InvestigationStatus } from '../../types/blackbox';
import {
  downloadTextFile,
  formatDuration,
  formatTimestamp,
  severityTextClass,
  statusTextClass,
} from '../../utils/format';

const STATUSES: InvestigationStatus[] = ['Open', 'Investigating', 'Identified', 'Resolved'];

export const IncidentReportsView: React.FC = () => {
  const dataset = useActiveDataset();
  const investigations = useBlackboxStore((s) => s.investigations);
  const activeInvestigationId = useBlackboxStore((s) => s.activeInvestigationId);
  const setActiveInvestigation = useBlackboxStore((s) => s.setActiveInvestigation);
  const createInvestigation = useBlackboxStore((s) => s.createInvestigation);
  const setInvestigationStatus = useBlackboxStore((s) => s.setInvestigationStatus);
  const updateInvestigation = useBlackboxStore((s) => s.updateInvestigation);
  const addInvestigationNote = useBlackboxStore((s) => s.addInvestigationNote);
  const addInvestigationHypothesis = useBlackboxStore((s) => s.addInvestigationHypothesis);
  const updateHypothesisStatus = useBlackboxStore((s) => s.updateHypothesisStatus);
  const addVerifiedFinding = useBlackboxStore((s) => s.addVerifiedFinding);
  const addFollowUpAction = useBlackboxStore((s) => s.addFollowUpAction);
  const toggleFollowUpAction = useBlackboxStore((s) => s.toggleFollowUpAction);
  const settings = useBlackboxStore((s) => s.settings);

  const [mode, setMode] = useState<'manage' | 'report'>('report');
  const [creating, setCreating] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newSev, setNewSev] = useState<Investigation['severity']>('SEV-2');

  const [actionText, setActionText] = useState('');
  const [actionOwner, setActionOwner] = useState('');
  const [noteText, setNoteText] = useState('');
  const [hypText, setHypText] = useState('');
  const [findText, setFindText] = useState('');

  const activeInv =
    investigations.find((i) => i.id === activeInvestigationId) || investigations[0] || null;

  const { anomalies } = useMemo(
    () => detectAnomalies(dataset.events, settings.anomalyConfig),
    [dataset.events, settings.anomalyConfig]
  );

  const report = useMemo(() => {
    if (!activeInv) return null;
    return buildIncidentReportModel(activeInv, dataset, anomalies);
  }, [activeInv, dataset, anomalies]);

  const handleCreateIncident = (e: React.FormEvent) => {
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

  return (
    <div className="flex flex-col lg:flex-row h-full min-h-0">
      {/* Left Incident Selector */}
      <aside className="w-full lg:w-[300px] shrink-0 border-b lg:border-b-0 lg:border-r border-[#232934] bg-[#0E1116] flex flex-col max-h-[34vh] lg:max-h-none no-print">
        <div className="p-3.5 border-b border-[#232934] flex items-center justify-between">
          <h1 className="text-sm font-semibold text-[#ECEFF4]">Incidents ({investigations.length})</h1>
          <button
            type="button"
            onClick={() => setCreating((c) => !c)}
            className="px-2 py-1 text-xs font-medium bg-sky-500 hover:bg-sky-400 text-[#071018] rounded-[3px] flex items-center gap-1 whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            New Incident
          </button>
        </div>

        {creating && (
          <form onSubmit={handleCreateIncident} className="p-3 border-b border-[#232934] bg-[#111419] space-y-2 text-xs">
            <input
              type="text"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="Incident title..."
              required
              className="w-full h-8 px-2 bg-[#0B0D10] border border-[#232934] rounded-[3px] text-[#ECEFF4]"
            />
            <textarea
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
              placeholder="Summary of impact..."
              rows={2}
              className="w-full p-2 bg-[#0B0D10] border border-[#232934] rounded-[3px] text-[#ECEFF4] resize-none"
            />
            <div className="flex items-center justify-between">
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
              <button
                type="submit"
                className="px-2.5 py-1 bg-sky-500 text-[#071018] font-semibold rounded-[3px]"
              >
                Create
              </button>
            </div>
          </form>
        )}

        <div className="flex-1 overflow-y-auto divide-y divide-[#1C212A]">
          {investigations.map((inv) => {
            const active = activeInv?.id === inv.id;
            return (
              <button
                key={inv.id}
                type="button"
                onClick={() => setActiveInvestigation(inv.id)}
                className={`w-full text-left p-3.5 transition-colors ${
                  active ? 'bg-[#192331]' : 'hover:bg-[#141820]'
                }`}
              >
                <div className="text-xs font-medium text-[#ECEFF4] leading-snug">{inv.title}</div>
                <div className="mt-1 flex items-center gap-2 font-mono text-[11px] text-[#7D889B]">
                  <span>{inv.severity}</span>
                  <span>·</span>
                  <span className={statusTextClass(inv.status)}>{inv.status}</span>
                  <span>·</span>
                  <span>{inv.verifiedFindings.length} verified</span>
                </div>
              </button>
            );
          })}
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 overflow-y-auto bg-[#0B0D10] p-5 lg:p-6">
        {!activeInv || !report ? (
          <div className="text-xs text-[#7D889B]">Create or select an incident to manage analysis and export reports.</div>
        ) : (
          <div className="max-w-5xl mx-auto space-y-5">
            {/* Mode Switch & Export Actions */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#232934] pb-4 no-print">
              <div className="flex items-center bg-[#111419] border border-[#232934] rounded-[3px] p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setMode('report')}
                  className={`px-3 py-1.5 rounded-[2px] whitespace-nowrap ${
                    mode === 'report' ? 'bg-[#1F2735] text-[#ECEFF4] font-medium' : 'text-[#7D889B] hover:text-[#ECEFF4]'
                  }`}
                >
                  Technical Report Preview
                </button>
                <button
                  type="button"
                  onClick={() => setMode('manage')}
                  className={`px-3 py-1.5 rounded-[2px] whitespace-nowrap ${
                    mode === 'manage' ? 'bg-[#1F2735] text-[#ECEFF4] font-medium' : 'text-[#7D889B] hover:text-[#ECEFF4]'
                  }`}
                >
                  Incident Analysis &amp; Activity
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => downloadIncidentPdf(report)}
                  className="px-3 py-1.5 text-xs font-semibold bg-sky-500 hover:bg-sky-400 text-[#071018] rounded-[3px] flex items-center gap-1.5 whitespace-nowrap"
                >
                  <FileDown className="w-3.5 h-3.5" />
                  Download PDF
                </button>
                <button
                  type="button"
                  onClick={() =>
                    downloadTextFile(
                      `blackbox-incident-${activeInv.id}.csv`,
                      exportReportCsv(report),
                      'text/csv'
                    )
                  }
                  className="px-3 py-1.5 text-xs bg-[#161A21] hover:bg-[#1C212A] border border-[#232934] text-[#ECEFF4] rounded-[3px] flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  Export CSV
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('report');
                    setTimeout(() => window.print(), 60);
                  }}
                  className="px-3 py-1.5 text-xs bg-[#161A21] hover:bg-[#1C212A] border border-[#232934] text-[#ECEFF4] rounded-[3px] flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Print View
                </button>
              </div>
            </div>

            {mode === 'manage' ? (
              /* Incident Analysis Management Mode */
              <div className="space-y-5 no-print">
                <section className="border border-[#232934] bg-[#111419] rounded-[4px] p-4 grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                  <div>
                    <label className="block text-[#7D889B] mb-1">Incident Status</label>
                    <select
                      value={activeInv.status}
                      onChange={(e) =>
                        setInvestigationStatus(activeInv.id, e.target.value as InvestigationStatus)
                      }
                      className="w-full h-8 px-2 bg-[#0B0D10] border border-[#232934] rounded-[3px] font-mono text-[#ECEFF4]"
                    >
                      {STATUSES.map((s) => (
                        <option key={s} value={s}>{s}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[#7D889B] mb-1">Severity Classification</label>
                    <select
                      value={activeInv.severity}
                      onChange={(e) =>
                        updateInvestigation(
                          activeInv.id,
                          { severity: e.target.value as Investigation['severity'] },
                          `Severity updated to ${e.target.value}`
                        )
                      }
                      className="w-full h-8 px-2 bg-[#0B0D10] border border-[#232934] rounded-[3px] font-mono text-[#ECEFF4]"
                    >
                      {(['SEV-1', 'SEV-2', 'SEV-3', 'SEV-4'] as const).map((sev) => (
                        <option key={sev} value={sev}>{sev}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[#7D889B] mb-1">Affected Services</label>
                    <div className="font-mono text-[#D8DEE9] pt-1.5 truncate">
                      {activeInv.relatedServices.join(', ') || 'None linked'}
                    </div>
                  </div>
                </section>

                {/* Separate Verified Findings & Unverified Hypotheses */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <section className="border border-[#232934] bg-[#111419] rounded-[4px] p-4 space-y-3">
                    <h2 className="text-xs font-semibold text-emerald-400">Verified Findings</h2>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={findText}
                        onChange={(e) => setFindText(e.target.value)}
                        placeholder="Record verified technical finding..."
                        className="flex-1 h-8 px-2 bg-[#0B0D10] border border-[#232934] rounded-[3px] text-xs text-[#ECEFF4]"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          addVerifiedFinding(activeInv.id, findText, activeInv.selectedEventIds.slice(0, 5));
                          setFindText('');
                        }}
                        className="px-2.5 h-8 bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 text-xs rounded-[3px]"
                      >
                        Add
                      </button>
                    </div>
                    <div className="space-y-2 text-xs">
                      {activeInv.verifiedFindings.map((f) => (
                        <div key={f.id} className="p-2.5 bg-[#0E1116] border border-[#232934] rounded-[3px]">
                          <div className="text-[#ECEFF4]">{f.summary}</div>
                          <div className="mt-1 font-mono text-[10px] text-[#7D889B]">
                            Verified by {f.verifiedBy}
                          </div>
                        </div>
                      ))}
                    </div>
                  </section>

                  <section className="border border-[#232934] bg-[#111419] rounded-[4px] p-4 space-y-3">
                    <h2 className="text-xs font-semibold text-amber-400">
                      Root-Cause Hypotheses (Unverified)
                    </h2>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={hypText}
                        onChange={(e) => setHypText(e.target.value)}
                        placeholder="Record unverified hypothesis..."
                        className="flex-1 h-8 px-2 bg-[#0B0D10] border border-[#232934] rounded-[3px] text-xs text-[#ECEFF4]"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          addInvestigationHypothesis(activeInv.id, hypText, '');
                          setHypText('');
                        }}
                        className="px-2.5 h-8 bg-amber-500/15 border border-amber-500/40 text-amber-300 text-xs rounded-[3px]"
                      >
                        Add
                      </button>
                    </div>
                    <div className="space-y-2 text-xs">
                      {activeInv.hypotheses.map((h) => (
                        <div key={h.id} className="p-2.5 bg-[#0E1116] border border-[#232934] rounded-[3px]">
                          <div className="text-[#ECEFF4]">{h.statement}</div>
                          <div className="mt-1 flex items-center gap-2 font-mono text-[10px]">
                            <span className="text-amber-400 uppercase">{h.status}</span>
                            {h.status !== 'promoted' && (
                              <button
                                type="button"
                                onClick={() => updateHypothesisStatus(activeInv.id, h.id, 'promoted')}
                                className="text-emerald-400 hover:underline"
                              >
                                Promote to Verified
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </section>
                </div>

                {/* Follow-Up Actions */}
                <section className="border border-[#232934] bg-[#111419] rounded-[4px] p-4 space-y-3">
                  <h2 className="text-xs font-semibold text-[#ECEFF4]">Recommended Follow-Up Actions</h2>
                  <div className="flex flex-wrap gap-2">
                    <input
                      type="text"
                      value={actionText}
                      onChange={(e) => setActionText(e.target.value)}
                      placeholder="Remediation action item..."
                      className="flex-1 min-w-[200px] h-8 px-2.5 bg-[#0B0D10] border border-[#232934] rounded-[3px] text-xs text-[#ECEFF4]"
                    />
                    <input
                      type="text"
                      value={actionOwner}
                      onChange={(e) => setActionOwner(e.target.value)}
                      placeholder="Owner / team..."
                      className="w-44 h-8 px-2.5 bg-[#0B0D10] border border-[#232934] rounded-[3px] text-xs text-[#ECEFF4]"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        addFollowUpAction(activeInv.id, actionText, actionOwner);
                        setActionText('');
                        setActionOwner('');
                      }}
                      className="px-3 h-8 bg-[#161A21] border border-[#232934] text-xs text-[#ECEFF4] rounded-[3px]"
                    >
                      Add Action
                    </button>
                  </div>
                  <div className="divide-y divide-[#1C212A]">
                    {activeInv.followUpActions.map((act) => (
                      <button
                        key={act.id}
                        type="button"
                        onClick={() => toggleFollowUpAction(activeInv.id, act.id)}
                        className="w-full py-2 flex items-center justify-between gap-3 text-left text-xs hover:bg-[#151A22] px-1"
                      >
                        <span className="flex items-center gap-2">
                          {act.done ? (
                            <CheckSquare className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                          ) : (
                            <Square className="w-3.5 h-3.5 text-[#647084] shrink-0" />
                          )}
                          <span className={act.done ? 'line-through text-[#647084]' : 'text-[#ECEFF4]'}>
                            {act.text}
                          </span>
                        </span>
                        <span className="font-mono text-[11px] text-[#7D889B] shrink-0">{act.owner}</span>
                      </button>
                    ))}
                  </div>
                </section>

                {/* Notes + Incident Activity Timeline */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <section className="border border-[#232934] bg-[#111419] rounded-[4px] p-4 space-y-3">
                    <h2 className="text-xs font-semibold text-[#ECEFF4]">Investigation Notes</h2>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={noteText}
                        onChange={(e) => setNoteText(e.target.value)}
                        placeholder="Add note..."
                        className="flex-1 h-8 px-2 bg-[#0B0D10] border border-[#232934] rounded-[3px] text-xs text-[#ECEFF4]"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          addInvestigationNote(activeInv.id, noteText);
                          setNoteText('');
                        }}
                        className="px-2.5 h-8 bg-[#161A21] border border-[#232934] text-xs text-[#ECEFF4] rounded-[3px]"
                      >
                        Save
                      </button>
                    </div>
                    <div className="space-y-2 text-xs">
                      {activeInv.notes.map((n) => (
                        <div key={n.id} className="p-2 bg-[#0E1116] border border-[#232934] rounded-[3px]">
                          <div className="font-mono text-[10px] text-[#7D889B]">
                            {formatTimestamp(n.timestamp, settings.timezone, true)} · {n.author}
                          </div>
                          <div className="mt-1 text-[#ECEFF4]">{n.content}</div>
                        </div>
                      ))}
                    </div>
                  </section>

                  <section className="border border-[#232934] bg-[#111419] rounded-[4px] p-4 space-y-2.5">
                    <h2 className="text-xs font-semibold text-[#ECEFF4]">Incident Activity Timeline</h2>
                    <div className="divide-y divide-[#1C212A] text-xs max-h-64 overflow-y-auto">
                      {activeInv.activityLog.map((entry) => (
                        <div key={entry.id} className="py-2">
                          <div className="font-mono text-[10px] text-[#7D889B] tabular-nums">
                            {formatTimestamp(entry.timestamp, settings.timezone, true)} · {entry.actor}
                          </div>
                          <div className="text-[#D8DEE9] mt-0.5">{entry.action}</div>
                        </div>
                      ))}
                    </div>
                  </section>
                </div>
              </div>
            ) : (
              /* Print-Friendly Technical Incident Report Preview */
              <article className="print-report border border-[#232934] bg-[#111419] rounded-[4px] p-6 lg:p-8 space-y-6 text-xs">
                <header className="border-b border-[#232934] pb-5 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] text-[#7D889B]">
                    <span>BLACKBOX TECHNICAL INCIDENT REPORT</span>
                    <span>Generated {formatTimestamp(report.generatedAt, settings.timezone, true)}</span>
                  </div>
                  <h2 className="text-xl font-semibold text-[#ECEFF4]">{report.investigation.title}</h2>
                  <div className="flex flex-wrap items-center gap-3 font-mono text-xs text-[#9BA4B5]">
                    <span>Severity: <strong className="text-[#ECEFF4]">{report.investigation.severity}</strong></span>
                    <span>·</span>
                    <span>Status: <strong className={statusTextClass(report.investigation.status)}>{report.investigation.status}</strong></span>
                    <span>·</span>
                    <span>
                      Window: {formatTimestamp(report.investigation.startTime, settings.timezone, true)} →{' '}
                      {formatTimestamp(report.investigation.endTime, settings.timezone, true)}
                    </span>
                  </div>
                </header>

                {/* 1. Summary & Dataset Info */}
                <section className="space-y-2">
                  <h3 className="text-sm font-semibold text-[#ECEFF4]">1. Incident Summary &amp; Dataset Information</h3>
                  <p className="text-[#D8DEE9] leading-relaxed">
                    {report.investigation.description || 'No incident summary entered.'}
                  </p>
                  <div className="p-3 bg-[#0E1116] border border-[#232934] rounded-[3px] font-mono text-[11px] text-[#9BA4B5] grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    <div>Dataset: <span className="text-[#ECEFF4]">{report.datasetInfo.name}</span></div>
                    <div>Source: <span className="text-[#ECEFF4]">{report.datasetInfo.source === 'demo' ? 'Bundled Demo Data' : 'User Imported Data'}</span></div>
                    <div>Total Dataset Events: <span className="text-[#ECEFF4]">{report.datasetInfo.totalEvents}</span></div>
                    <div>Parse Errors: <span className="text-[#ECEFF4]">{report.datasetInfo.parseErrorCount}</span></div>
                  </div>
                </section>

                {/* 2. Error Statistics & Affected Services */}
                <section className="space-y-2.5">
                  <h3 className="text-sm font-semibold text-[#ECEFF4]">2. Error Statistics &amp; Affected Services</h3>
                  <div className="grid grid-cols-2 sm:grid-cols-5 border border-[#232934] bg-[#0E1116] rounded-[3px] divide-x divide-[#232934] font-mono tabular-nums">
                    <div className="p-2.5"><div className="text-[#7D889B] text-[10px]">Linked Events</div><div className="text-sm text-[#ECEFF4]">{report.errorStats.totalLinked}</div></div>
                    <div className="p-2.5"><div className="text-[#7D889B] text-[10px]">Critical</div><div className="text-sm text-rose-400">{report.errorStats.criticalCount}</div></div>
                    <div className="p-2.5"><div className="text-[#7D889B] text-[10px]">Errors</div><div className="text-sm text-rose-400">{report.errorStats.errorCount}</div></div>
                    <div className="p-2.5"><div className="text-[#7D889B] text-[10px]">Warnings</div><div className="text-sm text-amber-400">{report.errorStats.warnCount}</div></div>
                    <div className="p-2.5"><div className="text-[#7D889B] text-[10px]">Error Ratio</div><div className="text-sm text-[#ECEFF4]">{report.errorStats.errorRatePercent}%</div></div>
                  </div>

                  {report.affectedServices.length > 0 && (
                    <table className="w-full text-left border-collapse border border-[#232934] font-mono text-[11px]">
                      <thead>
                        <tr className="bg-[#0E1116] border-b border-[#232934] text-[#7D889B]">
                          <th className="py-1.5 px-3">Service</th>
                          <th className="py-1.5 px-3 text-right">Events</th>
                          <th className="py-1.5 px-3 text-right">Errors</th>
                          <th className="py-1.5 px-3 text-right">Warnings</th>
                          <th className="py-1.5 px-3 text-right">Avg Latency</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#1C212A] tabular-nums">
                        {report.affectedServices.map((s) => (
                          <tr key={s.service}>
                            <td className="py-1.5 px-3 text-[#ECEFF4]">{s.service}</td>
                            <td className="py-1.5 px-3 text-right">{s.eventCount}</td>
                            <td className="py-1.5 px-3 text-right text-rose-400">{s.errorCount}</td>
                            <td className="py-1.5 px-3 text-right text-amber-400">{s.warnCount}</td>
                            <td className="py-1.5 px-3 text-right">{formatDuration(s.avgLatencyMs)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </section>

                {/* 3. Verified Findings vs 4. Unverified Hypotheses */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <section className="border border-emerald-500/25 bg-[#0E1116] rounded-[3px] p-4 space-y-2">
                    <h3 className="text-xs font-semibold text-emerald-400">
                      3. Verified Findings (Confirmed Evidence)
                    </h3>
                    {report.verifiedFindings.length === 0 ? (
                      <p className="text-[#7D889B]">No verified findings recorded yet.</p>
                    ) : (
                      <ul className="space-y-2 list-disc pl-4 text-[#ECEFF4]">
                        {report.verifiedFindings.map((f) => (
                          <li key={f.id}>
                            <div>{f.summary}</div>
                            <div className="font-mono text-[10px] text-[#7D889B]">
                              Verified by {f.verifiedBy} · {f.supportingEventIds.length} supporting event(s)
                            </div>
                          </li>
                        ))}
                      </ul>
                    )}
                  </section>

                  <section className="border border-amber-500/25 bg-[#0E1116] rounded-[3px] p-4 space-y-2">
                    <h3 className="text-xs font-semibold text-amber-400">
                      4. Root-Cause Hypotheses (Unverified — Not Confirmed)
                    </h3>
                    {report.unverifiedHypotheses.length === 0 ? (
                      <p className="text-[#7D889B]">No open unverified hypotheses.</p>
                    ) : (
                      <ul className="space-y-2 list-disc pl-4 text-[#D8DEE9]">
                        {report.unverifiedHypotheses.map((h) => (
                          <li key={h.id}>
                            <span className="font-mono text-[10px] text-amber-400 uppercase mr-1.5">
                              [{h.status}]
                            </span>
                            {h.statement}
                            {h.evidenceSummary && (
                              <div className="text-[11px] text-[#7D889B] mt-0.5">{h.evidenceSummary}</div>
                            )}
                          </li>
                        ))}
                      </ul>
                    )}
                  </section>
                </div>

                {/* 5. Trace Analysis */}
                <section className="space-y-2">
                  <h3 className="text-sm font-semibold text-[#ECEFF4]">5. Trace Analysis</h3>
                  {report.traceAnalysis.traces.length === 0 ? (
                    <p className="text-[#7D889B]">
                      No distributed traces could be reconstructed ({report.traceAnalysis.untracedCount} linked events lacked trace_id).
                    </p>
                  ) : (
                    <div className="space-y-1.5 font-mono text-[11px]">
                      {report.traceAnalysis.traces.slice(0, 6).map((tr) => (
                        <div key={tr.traceId} className="p-2.5 bg-[#0E1116] border border-[#232934] rounded-[3px] flex flex-wrap items-center justify-between gap-2">
                          <span className="text-sky-400">{tr.traceId}</span>
                          <span className="text-[#9BA4B5]">{tr.services.join(' → ')}</span>
                          <span className="text-rose-400 tabular-nums">
                            {formatDuration(tr.totalDurationMs)} · {tr.errorCount} err
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                {/* 6. Detected Statistical Anomalies */}
                <section className="space-y-2">
                  <h3 className="text-sm font-semibold text-[#ECEFF4]">6. Detected Statistical Anomalies</h3>
                  {report.relevantAnomalies.length === 0 ? (
                    <p className="text-[#7D889B]">No statistical anomalies detected for affected services.</p>
                  ) : (
                    <div className="space-y-1.5">
                      {report.relevantAnomalies.slice(0, 6).map((a) => (
                        <div key={a.id} className="p-2.5 bg-[#0E1116] border border-[#232934] rounded-[3px]">
                          <div className="font-mono text-[11px] text-[#ECEFF4] font-medium">
                            [{a.severity.toUpperCase()}] {a.title} · <span className="text-[#7D889B]">{a.method}</span>
                          </div>
                          <div className="text-[#9BA4B5] mt-0.5">{a.reason}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                {/* 7. Timeline of Relevant Events */}
                <section className="space-y-2">
                  <h3 className="text-sm font-semibold text-[#ECEFF4]">
                    7. Timeline of Relevant Events ({report.linkedEvents.length})
                  </h3>
                  <div className="border border-[#232934] rounded-[3px] overflow-x-auto">
                    <table className="w-full text-left border-collapse font-mono text-[11px]">
                      <thead>
                        <tr className="bg-[#0E1116] border-b border-[#232934] text-[#7D889B]">
                          <th className="py-1.5 px-2.5">Timestamp</th>
                          <th className="py-1.5 px-2.5">Level</th>
                          <th className="py-1.5 px-2.5">Service</th>
                          <th className="py-1.5 px-2.5">Message</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#1C212A]">
                        {report.linkedEvents.slice(0, 20).map((ev) => (
                          <tr key={ev.id}>
                            <td className="py-1.5 px-2.5 text-[#7D889B] whitespace-nowrap tabular-nums">
                              {formatTimestamp(ev.timestamp, settings.timezone)}
                            </td>
                            <td className={`py-1.5 px-2.5 whitespace-nowrap ${severityTextClass(ev.level)}`}>
                              {ev.level}
                            </td>
                            <td className="py-1.5 px-2.5 text-[#D8DEE9] whitespace-nowrap">{ev.service}</td>
                            <td className="py-1.5 px-2.5 text-[#ECEFF4]">{ev.message}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>

                {/* 8. Notes & Follow-Up Actions */}
                <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <h3 className="text-sm font-semibold text-[#ECEFF4]">8. Investigation Notes</h3>
                    {report.notes.length === 0 ? (
                      <p className="text-[#7D889B]">No investigation notes attached.</p>
                    ) : (
                      <div className="space-y-2">
                        {report.notes.map((n) => (
                          <div key={n.id} className="p-2.5 bg-[#0E1116] border border-[#232934] rounded-[3px]">
                            <div className="font-mono text-[10px] text-[#7D889B]">{n.author} · {formatTimestamp(n.timestamp, settings.timezone, true)}</div>
                            <div className="mt-1 text-[#ECEFF4]">{n.content}</div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="space-y-2">
                    <h3 className="text-sm font-semibold text-[#ECEFF4]">9. Recommended Follow-Up Actions</h3>
                    {report.followUpActions.length === 0 ? (
                      <p className="text-[#7D889B]">No follow-up actions recorded.</p>
                    ) : (
                      <ul className="space-y-1.5">
                        {report.followUpActions.map((act) => (
                          <li key={act.id} className="p-2 bg-[#0E1116] border border-[#232934] rounded-[3px] flex justify-between gap-2">
                            <span className="text-[#ECEFF4]">[{act.done ? 'DONE' : 'OPEN'}] {act.text}</span>
                            <span className="font-mono text-[10px] text-[#7D889B] shrink-0">{act.owner}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </section>
              </article>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
