import React from 'react';
import {
  Activity,
  AlertTriangle,
  Database,
  FileText,
  FolderSearch,
  GitBranch,
  LayoutGrid,
  ListFilter,
  Network,
  Settings,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { useActiveDataset, useBlackboxStore } from '../../store/useBlackboxStore';
import { detectAnomalies } from '../../engine/anomalyEngine';
import { NavView } from '../../types/blackbox';

interface SidebarProps {
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const NAV_ITEMS: { id: NavView; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'overview', label: 'Overview', icon: LayoutGrid },
  { id: 'investigation', label: 'Investigation Workspace', icon: FolderSearch },
  { id: 'explorer', label: 'Event Explorer', icon: ListFilter },
  { id: 'timeline', label: 'Timeline', icon: Activity },
  { id: 'traces', label: 'Trace Explorer', icon: GitBranch },
  { id: 'dependencies', label: 'Dependency Graph', icon: Network },
  { id: 'anomalies', label: 'Anomaly Detection', icon: AlertTriangle },
  { id: 'incidents', label: 'Incident Reports', icon: FileText },
  { id: 'datasets', label: 'Dataset Manager', icon: Database },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export const Sidebar: React.FC<SidebarProps> = ({ mobileOpen, onCloseMobile }) => {
  const activeView = useBlackboxStore((s) => s.activeView);
  const setActiveView = useBlackboxStore((s) => s.setActiveView);
  const investigations = useBlackboxStore((s) => s.investigations);
  const settings = useBlackboxStore((s) => s.settings);
  const persistenceStatus = useBlackboxStore((s) => s.persistenceStatus);
  const dataset = useActiveDataset();

  const anomalyCount = React.useMemo(
    () => detectAnomalies(dataset.events, settings.anomalyConfig).anomalies.length,
    [dataset.events, settings.anomalyConfig]
  );

  const errorCount = React.useMemo(
    () => dataset.events.filter((e) => e.level === 'ERROR' || e.level === 'CRITICAL').length,
    [dataset.events]
  );

  const openIncidentsCount = React.useMemo(
    () => investigations.filter((i) => i.status !== 'Resolved').length,
    [investigations]
  );

  const getCount = (id: NavView): string | null => {
    switch (id) {
      case 'explorer':
        return String(dataset.events.length);
      case 'anomalies':
        return anomalyCount > 0 ? String(anomalyCount) : null;
      case 'incidents':
        return openIncidentsCount > 0 ? String(openIncidentsCount) : null;
      case 'investigation':
        return investigations.length > 0 ? String(investigations.length) : null;
      default:
        return null;
    }
  };

  const navContent = (
    <div className="flex h-full flex-col bg-[#0E1116] border-r border-[#232934] select-none">
      <div className="flex items-center justify-between px-4 h-12 border-b border-[#232934] lg:hidden">
        <span className="text-sm font-semibold tracking-wider text-[#ECEFF4]">BLACKBOX</span>
        <button
          type="button"
          onClick={onCloseMobile}
          className="p-1.5 text-[#9BA4B5] hover:text-[#ECEFF4] focus-visible:outline focus-visible:outline-sky-400"
          aria-label="Close navigation menu"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto py-3 px-2 space-y-0.5" aria-label="Primary navigation">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeView === item.id;
          const count = getCount(item.id);
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setActiveView(item.id);
                onCloseMobile();
              }}
              className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 text-[13px] rounded-[3px] transition-colors text-left whitespace-nowrap ${
                isActive
                  ? 'bg-[#19202B] text-[#ECEFF4] font-medium'
                  : 'text-[#9BA4B5] hover:text-[#ECEFF4] hover:bg-[#141820]'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    isActive ? 'text-sky-400' : 'text-[#647084]'
                  }`}
                />
                <span className="truncate">{item.label}</span>
              </span>
              {count && (
                <span
                  className={`font-mono text-[11px] tabular-nums shrink-0 ${
                    item.id === 'anomalies' && anomalyCount > 0
                      ? 'text-amber-400'
                      : isActive
                        ? 'text-sky-400'
                        : 'text-[#647084]'
                  }`}
                >
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Transparent dataset & local storage provenance footer */}
      <div className="border-t border-[#232934] px-3.5 py-3 text-[11px] text-[#7D889B] space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[#9BA4B5] font-medium truncate">
            {dataset.source === 'demo' ? 'Demo Dataset' : 'Imported Dataset'}
          </span>
          <span className="font-mono tabular-nums text-rose-400 shrink-0">
            {errorCount} err
          </span>
        </div>
        <div className="flex items-center gap-1.5 text-[11px] text-[#647084]">
          <SlidersHorizontal className="w-3 h-3 shrink-0" />
          <span className="truncate">
            {persistenceStatus === 'local_indexeddb'
              ? 'Local Mode · IndexedDB'
              : 'Local Mode · Memory'}
          </span>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block w-[232px] shrink-0 h-full no-print">
        {navContent}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex no-print">
          <div
            className="fixed inset-0 bg-black/70"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative w-[256px] max-w-[82vw] h-full z-10">
            {navContent}
          </aside>
        </div>
      )}
    </>
  );
};
