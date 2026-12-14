import {
  AnomalyDetectionConfig,
  DetectedAnomaly,
  NormalizedEvent,
} from '../types/blackbox';

export const DEFAULT_ANOMALY_CONFIG: AnomalyDetectionConfig = {
  zScoreThreshold: 2.0,
  bucketSizeSec: 120,
  repeatedErrorThreshold: 4,
  serviceFailureRateThreshold: 18,
};

export function mean(values: number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

export function stdDev(values: number[], avg?: number): number {
  if (values.length < 2) return 0;
  const m = avg ?? mean(values);
  const variance = values.reduce((acc, v) => acc + (v - m) ** 2, 0) / values.length;
  return Math.sqrt(variance);
}

export function computeZScore(value: number, baselineMean: number, baselineStd: number): number | null {
  if (baselineStd <= 1e-9) return null;
  return (value - baselineMean) / baselineStd;
}

function classifyByZScore(z: number): {
  severity: 'low' | 'medium' | 'high' | 'critical';
  confidence: 'low' | 'moderate' | 'high';
} {
  const abs = Math.abs(z);
  if (abs >= 4.0) return { severity: 'critical', confidence: 'high' };
  if (abs >= 3.0) return { severity: 'high', confidence: 'high' };
  if (abs >= 2.2) return { severity: 'medium', confidence: 'moderate' };
  return { severity: 'low', confidence: 'low' };
}

function normalizeMessagePattern(msg: string): string {
  return msg
    .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, '<uuid>')
    .replace(/\b(trace|req|tx|order|usr|conn)[-_][A-Za-z0-9-]+\b/gi, '$1-<id>')
    .replace(/\b\d+(\.\d+)?\s*(ms|s|kb|mb|gb|%)\b/gi, '<num>$2')
    .replace(/\b\d{3,}\b/g, '<num>')
    .trim();
}

export interface TimeBucketStat {
  bucketStartMs: number;
  bucketEndMs: number;
  label: string;
  total: number;
  errors: number;
  warnings: number;
  info: number;
  errorRate: number;
  avgLatencyMs: number | null;
  events: NormalizedEvent[];
}

export function buildTimeBuckets(
  events: NormalizedEvent[],
  bucketSizeSec: number
): TimeBucketStat[] {
  if (events.length === 0) return [];
  const sorted = [...events].sort((a, b) => a.timestampMs - b.timestampMs);
  const bucketMs = Math.max(10, bucketSizeSec) * 1000;
  const minMs = Math.floor(sorted[0].timestampMs / bucketMs) * bucketMs;
  const maxMs = Math.floor(sorted[sorted.length - 1].timestampMs / bucketMs) * bucketMs;

  // Guard against extreme multi-year spans producing huge bucket counts
  const rawBucketCount = Math.floor((maxMs - minMs) / bucketMs) + 1;
  const effectiveBucketMs =
    rawBucketCount > 240 ? Math.ceil((maxMs - minMs) / 120) || bucketMs : bucketMs;
  const startOrigin = Math.floor(sorted[0].timestampMs / effectiveBucketMs) * effectiveBucketMs;
  const bucketCount = Math.min(
    240,
    Math.max(1, Math.floor((sorted[sorted.length - 1].timestampMs - startOrigin) / effectiveBucketMs) + 1)
  );

  const buckets: TimeBucketStat[] = [];
  for (let i = 0; i < bucketCount; i++) {
    const bStart = startOrigin + i * effectiveBucketMs;
    const bEnd = bStart + effectiveBucketMs;
    const d = new Date(bStart);
    buckets.push({
      bucketStartMs: bStart,
      bucketEndMs: bEnd,
      label: d.toISOString().slice(11, 16),
      total: 0,
      errors: 0,
      warnings: 0,
      info: 0,
      errorRate: 0,
      avgLatencyMs: null,
      events: [],
    });
  }

  for (const ev of sorted) {
    const idx = Math.min(
      buckets.length - 1,
      Math.max(0, Math.floor((ev.timestampMs - startOrigin) / effectiveBucketMs))
    );
    const b = buckets[idx];
    b.events.push(ev);
    b.total++;
    if (ev.level === 'ERROR' || ev.level === 'CRITICAL') b.errors++;
    else if (ev.level === 'WARN') b.warnings++;
    else b.info++;
  }

  for (const b of buckets) {
    b.errorRate = b.total > 0 ? Math.round((b.errors / b.total) * 1000) / 10 : 0;
    const lats = b.events.map((e) => e.duration_ms).filter((v): v is number => v !== null);
    b.avgLatencyMs = lats.length > 0 ? Math.round(mean(lats) * 10) / 10 : null;
  }

  return buckets;
}

export function detectAnomalies(
  events: NormalizedEvent[],
  config: AnomalyDetectionConfig = DEFAULT_ANOMALY_CONFIG
): {
  anomalies: DetectedAnomaly[];
  buckets: TimeBucketStat[];
  insufficientDataReason?: string;
} {
  const buckets = buildTimeBuckets(events, config.bucketSizeSec);

  if (events.length < 6) {
    return {
      anomalies: [],
      buckets,
      insufficientDataReason: `Only ${events.length} event(s) available. At least 6 events are required to establish a statistical baseline for Z-score and rolling threshold detection.`,
    };
  }

  const anomalies: DetectedAnomaly[] = [];
  let seq = 1;

  // 1. Error-rate spikes across time buckets (Z-score on bucket error counts & rates)
  if (buckets.length >= 3) {
    const errorCounts = buckets.map((b) => b.errors);
    const avgErr = mean(errorCounts);
    const sdErr = stdDev(errorCounts, avgErr);

    for (const b of buckets) {
      if (b.errors < 2) continue;
      const z = computeZScore(b.errors, avgErr, sdErr);
      if (z !== null && z >= config.zScoreThreshold) {
        const cls = classifyByZScore(z);
        const errEvents = b.events.filter((e) => e.level === 'ERROR' || e.level === 'CRITICAL');
        const topService = getDominantService(errEvents);
        anomalies.push({
          id: `anom-${seq++}`,
          type: 'error_rate_spike',
          title: `Error spike in ${topService} (${b.errors} errors in window)`,
          service: topService,
          severity: cls.severity,
          confidence: cls.confidence,
          method: `Bucket Z-Score (threshold >= ${config.zScoreThreshold.toFixed(1)}σ)`,
          reason: `Observed ${b.errors} error events (${b.errorRate}% error rate) compared to moving baseline μ=${avgErr.toFixed(2)}, σ=${sdErr.toFixed(2)} (Z=${z.toFixed(2)}).`,
          startTime: new Date(b.bucketStartMs).toISOString(),
          endTime: new Date(b.bucketEndMs).toISOString(),
          eventCount: errEvents.length,
          relatedEventIds: errEvents.map((e) => e.id),
          observedValue: b.errors,
          baselineMean: Math.round(avgErr * 100) / 100,
          baselineStdDev: Math.round(sdErr * 100) / 100,
          zScore: Math.round(z * 100) / 100,
          unit: 'errors/window',
        });
      }
    }

    // 2. Unusual event-volume changes (Z-score on total event volume per bucket)
    const totals = buckets.map((b) => b.total);
    const avgVol = mean(totals);
    const sdVol = stdDev(totals, avgVol);
    for (const b of buckets) {
      const z = computeZScore(b.total, avgVol, sdVol);
      if (z !== null && Math.abs(z) >= config.zScoreThreshold + 0.25 && b.total >= 5) {
        const cls = classifyByZScore(z);
        const direction = z > 0 ? 'surge' : 'drop';
        const topService = getDominantService(b.events);
        anomalies.push({
          id: `anom-${seq++}`,
          type: 'volume_change',
          title: `Event volume ${direction} (${b.total} events)`,
          service: topService,
          severity: cls.severity,
          confidence: cls.confidence,
          method: `Rolling Volume Z-Score (|Z| >= ${(config.zScoreThreshold + 0.25).toFixed(2)}σ)`,
          reason: `Window recorded ${b.total} events versus dataset bucket mean μ=${avgVol.toFixed(1)}, σ=${sdVol.toFixed(1)} (Z=${z.toFixed(2)}).`,
          startTime: new Date(b.bucketStartMs).toISOString(),
          endTime: new Date(b.bucketEndMs).toISOString(),
          eventCount: b.events.length,
          relatedEventIds: b.events.map((e) => e.id),
          observedValue: b.total,
          baselineMean: Math.round(avgVol * 100) / 100,
          baselineStdDev: Math.round(sdVol * 100) / 100,
          zScore: Math.round(z * 100) / 100,
          unit: 'events/window',
        });
      }
    }
  }

  // 3. Sudden latency increases per service (Z-score over service duration_ms)
  const byService = new Map<string, NormalizedEvent[]>();
  for (const ev of events) {
    const list = byService.get(ev.service) || [];
    list.push(ev);
    byService.set(ev.service, list);
  }

  for (const [service, svcEvents] of byService.entries()) {
    const withDur = svcEvents.filter((e) => e.duration_ms !== null);
    if (withDur.length < 5) continue;

    // Use lower 75% as robust baseline so extreme incident spikes don't mask themselves
    const sortedDur = withDur.map((e) => e.duration_ms!).sort((a, b) => a - b);
    const baselineCut = Math.max(4, Math.floor(sortedDur.length * 0.7));
    const baselineSample = sortedDur.slice(0, baselineCut);
    const baseMean = mean(baselineSample);
    const baseSd = Math.max(stdDev(baselineSample, baseMean), baseMean * 0.15, 5);

    const outliers = withDur.filter((e) => {
      const z = computeZScore(e.duration_ms!, baseMean, baseSd);
      return z !== null && z >= config.zScoreThreshold + 0.5 && e.duration_ms! > baseMean * 2.2;
    });

    if (outliers.length >= 2) {
      const sortedOut = [...outliers].sort((a, b) => a.timestampMs - b.timestampMs);
      const maxVal = Math.max(...outliers.map((e) => e.duration_ms!));
      const peakZ = computeZScore(maxVal, baseMean, baseSd) ?? config.zScoreThreshold;
      const cls = classifyByZScore(peakZ);

      anomalies.push({
        id: `anom-${seq++}`,
        type: 'latency_surge',
        title: `Latency surge on ${service} (peak ${Math.round(maxVal)}ms)`,
        service,
        severity: cls.severity,
        confidence: cls.confidence,
        method: `Trimmed Baseline Z-Score (P70 baseline, Z >= ${(config.zScoreThreshold + 0.5).toFixed(1)}σ)`,
        reason: `${outliers.length} events exceeded ${service} latency baseline μ=${baseMean.toFixed(1)}ms, σ=${baseSd.toFixed(1)}ms with peak ${Math.round(maxVal)}ms (Z=${peakZ.toFixed(2)}).`,
        startTime: sortedOut[0].timestamp,
        endTime: sortedOut[sortedOut.length - 1].timestamp,
        eventCount: outliers.length,
        relatedEventIds: sortedOut.map((e) => e.id),
        observedValue: Math.round(maxVal * 10) / 10,
        baselineMean: Math.round(baseMean * 10) / 10,
        baselineStdDev: Math.round(baseSd * 10) / 10,
        zScore: Math.round(peakZ * 100) / 100,
        unit: 'ms',
      });
    }
  }

  // 4. Repeated error patterns (rolling threshold of normalized error signatures)
  const errorEvents = events.filter((e) => e.level === 'ERROR' || e.level === 'CRITICAL');
  const patternGroups = new Map<string, NormalizedEvent[]>();
  for (const ev of errorEvents) {
    const key = `${ev.service}::${normalizeMessagePattern(ev.message)}`;
    const list = patternGroups.get(key) || [];
    list.push(ev);
    patternGroups.set(key, list);
  }

  for (const [key, group] of patternGroups.entries()) {
    if (group.length >= config.repeatedErrorThreshold) {
      const sorted = [...group].sort((a, b) => a.timestampMs - b.timestampMs);
      const [service, pattern] = key.split('::');
      const severity =
        group.some((e) => e.level === 'CRITICAL') || group.length >= config.repeatedErrorThreshold * 2
          ? 'high'
          : 'medium';

      anomalies.push({
        id: `anom-${seq++}`,
        type: 'repeated_error_pattern',
        title: `Repeated failure pattern on ${service} (${group.length}x)`,
        service,
        severity,
        confidence: group.length >= config.repeatedErrorThreshold * 1.5 ? 'high' : 'moderate',
        method: `Rolling Pattern Frequency Threshold (>= ${config.repeatedErrorThreshold} identical normalized errors)`,
        reason: `Normalized error template "${pattern.slice(0, 96)}" repeated ${group.length} times between ${sorted[0].timestamp.slice(11, 19)} and ${sorted[sorted.length - 1].timestamp.slice(11, 19)} UTC.`,
        startTime: sorted[0].timestamp,
        endTime: sorted[sorted.length - 1].timestamp,
        eventCount: group.length,
        relatedEventIds: sorted.map((e) => e.id),
        observedValue: group.length,
        baselineMean: config.repeatedErrorThreshold,
        baselineStdDev: 0,
        zScore: null,
        unit: 'occurrences',
      });
    }
  }

  // 5. Services with abnormal failure frequency compared to peer services
  const serviceRates: { service: string; rate: number; errors: NormalizedEvent[]; total: number }[] = [];
  for (const [service, svcEvents] of byService.entries()) {
    if (svcEvents.length < 4) continue;
    const errs = svcEvents.filter((e) => e.level === 'ERROR' || e.level === 'CRITICAL');
    serviceRates.push({
      service,
      rate: (errs.length / svcEvents.length) * 100,
      errors: errs,
      total: svcEvents.length,
    });
  }

  if (serviceRates.length >= 2) {
    const rateValues = serviceRates.map((s) => s.rate);
    const meanRate = mean(rateValues);
    const sdRate = stdDev(rateValues, meanRate);

    for (const sr of serviceRates) {
      if (sr.errors.length < 3) continue;
      const z = computeZScore(sr.rate, meanRate, sdRate);
      const exceedsThreshold = sr.rate >= config.serviceFailureRateThreshold;
      const exceedsZ = z !== null && z >= 1.5;

      if (exceedsThreshold && (exceedsZ || sr.rate >= config.serviceFailureRateThreshold * 1.5)) {
        const sortedErrs = [...sr.errors].sort((a, b) => a.timestampMs - b.timestampMs);
        anomalies.push({
          id: `anom-${seq++}`,
          type: 'abnormal_service_failure',
          title: `Elevated failure ratio in ${sr.service} (${sr.rate.toFixed(1)}%)`,
          service: sr.service,
          severity: sr.rate >= 35 ? 'critical' : 'high',
          confidence: sr.total >= 10 ? 'high' : 'moderate',
          method: `Cross-Service Failure Rate Comparison (threshold >= ${config.serviceFailureRateThreshold}%)`,
          reason: `${sr.service} failed on ${sr.errors.length}/${sr.total} events (${sr.rate.toFixed(1)}%), compared to fleet average μ=${meanRate.toFixed(1)}%, σ=${sdRate.toFixed(1)}%.`,
          startTime: sortedErrs[0].timestamp,
          endTime: sortedErrs[sortedErrs.length - 1].timestamp,
          eventCount: sr.errors.length,
          relatedEventIds: sortedErrs.map((e) => e.id),
          observedValue: Math.round(sr.rate * 10) / 10,
          baselineMean: Math.round(meanRate * 10) / 10,
          baselineStdDev: Math.round(sdRate * 10) / 10,
          zScore: z !== null ? Math.round(z * 100) / 100 : null,
          unit: '% error rate',
        });
      }
    }
  }

  const severityOrder = { critical: 0, high: 1, medium: 2, low: 3 };
  anomalies.sort((a, b) => severityOrder[a.severity] - severityOrder[b.severity] || b.eventCount - a.eventCount);

  return { anomalies, buckets };
}

function getDominantService(events: NormalizedEvent[]): string {
  const counts = new Map<string, number>();
  for (const e of events) {
    counts.set(e.service, (counts.get(e.service) || 0) + 1);
  }
  let top = 'multiple-services';
  let max = 0;
  for (const [svc, c] of counts.entries()) {
    if (c > max) {
      max = c;
      top = svc;
    }
  }
  return top;
}
