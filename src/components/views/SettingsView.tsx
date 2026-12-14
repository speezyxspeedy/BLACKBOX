import React, { useEffect, useState } from 'react';
import { Database, RotateCcw, ShieldCheck } from 'lucide-react';
import { getStorageDiagnostics } from '../../storage/indexedDb';
import { useBlackboxStore } from '../../store/useBlackboxStore';

export const SettingsView: React.FC = () => {
  const settings = useBlackboxStore((s) => s.settings);
  const updateSettings = useBlackboxStore((s) => s.updateSettings);
  const updateAnomalyConfig = useBlackboxStore((s) => s.updateAnomalyConfig);
  const resetToDemoDefaults = useBlackboxStore((s) => s.resetToDemoDefaults);
  const datasets = useBlackboxStore((s) => s.datasets);
  const investigations = useBlackboxStore((s) => s.investigations);

  const [diag, setDiag] = useState<{
    engine: string;
    available: boolean;
    estimatedUsageKb: number | null;
  } | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  useEffect(() => {
    getStorageDiagnostics().then(setDiag);
  }, [datasets.length, investigations.length]);

  return (
    <div className="p-5 lg:p-6 max-w-4xl mx-auto space-y-6">
      <div className="border-b border-[#232934] pb-4">
        <h1 className="text-xl font-semibold text-[#ECEFF4]">Workstation Settings</h1>
        <p className="text-xs text-[#9BA4B5] mt-1">
          Configure investigator identity, timestamp formatting, statistical detection defaults, secret redaction, and local IndexedDB storage.
        </p>
      </div>

      {/* Investigator Profile */}
      <section className="border border-[#232934] bg-[#111419] rounded-[4px] p-5 space-y-4 text-xs">
        <h2 className="text-sm font-semibold text-[#ECEFF4]">Investigator Profile</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-[#9BA4B5] mb-1">Display Name (used in reports &amp; notes)</label>
            <input
              type="text"
              value={settings.investigatorName}
              onChange={(e) => updateSettings({ investigatorName: e.target.value })}
              className="w-full h-8 px-2.5 bg-[#0B0D10] border border-[#232934] rounded-[3px] text-[#ECEFF4] focus:outline-none focus:border-sky-400"
            />
          </div>
          <div>
            <label className="block text-[#9BA4B5] mb-1">Role / Title</label>
            <input
              type="text"
              value={settings.investigatorRole}
              onChange={(e) => updateSettings({ investigatorRole: e.target.value })}
              className="w-full h-8 px-2.5 bg-[#0B0D10] border border-[#232934] rounded-[3px] text-[#ECEFF4] focus:outline-none focus:border-sky-400"
            />
          </div>
        </div>
      </section>

      {/* Display & Data Integrity */}
      <section className="border border-[#232934] bg-[#111419] rounded-[4px] p-5 space-y-4 text-xs">
        <h2 className="text-sm font-semibold text-[#ECEFF4]">Display &amp; Data Integrity</h2>
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-4">
            <div>
              <div className="text-[#ECEFF4] font-medium">Timestamp Timezone</div>
              <div className="text-[#7D889B]">UTC is recommended for cross-region incident correlation.</div>
            </div>
            <div className="flex items-center bg-[#0B0D10] border border-[#232934] rounded-[3px] p-0.5">
              {(['UTC', 'local'] as const).map((tz) => (
                <button
                  key={tz}
                  type="button"
                  onClick={() => updateSettings({ timezone: tz })}
                  className={`px-3 py-1 rounded-[2px] font-mono ${
                    settings.timezone === tz
                      ? 'bg-[#1F2735] text-[#ECEFF4] font-semibold'
                      : 'text-[#7D889B] hover:text-[#ECEFF4]'
                  }`}
                >
                  {tz === 'UTC' ? 'UTC' : 'Local'}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between gap-4 border-t border-[#1C212A] pt-3">
            <div>
              <div className="text-[#ECEFF4] font-medium">Compact Log Table Density</div>
              <div className="text-[#7D889B]">Reduce vertical row padding in Event Explorer for high-volume triage.</div>
            </div>
            <input
              type="checkbox"
              checked={settings.compactRows}
              onChange={(e) => updateSettings({ compactRows: e.target.checked })}
              className="accent-sky-400 w-4 h-4"
            />
          </div>

          <div className="flex items-center justify-between gap-4 border-t border-[#1C212A] pt-3">
            <div className="flex items-start gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <div className="text-[#ECEFF4] font-medium">Automatic Credential &amp; Secret Redaction on Import</div>
                <div className="text-[#7D889B]">
                  Masks Bearer tokens, API keys, AWS keys, and password fields during log normalization so credentials are never exposed in exports.
                </div>
              </div>
            </div>
            <input
              type="checkbox"
              checked={settings.redactSecrets}
              onChange={(e) => updateSettings({ redactSecrets: e.target.checked })}
              className="accent-sky-400 w-4 h-4 shrink-0"
            />
          </div>
        </div>
      </section>

      {/* Default Statistical Detector Parameters */}
      <section className="border border-[#232934] bg-[#111419] rounded-[4px] p-5 space-y-4 text-xs">
        <h2 className="text-sm font-semibold text-[#ECEFF4]">Statistical Anomaly Baseline</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 font-mono">
          <div>
            <label className="block font-sans text-[#9BA4B5] mb-1">Z-Score Threshold (σ)</label>
            <input
              type="number"
              step={0.1}
              min={1.2}
              max={5}
              value={settings.anomalyConfig.zScoreThreshold}
              onChange={(e) => updateAnomalyConfig({ zScoreThreshold: Number(e.target.value) || 2.0 })}
              className="w-full h-8 px-2.5 bg-[#0B0D10] border border-[#232934] rounded-[3px] text-[#ECEFF4]"
            />
          </div>
          <div>
            <label className="block font-sans text-[#9BA4B5] mb-1">Time Bucket Window (seconds)</label>
            <input
              type="number"
              step={30}
              min={30}
              max={3600}
              value={settings.anomalyConfig.bucketSizeSec}
              onChange={(e) => updateAnomalyConfig({ bucketSizeSec: Number(e.target.value) || 120 })}
              className="w-full h-8 px-2.5 bg-[#0B0D10] border border-[#232934] rounded-[3px] text-[#ECEFF4]"
            />
          </div>
        </div>
      </section>

      {/* Runtime Mode & Local Storage Transparency */}
      <section className="border border-[#232934] bg-[#111419] rounded-[4px] p-5 space-y-3 text-xs">
        <div className="flex items-center gap-2">
          <Database className="w-4 h-4 text-sky-400" />
          <h2 className="text-sm font-semibold text-[#ECEFF4]">Execution Engine &amp; Persistence</h2>
        </div>
        <p className="text-[#9BA4B5] leading-relaxed">
          BLACKBOX is currently operating in <strong className="text-[#ECEFF4]">Local Browser Demo &amp; Analysis Mode</strong>. All CSV/JSON/JSONL parsing, trace reconstruction, dependency graph computation, Z-score anomaly detection, and PDF report exports run deterministically inside your browser and persist locally via IndexedDB. No remote backend API is simulated or required.
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 font-mono text-[11px] pt-1">
          <div className="p-2.5 bg-[#0E1116] border border-[#232934] rounded-[3px]">
            <div className="text-[#647084]">Persistence</div>
            <div className="text-[#ECEFF4] mt-0.5">{diag?.engine ?? 'IndexedDB'}</div>
          </div>
          <div className="p-2.5 bg-[#0E1116] border border-[#232934] rounded-[3px]">
            <div className="text-[#647084]">Stored Records</div>
            <div className="text-[#ECEFF4] mt-0.5">
              {datasets.length} datasets · {investigations.length} investigations
            </div>
          </div>
          <div className="p-2.5 bg-[#0E1116] border border-[#232934] rounded-[3px]">
            <div className="text-[#647084]">Estimated Usage</div>
            <div className="text-[#ECEFF4] mt-0.5">
              {diag?.estimatedUsageKb !== null && diag?.estimatedUsageKb !== undefined
                ? `${diag.estimatedUsageKb} KB`
                : 'Local browser quota'}
            </div>
          </div>
        </div>

        <div className="pt-3 border-t border-[#1C212A] flex flex-wrap items-center justify-between gap-3">
          <span className="text-[#7D889B]">
            Clear imported datasets and restore the bundled demo workspace.
          </span>
          {!confirmReset ? (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="px-3 py-1.5 bg-[#161A21] hover:bg-[#1C212A] border border-rose-500/40 text-rose-400 rounded-[3px] flex items-center gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset Workspace to Demo Defaults
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="px-2.5 py-1.5 text-[#9BA4B5] hover:text-[#ECEFF4]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  await resetToDemoDefaults();
                  setConfirmReset(false);
                }}
                className="px-3 py-1.5 bg-rose-500 text-white font-semibold rounded-[3px]"
              >
                Confirm Reset
              </button>
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
