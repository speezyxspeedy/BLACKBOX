export type SeverityLevel = 'DEBUG' | 'INFO' | 'WARN' | 'ERROR' | 'CRITICAL';

export type NavView =
  | 'overview'
  | 'investigation'
  | 'explorer'
  | 'timeline'
  | 'traces'
  | 'dependencies'
  | 'anomalies'
  | 'incidents'
  | 'datasets'
  | 'settings';

export interface NormalizedEvent {
  id: string;
  timestamp: string; // ISO-8601 UTC string
  timestampMs: number;
  service: string;
  level: SeverityLevel;
  message: string;
  trace_id: string | null;
  request_id: string | null;
  duration_ms: number | null;
  metadata: Record<string, unknown>;
  raw: unknown;
  sourceIndex: number;
  isDuplicate?: boolean;
  redactedFields?: string[];
}

export interface ParseErrorRecord {
  rowIndex: number;
  reason: string;
  rawSnippet: string;
}

export interface FieldMapping {
  id?: string;
  timestamp: string;
  service: string;
  level: string;
  message: string;
  trace_id?: string;
  request_id?: string;
  duration_ms?: string;
}

export interface MissingFieldSummary {
  timestamp: number;
  service: number;
  level: number;
  message: number;
  trace_id: number;
  request_id: number;
  duration_ms: number;
}

export interface ParseResult {
  format: 'csv' | 'json' | 'jsonl';
  detectedColumns: string[];
  suggestedMapping: FieldMapping;
  rawRows: Record<string, unknown>[];
  events: NormalizedEvent[];
  parseErrors: ParseErrorRecord[];
  duplicateCount: number;
  missingFields: MissingFieldSummary;
  redactedSecretCount: number;
}

export interface Dataset {
  id: string;
  name: string;
  description: string;
  source: 'demo' | 'imported';
  format: 'csv' | 'json' | 'jsonl' | 'demo';
  rawFileName: string;
  createdAt: string;
  events: NormalizedEvent[];
  parseErrors: ParseErrorRecord[];
  duplicateCount: number;
  missingFields: MissingFieldSummary;
  fieldMapping?: FieldMapping;
  redactedSecretCount?: number;
}

export interface EventFilterState {
  search: string;
  services: string[];
  levels: SeverityLevel[];
  startTime: string;
  endTime: string;
  traceId: string;
  sortBy: 'timestamp' | 'service' | 'level' | 'duration_ms';
  sortDir: 'asc' | 'desc';
}

export interface TraceSpan {
  event: NormalizedEvent;
  offsetMs: number;
  durationMs: number;
  depth: number;
}

export interface TraceSummary {
  traceId: string;
  events: NormalizedEvent[];
  spans: TraceSpan[];
  services: string[];
  startTime: string;
  endTime: string;
  startMs: number;
  endMs: number;
  totalDurationMs: number;
  errorCount: number;
  warnCount: number;
  requestIds: string[];
  rootService: string;
  hasErrors: boolean;
}

export interface ServiceNodeMetrics {
  service: string;
  eventCount: number;
  errorCount: number;
  warnCount: number;
  errorRate: number;
  avgLatencyMs: number | null;
  p95LatencyMs: number | null;
  maxLatencyMs: number | null;
  traceIds: string[];
}

export interface ServiceEdgeMetrics {
  id: string;
  source: string;
  target: string;
  callCount: number;
  errorCount: number;
  avgLatencyMs: number | null;
  basis: 'metadata' | 'inferred_trace';
  basisDetail: string;
  sampleTraceIds: string[];
}

export interface DependencyGraphData {
  nodes: ServiceNodeMetrics[];
  edges: ServiceEdgeMetrics[];
  hasVerifiedEdges: boolean;
  hasInferredEdges: boolean;
  unconnectedReason?: string;
}

export type AnomalyType =
  | 'error_rate_spike'
  | 'latency_surge'
  | 'volume_change'
  | 'repeated_error_pattern'
  | 'abnormal_service_failure';

export interface AnomalyDetectionConfig {
  zScoreThreshold: number;
  bucketSizeSec: number;
  repeatedErrorThreshold: number;
  serviceFailureRateThreshold: number;
}

export interface DetectedAnomaly {
  id: string;
  type: AnomalyType;
  title: string;
  service: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  confidence: 'low' | 'moderate' | 'high';
  method: string;
  reason: string;
  startTime: string;
  endTime: string;
  eventCount: number;
  relatedEventIds: string[];
  observedValue: number;
  baselineMean: number;
  baselineStdDev: number;
  zScore: number | null;
  unit: string;
}

export type InvestigationStatus = 'Open' | 'Investigating' | 'Identified' | 'Resolved';

export interface InvestigationNote {
  id: string;
  author: string;
  timestamp: string;
  content: string;
}

export interface InvestigationHypothesis {
  id: string;
  statement: string;
  evidenceSummary: string;
  status: 'unverified' | 'testing' | 'refuted' | 'promoted';
  createdAt: string;
}

export interface VerifiedFinding {
  id: string;
  summary: string;
  supportingEventIds: string[];
  verifiedBy: string;
  verifiedAt: string;
}

export interface IncidentActivityEntry {
  id: string;
  timestamp: string;
  actor: string;
  action: string;
}

export interface Investigation {
  id: string;
  title: string;
  description: string;
  datasetId: string;
  status: InvestigationStatus;
  severity: 'SEV-1' | 'SEV-2' | 'SEV-3' | 'SEV-4';
  startTime: string;
  endTime: string;
  selectedEventIds: string[];
  relatedServices: string[];
  traceIds: string[];
  notes: InvestigationNote[];
  hypotheses: InvestigationHypothesis[];
  verifiedFindings: VerifiedFinding[];
  followUpActions: { id: string; text: string; owner: string; done: boolean }[];
  activityLog: IncidentActivityEntry[];
  workflowStepCompleted: number[];
  isDemo?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AppSettings {
  investigatorName: string;
  investigatorRole: string;
  timezone: 'UTC' | 'local';
  compactRows: boolean;
  redactSecrets: boolean;
  anomalyConfig: AnomalyDetectionConfig;
}

export interface AppNotification {
  id: string;
  title: string;
  detail: string;
  category: 'anomaly' | 'parse' | 'investigation' | 'system';
  timestamp: string;
  read: boolean;
  targetView?: NavView;
  targetId?: string;
}
