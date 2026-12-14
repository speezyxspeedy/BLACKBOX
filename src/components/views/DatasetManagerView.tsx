import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Database,
  Download,
  FileSpreadsheet,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  SAMPLE_CSV_TEMPLATE,
  SAMPLE_JSONL_TEMPLATE,
} from '../../engine/demoDataset';
import { parseImportFile } from '../../engine/parser';
import { useActiveDataset, useBlackboxStore } from '../../store/useBlackboxStore';
import { Dataset, FieldMapping } from '../../types/blackbox';
import { downloadTextFile, formatTimestamp, severityTextClass } from '../../utils/format';

export const DatasetManagerView: React.FC = () => {
  const datasets = useBlackboxStore((s) => s.datasets);
  const activeDataset = useActiveDataset();
  const setActiveDataset = useBlackboxStore((s) => s.setActiveDataset);
  const addDataset = useBlackboxStore((s) => s.addDataset);
  const deleteDataset = useBlackboxStore((s) => s.deleteDataset);
  const setActiveView = useBlackboxStore((s) => s.setActiveView);
  const settings = useBlackboxStore((s) => s.settings);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [dragActive, setDragActive] = useState(false);

  // Staged import state
  const [rawFileName, setRawFileName] = useState<string>('');
  const [rawContent, setRawContent] = useState<string>('');
  const [datasetName, setDatasetName] = useState<string>('');
  const [deduplicate, setDeduplicate] = useState<boolean>(false);
  const [mapping, setMapping] = useState<FieldMapping | undefined>(undefined);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const stagedResult = useMemo(() => {
    if (!rawContent || !rawFileName) return null;
    return parseImportFile(rawFileName, rawContent, mapping, {
      deduplicate,
      redactSecrets: settings.redactSecrets,
    });
  }, [rawContent, rawFileName, mapping, deduplicate, settings.redactSecrets]);

  const loadFileContent = (name: string, text: string) => {
    setUploadError(null);
    const ext = name.toLowerCase();
    if (!ext.endsWith('.csv') && !ext.endsWith('.json') && !ext.endsWith('.jsonl') && !ext.endsWith('.ndjson') && !ext.endsWith('.log')) {
      setUploadError('Unsupported file format. Please upload a .csv, .json, or .jsonl file.');
      return;
    }
    const initialParse = parseImportFile(name, text, undefined, {
      deduplicate,
      redactSecrets: settings.redactSecrets,
    });
    setRawFileName(name);
    setRawContent(text);
    setDatasetName(name.replace(/\.(csv|jsonl|ndjson|json|log)$/i, ''));
    setMapping(initialParse.suggestedMapping);
  };

  const handleFiles = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const file = files[0];
    const reader = new FileReader();
    reader.onload = () => {
      loadFileContent(file.name, String(reader.result || ''));
    };
    reader.onerror = () => {
      setUploadError('Failed to read selected file from disk.');
    };
    reader.readAsText(file);
  };

  const handleCommitImport = () => {
    if (!stagedResult || stagedResult.events.length === 0) return;
    const ds: Dataset = {
      id: `ds-${Date.now().toString(36)}`,
      name: datasetName.trim() || rawFileName,
      description: `User imported ${stagedResult.format.toUpperCase()} dataset (${stagedResult.events.length} events).`,
      source: 'imported',
      format: stagedResult.format,
      rawFileName,
      createdAt: new Date().toISOString(),
      events: stagedResult.events,
      parseErrors: stagedResult.parseErrors,
      duplicateCount: stagedResult.duplicateCount,
      missingFields: stagedResult.missingFields,
      fieldMapping: mapping || stagedResult.suggestedMapping,
      redactedSecretCount: stagedResult.redactedSecretCount,
    };
    addDataset(ds);
    setRawContent('');
    setRawFileName('');
    setDatasetName('');
    setMapping(undefined);
    setActiveView('explorer');
  };

  const updateMappingField = (field: keyof FieldMapping, value: string) => {
    if (!stagedResult) return;
    const base = mapping || stagedResult.suggestedMapping;
    setMapping({ ...base, [field]: value });
  };

  return (
    <div className="p-5 lg:p-6 space-y-6 max-w-[1500px] mx-auto">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#232934] pb-4">
        <div>
          <h1 className="text-xl font-semibold text-[#ECEFF4]">Dataset Manager</h1>
          <p className="text-xs text-[#9BA4B5] mt-1">
            Import CSV, JSON, or JSONL log files with schema mapping, timestamp/severity normalization, duplicate detection, and malformed-record reporting.
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs">
          <button
            type="button"
            onClick={() => downloadTextFile('sample_orders_logs.csv', SAMPLE_CSV_TEMPLATE, 'text/csv')}
            className="px-2.5 py-1.5 bg-[#161A21] hover:bg-[#1C212A] border border-[#232934] rounded-[3px] text-[#9BA4B5] hover:text-[#ECEFF4] flex items-center gap-1.5 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Sample CSV
          </button>
          <button
            type="button"
            onClick={() => downloadTextFile('sample_search_logs.jsonl', SAMPLE_JSONL_TEMPLATE, 'application/x-ndjson')}
            className="px-2.5 py-1.5 bg-[#161A21] hover:bg-[#1C212A] border border-[#232934] rounded-[3px] text-[#9BA4B5] hover:text-[#ECEFF4] flex items-center gap-1.5 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Sample JSONL
          </button>
        </div>
      </div>

      {/* Dropzone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragActive(false);
          handleFiles(e.dataTransfer.files);
        }}
        className={`border border-dashed rounded-[4px] p-7 text-center transition-colors ${
          dragActive
            ? 'border-sky-400 bg-sky-500/5'
            : 'border-[#2F3746] bg-[#111419] hover:border-[#475569]'
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept=".csv,.json,.jsonl,.ndjson,.log"
          className="hidden"
          onChange={(e) => handleFiles(e.target.files)}
        />
        <Upload className="w-6 h-6 mx-auto text-sky-400" />
        <h2 className="mt-2.5 text-sm font-semibold text-[#ECEFF4]">
          Drop CSV, JSON, or JSONL log file here
        </h2>
        <p className="mt-1 text-xs text-[#7D889B]">
          Parsed locally in your browser and saved to IndexedDB. Original payloads are preserved; malformed rows are reported explicitly.
        </p>
        <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="px-3.5 py-1.5 text-xs font-semibold bg-sky-500 hover:bg-sky-400 text-[#071018] rounded-[3px]"
          >
            Select File from Computer
          </button>
          <button
            type="button"
            onClick={() => loadFileContent('sample_orders_logs.csv', SAMPLE_CSV_TEMPLATE)}
            className="px-3 py-1.5 text-xs bg-[#161A21] hover:bg-[#1C212A] border border-[#232934] text-[#ECEFF4] rounded-[3px]"
          >
            Load Sample CSV into Mapper
          </button>
          <button
            type="button"
            onClick={() => loadFileContent('sample_search_logs.jsonl', SAMPLE_JSONL_TEMPLATE)}
            className="px-3 py-1.5 text-xs bg-[#161A21] hover:bg-[#1C212A] border border-[#232934] text-[#ECEFF4] rounded-[3px]"
          >
            Load Sample JSONL (Custom Schema)
          </button>
        </div>
        {uploadError && (
          <div className="mt-3 text-xs text-rose-400 flex items-center justify-center gap-1.5">
            <AlertCircle className="w-3.5 h-3.5" />
            {uploadError}
          </div>
        )}
      </div>

      {/* Staged Import Validation, Mapping & Preview */}
      {stagedResult && (
        <section className="border border-[#2F3746] bg-[#111419] rounded-[4px] overflow-hidden">
          <div className="px-4 py-3 border-b border-[#232934] bg-[#161A21] flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-xs text-sky-400 font-medium">Staged Import Preview</div>
              <div className="text-sm font-semibold text-[#ECEFF4] font-mono mt-0.5">
                {rawFileName} ({stagedResult.format.toUpperCase()})
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setRawContent('');
                  setRawFileName('');
                  setMapping(undefined);
                }}
                className="px-3 py-1.5 text-xs bg-[#111419] border border-[#232934] text-[#9BA4B5] hover:text-[#ECEFF4] rounded-[3px]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={stagedResult.events.length === 0}
                onClick={handleCommitImport}
                className="px-3.5 py-1.5 text-xs font-semibold bg-sky-500 hover:bg-sky-400 disabled:opacity-40 text-[#071018] rounded-[3px]"
              >
                Import {stagedResult.events.length} Normalized Events
              </button>
            </div>
          </div>

          <div className="p-4 space-y-5">
            {/* Dataset Name & Dedup Toggle */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs text-[#9BA4B5] mb-1">Dataset Label</label>
                <input
                  type="text"
                  value={datasetName}
                  onChange={(e) => setDatasetName(e.target.value)}
                  className="w-full h-8 px-2.5 bg-[#0B0D10] border border-[#232934] rounded-[3px] text-xs text-[#ECEFF4] focus:outline-none focus:border-sky-400"
                />
              </div>
              <div className="flex items-end">
                <label className="flex items-center gap-2 text-xs text-[#D8DEE9] cursor-pointer h-8">
                  <input
                    type="checkbox"
                    checked={deduplicate}
                    onChange={(e) => setDeduplicate(e.target.checked)}
                    className="accent-sky-400"
                  />
                  Remove detected duplicate events ({stagedResult.duplicateCount} found)
                </label>
              </div>
            </div>

            {/* Validation Summary Strip */}
            <div className="grid grid-cols-2 md:grid-cols-5 border border-[#232934] bg-[#0E1116] rounded-[3px] divide-x divide-[#232934] text-xs">
              <div className="p-3">
                <div className="text-[#7D889B]">Valid Events</div>
                <div className="mt-1 font-mono text-base font-semibold text-emerald-400 tabular-nums">
                  {stagedResult.events.length}
                </div>
              </div>
              <div className="p-3">
                <div className="text-[#7D889B]">Malformed / Rejected</div>
                <div className={`mt-1 font-mono text-base font-semibold tabular-nums ${stagedResult.parseErrors.length > 0 ? 'text-rose-400' : 'text-[#ECEFF4]'}`}>
                  {stagedResult.parseErrors.length}
                </div>
              </div>
              <div className="p-3">
                <div className="text-[#7D889B]">Duplicate Records</div>
                <div className={`mt-1 font-mono text-base font-semibold tabular-nums ${stagedResult.duplicateCount > 0 ? 'text-amber-400' : 'text-[#ECEFF4]'}`}>
                  {stagedResult.duplicateCount}
                </div>
              </div>
              <div className="p-3">
                <div className="text-[#7D889B]">Missing Trace IDs</div>
                <div className="mt-1 font-mono text-base font-semibold text-[#ECEFF4] tabular-nums">
                  {stagedResult.missingFields.trace_id}
                </div>
              </div>
              <div className="p-3">
                <div className="text-[#7D889B]">Secrets Redacted</div>
                <div className="mt-1 font-mono text-base font-semibold text-sky-400 tabular-nums">
                  {stagedResult.redactedSecretCount}
                </div>
              </div>
            </div>

            {/* Schema Column Mapping */}
            <div>
              <div className="text-xs font-semibold text-[#ECEFF4] mb-2 flex items-center gap-1.5">
                <FileSpreadsheet className="w-3.5 h-3.5 text-sky-400" />
                Schema Field Mapping ({stagedResult.detectedColumns.length} detected source fields)
              </div>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                {(
                  [
                    ['timestamp', 'Timestamp (required)'],
                    ['service', 'Service'],
                    ['level', 'Severity / Level'],
                    ['message', 'Message'],
                    ['trace_id', 'Trace ID'],
                    ['request_id', 'Request ID'],
                    ['duration_ms', 'Duration (ms)'],
                    ['id', 'Event ID'],
                  ] as [keyof FieldMapping, string][]
                ).map(([field, label]) => (
                  <div key={field}>
                    <label className="block text-[11px] text-[#7D889B] mb-1">{label}</label>
                    <select
                      value={(mapping || stagedResult.suggestedMapping)[field] || ''}
                      onChange={(e) => updateMappingField(field, e.target.value)}
                      className="w-full h-8 px-2 bg-[#0B0D10] border border-[#232934] rounded-[3px] text-xs font-mono text-[#ECEFF4] focus:outline-none focus:border-sky-400"
                    >
                      <option value="">(unmapped)</option>
                      {stagedResult.detectedColumns.map((col) => (
                        <option key={col} value={col}>
                          {col}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>
            </div>

            {/* Missing fields summary */}
            <div className="text-[11px] font-mono text-[#7D889B] flex flex-wrap gap-x-4 gap-y-1">
              <span>Missing fields:</span>
              <span>timestamp={stagedResult.missingFields.timestamp}</span>
              <span>service={stagedResult.missingFields.service}</span>
              <span>level={stagedResult.missingFields.level}</span>
              <span>message={stagedResult.missingFields.message}</span>
              <span>trace_id={stagedResult.missingFields.trace_id}</span>
              <span>request_id={stagedResult.missingFields.request_id}</span>
              <span>duration_ms={stagedResult.missingFields.duration_ms}</span>
            </div>

            {/* Parse Errors List */}
            {stagedResult.parseErrors.length > 0 && (
              <div className="border border-rose-500/30 bg-rose-500/5 rounded-[3px] p-3 space-y-1.5">
                <div className="text-xs font-semibold text-rose-400">
                  Parsing &amp; Validation Errors ({stagedResult.parseErrors.length})
                </div>
                <div className="max-h-36 overflow-y-auto space-y-1 font-mono text-[11px]">
                  {stagedResult.parseErrors.slice(0, 20).map((err, i) => (
                    <div key={i} className="text-[#D8DEE9]">
                      <span className="text-rose-400">Row {err.rowIndex}:</span> {err.reason}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Preview Table */}
            {stagedResult.events.length > 0 && (
              <div className="border border-[#232934] rounded-[3px] overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs font-mono">
                  <thead>
                    <tr className="bg-[#0E1116] border-b border-[#232934] text-[11px] text-[#7D889B]">
                      <th className="py-2 px-3">Timestamp</th>
                      <th className="py-2 px-3">Service</th>
                      <th className="py-2 px-3">Level</th>
                      <th className="py-2 px-3">Trace ID</th>
                      <th className="py-2 px-3">Duration</th>
                      <th className="py-2 px-3">Message</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1C212A]">
                    {stagedResult.events.slice(0, 8).map((ev) => (
                      <tr key={ev.id}>
                        <td className="py-1.5 px-3 text-[#7D889B] whitespace-nowrap">
                          {formatTimestamp(ev.timestamp, settings.timezone)}
                        </td>
                        <td className="py-1.5 px-3 text-[#ECEFF4] whitespace-nowrap">{ev.service}</td>
                        <td className={`py-1.5 px-3 whitespace-nowrap ${severityTextClass(ev.level)}`}>
                          {ev.level}
                        </td>
                        <td className="py-1.5 px-3 text-sky-400/90 whitespace-nowrap">
                          {ev.trace_id || '—'}
                        </td>
                        <td className="py-1.5 px-3 text-[#9BA4B5] whitespace-nowrap tabular-nums">
                          {ev.duration_ms !== null ? `${ev.duration_ms}ms` : '—'}
                        </td>
                        <td className="py-1.5 px-3 text-[#D8DEE9] max-w-md truncate">{ev.message}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>
      )}

      {/* Dataset History */}
      <section className="border border-[#232934] bg-[#111419] rounded-[4px] overflow-hidden">
        <div className="px-4 py-3 border-b border-[#232934] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Database className="w-4 h-4 text-sky-400" />
            <h2 className="text-sm font-semibold text-[#ECEFF4]">Loaded Datasets ({datasets.length})</h2>
          </div>
          <span className="text-[11px] text-[#7D889B]">
            Demo datasets are clearly marked separately from user-imported files
          </span>
        </div>

        <div className="divide-y divide-[#1C212A]">
          {datasets.map((ds) => {
            const isActive = ds.id === activeDataset.id;
            const errCount = ds.events.filter((e) => e.level === 'ERROR' || e.level === 'CRITICAL').length;
            return (
              <div
                key={ds.id}
                className={`p-4 flex flex-wrap items-center justify-between gap-4 ${
                  isActive ? 'bg-[#151A22]' : 'hover:bg-[#141820]'
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <span className="text-sm font-semibold text-[#ECEFF4]">{ds.name}</span>
                    {isActive && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-sky-400">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Active
                      </span>
                    )}
                    <span className="text-xs text-[#647084]">·</span>
                    <span
                      className={`text-xs font-mono ${
                        ds.source === 'demo' ? 'text-[#9BA4B5]' : 'text-emerald-400'
                      }`}
                    >
                      {ds.source === 'demo' ? 'Bundled Demo Data' : 'User Imported Data'}
                    </span>
                  </div>
                  <p className="text-xs text-[#7D889B] mt-1">{ds.description}</p>
                  <div className="mt-1.5 flex flex-wrap items-center gap-3 text-[11px] font-mono text-[#7D889B] tabular-nums">
                    <span>{ds.events.length} events</span>
                    <span>·</span>
                    <span className={errCount > 0 ? 'text-rose-400' : ''}>{errCount} errors</span>
                    <span>·</span>
                    <span>{ds.format.toUpperCase()}</span>
                    <span>·</span>
                    <span>{ds.parseErrors.length} parse errors</span>
                    <span>·</span>
                    <span>{ds.duplicateCount} duplicates</span>
                    <span>·</span>
                    <span>{formatTimestamp(ds.createdAt, settings.timezone, true)}</span>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {!isActive && (
                    <button
                      type="button"
                      onClick={() => setActiveDataset(ds.id)}
                      className="px-3 py-1.5 text-xs font-medium bg-[#161A21] hover:bg-[#1C212A] border border-[#232934] text-[#ECEFF4] rounded-[3px] whitespace-nowrap"
                    >
                      Switch Active
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setActiveDataset(ds.id);
                      setActiveView('explorer');
                    }}
                    className="px-3 py-1.5 text-xs font-medium bg-[#161A21] hover:bg-[#1C212A] border border-[#232934] text-sky-400 rounded-[3px] whitespace-nowrap"
                  >
                    Inspect Events
                  </button>
                  <button
                    type="button"
                    disabled={datasets.length <= 1}
                    onClick={() => deleteDataset(ds.id)}
                    title={datasets.length <= 1 ? 'At least one dataset must remain loaded' : 'Delete dataset'}
                    className="p-1.5 text-[#7D889B] hover:text-rose-400 disabled:opacity-30 rounded-[3px] hover:bg-[#1C212A]"
                    aria-label={`Delete ${ds.name}`}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
