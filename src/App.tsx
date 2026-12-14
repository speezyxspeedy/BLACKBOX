import React, { useEffect, useState } from 'react';
import { EventInspectorDrawer } from './components/layout/EventInspectorDrawer';
import { GlobalSearchModal } from './components/layout/GlobalSearchModal';
import { Sidebar } from './components/layout/Sidebar';
import { TopBar } from './components/layout/TopBar';
import { AnomalyDetectionView } from './components/views/AnomalyDetectionView';
import { DatasetManagerView } from './components/views/DatasetManagerView';
import { DependencyGraphView } from './components/views/DependencyGraphView';
import { EventExplorerView } from './components/views/EventExplorerView';
import { IncidentReportsView } from './components/views/IncidentReportsView';
import { InvestigationWorkspaceView } from './components/views/InvestigationWorkspaceView';
import { OverviewView } from './components/views/OverviewView';
import { SettingsView } from './components/views/SettingsView';
import { TimelineView } from './components/views/TimelineView';
import { TraceExplorerView } from './components/views/TraceExplorerView';
import { useBlackboxStore } from './store/useBlackboxStore';

export default function App() {
  const activeView = useBlackboxStore((s) => s.activeView);
  const hydrateFromIndexedDb = useBlackboxStore((s) => s.hydrateFromIndexedDb);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    hydrateFromIndexedDb();
  }, [hydrateFromIndexedDb]);

  const renderView = () => {
    switch (activeView) {
      case 'overview':
        return <OverviewView />;
      case 'investigation':
        return <InvestigationWorkspaceView />;
      case 'explorer':
        return <EventExplorerView />;
      case 'timeline':
        return <TimelineView />;
      case 'traces':
        return <TraceExplorerView />;
      case 'dependencies':
        return <DependencyGraphView />;
      case 'anomalies':
        return <AnomalyDetectionView />;
      case 'incidents':
        return <IncidentReportsView />;
      case 'datasets':
        return <DatasetManagerView />;
      case 'settings':
        return <SettingsView />;
      default:
        return <OverviewView />;
    }
  };

  return (
    <div className="h-screen w-screen overflow-hidden flex flex-col bg-[#0B0D10] text-[#ECEFF4]">
      <TopBar onOpenMobileMenu={() => setMobileMenuOpen(true)} />

      <div className="flex-1 flex min-h-0 overflow-hidden">
        <Sidebar
          mobileOpen={mobileMenuOpen}
          onCloseMobile={() => setMobileMenuOpen(false)}
        />

        <main className="flex-1 min-w-0 min-h-0 overflow-y-auto bg-[#0B0D10]">
          {renderView()}
        </main>

        <EventInspectorDrawer />
      </div>

      <GlobalSearchModal />
    </div>
  );
}
