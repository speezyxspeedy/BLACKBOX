import {
  EventFilterState,
  FieldMapping,
  MissingFieldSummary,
  NormalizedEvent,
  ParseErrorRecord,
  ParseResult,
  SeverityLevel,
} from '../types/blackbox';

const SECRET_PATTERNS: { name: string; regex: RegExp; replacement: string }[] = [
  {
    name: 'bearer_token',
    regex: /Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi,
    replacement: 'Bearer [REDACTED]',
  },
  {
    name: 'api_key_assignment',
    regex: /\b(api[_-]?key|secret|token|password|passwd|auth[_-]?token)\s*[:=]\s*["']?[^\s"',;}]+["']?/gi,
    replacement: '$1=[REDACTED]',
  },
  {
    name: 'stripe_like_key',
    regex: /\b(sk|pk)_(live|test)_[A-Za-z0-9]{12,}\b/g,
    replacement: '[REDACTED_KEY]',
  },
  {
    name: 'aws_access_key',
    regex: /\bAKIA[0-9A-Z]{16}\b/g,
    replacement: '[REDACTED_AWS_KEY]',
  },
];

export function redactSecretsInString(input: string): { value: string; redacted: boolean } {
  let out = input;
  let redacted = false;
  for (const pattern of SECRET_PATTERNS) {
    pattern.regex.lastIndex = 0;
    if (pattern.regex.test(out)) {
      redacted = true;
      pattern.regex.lastIndex = 0;
      out = out.replace(pattern.regex, pattern.replacement);
    }
  }
  return { value: out, redacted };
}

export function redactSecretsInObject(
  obj: Record<string, unknown>
): { value: Record<string, unknown>; redactedKeys: string[] } {
  const redactedKeys: string[] = [];
  const sensitiveKeyRegex = /(password|passwd|secret|token|authorization|api[_-]?key|cookie|credential)/i;

  const walk = (input: unknown, keyPath: string): unknown => {
    if (typeof input === 'string') {
      if (sensitiveKeyRegex.test(keyPath)) {
        redactedKeys.push(keyPath);
        return '[REDACTED]';
      }
      const res = redactSecretsInString(input);
      if (res.redacted) {
        redactedKeys.push(keyPath);
      }
      return res.value;
    }
    if (Array.isArray(input)) {
      return input.map((item, idx) => walk(item, `${keyPath}[${idx}]`));
    }
    if (input && typeof input === 'object') {
      const record: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
        const nextPath = keyPath ? `${keyPath}.${k}` : k;
        record[k] = walk(v, nextPath);
      }
      return record;
    }
    return input;
  };

  const result = walk(obj, '') as Record<string, unknown>;
  return { value: result, redactedKeys };
}

export function normalizeSeverity(raw: unknown): { level: SeverityLevel; valid: boolean } {
  if (raw === null || raw === undefined || String(raw).trim() === '') {
    return { level: 'INFO', valid: false };
  }
  const s = String(raw).trim().toUpperCase();
  if (['CRITICAL', 'CRIT', 'FATAL', 'EMERG', 'EMERGENCY', 'ALERT', 'PANIC', 'SEV1', 'SEV-1'].includes(s)) {
    return { level: 'CRITICAL', valid: true };
  }
  if (['ERROR', 'ERR', 'SEVERE', 'FAIL', 'FAILED', 'EXCEPTION', '500', '5XX'].includes(s)) {
    return { level: 'ERROR', valid: true };
  }
  if (['WARN', 'WARNING', 'WRN', 'DEGRADED', '4XX'].includes(s)) {
    return { level: 'WARN', valid: true };
  }
  if (['INFO', 'INFORMATION', 'INF', 'NOTICE', 'OK', 'LOG', '200'].includes(s)) {
    return { level: 'INFO', valid: true };
  }
  if (['DEBUG', 'DBG', 'TRACE', 'VERBOSE', 'FINE'].includes(s)) {
    return { level: 'DEBUG', valid: true };
  }
  return { level: 'INFO', valid: false };
}

export function normalizeTimestamp(raw: unknown): { iso: string; ms: number; valid: boolean } {
  if (raw === null || raw === undefined || String(raw).trim() === '') {
    return { iso: '', ms: NaN, valid: false };
  }

  if (typeof raw === 'number' && Number.isFinite(raw)) {
    // Detect epoch seconds vs milliseconds
    const ms = raw < 1e11 ? raw * 1000 : raw;
    const d = new Date(ms);
    if (!Number.isNaN(d.getTime())) {
      return { iso: d.toISOString(), ms: d.getTime(), valid: true };
    }
  }

  const str = String(raw).trim();
  // Pure numeric epoch string
  if (/^\d{10,13}(\.\d+)?$/.test(str)) {
    const num = Number(str);
    const ms = num < 1e11 ? num * 1000 : num;
    const d = new Date(ms);
    if (!Number.isNaN(d.getTime())) {
      return { iso: d.toISOString(), ms: d.getTime(), valid: true };
    }
  }

  // Handle "YYYY-MM-DD HH:mm:ss(.sss)" without timezone -> treat as UTC consistently
  let candidate = str;
  if (/^\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}:\d{2}(\.\d+)?$/.test(str)) {
    candidate = str.replace(/\s+/, 'T') + 'Z';
  }

  const parsed = Date.parse(candidate);
  if (!Number.isNaN(parsed)) {
    return { iso: new Date(parsed).toISOString(), ms: parsed, valid: true };
  }

  return { iso: '', ms: NaN, valid: false };
}

export function parseCsvText(text: string): {
  headers: string[];
  rows: { rowIndex: number; data: Record<string, unknown> }[];
  errors: ParseErrorRecord[];
} {
  const errors: ParseErrorRecord[] = [];
  const rawRecords: string[][] = [];
  let currentField = '';
  let currentRow: string[] = [];
  let inQuotes = false;

  const cleanText = text.replace(/^\uFEFF/, ''); // Strip UTF-8 BOM

  for (let i = 0; i < cleanText.length; i++) {
    const ch = cleanText[i];
    const next = cleanText[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        currentField += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        currentField += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        currentRow.push(currentField);
        currentField = '';
      } else if (ch === '\r' && next === '\n') {
        currentRow.push(currentField);
        rawRecords.push(currentRow);
        currentRow = [];
        currentField = '';
        i++;
      } else if (ch === '\n' || ch === '\r') {
        currentRow.push(currentField);
        rawRecords.push(currentRow);
        currentRow = [];
        currentField = '';
      } else {
        currentField += ch;
      }
    }
  }

  if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField);
    rawRecords.push(currentRow);
  }

  if (inQuotes) {
    errors.push({
      rowIndex: rawRecords.length + 1,
      reason: 'Unterminated quoted string detected at end of CSV file.',
      rawSnippet: currentField.slice(0, 140),
    });
  }

  // Filter blank trailing lines
  const nonEmpty = rawRecords.filter((r) => !(r.length === 1 && r[0].trim() === ''));
  if (nonEmpty.length === 0) {
    errors.push({ rowIndex: 1, reason: 'CSV input contains no header or data rows.', rawSnippet: '' });
    return { headers: [], rows: [], errors };
  }

  const headers = nonEmpty[0].map((h, idx) => h.trim() || `column_${idx + 1}`);
  const rows: { rowIndex: number; data: Record<string, unknown> }[] = [];

  for (let i = 1; i < nonEmpty.length; i++) {
    const record = nonEmpty[i];
    const rowNumber = i + 1;

    if (record.length !== headers.length) {
      errors.push({
        rowIndex: rowNumber,
        reason: `Column count mismatch: expected ${headers.length} columns, found ${record.length}.`,
        rawSnippet: record.join(',').slice(0, 160),
      });
      // Still try to preserve partial data only if at least 2 fields match? No—keep malformed rows explicitly reported in errors rather than fabricating columns.
      continue;
    }

    const obj: Record<string, unknown> = {};
    for (let c = 0; c < headers.length; c++) {
      const val = record[c].trim();
      if (
        (val.startsWith('{') && val.endsWith('}')) ||
        (val.startsWith('[') && val.endsWith(']'))
      ) {
        try {
          obj[headers[c]] = JSON.parse(val);
        } catch {
          obj[headers[c]] = val;
        }
      } else {
        obj[headers[c]] = val;
      }
    }
    rows.push({ rowIndex: rowNumber, data: obj });
  }

  return { headers, rows, errors };
}

export function parseJsonOrJsonlText(
  text: string,
  hintFormat?: 'json' | 'jsonl'
): {
  format: 'json' | 'jsonl';
  headers: string[];
  rows: { rowIndex: number; data: Record<string, unknown> }[];
  errors: ParseErrorRecord[];
} {
  const trimmed = text.replace(/^\uFEFF/, '').trim();
  const errors: ParseErrorRecord[] = [];
  const rows: { rowIndex: number; data: Record<string, unknown> }[] = [];
  const keySet = new Set<string>();

  if (!trimmed) {
    errors.push({ rowIndex: 1, reason: 'Input file is empty.', rawSnippet: '' });
    return { format: hintFormat || 'json', headers: [], rows: [], errors };
  }

  const tryJsonWhole = hintFormat !== 'jsonl' && (trimmed.startsWith('[') || trimmed.startsWith('{'));
  if (tryJsonWhole) {
    try {
      const parsed = JSON.parse(trimmed);
      let items: unknown[] | null = null;
      if (Array.isArray(parsed)) {
        items = parsed;
      } else if (parsed && typeof parsed === 'object') {
        const obj = parsed as Record<string, unknown>;
        const containerKey = ['events', 'logs', 'records', 'data', 'items', 'entries'].find((k) =>
          Array.isArray(obj[k])
        );
        if (containerKey) {
          items = obj[containerKey] as unknown[];
        } else {
          // Single JSON event object
          items = [obj];
        }
      }

      if (items) {
        items.forEach((item, idx) => {
          if (item && typeof item === 'object' && !Array.isArray(item)) {
            const rec = item as Record<string, unknown>;
            Object.keys(rec).forEach((k) => keySet.add(k));
            rows.push({ rowIndex: idx + 1, data: rec });
          } else {
            errors.push({
              rowIndex: idx + 1,
              reason: `Expected JSON object at index ${idx}, got ${typeof item}.`,
              rawSnippet: String(item).slice(0, 140),
            });
          }
        });
        return { format: 'json', headers: Array.from(keySet), rows, errors };
      }
    } catch {
      // Fall through to JSONL line-by-line parsing if it contains multiple lines
      if (!trimmed.includes('\n')) {
        errors.push({
          rowIndex: 1,
          reason: 'Malformed JSON payload: unable to parse JSON document.',
          rawSnippet: trimmed.slice(0, 160),
        });
        return { format: 'json', headers: [], rows: [], errors };
      }
    }
  }

  // Parse as JSONL (newline-delimited JSON)
  const lines = trimmed.split(/\r?\n/);
  lines.forEach((line, idx) => {
    const clean = line.trim();
    if (!clean) return;
    try {
      const parsed = JSON.parse(clean);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const rec = parsed as Record<string, unknown>;
        Object.keys(rec).forEach((k) => keySet.add(k));
        rows.push({ rowIndex: idx + 1, data: rec });
      } else {
        errors.push({
          rowIndex: idx + 1,
          reason: `Line ${idx + 1} is valid JSON but not an object record.`,
          rawSnippet: clean.slice(0, 140),
        });
      }
    } catch (e) {
      errors.push({
        rowIndex: idx + 1,
        reason: `Invalid JSON syntax on line ${idx + 1}: ${(e as Error).message}`,
        rawSnippet: clean.slice(0, 160),
      });
    }
  });

  return { format: 'jsonl', headers: Array.from(keySet), rows, errors };
}

export function detectFieldMapping(columns: string[]): FieldMapping {
  const findCol = (candidates: string[]): string => {
    const lowerMap = new Map(columns.map((c) => [c.toLowerCase().trim(), c]));
    for (const candidate of candidates) {
      if (lowerMap.has(candidate)) return lowerMap.get(candidate)!;
    }
    for (const candidate of candidates) {
      const found = columns.find((c) => c.toLowerCase().includes(candidate));
      if (found) return found;
    }
    return '';
  };

  return {
    id: findCol(['id', 'event_id', 'eventid', 'log_id', 'uuid']),
    timestamp: findCol(['timestamp', '@timestamp', 'time', 'ts', 'created_at', 'datetime', 'date', 'logged_at']),
    service: findCol(['service', 'service_name', 'app', 'application', 'component', 'source', 'logger', 'host']),
    level: findCol(['level', 'severity', 'log_level', 'loglevel', 'status_level', 'priority', 'sev']),
    message: findCol(['message', 'msg', 'log', 'body', 'text', 'error', 'summary', 'description']),
    trace_id: findCol(['trace_id', 'traceid', 'trace', 'correlation_id', 'correlationid', 'x_trace_id']),
    request_id: findCol(['request_id', 'requestid', 'req_id', 'reqid', 'span_id', 'spanid']),
    duration_ms: findCol(['duration_ms', 'duration', 'latency_ms', 'latency', 'elapsed_ms', 'elapsed', 'response_time_ms', 'took_ms']),
  };
}

export function normalizeRecords(
  indexedRows: { rowIndex: number; data: Record<string, unknown> }[],
  mapping: FieldMapping,
  options: { deduplicate?: boolean; redactSecrets?: boolean } = {}
): {
  events: NormalizedEvent[];
  parseErrors: ParseErrorRecord[];
  duplicateCount: number;
  missingFields: MissingFieldSummary;
  redactedSecretCount: number;
} {
  const { deduplicate = false, redactSecrets = true } = options;
  const parseErrors: ParseErrorRecord[] = [];
  const events: NormalizedEvent[] = [];
  const seenSignatures = new Set<string>();
  let duplicateCount = 0;
  let redactedSecretCount = 0;

  const missingFields: MissingFieldSummary = {
    timestamp: 0,
    service: 0,
    level: 0,
    message: 0,
    trace_id: 0,
    request_id: 0,
    duration_ms: 0,
  };

  const mappedKeys = new Set(
    [
      mapping.id,
      mapping.timestamp,
      mapping.service,
      mapping.level,
      mapping.message,
      mapping.trace_id,
      mapping.request_id,
      mapping.duration_ms,
    ].filter(Boolean) as string[]
  );

  for (let i = 0; i < indexedRows.length; i++) {
    const { rowIndex, data } = indexedRows[i];

    const rawTs = mapping.timestamp ? data[mapping.timestamp] : undefined;
    const normTs = normalizeTimestamp(rawTs);
    if (!normTs.valid) {
      missingFields.timestamp++;
      parseErrors.push({
        rowIndex,
        reason: `Invalid or missing timestamp in column "${mapping.timestamp || '(unmapped)'}": ${JSON.stringify(rawTs)}`,
        rawSnippet: JSON.stringify(data).slice(0, 160),
      });
      continue;
    }

    const rawService = mapping.service ? data[mapping.service] : undefined;
    const serviceStr = rawService !== undefined && rawService !== null ? String(rawService).trim() : '';
    if (!serviceStr) missingFields.service++;
    const service = serviceStr || 'unknown-service';

    const rawLevel = mapping.level ? data[mapping.level] : undefined;
    const normLevel = normalizeSeverity(rawLevel);
    if (!normLevel.valid) missingFields.level++;

    const rawMsg = mapping.message ? data[mapping.message] : undefined;
    let messageStr = rawMsg !== undefined && rawMsg !== null ? String(rawMsg).trim() : '';
    if (!messageStr) missingFields.message++;

    const redactedFields: string[] = [];
    if (redactSecrets && messageStr) {
      const redactedMsg = redactSecretsInString(messageStr);
      if (redactedMsg.redacted) {
        messageStr = redactedMsg.value;
        redactedFields.push('message');
        redactedSecretCount++;
      }
    }

    const rawTrace = mapping.trace_id ? data[mapping.trace_id] : undefined;
    const trace_id =
      rawTrace !== undefined && rawTrace !== null && String(rawTrace).trim() !== ''
        ? String(rawTrace).trim()
        : null;
    if (!trace_id) missingFields.trace_id++;

    const rawReq = mapping.request_id ? data[mapping.request_id] : undefined;
    const request_id =
      rawReq !== undefined && rawReq !== null && String(rawReq).trim() !== ''
        ? String(rawReq).trim()
        : null;
    if (!request_id) missingFields.request_id++;

    const rawDuration = mapping.duration_ms ? data[mapping.duration_ms] : undefined;
    let duration_ms: number | null = null;
    if (rawDuration !== undefined && rawDuration !== null && String(rawDuration).trim() !== '') {
      const parsedNum = Number(String(rawDuration).replace(/ms$/i, '').trim());
      if (Number.isFinite(parsedNum) && parsedNum >= 0) {
        duration_ms = parsedNum;
      }
    }
    if (duration_ms === null) missingFields.duration_ms++;

    // Build metadata from existing metadata object plus unmapped fields
    let metadata: Record<string, unknown> = {};
    if (data.metadata && typeof data.metadata === 'object' && !Array.isArray(data.metadata)) {
      metadata = { ...(data.metadata as Record<string, unknown>) };
    }
    for (const [k, v] of Object.entries(data)) {
      if (!mappedKeys.has(k) && k !== 'metadata' && v !== '' && v !== undefined) {
        metadata[k] = v;
      }
    }

    let safeRaw: unknown = data;
    if (redactSecrets) {
      const metaRedacted = redactSecretsInObject(metadata);
      metadata = metaRedacted.value;
      if (metaRedacted.redactedKeys.length > 0) {
        redactedFields.push(...metaRedacted.redactedKeys.map((k) => `metadata.${k}`));
        redactedSecretCount += metaRedacted.redactedKeys.length;
      }
      const rawRedacted = redactSecretsInObject(data);
      safeRaw = rawRedacted.value;
    }

    const rawId = mapping.id ? data[mapping.id] : undefined;
    const id =
      rawId !== undefined && rawId !== null && String(rawId).trim() !== ''
        ? String(rawId).trim()
        : `evt-${String(rowIndex).padStart(4, '0')}`;

    const signature = `${normTs.iso}|${service}|${normLevel.level}|${messageStr}|${trace_id || ''}|${request_id || ''}`;
    const isDuplicate = seenSignatures.has(signature);
    if (isDuplicate) {
      duplicateCount++;
      if (deduplicate) continue;
    } else {
      seenSignatures.add(signature);
    }

    events.push({
      id: isDuplicate ? `${id}-dup-${rowIndex}` : id,
      timestamp: normTs.iso,
      timestampMs: normTs.ms,
      service,
      level: normLevel.level,
      message: messageStr || '(empty message)',
      trace_id,
      request_id,
      duration_ms,
      metadata,
      raw: safeRaw,
      sourceIndex: rowIndex,
      isDuplicate,
      redactedFields: redactedFields.length > 0 ? redactedFields : undefined,
    });
  }

  // Chronological baseline ordering
  events.sort((a, b) => a.timestampMs - b.timestampMs || a.sourceIndex - b.sourceIndex);

  return {
    events,
    parseErrors,
    duplicateCount,
    missingFields,
    redactedSecretCount,
  };
}

export function parseImportFile(
  fileName: string,
  content: string,
  customMapping?: FieldMapping,
  options: { deduplicate?: boolean; redactSecrets?: boolean } = {}
): ParseResult {
  const lower = fileName.toLowerCase();
  let format: 'csv' | 'json' | 'jsonl' = 'json';
  if (lower.endsWith('.csv')) format = 'csv';
  else if (lower.endsWith('.jsonl') || lower.endsWith('.ndjson') || lower.endsWith('.log')) format = 'jsonl';
  else if (lower.endsWith('.json')) format = 'json';
  else {
    const trimmed = content.trim();
    format = trimmed.startsWith('{') || trimmed.startsWith('[') ? 'json' : 'csv';
  }

  let headers: string[] = [];
  let indexedRows: { rowIndex: number; data: Record<string, unknown> }[] = [];
  let structuralErrors: ParseErrorRecord[] = [];

  if (format === 'csv') {
    const res = parseCsvText(content);
    headers = res.headers;
    indexedRows = res.rows;
    structuralErrors = res.errors;
  } else {
    const res = parseJsonOrJsonlText(content, format);
    format = res.format;
    headers = res.headers;
    indexedRows = res.rows;
    structuralErrors = res.errors;
  }

  const suggestedMapping = detectFieldMapping(headers);
  const effectiveMapping = customMapping || suggestedMapping;
  const normalized = normalizeRecords(indexedRows, effectiveMapping, options);

  return {
    format,
    detectedColumns: headers,
    suggestedMapping,
    rawRows: indexedRows.map((r) => r.data),
    events: normalized.events,
    parseErrors: [...structuralErrors, ...normalized.parseErrors],
    duplicateCount: normalized.duplicateCount,
    missingFields: normalized.missingFields,
    redactedSecretCount: normalized.redactedSecretCount,
  };
}

const SEVERITY_RANK: Record<SeverityLevel, number> = {
  DEBUG: 0,
  INFO: 1,
  WARN: 2,
  ERROR: 3,
  CRITICAL: 4,
};

export function filterAndSortEvents(
  events: NormalizedEvent[],
  filter: EventFilterState
): NormalizedEvent[] {
  const searchLower = filter.search.trim().toLowerCase();
  const traceLower = filter.traceId.trim().toLowerCase();
  const startMs = filter.startTime ? Date.parse(filter.startTime) : NaN;
  const endMs = filter.endTime ? Date.parse(filter.endTime) : NaN;

  const filtered = events.filter((ev) => {
    if (filter.services.length > 0 && !filter.services.includes(ev.service)) {
      return false;
    }
    if (filter.levels.length > 0 && !filter.levels.includes(ev.level)) {
      return false;
    }
    if (!Number.isNaN(startMs) && ev.timestampMs < startMs) {
      return false;
    }
    if (!Number.isNaN(endMs) && ev.timestampMs > endMs) {
      return false;
    }
    if (traceLower) {
      const tid = (ev.trace_id || '').toLowerCase();
      if (!tid.includes(traceLower)) return false;
    }
    if (searchLower) {
      const hay = `${ev.message} ${ev.service} ${ev.id} ${ev.trace_id || ''} ${ev.request_id || ''} ${JSON.stringify(ev.metadata)}`.toLowerCase();
      if (!hay.includes(searchLower)) return false;
    }
    return true;
  });

  const dir = filter.sortDir === 'asc' ? 1 : -1;
  return [...filtered].sort((a, b) => {
    switch (filter.sortBy) {
      case 'timestamp':
        return (a.timestampMs - b.timestampMs) * dir || (a.sourceIndex - b.sourceIndex) * dir;
      case 'service':
        return a.service.localeCompare(b.service) * dir || (a.timestampMs - b.timestampMs);
      case 'level':
        return (SEVERITY_RANK[a.level] - SEVERITY_RANK[b.level]) * dir || (a.timestampMs - b.timestampMs);
      case 'duration_ms':
        return ((a.duration_ms ?? -1) - (b.duration_ms ?? -1)) * dir;
      default:
        return 0;
    }
  });
}

export function eventsToCsv(events: NormalizedEvent[]): string {
  const headers = ['id', 'timestamp', 'service', 'level', 'message', 'trace_id', 'request_id', 'duration_ms', 'metadata'];
  const escapeCell = (val: unknown): string => {
    const s = val === null || val === undefined ? '' : typeof val === 'object' ? JSON.stringify(val) : String(val);
    if (/[",\n\r]/.test(s)) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };
  const lines = [
    headers.join(','),
    ...events.map((ev) =>
      [
        ev.id,
        ev.timestamp,
        ev.service,
        ev.level,
        ev.message,
        ev.trace_id ?? '',
        ev.request_id ?? '',
        ev.duration_ms ?? '',
        ev.metadata,
      ]
        .map(escapeCell)
        .join(',')
    ),
  ];
  return lines.join('\n');
}
