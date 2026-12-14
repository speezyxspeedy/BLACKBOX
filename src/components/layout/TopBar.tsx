import React, { useEffect, useRef, useState } from 'react';
import {
  Bell,
  ChevronDown,
  Database,
  Menu,
  Search,
  Upload,
  User,
} from 'lucide-react';
import { useActiveDataset, useBlackboxStore } from '../../store/useBlackboxStore';
import { formatTimestamp } from '../../utils/format';

interface TopBarProps {
  onOpenMobileMenu: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({ onOpenMobileMenu }) => {
  const datasets = useBlackboxStore((s) => s.datasets);
  const activeDataset = useActiveDataset();
  const setActiveDataset = useBlackboxStore((s) => s.setActiveDataset);
  const setActiveView = useBlackboxStore((s) => s.setActiveView);
  const setGlobalSearchOpen = useBlackboxStore((s) => s.setGlobalSearchOpen);
  const notifications = useBlackboxStore((s) => s.notifications);
  const markNotificationRead = useBlackboxStore((s) => s.markNotificationRead);
  const markAllNotificationsRead = useBlackboxStore((s) => s.markAllNotificationsRead);
  const settings = useBlackboxStore((s) => s.settings);

  const [datasetOpen, setDatasetOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setDatasetOpen(false);
        setNotifOpen(false);
        setProfileOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setGlobalSearchOpen(true);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [setGlobalSearchOpen]);

  const unreadCount = notifications.filter((n) => !n.read).length;
  const initials = settings.investigatorName
    .split(/\s+/)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <header
      ref={menuRef}
      className="h-12 bg-[#0E1116] border-b border-[#232934] px-3 lg:px-4 flex items-center justify-between gap-4 shrink-0 z-30 no-print"
    >
      {/* Left: Brand Logo & Mobile Trigger */}
      <div className="flex items-center gap-3 shrink-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          className="lg:hidden p-1.5 text-[#9BA4B5] hover:text-[#ECEFF4] rounded-[3px] hover:bg-[#161A21]"
          aria-label="Open navigation menu"
        >
          <Menu className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={() => setActiveView('overview')}
          className="flex items-center gap-2.5 text-left whitespace-nowrap shrink-0 focus-visible:outline focus-visible:outline-sky-400"
        >
          <svg
            width="20"
            height="20"
            viewBox="0 0 20 20"
            fill="none"
            aria-hidden="true"
            className="shrink-0"
          >
            <rect x="1" y="1" width="18" height="18" rx="2" fill="#161A21" stroke="#38BDF8" strokeWidth="1.25" />
            <rect x="5" y="5" width="10" height="10" fill="#0B0D10" stroke="#475569" strokeWidth="1" />
            <rect x="8" y="8" width="4" height="4" fill="#38BDF8" />
          </svg>
          <span className="text-[14px] font-bold tracking-[0.14em] text-[#ECEFF4]">
            BLACKBOX
          </span>
        </button>
      </div>

      {/* Center: Global Search + Dataset Selector */}
      <div className="flex items-center gap-2.5 flex-1 max-w-2xl min-w-0">
        <button
          type="button"
          onClick={() => setGlobalSearchOpen(true)}
          className="flex-1 min-w-[140px] max-w-md h-8 px-2.5 bg-[#0B0D10] border border-[#232934] hover:border-[#333C4D] rounded-[3px] flex items-center justify-between gap-2 text-xs text-[#7D889B] transition-colors"
        >
          <span className="flex items-center gap-2 truncate">
            <Search className="w-3.5 h-3.5 shrink-0 text-[#647084]" />
            <span className="truncate">Search events, trace IDs, services, incidents...</span>
          </span>
          <kbd className="hidden sm:inline font-mono text-[10px] text-[#647084] shrink-0">
            ⌘K
          </kbd>
        </button>

        {/* Dataset Selector Dropdown */}
        <div className="relative shrink-0">
          <button
            type="button"
            onClick={() => {
              setDatasetOpen((o) => !o);
              setNotifOpen(false);
              setProfileOpen(false);
            }}
            className="h-8 px-2.5 bg-[#111419] border border-[#232934] hover:border-[#333C4D] rounded-[3px] flex items-center gap-2 text-xs text-[#ECEFF4] transition-colors max-w-[240px]"
            aria-expanded={datasetOpen}
          >
            <Database className="w-3.5 h-3.5 text-sky-400 shrink-0" />
            <span className="truncate font-medium">{activeDataset.name}</span>
            <ChevronDown className="w-3.5 h-3.5 text-[#647084] shrink-0" />
          </button>

          {datasetOpen && (
            <div className="absolute right-0 mt-1.5 w-80 bg-[#111419] border border-[#2F3746] rounded-[4px] py-1 z-50 shadow-xl">
              <div className="px-3 py-1.5 border-b border-[#232934] flex items-center justify-between text-[11px] text-[#7D889B]">
                <span>Active Dataset</span>
                <span className="font-mono tabular-nums">{datasets.length} loaded</span>
              </div>
              <div className="max-h-64 overflow-y-auto divide-y divide-[#1C212A]">
                {datasets.map((ds) => {
                  const selected = ds.id === activeDataset.id;
                  return (
                    <button
                      key={ds.id}
                      type="button"
                      onClick={() => {
                        setActiveDataset(ds.id);
                        setDatasetOpen(false);
                      }}
                      className={`w-full text-left px-3 py-2 text-xs transition-colors ${
                        selected ? 'bg-[#19202B] text-[#ECEFF4]' : 'text-[#9BA4B5] hover:bg-[#161A21]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium truncate text-[#ECEFF4]">{ds.name}</span>
                        {selected && <span className="text-[11px] text-sky-400 shrink-0">Active</span>}
                      </div>
                      <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-[#7D889B] font-mono tabular-nums">
                        <span>{ds.source === 'demo' ? 'Demo' : 'Imported'}</span>
                        <span>·</span>
                        <span>{ds.events.length} events</span>
                        <span>·</span>
                        <span>{ds.format.toUpperCase()}</span>
                      </div>
                    </button>
                  );
                })}
              </div>
              <div className="border-t border-[#232934] p-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setDatasetOpen(false);
                    setActiveView('datasets');
                  }}
                  className="w-full px-2.5 py-1.5 text-xs text-sky-400 hover:bg-[#161A21] rounded-[3px] text-left font-medium"
                >
                  Manage or import datasets →
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Right: Import Data, Notifications, User Profile */}
      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={() => setActiveView('datasets')}
          className="h-8 px-3 bg-sky-500 hover:bg-sky-400 text-[#071018] font-semibold text-xs rounded-[3px] flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
        >
          <Upload className="w-3.5 h-3.5 shrink-0" />
          <span className="hidden sm:inline">Import Data</span>
        </button>

        {/* Notifications */}
        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setNotifOpen((o) => !o);
              setDatasetOpen(false);
              setProfileOpen(false);
            }}
            className="h-8 px-2 bg-[#111419] border border-[#232934] hover:border-[#333C4D] rounded-[3px] flex items-center gap-1.5 text-xs text-[#9BA4B5] hover:text-[#ECEFF4] transition-colors"
            aria-label="Notifications"
          >
            <Bell className="w-3.5 h-3.5" />
            {unreadCount > 0 && (
              <span className="font-mono text-[11px] tabular-nums text-amber-400">
                {unreadCount}
              </span>
            )}
          </button>

          {notifOpen && (
            <div className="absolute right-0 mt-1.5 w-96 max-w-[92vw] bg-[#111419] border border-[#2F3746] rounded-[4px] z-50 shadow-xl">
              <div className="px-3 py-2 border-b border-[#232934] flex items-center justify-between">
                <span className="text-xs font-semibold text-[#ECEFF4]">
                  Investigation Alerts ({notifications.length})
                </span>
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={markAllNotificationsRead}
                    className="text-[11px] text-sky-400 hover:text-sky-300"
                  >
                    Mark all read
                  </button>
                )}
              </div>
              <div className="max-h-80 overflow-y-auto divide-y divide-[#1C212A]">
                {notifications.length === 0 ? (
                  <div className="px-3 py-6 text-center text-xs text-[#647084]">
                    No active alerts for this dataset.
                  </div>
                ) : (
                  notifications.map((n) => (
                    <button
                      key={n.id}
                      type="button"
                      onClick={() => {
                        markNotificationRead(n.id);
                        if (n.targetView) setActiveView(n.targetView);
                        setNotifOpen(false);
                      }}
                      className={`w-full text-left px-3 py-2.5 hover:bg-[#161A21] transition-colors ${
                        n.read ? 'opacity-65' : ''
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px] text-[#7D889B]">
                        <span
                          className={
                            n.category === 'anomaly'
                              ? 'text-amber-400 font-medium'
                              : n.category === 'parse'
                                ? 'text-rose-400 font-medium'
                                : 'text-sky-400 font-medium'
                          }
                        >
                          {n.category === 'anomaly'
                            ? 'Statistical Anomaly'
                            : n.category === 'parse'
                              ? 'Parse Warning'
                              : n.category === 'investigation'
                                ? 'Investigation'
                                : 'Dataset'}
                        </span>
                        <span className="font-mono tabular-nums">
                          {formatTimestamp(n.timestamp, settings.timezone)}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs font-medium text-[#ECEFF4]">{n.title}</p>
                      <p className="mt-0.5 text-[11px] text-[#9BA4B5] line-clamp-2">{n.detail}</p>
                    </button>
                  ))
                )}
              </div>
            </div>
          )}
        </div>

        {/* User Profile */}
        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setProfileOpen((o) => !o);
              setDatasetOpen(false);
              setNotifOpen(false);
            }}
            className="h-8 px-2 bg-[#111419] border border-[#232934] hover:border-[#333C4D] rounded-[3px] flex items-center gap-2 text-xs text-[#ECEFF4] transition-colors whitespace-nowrap shrink-0"
            aria-label="Investigator profile"
          >
            <span className="w-5 h-5 rounded-[2px] bg-[#1C212A] border border-[#2F3746] flex items-center justify-center font-mono text-[10px] font-semibold text-sky-400">
              {initials || <User className="w-3 h-3" />}
            </span>
            <span className="hidden xl:inline text-xs text-[#9BA4B5]">
              {settings.investigatorName}
            </span>
          </button>

          {profileOpen && (
            <div className="absolute right-0 mt-1.5 w-64 bg-[#111419] border border-[#2F3746] rounded-[4px] z-50 shadow-xl p-3 space-y-2.5 text-xs">
              <div>
                <div className="font-semibold text-[#ECEFF4]">{settings.investigatorName}</div>
                <div className="text-[11px] text-[#7D889B]">{settings.investigatorRole}</div>
              </div>
              <div className="border-t border-[#232934] pt-2 text-[11px] text-[#7D889B] space-y-1">
                <div>Timezone: <span className="font-mono text-[#ECEFF4]">{settings.timezone}</span></div>
                <div>Storage: <span className="text-[#ECEFF4]">Local Browser IndexedDB</span></div>
              </div>
              <div className="border-t border-[#232934] pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setProfileOpen(false);
                    setActiveView('settings');
                  }}
                  className="w-full py-1.5 px-2 text-left text-sky-400 hover:bg-[#161A21] rounded-[3px]"
                >
                  Open Workstation Settings →
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};
