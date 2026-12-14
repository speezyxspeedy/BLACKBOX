# BLACKBOX — Digital System Investigation & Observability Lab

BLACKBOX is an interactive digital system investigation and observability workstation for analyzing application incidents, reconstructing chronological event timelines, tracing distributed request lifecycles, mapping service dependencies, running transparent statistical anomaly detection, and exporting technical incident reports.

## Key Capabilities

- **Overview Dashboard**: Real-time dataset KPIs, stacked event volume over time, per-service error distribution, latest critical events, and recent investigations calculated directly from the active dataset.
- **Dataset Manager**: Drag-and-drop import for **CSV**, **JSON**, and **JSONL** files with automatic schema detection, interactive column/field mapping, timestamp & severity normalization, duplicate event detection, missing-field accounting, malformed-record reporting, secret redaction, and dataset switching/deletion.
- **Event Explorer**: Dense log triage table with search-term highlighting, multi-facet filtering (service, severity, time range, trace ID), multi-column sorting, pagination, inline JSON expansion, multi-select bulk actions, CSV/JSON export, and a resizable right-side **Event Inspector** with raw payload view and event-to-event comparison.
- **Event Timeline**: Horizontal service-swimlane timeline and vertical chronological stream with zoom controls (`1x`–`16x`), time-range window scrubbers, severity markers, automatic event clustering, and cross-view selection sync.
- **Trace Explorer**: Groups events by `trace_id` into a request-lifecycle waterfall with span offsets, duration bars, service sequence breadcrumbs, and related request IDs. Explicitly reports events missing `trace_id` rather than fabricating synthetic traces.
- **Service Dependency Graph**: Interactive React Flow graph with zoom, pan, node dragging, search, severity filtering, service detail side panel, and request-path highlighting. Clearly distinguishes **Metadata Verified** edges (solid) from **Inferred via Trace Sequence** edges (dashed) and never invents unsupported relationships.
- **Investigation Workspace**: Guided 8-step incident investigation workflow with linked events, side-by-side trace sequence comparison, chronological notes, and strict separation between **Unverified Root-Cause Hypotheses** and **Verified Findings**.
- **Statistical Anomaly Detection**: Transparent, deterministic detectors (not a black-box AI model) with live-adjustable parameters:
  - Bucket Error-Rate Spikes (Moving Average + Z-Score)
  - Per-Service Latency Surges (Trimmed Baseline Z-Score)
  - Event-Volume Shifts (Rolling Volume Z-Score)
  - Repeated Error Patterns (Normalized Message Frequency Threshold)
  - Abnormal Service Failure Frequency (Cross-Service Error Ratio Comparison)
- **Incident Reports & Export**: Incident lifecycle management (`Open`, `Investigating`, `Identified`, `Resolved`), activity timeline, follow-up action checklist, print-friendly technical report preview, **Downloadable PDF** (`jsPDF`), and **CSV export**.
- **Global Search (`⌘K` / `Ctrl+K`)**: Categorized search across event messages, trace IDs, request IDs, services, incidents, and investigation notes.

## Normalized Event Schema

Imported CSV, JSON, and JSONL logs are normalized into a consistent event format while preserving the original raw payload:

```json
{
  "id": "evt-0001",
  "timestamp": "2026-12-14T10:20:00.000Z",
  "service": "payment-api",
  "level": "ERROR",
  "message": "Database connection timeout",
  "trace_id": "trace-123",
  "request_id": "req-123",
  "duration_ms": 2500,
  "metadata": {}
}
```

## Bundled Demo Datasets & Local Persistence

BLACKBOX launches immediately with two bundled demo datasets (clearly labeled as demo data separately from user-imported files):

1. **Checkout & Payment Cascading Outage (Demo)** — A multi-stage incident across 8 microservices featuring Redis OOM evictions, inventory cache-miss fallbacks, PostgreSQL lock contention, and `payment-api` 504 timeouts.
2. **Identity OAuth Rate-Limit Spike (Demo)** — A secondary dataset capturing an OAuth token endpoint 429 burst.

**Execution & Storage Mode**: All parsing, trace reconstruction, dependency graph computation, statistical anomaly detection, and report exports execute locally in the browser and persist to **IndexedDB** (`blackbox_investigation_lab_v1`), with an automatic in-memory fallback if browser storage is restricted.

## Tech Stack

- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS v4
- **State & Persistence**: Zustand + IndexedDB
- **Visualizations**: Recharts (time-series & distributions), React Flow (`@xyflow/react`) (interactive dependency graph)
- **Reporting**: jsPDF (PDF export), native CSV export, print stylesheet
- **Testing**: Vitest

## Project Structure

```text
src/
├── components/
│   ├── layout/          # Sidebar, TopBar, GlobalSearchModal, EventInspectorDrawer
│   └── views/           # Overview, InvestigationWorkspace, EventExplorer, Timeline,
│                        # TraceExplorer, DependencyGraph, AnomalyDetection,
│                        # IncidentReports, DatasetManager, Settings
├── engine/
│   ├── parser.ts        # RFC-4180 CSV, JSON, JSONL parsing, normalization & secret redaction
│   ├── traceEngine.ts   # Trace grouping, waterfall offsets, chronological sorting
│   ├── dependencyEngine.ts # Verified metadata vs trace-inferred service dependency builder
│   ├── anomalyEngine.ts # Z-score, moving average, stddev, and rolling threshold detectors
│   ├── reportGenerator.ts  # Report model builder, CSV export, and jsPDF export
│   ├── demoDataset.ts   # Deterministic demo datasets and sample import templates
│   └── __tests__/       # Automated Vitest test suite
├── storage/
│   └── indexedDb.ts     # Local IndexedDB persistence wrapper & diagnostics
├── store/
│   └── useBlackboxStore.ts # Zustand application store
├── types/
│   └── blackbox.ts      # Domain TypeScript interfaces
└── utils/
    └── format.ts        # Timestamp, duration, severity, and file download helpers
```

## Development & Testing

```bash
# Install dependencies
npm install

# Start development server (port 3000)
npm run dev

# Run unit test suite (parsing, normalization, filtering, traces, timeline, Z-score anomalies, reports)
npm test

# Type-check codebase
npm run lint

# Build production bundle
npm run build
```

## Data Integrity Safeguards

- Imported records are never fabricated; malformed CSV/JSONL rows are explicitly surfaced with row numbers and error reasons.
- Demo datasets and user-imported datasets are clearly distinguished throughout the UI and generated reports.
- Unverified root-cause hypotheses are tracked and rendered separately from verified findings in all reports.
- Optional automatic credential redaction masks Bearer tokens, API keys, AWS keys, and password fields on import.
