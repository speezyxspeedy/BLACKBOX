import { jsPDF } from 'jspdf';
import {
  Dataset,
  DetectedAnomaly,
  Investigation,
  NormalizedEvent,
  TraceSummary,
} from '../types/blackbox';
import { analyzeTraces } from './traceEngine';

export interface IncidentReportModel {
  generatedAt: string;
  investigation: Investigation;
  datasetInfo: {
    name: string;
    source: 'demo' | 'imported';
    format: string;
    totalEvents: number;
    parseErrorCount: number;
  };
  linkedEvents: NormalizedEvent[];
  affectedServices: {
    service: string;
    eventCount: number;
    errorCount: number;
    warnCount: number;
    avgLatencyMs: number | null;
  }[];
  errorStats: {
    totalLinked: number;
    criticalCount: number;
    errorCount: number;
    warnCount: number;
    errorRatePercent: number;
  };
  traceAnalysis: {
    traces: TraceSummary[];
    untracedCount: number;
  };
  relevantAnomalies: DetectedAnomaly[];
  unverifiedHypotheses: Investigation['hypotheses'];
  verifiedFindings: Investigation['verifiedFindings'];
  notes: Investigation['notes'];
  followUpActions: Investigation['followUpActions'];
}

export function buildIncidentReportModel(
  investigation: Investigation,
  dataset: Dataset,
  allAnomalies: DetectedAnomaly[]
): IncidentReportModel {
  const eventMap = new Map(dataset.events.map((e) => [e.id, e]));
  let linkedEvents = investigation.selectedEventIds
    .map((id) => eventMap.get(id))
    .filter((e): e is NormalizedEvent => Boolean(e));

  // If no explicit events were manually linked yet, pull events within the investigation time window for related services
  if (linkedEvents.length === 0) {
    const startMs = Date.parse(investigation.startTime);
    const endMs = Date.parse(investigation.endTime);
    linkedEvents = dataset.events.filter((ev) => {
      const inWindow =
        (Number.isNaN(startMs) || ev.timestampMs >= startMs) &&
        (Number.isNaN(endMs) || ev.timestampMs <= endMs);
      const matchesSvc =
        investigation.relatedServices.length === 0 ||
        investigation.relatedServices.includes(ev.service);
      return inWindow && matchesSvc && (ev.level === 'ERROR' || ev.level === 'CRITICAL' || ev.level === 'WARN');
    });
  }

  linkedEvents.sort((a, b) => a.timestampMs - b.timestampMs);

  const serviceMap = new Map<
    string,
    { eventCount: number; errorCount: number; warnCount: number; latencies: number[] }
  >();
  for (const svc of investigation.relatedServices) {
    serviceMap.set(svc, { eventCount: 0, errorCount: 0, warnCount: 0, latencies: [] });
  }
  for (const ev of linkedEvents) {
    const entry = serviceMap.get(ev.service) || {
      eventCount: 0,
      errorCount: 0,
      warnCount: 0,
      latencies: [],
    };
    entry.eventCount++;
    if (ev.level === 'ERROR' || ev.level === 'CRITICAL') entry.errorCount++;
    if (ev.level === 'WARN') entry.warnCount++;
    if (ev.duration_ms !== null) entry.latencies.push(ev.duration_ms);
    serviceMap.set(ev.service, entry);
  }

  const affectedServices = Array.from(serviceMap.entries()).map(([service, stats]) => ({
    service,
    eventCount: stats.eventCount,
    errorCount: stats.errorCount,
    warnCount: stats.warnCount,
    avgLatencyMs:
      stats.latencies.length > 0
        ? Math.round((stats.latencies.reduce((a, b) => a + b, 0) / stats.latencies.length) * 10) / 10
        : null,
  }));

  const criticalCount = linkedEvents.filter((e) => e.level === 'CRITICAL').length;
  const errorCount = linkedEvents.filter((e) => e.level === 'ERROR').length;
  const warnCount = linkedEvents.filter((e) => e.level === 'WARN').length;
  const totalLinked = linkedEvents.length;
  const errorRatePercent =
    totalLinked > 0 ? Math.round(((criticalCount + errorCount) / totalLinked) * 1000) / 10 : 0;

  const traceResult = analyzeTraces(linkedEvents);
  const serviceSet = new Set(affectedServices.map((s) => s.service));
  const relevantAnomalies = allAnomalies.filter(
    (a) => serviceSet.size === 0 || serviceSet.has(a.service)
  );

  return {
    generatedAt: new Date().toISOString(),
    investigation,
    datasetInfo: {
      name: dataset.name,
      source: dataset.source,
      format: dataset.format,
      totalEvents: dataset.events.length,
      parseErrorCount: dataset.parseErrors.length,
    },
    linkedEvents,
    affectedServices,
    errorStats: {
      totalLinked,
      criticalCount,
      errorCount,
      warnCount,
      errorRatePercent,
    },
    traceAnalysis: {
      traces: traceResult.traces,
      untracedCount: traceResult.untracedEvents.length,
    },
    relevantAnomalies,
    unverifiedHypotheses: investigation.hypotheses.filter((h) => h.status !== 'promoted'),
    verifiedFindings: investigation.verifiedFindings,
    notes: investigation.notes,
    followUpActions: investigation.followUpActions,
  };
}

export function exportReportCsv(report: IncidentReportModel): string {
  const esc = (v: unknown) => {
    const s = v === null || v === undefined ? '' : String(v);
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };

  const rows: string[][] = [
    ['SECTION', 'FIELD_OR_TIMESTAMP', 'SERVICE_OR_STATUS', 'SEVERITY_OR_TYPE', 'DETAIL'],
    ['SUMMARY', 'Title', report.investigation.status, report.investigation.severity, report.investigation.title],
    ['SUMMARY', 'Dataset', report.datasetInfo.source, report.datasetInfo.format, report.datasetInfo.name],
    ['SUMMARY', 'Window', report.investigation.startTime, report.investigation.endTime, report.investigation.description],
    ['STATS', 'Linked Events', `${report.errorStats.totalLinked}`, `${report.errorStats.errorRatePercent}% errors`, `CRITICAL=${report.errorStats.criticalCount}, ERROR=${report.errorStats.errorCount}, WARN=${report.errorStats.warnCount}`],
  ];

  for (const f of report.verifiedFindings) {
    rows.push(['VERIFIED_FINDING', f.verifiedAt, f.verifiedBy, 'CONFIRMED', f.summary]);
  }
  for (const h of report.unverifiedHypotheses) {
    rows.push(['HYPOTHESIS_UNVERIFIED', h.createdAt, h.status, 'UNVERIFIED', `${h.statement} — ${h.evidenceSummary}`]);
  }
  for (const a of report.relevantAnomalies) {
    rows.push(['ANOMALY', a.startTime, a.service, a.severity, `${a.title}: ${a.reason}`]);
  }
  for (const ev of report.linkedEvents) {
    rows.push(['TIMELINE_EVENT', ev.timestamp, ev.service, ev.level, `[${ev.id}] ${ev.message}`]);
  }
  for (const act of report.followUpActions) {
    rows.push(['FOLLOW_UP', act.done ? 'DONE' : 'OPEN', act.owner, 'ACTION', act.text]);
  }

  return rows.map((r) => r.map(esc).join(',')).join('\n');
}

export function downloadIncidentPdf(report: IncidentReportModel): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 42;
  const contentWidth = pageWidth - margin * 2;
  let y = 46;

  const ensureSpace = (needed: number) => {
    if (y + needed > pageHeight - 44) {
      doc.addPage();
      y = 46;
    }
  };

  const addSectionTitle = (title: string) => {
    ensureSpace(34);
    y += 10;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    doc.text(title, margin, y);
    y += 5;
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.7);
    doc.line(margin, y, pageWidth - margin, y);
    y += 14;
  };

  const addBodyLines = (text: string, fontSize = 9, mono = false, color: [number, number, number] = [30, 41, 59]) => {
    doc.setFont(mono ? 'courier' : 'helvetica', 'normal');
    doc.setFontSize(fontSize);
    doc.setTextColor(color[0], color[1], color[2]);
    const lines = doc.splitTextToSize(text, contentWidth);
    for (const line of lines) {
      ensureSpace(fontSize + 5);
      doc.text(line, margin, y);
      y += fontSize + 4;
    }
  };

  // Header Banner
  doc.setFillColor(15, 19, 25);
  doc.rect(0, 0, pageWidth, 88, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(236, 239, 244);
  doc.text('BLACKBOX  |  TECHNICAL INCIDENT INVESTIGATION REPORT', margin, 34);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(155, 164, 181);
  doc.text(report.investigation.title.slice(0, 88), margin, 54);
  doc.setFont('courier', 'normal');
  doc.setFontSize(8);
  doc.text(
    `Status: ${report.investigation.status}   Severity: ${report.investigation.severity}   Generated: ${report.generatedAt}`,
    margin,
    72
  );

  y = 108;

  // 1. Summary & Dataset Info
  addSectionTitle('1. Incident Summary & Dataset Provenance');
  addBodyLines(report.investigation.description || 'No incident description provided.');
  y += 4;
  addBodyLines(
    `Dataset: ${report.datasetInfo.name} (${report.datasetInfo.source === 'demo' ? 'Bundled Demo Data' : 'User Imported Data'}, ${report.datasetInfo.format.toUpperCase()}) | Total Dataset Events: ${report.datasetInfo.totalEvents} | Parse Warnings: ${report.datasetInfo.parseErrorCount}`,
    8.5,
    true,
    [71, 85, 105]
  );
  addBodyLines(
    `Investigation Window: ${report.investigation.startTime}  ->  ${report.investigation.endTime}`,
    8.5,
    true,
    [71, 85, 105]
  );

  // 2. Error Statistics & Affected Services
  addSectionTitle('2. Error Statistics & Affected Services');
  addBodyLines(
    `Linked Events: ${report.errorStats.totalLinked} | Critical: ${report.errorStats.criticalCount} | Errors: ${report.errorStats.errorCount} | Warnings: ${report.errorStats.warnCount} | Error Ratio: ${report.errorStats.errorRatePercent}%`,
    9,
    true
  );
  y += 4;
  if (report.affectedServices.length === 0) {
    addBodyLines('No affected services recorded.');
  } else {
    for (const svc of report.affectedServices) {
      addBodyLines(
        `• ${svc.service.padEnd(22)} events=${svc.eventCount}  errors=${svc.errorCount}  warns=${svc.warnCount}  avg_latency=${svc.avgLatencyMs !== null ? `${svc.avgLatencyMs}ms` : 'n/a'}`,
        8.5,
        true
      );
    }
  }

  // 3. Verified Findings (Confirmed)
  addSectionTitle('3. Verified Findings (Confirmed Evidence)');
  if (report.verifiedFindings.length === 0) {
    addBodyLines('No findings have been formally verified yet.');
  } else {
    for (const f of report.verifiedFindings) {
      addBodyLines(`[CONFIRMED] ${f.summary}`, 9, false, [15, 23, 42]);
      addBodyLines(
        `Verified by ${f.verifiedBy} at ${f.verifiedAt} | Supporting events: ${f.supportingEventIds.join(', ') || 'None specified'}`,
        8,
        true,
        [100, 116, 139]
      );
      y += 3;
    }
  }

  // 4. Root-Cause Hypotheses (Explicitly Unverified)
  addSectionTitle('4. Root-Cause Hypotheses (Unverified — Not Confirmed Root Cause)');
  if (report.unverifiedHypotheses.length === 0) {
    addBodyLines('No open unverified hypotheses recorded.');
  } else {
    for (const h of report.unverifiedHypotheses) {
      addBodyLines(`[HYPOTHESIS - ${h.status.toUpperCase()}] ${h.statement}`, 9, false, [120, 53, 15]);
      if (h.evidenceSummary) {
        addBodyLines(`Notes: ${h.evidenceSummary}`, 8.5, false, [71, 85, 105]);
      }
      y += 3;
    }
  }

  // 5. Trace Analysis
  addSectionTitle('5. Trace Analysis');
  if (report.traceAnalysis.traces.length === 0) {
    addBodyLines(
      `No distributed traces could be reconstructed (${report.traceAnalysis.untracedCount} linked events lacked trace_id metadata).`
    );
  } else {
    for (const tr of report.traceAnalysis.traces.slice(0, 8)) {
      addBodyLines(
        `${tr.traceId} | duration=${tr.totalDurationMs}ms | spans=${tr.events.length} | errors=${tr.errorCount} | path=${tr.services.join(' -> ')}`,
        8.5,
        true
      );
    }
    if (report.traceAnalysis.untracedCount > 0) {
      addBodyLines(
        `Note: ${report.traceAnalysis.untracedCount} linked events lacked trace_id and were excluded from trace reconstruction.`,
        8,
        false,
        [100, 116, 139]
      );
    }
  }

  // 6. Statistical Anomalies
  addSectionTitle('6. Detected Statistical Anomalies (Heuristic / Statistical)');
  if (report.relevantAnomalies.length === 0) {
    addBodyLines('No statistical anomalies matched the affected services under current thresholds.');
  } else {
    for (const a of report.relevantAnomalies.slice(0, 10)) {
      addBodyLines(`[${a.severity.toUpperCase()}] ${a.title} (${a.method})`, 9, false, [15, 23, 42]);
      addBodyLines(`${a.reason} | Supporting events: ${a.eventCount}`, 8, true, [71, 85, 105]);
      y += 2;
    }
  }

  // 7. Timeline of Relevant Events
  addSectionTitle('7. Relevant Event Timeline');
  if (report.linkedEvents.length === 0) {
    addBodyLines('No events linked to this report.');
  } else {
    for (const ev of report.linkedEvents.slice(0, 30)) {
      addBodyLines(
        `${ev.timestamp} | ${ev.level.padEnd(8)} | ${ev.service.padEnd(18)} | ${ev.message}`,
        8,
        true
      );
    }
    if (report.linkedEvents.length > 30) {
      addBodyLines(`... ${report.linkedEvents.length - 30} additional events omitted from PDF summary (export CSV for complete list).`, 8, false, [100, 116, 139]);
    }
  }

  // 8. Investigation Notes & Follow-Up Actions
  addSectionTitle('8. Investigation Notes & Recommended Follow-Up Actions');
  if (report.notes.length > 0) {
    for (const n of report.notes) {
      addBodyLines(`${n.timestamp} (${n.author}): ${n.content}`, 8.5);
    }
    y += 6;
  }
  if (report.followUpActions.length === 0) {
    addBodyLines('No follow-up actions recorded.');
  } else {
    for (const act of report.followUpActions) {
      addBodyLines(`[${act.done ? 'DONE' : 'OPEN'}] ${act.text} (Owner: ${act.owner})`, 9);
    }
  }

  const safeSlug = report.investigation.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 48);
  doc.save(`blackbox-incident-report-${safeSlug || 'export'}.pdf`);
}
