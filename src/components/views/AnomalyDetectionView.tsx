import React, { useMemo, useState } from 'react';
import {
  CartesianGrid,
  ComposedChart,
  Line,
  Bar,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AlertTriangle, FolderPlus, Info, ListFilter } from 'lucide-react';
import { detectAnomalies } from '../../engine/anomalyEngine';
import { useActiveDataset, useBlackboxStore } from '../../store/useBlackboxStore';
import { AnomalyType, DetectedAnomaly } from '../../types/blackbox';
import { anomalySeverityClass, formatTimestamp } from '../../utils/format';

const TYPE_LABELS: Record<AnomalyType, string> = {
  error_rate_spike: 'Error-Rate Spike',
  latency_surge: 'Latency Surge',
  volume_change: 'Event Volume Shift',
  repeated_error_pattern: 'Repeated Error Pattern',
  abnormal_service_failure: 'Abnormal Service Failure Rate',
};

export const AnomalyDetectionView: React.FC = () => {
  const dataset = useActiveDataset();
  const settings = useBlackboxStore((s) => s.settings);
  const updateAnomalyConfig = useBlackboxStore((s) => s.updateAnomalyConfig);
  const updateExplorerFilters = useBlackboxStore((s) => s.updateExplorerFilters);
  const setActiveView = useBlackboxStore((s) => s.setActiveView);
  const createInvestigation = useBlackboxStore((s) => s.createInvestigation);

  const [typeFilter, setTypeFilter] = useState<AnomalyType | 'all'>('all');

  const result = useMemo(
    () => detectAnomalies(dataset.events, settings.anomalyConfig),
    [dataset.events, settings.anomalyConfig]
  );

  const filteredAnomalies = useMemo(
    () =>
      typeFilter === 'all'
        ? result.anomalies
        : result.anomalies.filter((a) => a.type === typeFilter),
    [result.anomalies, typeFilter]
  );

  const handleInspectEvents = (anom: DetectedAnomaly) => {
    updateExplorerFilters({
      services: anom.service !== 'multiple-services' ? [anom.service] : [],
      startTime: anom.startTime,
      endTime: anom.endTime,
      levels: anom.type === 'latency_surge' || anom.type === 'volume_change' ? [] : ['CRITICAL', 'ERROR'],
    });
    setActiveView('explorer');
  };

  const handleInvestigateAnomaly = (anom: DetectedAnomaly) => {
    createInvestigation({
      title: `Investigation: ${anom.title}`,
      description: `${anom.reason} (Detected via ${anom.method})`,
      severity: anom.severity === 'critical' ? 'SEV-1' : anom.severity === 'high' ? 'SEV-2' : 'SEV-3',
      selectedEventIds: anom.relatedEventIds,
      relatedServices: anom.service !== 'multiple-services' ? [anom.service] : [],
      startTime: anom.startTime,
      endTime: anom.endTime,
    });
    setActiveView('investigation');
  };

  return (
    <div className="p-5 lg:p-6 space-y-5 max-w-[1560px] mx-auto">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#232934] pb-4">
        <div>
          <h1 className="text-xl font-semibold text-[#ECEFF4]">Statistical Anomaly Detection</h1>
          <p className="text-xs text-[#9BA4B5] mt-1">
            Deterministic statistical detectors using moving averages, standard deviation, Z-scores, and rolling failure thresholds.
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs text-[#9BA4B5] bg-[#111419] border border-[#232934] rounded-[3px] px-3 py-1.5">
          <Info className="w-3.5 h-3.5 text-sky-400 shrink-0" />
          <span>Rule-based &amp; Z-score statistical engine — not a black-box AI model.</span>
        </div>
      </div>

      {/* Live Threshold Calibration Strip */}
      <section className="border border-[#232934] bg-[#111419] rounded-[4px] p-4 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 text-xs">
        <div>
          <div className="flex justify-between text-[#9BA4B5] mb-1">
            <span>Z-Score Threshold</span>
            <span className="font-mono text-sky-400 tabular-nums">
              {settings.anomalyConfig.zScoreThreshold.toFixed(1)}σ
            </span>
          </div>
          <input
            type="range"
            min={1.5}
            max={4.0}
            step={0.1}
            value={settings.anomalyConfig.zScoreThreshold}
            onChange={(e) => updateAnomalyConfig({ zScoreThreshold: Number(e.target.value) })}
            className="w-full accent-sky-400"
          />
        </div>

        <div>
          <div className="flex justify-between text-[#9BA4B5] mb-1">
            <span>Bucket Window</span>
            <span className="font-mono text-sky-400 tabular-nums">
              {settings.anomalyConfig.bucketSizeSec}s
            </span>
          </div>
          <select
            value={settings.anomalyConfig.bucketSizeSec}
            onChange={(e) => updateAnomalyConfig({ bucketSizeSec: Number(e.target.value) })}
            className="w-full h-8 px-2 bg-[#0B0D10] border border-[#232934] rounded-[3px] font-mono text-[#ECEFF4]"
          >
            <option value={60}>60 seconds</option>
            <option value={120}>120 seconds</option>
            <option value={300}>300 seconds</option>
            <option value={600}>600 seconds</option>
          </select>
        </div>

        <div>
          <div className="flex justify-between text-[#9BA4B5] mb-1">
            <span>Repeated Pattern Min</span>
            <span className="font-mono text-sky-400 tabular-nums">
              {settings.anomalyConfig.repeatedErrorThreshold}x
            </span>
          </div>
          <input
            type="range"
            min={2}
            max={12}
            step={1}
            value={settings.anomalyConfig.repeatedErrorThreshold}
            onChange={(e) => updateAnomalyConfig({ repeatedErrorThreshold: Number(e.target.value) })}
            className="w-full accent-sky-400"
          />
        </div>

        <div>
          <div className="flex justify-between text-[#9BA4B5] mb-1">
            <span>Service Failure Ratio Cutoff</span>
            <span className="font-mono text-sky-400 tabular-nums">
              {settings.anomalyConfig.serviceFailureRateThreshold}%
            </span>
          </div>
          <input
            type="range"
            min={5}
            max={50}
            step={1}
            value={settings.anomalyConfig.serviceFailureRateThreshold}
            onChange={(e) =>
              updateAnomalyConfig({ serviceFailureRateThreshold: Number(e.target.value) })
            }
            className="w-full accent-sky-400"
          />
        </div>
      </section>

      {result.insufficientDataReason && (
        <div className="border border-amber-500/30 bg-[#111419] rounded-[4px] p-4 text-xs text-amber-300">
          {result.insufficientDataReason}
        </div>
      )}

      {/* Dual-Axis Error Rate & Average Latency Chart */}
      {result.buckets.length > 0 && (
        <section className="border border-[#232934] bg-[#111419] rounded-[4px] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div>
              <h2 className="text-sm font-semibold text-[#ECEFF4]">
                Rolling Error Count vs. Mean Latency
              </h2>
              <p className="text-xs text-[#7D889B]">
                Bucketed telemetry used as the statistical baseline for spike detection
              </p>
            </div>
            <div className="flex items-center gap-3 font-mono text-[11px]">
              <span className="text-rose-400">■ Errors/bucket</span>
              <span className="text-sky-400">— Avg Latency (ms)</span>
            </div>
          </div>
          <div className="h-[220px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={result.buckets} margin={{ top: 6, right: 8, left: -12, bottom: 0 }}>
                <CartesianGrid stroke="#1C212A" strokeDasharray="2 2" vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fill: '#7D889B', fontSize: 11, fontFamily: 'IBM Plex Mono' }}
                  axisLine={{ stroke: '#232934' }}
                  tickLine={false}
                />
                <YAxis
                  yAxisId="left"
                  tick={{ fill: '#7D889B', fontSize: 11, fontFamily: 'IBM Plex Mono' }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  yAxisId="right"
                  orientation="right"
                  tick={{ fill: '#38BDF8', fontSize: 11, fontFamily: 'IBM Plex Mono' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0E1116',
                    border: '1px solid #2F3746',
                    borderRadius: '3px',
                    fontSize: '12px',
                    fontFamily: 'IBM Plex Mono',
                  }}
                />
                <Bar yAxisId="left" dataKey="errors" fill="#F43F5E" name="Errors" barSize={14} />
                <Line
                  yAxisId="right"
                  type="monotone"
                  dataKey="avgLatencyMs"
                  stroke="#38BDF8"
                  strokeWidth={2}
                  dot={false}
                  name="Avg Latency (ms)"
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </section>
      )}

      {/* Detector Type Filter */}
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => setTypeFilter('all')}
          className={`px-2.5 py-1 text-xs rounded-[3px] border ${
            typeFilter === 'all'
              ? 'bg-[#192331] border-sky-500/40 text-[#ECEFF4] font-medium'
              : 'bg-[#111419] border-[#232934] text-[#9BA4B5] hover:text-[#ECEFF4]'
          }`}
        >
          All Anomalies ({result.anomalies.length})
        </button>
        {(Object.keys(TYPE_LABELS) as AnomalyType[]).map((t) => {
          const count = result.anomalies.filter((a) => a.type === t).length;
          return (
            <button
              key={t}
              type="button"
              onClick={() => setTypeFilter(t)}
              className={`px-2.5 py-1 text-xs rounded-[3px] border whitespace-nowrap ${
                typeFilter === t
                  ? 'bg-[#192331] border-sky-500/40 text-[#ECEFF4] font-medium'
                  : 'bg-[#111419] border-[#232934] text-[#9BA4B5] hover:text-[#ECEFF4]'
              }`}
            >
              {TYPE_LABELS[t]} ({count})
            </button>
          );
        })}
      </div>

      {/* Anomaly Findings List */}
      <div className="space-y-3">
        {filteredAnomalies.length === 0 ? (
          <div className="border border-[#232934] bg-[#111419] rounded-[4px] p-8 text-center text-xs text-[#7D889B]">
            No statistical anomalies triggered under current threshold parameters.
          </div>
        ) : (
          filteredAnomalies.map((anom) => (
            <article
              key={anom.id}
              className="border border-[#232934] bg-[#111419] rounded-[4px] p-4 space-y-3"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    <span className={`uppercase ${anomalySeverityClass(anom.severity)}`}>
                      {anom.severity}
                    </span>
                    <span className="text-[#647084]">·</span>
                    <span className="text-[#9BA4B5]">{TYPE_LABELS[anom.type]}</span>
                    <span className="text-[#647084]">·</span>
                    <span className="text-sky-400">{anom.service}</span>
                    <span className="text-[#647084]">·</span>
                    <span className="text-[#7D889B]">Confidence: {anom.confidence}</span>
                  </div>
                  <h3 className="text-sm font-semibold text-[#ECEFF4]">{anom.title}</h3>
                  <p className="text-xs text-[#D8DEE9] leading-relaxed">{anom.reason}</p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleInspectEvents(anom)}
                    className="px-2.5 py-1.5 text-xs bg-[#161A21] hover:bg-[#1C212A] border border-[#232934] rounded-[3px] text-[#ECEFF4] flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <ListFilter className="w-3.5 h-3.5 text-sky-400" />
                    Inspect {anom.eventCount} Events
                  </button>
                  <button
                    type="button"
                    onClick={() => handleInvestigateAnomaly(anom)}
                    className="px-2.5 py-1.5 text-xs bg-sky-500 hover:bg-sky-400 text-[#071018] font-semibold rounded-[3px] flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <FolderPlus className="w-3.5 h-3.5" />
                    Investigate
                  </button>
                </div>
              </div>

              <div className="pt-2.5 border-t border-[#1C212A] grid grid-cols-2 md:grid-cols-5 gap-3 font-mono text-[11px] tabular-nums">
                <div>
                  <div className="text-[#647084]">Method</div>
                  <div className="text-[#9BA4B5] truncate" title={anom.method}>{anom.method}</div>
                </div>
                <div>
                  <div className="text-[#647084]">Observed</div>
                  <div className="text-[#ECEFF4]">{anom.observedValue} {anom.unit}</div>
                </div>
                <div>
                  <div className="text-[#647084]">Baseline (μ ± σ)</div>
                  <div className="text-[#9BA4B5]">
                    {anom.baselineMean} ± {anom.baselineStdDev}
                  </div>
                </div>
                <div>
                  <div className="text-[#647084]">Z-Score</div>
                  <div className="text-amber-400">
                    {anom.zScore !== null ? `${anom.zScore.toFixed(2)}σ` : 'Threshold Rule'}
                  </div>
                </div>
                <div>
                  <div className="text-[#647084]">Time Window</div>
                  <div className="text-[#9BA4B5] truncate">
                    {formatTimestamp(anom.startTime, settings.timezone)} – {formatTimestamp(anom.endTime, settings.timezone)}
                  </div>
                </div>
              </div>
            </article>
          ))
        )}
      </div>
    </div>
  );
};
