import React, { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowRight, Plus, Upload } from 'lucide-react';
import { buildTimeBuckets, detectAnomalies } from '../../engine/anomalyEngine';
import { useActiveDataset, useBlackboxStore } from '../../store/useBlackboxStore';
import { formatDuration, formatTimestamp, severityTextClass, statusTextClass } from '../../utils/format';

export const OverviewView: React.FC = () => {
  const dataset = useActiveDataset();
  const investigations = useBlackboxStore((s) => s.investigations);
  const settings = useBlackboxStore((s) => s.settings);
  const setActiveView = useBlackboxStore((s) => s.setActiveView);
  const setActiveInvestigation = useBlackboxStore((s) => s.setActiveInvestigation);
  const selectEvent = useBlackboxStore((s) => s.selectEvent);
  const updateExplorerFilters = useBlackboxStore((s) => s.updateExplorerFilters);

  const metrics = useMemo(() => {
    const total = dataset.events.length;
    const errors = dataset.events.filter((e) => e.level === 'ERROR' || e.level === 'CRITICAL').length;
    const warnings = dataset.events.filter((e) => e.level === 'WARN').length;
    const services = Array.from(new Set(dataset.events.map((e) => e.service)));
    const { anomalies } = detectAnomalies(dataset.events, settings.anomalyConfig);
    const buckets = buildTimeBuckets(dataset.events, settings.anomalyConfig.bucketSizeSec);

    const errByServiceMap = new Map<string, { service: string; errors: number; warnings: number; total: number }>();
    for (const ev of dataset.events) {
      const entry = errByServiceMap.get(ev.service) || { service: ev.service, errors: 0, warnings: 0, total: 0 };
      entry.total++;
      if (ev.level === 'ERROR' || ev.level === 'CRITICAL') entry.errors++;
      if (ev.level === 'WARN') entry.warnings++;
      errByServiceMap.set(ev.service, entry);
    }

    const errByService = Array.from(errByServiceMap.values())
      .sort((a, b) => b.errors - a.errors || b.warnings - a.warnings)
      .slice(0, 8);

    const criticalEvents = [...dataset.events]
      .filter((e) => e.level === 'CRITICAL' || e.level === 'ERROR')
      .sort((a, b) => b.timestampMs - a.timestampMs)
      .slice(0, 8);

    return {
      total,
      errors,
      warnings,
      uniqueServices: services.length,
      anomaliesCount: anomalies.length,
      incidentsCount: investigations.length,
      buckets,
      errByService,
      criticalEvents,
    };
  }, [dataset.events, investigations.length, settings.anomalyConfig]);

  if (dataset.events.length === 0) {
    return (
      <div className="p-6 max-w-4xl mx-auto">
        <div className="border border-[#232934] bg-[#111419] rounded-[4px] p-8 text-center space-y-3">
          <h1 className="text-lg font-semibold text-[#ECEFF4]">No events in active dataset</h1>
          <p className="text-sm text-[#9BA4B5] max-w-md mx-auto">
            Import a CSV, JSON, or JSONL log file in Dataset Manager to calculate metrics, trace waterfalls, dependency graphs, and statistical anomalies.
          </p>
          <button
            type="button"
            onClick={() => setActiveView('datasets')}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-sky-500 hover:bg-sky-400 text-[#071018] rounded-[3px]"
          >
            <Upload className="w-3.5 h-3.5" />
            Import Log Dataset
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="p-5 lg:p-6 space-y-6 max-w-[1600px] mx-auto">
      {/* Header Row */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#232934] pb-4">
        <div>
          <div className="text-xs text-[#7D889B] flex items-center gap-2">
            <span>{dataset.source === 'demo' ? 'Bundled Demo Dataset' : 'User Imported Dataset'}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono">{dataset.rawFileName}</span>
            {dataset.parseErrors.length > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-amber-400 font-mono">
                  {dataset.parseErrors.length} parse warning(s)
                </span>
              </>
            )}
          </div>
          <h1 className="text-xl font-semibold text-[#ECEFF4] tracking-tight mt-1">
            {dataset.name}
          </h1>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveView('investigation')}
            className="px-3 py-1.5 text-xs font-medium bg-[#161A21] hover:bg-[#1C212A] border border-[#232934] text-[#ECEFF4] rounded-[3px] flex items-center gap-1.5 whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5 text-sky-400" />
            Open Investigation
          </button>
          <button
            type="button"
            onClick={() => setActiveView('explorer')}
            className="px-3 py-1.5 text-xs font-medium bg-[#161A21] hover:bg-[#1C212A] border border-[#232934] text-[#ECEFF4] rounded-[3px] flex items-center gap-1.5 whitespace-nowrap"
          >
            Explore Events
            <ArrowRight className="w-3.5 h-3.5 text-[#7D889B]" />
          </button>
        </div>
      </div>

      {/* 6 KPI Strip (Single-elevation hairline grid, tabular figures) */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 border border-[#232934] bg-[#111419] rounded-[4px] divide-y md:divide-y-0 md:divide-x divide-[#232934]">
        {[
          {
            label: 'Total Events',
            value: metrics.total.toLocaleString(),
            sub: `${dataset.duplicateCount} duplicates`,
            tone: 'text-[#ECEFF4]',
            onClick: () => setActiveView('explorer'),
          },
          {
            label: 'Errors & Critical',
            value: metrics.errors.toLocaleString(),
            sub: `${((metrics.errors / metrics.total) * 100).toFixed(1)}% of total`,
            tone: metrics.errors > 0 ? 'text-rose-400' : 'text-[#ECEFF4]',
            onClick: () => {
              updateExplorerFilters({ levels: ['CRITICAL', 'ERROR'] });
              setActiveView('explorer');
            },
          },
          {
            label: 'Warnings',
            value: metrics.warnings.toLocaleString(),
            sub: `${((metrics.warnings / metrics.total) * 100).toFixed(1)}% of total`,
            tone: metrics.warnings > 0 ? 'text-amber-400' : 'text-[#ECEFF4]',
            onClick: () => {
              updateExplorerFilters({ levels: ['WARN'] });
              setActiveView('explorer');
            },
          },
          {
            label: 'Unique Services',
            value: String(metrics.uniqueServices),
            sub: 'View dependency graph',
            tone: 'text-sky-400',
            onClick: () => setActiveView('dependencies'),
          },
          {
            label: 'Detected Anomalies',
            value: String(metrics.anomaliesCount),
            sub: `Z >= ${settings.anomalyConfig.zScoreThreshold.toFixed(1)}σ`,
            tone: metrics.anomaliesCount > 0 ? 'text-amber-400' : 'text-emerald-400',
            onClick: () => setActiveView('anomalies'),
          },
          {
            label: 'Investigations',
            value: String(metrics.incidentsCount),
            sub: `${investigations.filter((i) => i.status !== 'Resolved').length} active`,
            tone: 'text-[#ECEFF4]',
            onClick: () => setActiveView('incidents'),
          },
        ].map((kpi) => (
          <button
            key={kpi.label}
            type="button"
            onClick={kpi.onClick}
            className="p-4 text-left hover:bg-[#161A21] transition-colors"
          >
            <div className="text-xs text-[#7D889B]">{kpi.label}</div>
            <div className={`mt-1.5 text-2xl font-mono font-semibold tabular-nums ${kpi.tone}`}>
              {kpi.value}
            </div>
            <div className="mt-1 text-[11px] font-mono text-[#647084] tabular-nums truncate">
              {kpi.sub}
            </div>
          </button>
        ))}
      </div>

      {/* Charts Row: Event Volume Over Time + Error Distribution by Service */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <section className="xl:col-span-7 border border-[#232934] bg-[#111419] rounded-[4px] p-4 flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div>
              <h2 className="text-sm font-semibold text-[#ECEFF4]">Event Volume Over Time</h2>
              <p className="text-xs text-[#7D889B]">
                Stacked counts per {settings.anomalyConfig.bucketSizeSec}s window ({metrics.buckets.length} buckets)
              </p>
            </div>
            <div className="flex items-center gap-3 text-[11px] font-mono text-[#9BA4B5]">
              <span className="text-rose-400">■ Error/Crit</span>
              <span className="text-amber-400">■ Warn</span>
              <span className="text-sky-400/75">■ Info/Debug</span>
            </div>
          </div>
          <div className="h-[240px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={metrics.buckets} margin={{ top: 6, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid stroke="#1C212A" strokeDasharray="2 2" vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fill: '#7D889B', fontSize: 11, fontFamily: 'IBM Plex Mono' }}
                  axisLine={{ stroke: '#232934' }}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fill: '#7D889B', fontSize: 11, fontFamily: 'IBM Plex Mono' }}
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
                    color: '#ECEFF4',
                  }}
                />
                <Bar dataKey="info" stackId="a" fill="#2563EB" fillOpacity={0.55} name="Info/Debug" />
                <Bar dataKey="warnings" stackId="a" fill="#F59E0B" name="Warn" />
                <Bar dataKey="errors" stackId="a" fill="#F43F5E" name="Error/Critical" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="xl:col-span-5 border border-[#232934] bg-[#111419] rounded-[4px] p-4 flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div>
              <h2 className="text-sm font-semibold text-[#ECEFF4]">Error Distribution by Service</h2>
              <p className="text-xs text-[#7D889B]">Errors and warnings aggregated from active events</p>
            </div>
            <button
              type="button"
              onClick={() => setActiveView('dependencies')}
              className="text-xs text-sky-400 hover:text-sky-300 whitespace-nowrap"
            >
              Graph →
            </button>
          </div>
          <div className="h-[240px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={metrics.errByService}
                layout="vertical"
                margin={{ top: 4, right: 14, left: 16, bottom: 0 }}
              >
                <CartesianGrid stroke="#1C212A" strokeDasharray="2 2" horizontal={false} />
                <XAxis
                  type="number"
                  tick={{ fill: '#7D889B', fontSize: 11, fontFamily: 'IBM Plex Mono' }}
                  axisLine={{ stroke: '#232934' }}
                  tickLine={false}
                />
                <YAxis
                  type="category"
                  dataKey="service"
                  width={118}
                  tick={{ fill: '#D8DEE9', fontSize: 11, fontFamily: 'IBM Plex Mono' }}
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
                    color: '#ECEFF4',
                  }}
                />
                <Bar dataKey="errors" fill="#F43F5E" name="Errors" barSize={10} />
                <Bar dataKey="warnings" fill="#F59E0B" name="Warnings" barSize={10} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      {/* Bottom Split: Latest Critical Events + Recent Investigations */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <section className="xl:col-span-7 border border-[#232934] bg-[#111419] rounded-[4px] overflow-hidden">
          <div className="px-4 py-3 border-b border-[#232934] flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#ECEFF4]">Latest Critical &amp; Error Events</h2>
            <button
              type="button"
              onClick={() => {
                updateExplorerFilters({ levels: ['CRITICAL', 'ERROR'] });
                setActiveView('explorer');
              }}
              className="text-xs text-sky-400 hover:text-sky-300"
            >
              Inspect all errors →
            </button>
          </div>
          {metrics.criticalEvents.length === 0 ? (
            <div className="p-6 text-xs text-[#7D889B]">
              No ERROR or CRITICAL events found in this dataset.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#232934] text-[11px] text-[#7D889B] bg-[#0E1116]">
                    <th className="py-2 px-3 font-medium">Timestamp</th>
                    <th className="py-2 px-3 font-medium">Level</th>
                    <th className="py-2 px-3 font-medium">Service</th>
                    <th className="py-2 px-3 font-medium">Message</th>
                    <th className="py-2 px-3 font-medium text-right">Duration</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1C212A] font-mono">
                  {metrics.criticalEvents.map((ev) => (
                    <tr
                      key={ev.id}
                      onClick={() => selectEvent(ev.id, true)}
                      className="hover:bg-[#161A21] cursor-pointer transition-colors"
                    >
                      <td className="py-2 px-3 text-[#7D889B] whitespace-nowrap tabular-nums">
                        {formatTimestamp(ev.timestamp, settings.timezone)}
                      </td>
                      <td className={`py-2 px-3 whitespace-nowrap ${severityTextClass(ev.level)}`}>
                        {ev.level}
                      </td>
                      <td className="py-2 px-3 text-[#D8DEE9] whitespace-nowrap">{ev.service}</td>
                      <td className="py-2 px-3 text-[#ECEFF4] max-w-[320px] truncate">{ev.message}</td>
                      <td className="py-2 px-3 text-right text-[#9BA4B5] whitespace-nowrap tabular-nums">
                        {formatDuration(ev.duration_ms)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="xl:col-span-5 border border-[#232934] bg-[#111419] rounded-[4px] overflow-hidden">
          <div className="px-4 py-3 border-b border-[#232934] flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#ECEFF4]">Recent Investigations</h2>
            <button
              type="button"
              onClick={() => setActiveView('investigation')}
              className="text-xs text-sky-400 hover:text-sky-300"
            >
              Workspace →
            </button>
          </div>
          {investigations.length === 0 ? (
            <div className="p-6 text-xs text-[#7D889B] space-y-2">
              <p>No investigations created yet.</p>
              <button
                type="button"
                onClick={() => setActiveView('investigation')}
                className="text-sky-400 hover:underline"
              >
                Start your first investigation →
              </button>
            </div>
          ) : (
            <div className="divide-y divide-[#1C212A]">
              {investigations.slice(0, 5).map((inv) => (
                <button
                  key={inv.id}
                  type="button"
                  onClick={() => {
                    setActiveInvestigation(inv.id);
                    setActiveView('investigation');
                  }}
                  className="w-full text-left px-4 py-3 hover:bg-[#161A21] transition-colors"
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-[#ECEFF4] truncate">{inv.title}</span>
                    <span className={`font-mono text-[11px] shrink-0 ${statusTextClass(inv.status)}`}>
                      {inv.status}
                    </span>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-[#7D889B] font-mono tabular-nums">
                    <span>{inv.severity}</span>
                    <span>·</span>
                    <span>{inv.selectedEventIds.length} linked events</span>
                    <span>·</span>
                    <span>{inv.verifiedFindings.length} verified findings</span>
                    {inv.isDemo && (
                      <>
                        <span>·</span>
                        <span className="text-[#647084]">Demo</span>
                      </>
                    )}
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
