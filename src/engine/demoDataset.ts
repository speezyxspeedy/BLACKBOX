import { Dataset, Investigation, NormalizedEvent, SeverityLevel } from '../types/blackbox';

function makeEvent(params: {
  idx: number;
  id: string;
  iso: string;
  service: string;
  level: SeverityLevel;
  message: string;
  trace_id: string | null;
  request_id: string | null;
  duration_ms: number | null;
  metadata?: Record<string, unknown>;
}): NormalizedEvent {
  const ms = Date.parse(params.iso);
  const metadata = params.metadata ?? {};
  const raw = {
    id: params.id,
    timestamp: params.iso,
    service: params.service,
    level: params.level,
    message: params.message,
    trace_id: params.trace_id,
    request_id: params.request_id,
    duration_ms: params.duration_ms,
    metadata,
  };
  return {
    id: params.id,
    timestamp: new Date(ms).toISOString(),
    timestampMs: ms,
    service: params.service,
    level: params.level,
    message: params.message,
    trace_id: params.trace_id,
    request_id: params.request_id,
    duration_ms: params.duration_ms,
    metadata,
    raw,
    sourceIndex: params.idx,
  };
}

function addMs(baseMs: number, offsetMs: number): string {
  return new Date(baseMs + offsetMs).toISOString();
}

export function createCheckoutOutageDemoDataset(): Dataset {
  const baseMs = Date.parse('2026-12-14T09:30:00.000Z');
  const events: NormalizedEvent[] = [];
  let idx = 1;

  const push = (
    offsetMs: number,
    service: string,
    level: SeverityLevel,
    message: string,
    trace_id: string | null,
    request_id: string | null,
    duration_ms: number | null,
    metadata: Record<string, unknown> = {}
  ) => {
    const id = `evt-${String(idx).padStart(4, '0')}`;
    events.push(
      makeEvent({
        idx,
        id,
        iso: addMs(baseMs, offsetMs),
        service,
        level,
        message,
        trace_id,
        request_id,
        duration_ms,
        metadata,
      })
    );
    idx++;
  };

  // Phase 1: Baseline nominal traffic (09:30 -> 09:47 UTC, 18 healthy checkout traces)
  for (let i = 0; i < 18; i++) {
    const t0 = i * 58_000 + (i % 3) * 4000;
    const traceId = `trace-90${String(i + 1).padStart(2, '0')}`;
    const reqBase = `req-90${String(i + 1).padStart(2, '0')}`;
    const gwDur = 68 + (i % 5) * 9;
    const authDur = 14 + (i % 4) * 3;
    const chkDur = 42 + (i % 6) * 5;
    const invDur = 16 + (i % 3) * 4;
    const payDur = 34 + (i % 5) * 6;
    const dbDur = 9 + (i % 4) * 2;

    push(t0, 'api-gateway', 'INFO', 'POST /v2/checkout completed 200 OK', traceId, `${reqBase}-gw`, gwDur, {
      http_status: 200,
      route: '/v2/checkout',
      region: 'us-east-1',
      target_service: 'checkout-service',
    });
    push(t0 + 4, 'auth-service', 'INFO', 'JWT session signature verified', traceId, `${reqBase}-auth`, authDur, {
      parent_service: 'api-gateway',
      key_id: 'kid-2026-q4',
      cache_hit: true,
    });
    push(t0 + 18, 'checkout-service', 'INFO', 'Order cart validated and priced', traceId, `${reqBase}-chk`, chkDur, {
      parent_service: 'api-gateway',
      target_service: 'payment-api',
      items_count: (i % 4) + 1,
    });
    // Note: inventory-service -> redis-cache intentionally uses trace sequence (no target_service) so Dependency Graph shows both Verified & Inferred edges!
    push(t0 + 24, 'inventory-service', 'INFO', 'Stock reservation checked in cache', traceId, `${reqBase}-inv`, invDur, {
      parent_service: 'checkout-service',
      sku_count: (i % 3) + 1,
    });
    push(t0 + 29, 'redis-cache', 'DEBUG', 'GET stock:sku_batch hit (0.8ms)', traceId, `${reqBase}-rds`, 3 + (i % 3), {
      shard: 'redis-02',
      hit: true,
    });
    push(t0 + 38, 'payment-api', 'INFO', 'Payment authorization captured', traceId, `${reqBase}-pay`, payDur, {
      parent_service: 'checkout-service',
      target_service: 'postgres-primary',
      provider: 'ledger-core',
    });
    push(t0 + 46, 'postgres-primary', 'DEBUG', 'COMMIT ledger_tx_insert succeeded', traceId, `${reqBase}-pg`, dbDur, {
      pool_active: 14 + (i % 6),
      pool_max: 60,
      replica_lag_ms: 4,
    });
  }

  // Background untraced cron/worker events (demonstrates explicit missing-trace transparency)
  push(240_000, 'inventory-service', 'INFO', 'Scheduled catalog reconciliation batch finished (4120 SKUs)', null, 'job-sync-01', 310, {
    job_type: 'cron',
    batch_size: 4120,
  });
  push(660_000, 'fraud-engine', 'INFO', 'Loaded velocity rule snapshot v2026.12.14-r3', null, 'job-rules-02', 145, {
    rule_count: 184,
  });

  // Phase 2: Early warning degradation (09:48 -> 09:51 UTC) — Redis memory pressure & cache evictions
  const degStart = 18 * 60_000;
  for (let i = 0; i < 6; i++) {
    const t0 = degStart + i * 32_000;
    const traceId = `trace-deg-0${i + 1}`;
    const reqBase = `req-deg-0${i + 1}`;

    push(t0, 'api-gateway', 'INFO', 'POST /v2/checkout completed 200 OK (elevated latency)', traceId, `${reqBase}-gw`, 390 + i * 65, {
      http_status: 200,
      route: '/v2/checkout',
      target_service: 'checkout-service',
    });
    push(t0 + 12, 'checkout-service', 'WARN', 'Inventory check exceeded 250ms soft SLA budget', traceId, `${reqBase}-chk`, 280 + i * 48, {
      parent_service: 'api-gateway',
      target_service: 'inventory-service',
      sla_ms: 250,
    });
    push(t0 + 18, 'inventory-service', 'WARN', 'Cache miss fallback to postgres-primary read pool', traceId, `${reqBase}-inv`, 210 + i * 42, {
      parent_service: 'checkout-service',
      target_service: 'postgres-primary',
      fallback_reason: 'evicted_key',
    });
    push(t0 + 24, 'redis-cache', 'WARN', 'Evicted 14,820 keys under maxmemory volatile-lru pressure', traceId, `${reqBase}-rds`, 95 + i * 28, {
      shard: 'redis-02',
      used_memory_pct: 96.4 + i * 0.5,
      evicted_keys: 14820 + i * 1900,
    });
    push(t0 + 48, 'postgres-primary', 'WARN', 'Connection pool saturation above 80% threshold (51/60 active)', traceId, `${reqBase}-pg`, 145 + i * 30, {
      pool_active: 49 + i * 2,
      pool_max: 60,
      waiting_clients: 4 + i * 3,
    });
  }

  // Phase 3: Full cascading incident spike (09:52 -> 10:02 UTC) — DB pool exhaustion + payment-api timeouts + retry storm
  const incStart = 22 * 60_000;
  for (let i = 0; i < 16; i++) {
    const t0 = incStart + i * 34_000 + (i % 2) * 5000;
    const traceId = `trace-inc-${String(101 + i)}`;
    const reqBase = `req-inc-${String(101 + i)}`;
    const isCritical = i >= 4 && i <= 11;

    push(
      t0,
      'api-gateway',
      isCritical ? 'CRITICAL' : 'ERROR',
      `POST /v2/checkout failed 504 Gateway Timeout after ${3100 + i * 110}ms`,
      traceId,
      `${reqBase}-gw`,
      3100 + i * 110,
      {
        http_status: 504,
        route: '/v2/checkout',
        target_service: 'checkout-service',
        upstream_timeout: true,
      }
    );

    if (i % 3 === 0) {
      push(
        t0 + 10,
        'auth-service',
        'WARN',
        'Token revocation lookup delayed due to shared redis-cache contention',
        traceId,
        `${reqBase}-auth`,
        410 + i * 22,
        {
          parent_service: 'api-gateway',
          target_service: 'redis-cache',
        }
      );
    }

    push(
      t0 + 22,
      'checkout-service',
      'ERROR',
      'Checkout transaction aborted: downstream payment-api deadline exceeded',
      traceId,
      `${reqBase}-chk`,
      2890 + i * 95,
      {
        parent_service: 'api-gateway',
        target_service: 'payment-api',
        retry_attempt: (i % 3) + 1,
      }
    );

    push(
      t0 + 36,
      'fraud-engine',
      i % 4 === 0 ? 'WARN' : 'INFO',
      i % 4 === 0
        ? 'Risk scoring degraded to local heuristic cache'
        : 'Risk score 0.14 computed within threshold',
      traceId,
      `${reqBase}-frd`,
      i % 4 === 0 ? 340 : 48,
      {
        parent_service: 'checkout-service',
        score: 0.14,
      }
    );

    push(
      t0 + 60,
      'payment-api',
      isCritical ? 'CRITICAL' : 'ERROR',
      'Database connection timeout acquiring checkout_ledger pool slot (2500ms)',
      traceId,
      `${reqBase}-pay`,
      2520 + (i % 5) * 340,
      {
        parent_service: 'checkout-service',
        target_service: 'postgres-primary',
        pool_name: 'checkout_ledger',
        timeout_ms: 2500,
        error_code: 'PG_POOL_EXHAUSTED',
      }
    );

    push(
      t0 + 82,
      'postgres-primary',
      isCritical ? 'CRITICAL' : 'ERROR',
      'Lock wait timeout on table inventory_reservations blocking ledger_tx_insert',
      traceId,
      `${reqBase}-pg`,
      2480 + (i % 4) * 310,
      {
        pool_active: 60,
        pool_max: 60,
        waiting_clients: 42 + i * 4,
        blocking_pid: 48219,
        lock_mode: 'RowExclusiveLock',
      }
    );

    if (i % 2 === 0) {
      push(
        t0 + 95,
        'redis-cache',
        'ERROR',
        'OOM command not allowed when used memory > maxmemory (redis-02)',
        traceId,
        `${reqBase}-rds`,
        620 + i * 18,
        {
          shard: 'redis-02',
          used_memory_pct: 100,
          command: 'SETEX',
        }
      );
    }
  }

  // Untraced alert event during peak outage
  push(
    incStart + 210_000,
    'postgres-primary',
    'CRITICAL',
    'PgBouncer client queue exceeded max_client_conn limit (1024); rejecting new sessions',
    null,
    null,
    null,
    {
      node: 'pg-primary-east-1a',
      max_client_conn: 1024,
      active_tx: 60,
    }
  );

  // Phase 4: Mitigation & recovery (10:03 -> 10:15 UTC) — circuit breaker opened, cache flushed & scaled
  const recStart = 33 * 60_000;
  push(recStart, 'redis-cache', 'WARN', 'Operator flushed stale session keys and raised maxmemory ceiling to 32GB', null, 'ops-mit-01', 180, {
    operator: 'oncall-sre',
    new_maxmemory_gb: 32,
  });
  push(recStart + 40_000, 'payment-api', 'WARN', 'Circuit breaker transitioned OPEN -> HALF_OPEN for checkout_ledger', null, 'ops-mit-02', 12, {
    breaker_state: 'HALF_OPEN',
  });

  for (let i = 0; i < 8; i++) {
    const t0 = recStart + 75_000 + i * 65_000;
    const traceId = `trace-rec-20${i + 1}`;
    const reqBase = `req-rec-20${i + 1}`;
    const settling = Math.max(0, 4 - i) * 35;

    push(t0, 'api-gateway', 'INFO', 'POST /v2/checkout completed 200 OK', traceId, `${reqBase}-gw`, 84 + settling, {
      http_status: 200,
      route: '/v2/checkout',
      target_service: 'checkout-service',
    });
    push(t0 + 12, 'checkout-service', 'INFO', 'Order cart validated and priced', traceId, `${reqBase}-chk`, 48 + Math.round(settling * 0.5), {
      parent_service: 'api-gateway',
      target_service: 'payment-api',
    });
    push(t0 + 20, 'inventory-service', 'INFO', 'Stock reservation served from warmed redis-cache', traceId, `${reqBase}-inv`, 19 + Math.round(settling * 0.2), {
      parent_service: 'checkout-service',
    });
    push(t0 + 25, 'redis-cache', 'DEBUG', 'GET stock:sku_batch hit (1.1ms)', traceId, `${reqBase}-rds`, 4, {
      shard: 'redis-02',
      used_memory_pct: 41.2,
    });
    push(t0 + 34, 'payment-api', 'INFO', 'Payment authorization captured', traceId, `${reqBase}-pay`, 39 + Math.round(settling * 0.3), {
      parent_service: 'checkout-service',
      target_service: 'postgres-primary',
    });
    push(t0 + 44, 'postgres-primary', 'INFO', 'COMMIT ledger_tx_insert succeeded (pool healthy)', traceId, `${reqBase}-pg`, 11 + Math.round(settling * 0.15), {
      pool_active: 18 - Math.min(i, 6),
      pool_max: 60,
    });
  }

  events.sort((a, b) => a.timestampMs - b.timestampMs || a.sourceIndex - b.sourceIndex);

  return {
    id: 'demo-checkout-outage-2026',
    name: 'Checkout & Payment Cascading Outage (Demo)',
    description:
      'Bundled production incident simulation: Redis OOM eviction triggering inventory fallback storm, PostgreSQL lock contention, and payment-api 504 cascade across 8 microservices.',
    source: 'demo',
    format: 'demo',
    rawFileName: 'demo_checkout_outage_2026-12-14.jsonl',
    createdAt: '2026-12-14T10:18:00.000Z',
    events,
    parseErrors: [],
    duplicateCount: 0,
    missingFields: {
      timestamp: 0,
      service: 0,
      level: 0,
      message: 0,
      trace_id: events.filter((e) => !e.trace_id).length,
      request_id: events.filter((e) => !e.request_id).length,
      duration_ms: events.filter((e) => e.duration_ms === null).length,
    },
    redactedSecretCount: 0,
  };
}

export function createAuthRateLimitDemoDataset(): Dataset {
  const baseMs = Date.parse('2026-12-13T14:00:00.000Z');
  const events: NormalizedEvent[] = [];
  let idx = 1;

  const push = (
    offsetMs: number,
    service: string,
    level: SeverityLevel,
    message: string,
    trace_id: string | null,
    request_id: string | null,
    duration_ms: number | null,
    metadata: Record<string, unknown> = {}
  ) => {
    const id = `auth-evt-${String(idx).padStart(4, '0')}`;
    events.push(
      makeEvent({
        idx,
        id,
        iso: addMs(baseMs, offsetMs),
        service,
        level,
        message,
        trace_id,
        request_id,
        duration_ms,
        metadata,
      })
    );
    idx++;
  };

  for (let i = 0; i < 12; i++) {
    const t0 = i * 45_000;
    const tid = `trace-auth-0${String(i + 1).padStart(2, '0')}`;
    push(t0, 'edge-proxy', 'INFO', 'POST /oauth/token 200 OK', tid, `req-a-${i}-1`, 28 + (i % 4) * 5, {
      target_service: 'identity-api',
      http_status: 200,
    });
    push(t0 + 8, 'identity-api', 'INFO', 'Issued short-lived access token', tid, `req-a-${i}-2`, 19 + (i % 3) * 4, {
      parent_service: 'edge-proxy',
      target_service: 'token-store',
    });
    push(t0 + 15, 'token-store', 'DEBUG', 'SETEX session_hash stored', tid, `req-a-${i}-3`, 4, {
      parent_service: 'identity-api',
    });
  }

  // Burst of 429 & brute-force credential stuffing errors
  const burstStart = 11 * 60_000;
  for (let i = 0; i < 14; i++) {
    const t0 = burstStart + i * 14_000;
    const tid = `trace-auth-err-${String(i + 1).padStart(2, '0')}`;
    push(t0, 'edge-proxy', 'ERROR', 'POST /oauth/token rejected 429 Too Many Requests', tid, `req-ae-${i}-1`, 410 + i * 25, {
      target_service: 'identity-api',
      http_status: 429,
      client_asn: 'AS49210',
    });
    push(t0 + 10, 'identity-api', 'ERROR', 'Rate limit bucket exhausted for client_id=mobile-ios-prod', tid, `req-ae-${i}-2`, 390 + i * 22, {
      parent_service: 'edge-proxy',
      target_service: 'rate-limiter',
    });
    push(t0 + 16, 'rate-limiter', 'WARN', 'Sliding window threshold exceeded (1200 req/min)', tid, `req-ae-${i}-3`, 62 + i * 4, {
      parent_service: 'identity-api',
    });
  }

  events.sort((a, b) => a.timestampMs - b.timestampMs || a.sourceIndex - b.sourceIndex);

  return {
    id: 'demo-auth-ratelimit-2026',
    name: 'Identity OAuth Rate-Limit Spike (Demo)',
    description:
      'Bundled secondary demo dataset capturing an OAuth token endpoint 429 burst across edge-proxy, identity-api, rate-limiter, and token-store.',
    source: 'demo',
    format: 'demo',
    rawFileName: 'demo_auth_ratelimit_2026-12-13.json',
    createdAt: '2026-12-13T14:32:00.000Z',
    events,
    parseErrors: [],
    duplicateCount: 0,
    missingFields: {
      timestamp: 0,
      service: 0,
      level: 0,
      message: 0,
      trace_id: 0,
      request_id: 0,
      duration_ms: 0,
    },
    redactedSecretCount: 0,
  };
}

export function createInitialDemoInvestigations(primaryDataset: Dataset): Investigation[] {
  const keyErrors = primaryDataset.events
    .filter((e) => (e.level === 'CRITICAL' || e.level === 'ERROR') && e.trace_id?.startsWith('trace-inc-10'))
    .slice(0, 14);

  const selectedIds = keyErrors.map((e) => e.id);
  const traceIds = Array.from(new Set(keyErrors.map((e) => e.trace_id).filter((t): t is string => Boolean(t))));

  return [
    {
      id: 'inv-demo-001',
      title: 'INC-402: Checkout 504 Cascade & Payment DB Pool Exhaustion',
      description:
        'Investigating sustained HTTP 504 Gateway Timeouts on POST /v2/checkout between 09:52 and 10:02 UTC coinciding with Redis maxmemory evictions and PostgreSQL lock waits.',
      datasetId: primaryDataset.id,
      status: 'Identified',
      severity: 'SEV-1',
      startTime: '2026-12-14T09:48:00.000Z',
      endTime: '2026-12-14T10:04:00.000Z',
      selectedEventIds: selectedIds,
      relatedServices: [
        'api-gateway',
        'checkout-service',
        'inventory-service',
        'payment-api',
        'postgres-primary',
        'redis-cache',
      ],
      traceIds,
      notes: [
        {
          id: 'note-1',
          author: 'Alex Kim (Staff SRE)',
          timestamp: '2026-12-14T10:08:00.000Z',
          content:
            'Correlated trace-inc-105 waterfall: api-gateway waited 3.5s while payment-api timed out at 2500ms waiting for a checkout_ledger slot on postgres-primary.',
        },
        {
          id: 'note-2',
          author: 'Alex Kim (Staff SRE)',
          timestamp: '2026-12-14T10:14:00.000Z',
          content:
            'Redis eviction warnings preceded DB saturation by ~4 minutes (09:48 UTC). Flushing stale keys and raising maxmemory to 32GB restored checkout latency within 2 minutes.',
        },
      ],
      hypotheses: [
        {
          id: 'hyp-1',
          statement: 'A recent deploy in fraud-engine introduced synchronous blocking calls during checkout.',
          evidenceSummary: 'Checked fraud-engine spans in trace-inc-101..110; latency stayed near 48ms on most traces. Needs further check on degraded fallback mode.',
          status: 'refuted',
          createdAt: '2026-12-14T09:56:00.000Z',
        },
        {
          id: 'hyp-2',
          statement: 'Missing TTL on session keys written by auth-service caused redis-02 memory growth.',
          evidenceSummary: 'Memory hit 100% on redis-02 prior to outage, but keyspace TTL audit has not yet been exported from production Redis.',
          status: 'testing',
          createdAt: '2026-12-14T10:12:00.000Z',
        },
      ],
      verifiedFindings: [
        {
          id: 'find-1',
          summary:
            'redis-cache (shard redis-02) reached 100% maxmemory at 09:52 UTC after heavy LRU evictions beginning at 09:48 UTC, forcing inventory-service cache misses onto postgres-primary.',
          supportingEventIds: primaryDataset.events
            .filter((e) => e.service === 'redis-cache' && (e.level === 'WARN' || e.level === 'ERROR'))
            .slice(0, 4)
            .map((e) => e.id),
          verifiedBy: 'Alex Kim',
          verifiedAt: '2026-12-14T10:11:00.000Z',
        },
        {
          id: 'find-2',
          summary:
            'postgres-primary hit 60/60 active pool connections with RowExclusiveLock contention on inventory_reservations, starving payment-api checkout_ledger acquisitions beyond 2500ms.',
          supportingEventIds: keyErrors
            .filter((e) => e.service === 'postgres-primary' || e.service === 'payment-api')
            .slice(0, 4)
            .map((e) => e.id),
          verifiedBy: 'Alex Kim',
          verifiedAt: '2026-12-14T10:15:00.000Z',
        },
      ],
      followUpActions: [
        {
          id: 'act-1',
          text: 'Isolate inventory-service read fallback onto read-replica pool so cache misses cannot exhaust primary ledger connections.',
          owner: 'Core Payments Team',
          done: false,
        },
        {
          id: 'act-2',
          text: 'Add automated alert when redis-02 used_memory_pct exceeds 80% for 3 consecutive minutes.',
          owner: 'Infrastructure SRE',
          done: true,
        },
        {
          id: 'act-3',
          text: 'Audit TTL policies on all Redis key prefixes to verify hypothesis hyp-2.',
          owner: 'Identity Platform',
          done: false,
        },
      ],
      activityLog: [
        {
          id: 'actlog-1',
          timestamp: '2026-12-14T09:54:00.000Z',
          actor: 'Alex Kim',
          action: 'Created investigation from api-gateway 504 critical error spike.',
        },
        {
          id: 'actlog-2',
          timestamp: '2026-12-14T10:02:00.000Z',
          actor: 'Alex Kim',
          action: 'Changed status from Open to Investigating and linked 14 trace events.',
        },
        {
          id: 'actlog-3',
          timestamp: '2026-12-14T10:15:00.000Z',
          actor: 'Alex Kim',
          action: 'Recorded 2 verified findings and updated status to Identified.',
        },
      ],
      workflowStepCompleted: [1, 2, 3, 4, 5, 6, 7],
      isDemo: true,
      createdAt: '2026-12-14T09:54:00.000Z',
      updatedAt: '2026-12-14T10:15:00.000Z',
    },
  ];
}

export const SAMPLE_CSV_TEMPLATE = `timestamp,service,level,message,trace_id,request_id,duration_ms,target_service
2026-12-14T11:00:01.120Z,api-gateway,INFO,GET /v1/orders 200 OK,trace-csv-01,req-01,44,orders-service
2026-12-14T11:00:01.132Z,orders-service,INFO,Loaded order summary,trace-csv-01,req-02,26,postgres-orders
2026-12-14T11:00:05.410Z,api-gateway,ERROR,POST /v1/orders failed 503 Service Unavailable,trace-csv-02,req-03,2150,orders-service
2026-12-14T11:00:05.425Z,orders-service,ERROR,Upstream timeout writing order record,trace-csv-02,req-04,2110,postgres-orders
2026-12-14T11:00:05.430Z,postgres-orders,CRITICAL,Deadlock detected on table orders_items,trace-csv-02,req-05,2090,
`;

export const SAMPLE_JSONL_TEMPLATE = `{"ts":"2026-12-14T12:10:00.000Z","app":"edge-router","sev":"INFO","msg":"POST /api/search 200","correlation_id":"tr-8801","elapsed_ms":32,"downstream":"search-worker"}
{"ts":"2026-12-14T12:10:00.012Z","app":"search-worker","sev":"INFO","msg":"Vector index query ok","correlation_id":"tr-8801","elapsed_ms":19}
{"ts":"2026-12-14T12:10:14.200Z","app":"edge-router","sev":"ERROR","msg":"POST /api/search 502 Bad Gateway","correlation_id":"tr-8802","elapsed_ms":3040,"downstream":"search-worker"}
{"ts":"2026-12-14T12:10:14.215Z","app":"search-worker","sev":"FATAL","msg":"Out of memory allocating shard buffer","correlation_id":"tr-8802","elapsed_ms":3010}
`;
