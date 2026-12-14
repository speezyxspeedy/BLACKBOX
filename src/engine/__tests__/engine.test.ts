import { describe, expect, it } from 'vitest';
import {
  DEFAULT_ANOMALY_CONFIG,
  computeZScore,
  detectAnomalies,
} from '../anomalyEngine';
import {
  createCheckoutOutageDemoDataset,
  createInitialDemoInvestigations,
} from '../demoDataset';
import { buildDependencyGraph } from '../dependencyEngine';
import {
  filterAndSortEvents,
  normalizeSeverity,
  normalizeTimestamp,
  parseCsvText,
  parseImportFile,
  parseJsonOrJsonlText,
} from '../parser';
import { buildIncidentReportModel, exportReportCsv } from '../reportGenerator';
import { analyzeTraces, sortEventsChronologically } from '../traceEngine';

describe('BLACKBOX Core Investigation Engine', () => {
  it('1. Parses CSV with quoted fields and reports malformed column mismatches without dropping errors silently', () => {
    const csv = [
      'timestamp,service,level,message,trace_id,duration_ms',
      '2026-12-14T10:00:00Z,payment-api,ERROR,"Timeout, retrying ""pool""",trace-1,2500',
      '2026-12-14T10:00:01Z,malformed-row-only-two-cols',
      '2026-12-14T10:00:02Z,api-gateway,INFO,Request ok,trace-1,45',
    ].join('\n');

    const raw = parseCsvText(csv);
    expect(raw.headers).toEqual(['timestamp', 'service', 'level', 'message', 'trace_id', 'duration_ms']);
    expect(raw.rows.length).toBe(2);
    expect(raw.rows[0].data.message).toBe('Timeout, retrying "pool"');
    expect(raw.errors.length).toBe(1);
    expect(raw.errors[0].rowIndex).toBe(3);

    const parsed = parseImportFile('incident.csv', csv);
    expect(parsed.events.length).toBe(2);
    expect(parsed.parseErrors.length).toBe(1);
  });

  it('2. Parses JSON arrays, wrapped JSON objects, and JSONL while reporting malformed JSONL lines', () => {
    const jsonArr = JSON.stringify([
      { timestamp: '2026-12-14T10:00:00Z', service: 'auth', level: 'INFO', message: 'ok' },
      { timestamp: '2026-12-14T10:00:02Z', service: 'auth', level: 'ERROR', message: 'Bearer secretToken123 failed' },
    ]);
    const resJson = parseImportFile('logs.json', jsonArr, undefined, { redactSecrets: true });
    expect(resJson.format).toBe('json');
    expect(resJson.events.length).toBe(2);
    expect(resJson.events[1].message).toContain('Bearer [REDACTED]');
    expect(resJson.redactedSecretCount).toBeGreaterThan(0);

    const jsonl = [
      '{"ts":"2026-12-14T10:01:00Z","app":"checkout","sev":"WARN","msg":"Slow query","elapsed_ms":420}',
      '{broken json line',
      '{"ts":"2026-12-14T10:01:05Z","app":"checkout","sev":"FATAL","msg":"Crash","elapsed_ms":1200}',
    ].join('\n');
    const rawJsonl = parseJsonOrJsonlText(jsonl, 'jsonl');
    expect(rawJsonl.format).toBe('jsonl');
    expect(rawJsonl.rows.length).toBe(2);
    expect(rawJsonl.errors.length).toBe(1);
    expect(rawJsonl.errors[0].rowIndex).toBe(2);

    const parsedJsonl = parseImportFile('stream.jsonl', jsonl);
    expect(parsedJsonl.events.length).toBe(2);
    expect(parsedJsonl.events[1].level).toBe('CRITICAL');
  });

  it('3. Normalizes ISO, space-separated UTC, epoch seconds, and epoch milliseconds consistently', () => {
    const iso = normalizeTimestamp('2026-12-14T10:20:00Z');
    expect(iso.valid).toBe(true);
    expect(iso.iso).toBe('2026-12-14T10:20:00.000Z');

    const spaceUtc = normalizeTimestamp('2026-12-14 10:20:00');
    expect(spaceUtc.valid).toBe(true);
    expect(spaceUtc.iso).toBe('2026-12-14T10:20:00.000Z');

    const epochSec = normalizeTimestamp(1765707600);
    expect(epochSec.valid).toBe(true);
    expect(epochSec.ms).toBe(1765707600 * 1000);

    const epochMs = normalizeTimestamp('1765707600500');
    expect(epochMs.valid).toBe(true);
    expect(epochMs.ms).toBe(1765707600500);

    const bad = normalizeTimestamp('not-a-timestamp');
    expect(bad.valid).toBe(false);
  });

  it('4. Normalizes heterogeneous severity labels accurately', () => {
    expect(normalizeSeverity('fatal').level).toBe('CRITICAL');
    expect(normalizeSeverity('err').level).toBe('ERROR');
    expect(normalizeSeverity('WARNING').level).toBe('WARN');
    expect(normalizeSeverity('inf').level).toBe('INFO');
    expect(normalizeSeverity('trace').level).toBe('DEBUG');
    expect(normalizeSeverity('').valid).toBe(false);
  });

  it('5. Detects duplicate events accurately and supports optional deduplication', () => {
    const csv = [
      'timestamp,service,level,message,trace_id,request_id',
      '2026-12-14T10:00:00Z,payment-api,ERROR,DB timeout,tr-1,req-1',
      '2026-12-14T10:00:00Z,payment-api,ERROR,DB timeout,tr-1,req-1',
      '2026-12-14T10:00:05Z,payment-api,INFO,Recovered,tr-2,req-2',
    ].join('\n');

    const keepDups = parseImportFile('dups.csv', csv, undefined, { deduplicate: false });
    expect(keepDups.duplicateCount).toBe(1);
    expect(keepDups.events.length).toBe(3);

    const dropDups = parseImportFile('dups.csv', csv, undefined, { deduplicate: true });
    expect(dropDups.duplicateCount).toBe(1);
    expect(dropDups.events.length).toBe(2);
  });

  it('6. Filters and sorts events across search, service, severity, trace_id, and time range', () => {
    const ds = createCheckoutOutageDemoDataset();
    const filtered = filterAndSortEvents(ds.events, {
      search: 'timeout',
      services: ['payment-api'],
      levels: ['CRITICAL', 'ERROR'],
      startTime: '2026-12-14T09:50:00Z',
      endTime: '2026-12-14T10:05:00Z',
      traceId: 'trace-inc-',
      sortBy: 'duration_ms',
      sortDir: 'desc',
    });

    expect(filtered.length).toBeGreaterThan(5);
    expect(filtered.every((e) => e.service === 'payment-api')).toBe(true);
    expect(filtered.every((e) => e.level === 'ERROR' || e.level === 'CRITICAL')).toBe(true);
    for (let i = 1; i < filtered.length; i++) {
      expect((filtered[i - 1].duration_ms ?? -1) >= (filtered[i].duration_ms ?? -1)).toBe(true);
    }
  });

  it('7. Groups distributed traces accurately and tracks untraced events separately', () => {
    const ds = createCheckoutOutageDemoDataset();
    const traceRes = analyzeTraces(ds.events);

    expect(traceRes.traces.length).toBeGreaterThan(20);
    expect(traceRes.untracedEvents.length).toBeGreaterThan(0);
    expect(traceRes.coveragePercent).toBeGreaterThan(90);

    const incTrace = traceRes.traces.find((t) => t.traceId === 'trace-inc-105');
    expect(incTrace).toBeDefined();
    expect(incTrace!.hasErrors).toBe(true);
    expect(incTrace!.services).toContain('payment-api');
    expect(incTrace!.spans[0].offsetMs).toBe(0);
  });

  it('8. Orders timeline events strictly chronologically regardless of input order', () => {
    const ds = createCheckoutOutageDemoDataset();
    const reversed = [...ds.events].reverse();
    const ordered = sortEventsChronologically(reversed);
    for (let i = 1; i < ordered.length; i++) {
      expect(ordered[i].timestampMs >= ordered[i - 1].timestampMs).toBe(true);
    }
  });

  it('9. Detects real Z-score error spikes, latency surges, and repeated patterns on demo outage data', () => {
    expect(computeZScore(10, 2, 2)).toBe(4);
    expect(computeZScore(5, 5, 0)).toBeNull();

    const ds = createCheckoutOutageDemoDataset();
    const result = detectAnomalies(ds.events, DEFAULT_ANOMALY_CONFIG);
    expect(result.anomalies.length).toBeGreaterThan(3);

    const types = new Set(result.anomalies.map((a) => a.type));
    expect(types.has('error_rate_spike') || types.has('abnormal_service_failure')).toBe(true);
    expect(types.has('latency_surge')).toBe(true);
    expect(types.has('repeated_error_pattern')).toBe(true);

    // Dependency graph should separate verified metadata edges from inferred trace edges
    const graph = buildDependencyGraph(ds.events);
    expect(graph.hasVerifiedEdges).toBe(true);
    expect(graph.hasInferredEdges).toBe(true);
  });

  it('10. Generates structured incident report keeping unverified hypotheses separate from verified findings', () => {
    const ds = createCheckoutOutageDemoDataset();
    const invs = createInitialDemoInvestigations(ds);
    const { anomalies } = detectAnomalies(ds.events, DEFAULT_ANOMALY_CONFIG);
    const report = buildIncidentReportModel(invs[0], ds, anomalies);

    expect(report.datasetInfo.source).toBe('demo');
    expect(report.verifiedFindings.length).toBeGreaterThan(0);
    expect(report.unverifiedHypotheses.length).toBeGreaterThan(0);
    expect(report.linkedEvents.length).toBeGreaterThan(0);

    const csvOut = exportReportCsv(report);
    expect(csvOut).toContain('VERIFIED_FINDING');
    expect(csvOut).toContain('HYPOTHESIS_UNVERIFIED');
    expect(csvOut).toContain('TIMELINE_EVENT');
  });
});
