import { create } from 'zustand';
import { DEFAULT_ANOMALY_CONFIG, detectAnomalies } from '../engine/anomalyEngine';
import {
  createAuthRateLimitDemoDataset,
  createCheckoutOutageDemoDataset,
  createInitialDemoInvestigations,
} from '../engine/demoDataset';
import {
  clearIndexedDbWorkspace,
  loadWorkspaceFromIndexedDb,
  saveWorkspaceToIndexedDb,
} from '../storage/indexedDb';
import {
  AppNotification,
  AppSettings,
  Dataset,
  EventFilterState,
  Investigation,
  InvestigationHypothesis,
  InvestigationStatus,
  NavView,
  SeverityLevel,
  VerifiedFinding,
} from '../types/blackbox';

const DEFAULT_SETTINGS: AppSettings = {
  investigatorName: 'Alex Kim',
  investigatorRole: 'Staff Site Reliability Engineer',
  timezone: 'UTC',
  compactRows: false,
  redactSecrets: true,
  anomalyConfig: { ...DEFAULT_ANOMALY_CONFIG },
};

const DEFAULT_FILTERS: EventFilterState = {
  search: '',
  services: [],
  levels: [],
  startTime: '',
  endTime: '',
  traceId: '',
  sortBy: 'timestamp',
  sortDir: 'asc',
};

function buildInitialBundle() {
  const ds1 = createCheckoutOutageDemoDataset();
  const ds2 = createAuthRateLimitDemoDataset();
  const investigations = createInitialDemoInvestigations(ds1);
  return { datasets: [ds1, ds2], activeDatasetId: ds1.id, investigations, activeInvestigationId: investigations[0].id };
}

function buildDatasetNotifications(dataset: Dataset, settings: AppSettings): AppNotification[] {
  const notes: AppNotification[] = [];
  const { anomalies } = detectAnomalies(dataset.events, settings.anomalyConfig);
  const topAnoms = anomalies.slice(0, 4);
  for (const a of topAnoms) {
    notes.push({
      id: `notif-${dataset.id}-${a.id}`,
      title: a.title,
      detail: `${a.method} · ${a.eventCount} supporting events`,
      category: 'anomaly',
      timestamp: a.startTime,
      read: false,
      targetView: 'anomalies',
      targetId: a.id,
    });
  }
  if (dataset.parseErrors.length > 0) {
    notes.push({
      id: `notif-parse-${dataset.id}`,
      title: `${dataset.parseErrors.length} malformed record(s) in ${dataset.name}`,
      detail: 'Inspect parsing warnings in Dataset Manager. Invalid rows were preserved as errors, not silently dropped.',
      category: 'parse',
      timestamp: dataset.createdAt,
      read: false,
      targetView: 'datasets',
    });
  }
  return notes;
}

interface BlackboxState {
  hydrated: boolean;
  persistenceStatus: 'local_indexeddb' | 'memory_fallback';
  activeView: NavView;
  datasets: Dataset[];
  activeDatasetId: string;
  investigations: Investigation[];
  activeInvestigationId: string | null;
  settings: AppSettings;

  // Cross-view synchronized selection state
  selectedEventId: string | null;
  compareEventId: string | null;
  selectedTraceId: string | null;
  selectedService: string | null;
  inspectorOpen: boolean;
  inspectorWidth: number;
  explorerFilters: EventFilterState;
  globalSearchOpen: boolean;
  notifications: AppNotification[];

  // Actions
  hydrateFromIndexedDb: () => Promise<void>;
  persistNow: () => void;
  setActiveView: (view: NavView) => void;
  setActiveDataset: (datasetId: string) => void;
  addDataset: (dataset: Dataset) => void;
  deleteDataset: (datasetId: string) => void;
  selectEvent: (eventId: string | null, openInspector?: boolean) => void;
  setCompareEvent: (eventId: string | null) => void;
  selectTrace: (traceId: string | null, navigate?: boolean) => void;
  selectService: (service: string | null, navigate?: boolean) => void;
  setInspectorOpen: (open: boolean) => void;
  setInspectorWidth: (width: number) => void;
  updateExplorerFilters: (partial: Partial<EventFilterState>) => void;
  resetExplorerFilters: () => void;
  setGlobalSearchOpen: (open: boolean) => void;
  markNotificationRead: (id: string) => void;
  markAllNotificationsRead: () => void;

  // Investigation & Incident actions
  setActiveInvestigation: (id: string | null) => void;
  createInvestigation: (input: {
    title: string;
    description: string;
    severity: Investigation['severity'];
    selectedEventIds?: string[];
    relatedServices?: string[];
    traceIds?: string[];
    startTime?: string;
    endTime?: string;
  }) => Investigation;
  updateInvestigation: (id: string, patch: Partial<Investigation>, activityMessage?: string) => void;
  deleteInvestigation: (id: string) => void;
  toggleEventInInvestigation: (investigationId: string, eventId: string) => void;
  addEventsToInvestigation: (investigationId: string, eventIds: string[]) => void;
  addInvestigationNote: (investigationId: string, content: string) => void;
  addInvestigationHypothesis: (investigationId: string, statement: string, evidenceSummary: string) => void;
  updateHypothesisStatus: (
    investigationId: string,
    hypothesisId: string,
    status: InvestigationHypothesis['status']
  ) => void;
  addVerifiedFinding: (
    investigationId: string,
    summary: string,
    supportingEventIds: string[]
  ) => void;
  addFollowUpAction: (investigationId: string, text: string, owner: string) => void;
  toggleFollowUpAction: (investigationId: string, actionId: string) => void;
  toggleWorkflowStep: (investigationId: string, stepNumber: number) => void;
  setInvestigationStatus: (investigationId: string, status: InvestigationStatus) => void;

  // Settings & Reset
  updateSettings: (patch: Partial<AppSettings>) => void;
  updateAnomalyConfig: (patch: Partial<AppSettings['anomalyConfig']>) => void;
  resetToDemoDefaults: () => Promise<void>;
}

const initial = buildInitialBundle();

export const useBlackboxStore = create<BlackboxState>((set, get) => ({
  hydrated: false,
  persistenceStatus: 'local_indexeddb',
  activeView: 'overview',
  datasets: initial.datasets,
  activeDatasetId: initial.activeDatasetId,
  investigations: initial.investigations,
  activeInvestigationId: initial.activeInvestigationId,
  settings: DEFAULT_SETTINGS,

  selectedEventId: null,
  compareEventId: null,
  selectedTraceId: null,
  selectedService: null,
  inspectorOpen: false,
  inspectorWidth: 420,
  explorerFilters: { ...DEFAULT_FILTERS },
  globalSearchOpen: false,
  notifications: buildDatasetNotifications(initial.datasets[0], DEFAULT_SETTINGS),

  hydrateFromIndexedDb: async () => {
    const saved = await loadWorkspaceFromIndexedDb();
    if (saved && Array.isArray(saved.datasets) && saved.datasets.length > 0) {
      const activeDs =
        saved.datasets.find((d) => d.id === saved.activeDatasetId) || saved.datasets[0];
      const mergedSettings: AppSettings = {
        ...DEFAULT_SETTINGS,
        ...saved.settings,
        anomalyConfig: {
          ...DEFAULT_ANOMALY_CONFIG,
          ...(saved.settings?.anomalyConfig || {}),
        },
      };
      set({
        hydrated: true,
        datasets: saved.datasets,
        activeDatasetId: activeDs.id,
        investigations: saved.investigations || [],
        activeInvestigationId: saved.activeInvestigationId ?? saved.investigations?.[0]?.id ?? null,
        settings: mergedSettings,
        notifications: buildDatasetNotifications(activeDs, mergedSettings),
      });
    } else {
      set({ hydrated: true });
      get().persistNow();
    }
  },

  persistNow: () => {
    const s = get();
    saveWorkspaceToIndexedDb({
      datasets: s.datasets,
      activeDatasetId: s.activeDatasetId,
      investigations: s.investigations,
      activeInvestigationId: s.activeInvestigationId,
      settings: s.settings,
      savedAt: new Date().toISOString(),
    }).then((ok) => {
      if (!ok && get().persistenceStatus !== 'memory_fallback') {
        set({ persistenceStatus: 'memory_fallback' });
      }
    });
  },

  setActiveView: (view) => set({ activeView: view }),

  setActiveDataset: (datasetId) => {
    const ds = get().datasets.find((d) => d.id === datasetId);
    if (!ds) return;
    set((state) => ({
      activeDatasetId: datasetId,
      selectedEventId: null,
      compareEventId: null,
      selectedTraceId: null,
      selectedService: null,
      inspectorOpen: false,
      explorerFilters: { ...DEFAULT_FILTERS },
      notifications: buildDatasetNotifications(ds, state.settings),
    }));
    get().persistNow();
  },

  addDataset: (dataset) => {
    set((state) => ({
      datasets: [dataset, ...state.datasets],
      activeDatasetId: dataset.id,
      selectedEventId: null,
      compareEventId: null,
      selectedTraceId: null,
      selectedService: null,
      inspectorOpen: false,
      explorerFilters: { ...DEFAULT_FILTERS },
      notifications: [
        {
          id: `notif-import-${dataset.id}`,
          title: `Imported ${dataset.name}`,
          detail: `${dataset.events.length} normalized events · ${dataset.parseErrors.length} parse error(s)`,
          category: 'system',
          timestamp: dataset.createdAt,
          read: false,
          targetView: 'explorer',
        },
        ...buildDatasetNotifications(dataset, state.settings),
      ],
    }));
    get().persistNow();
  },

  deleteDataset: (datasetId) => {
    const state = get();
    if (state.datasets.length <= 1) return;
    const remaining = state.datasets.filter((d) => d.id !== datasetId);
    const nextActive =
      state.activeDatasetId === datasetId ? remaining[0].id : state.activeDatasetId;
    const nextDs = remaining.find((d) => d.id === nextActive) || remaining[0];
    set({
      datasets: remaining,
      activeDatasetId: nextActive,
      selectedEventId: null,
      inspectorOpen: false,
      notifications: buildDatasetNotifications(nextDs, state.settings),
    });
    get().persistNow();
  },

  selectEvent: (eventId, openInspector = true) => {
    const state = get();
    const activeDs = state.datasets.find((d) => d.id === state.activeDatasetId);
    const ev = eventId ? activeDs?.events.find((e) => e.id === eventId) : null;
    set({
      selectedEventId: eventId,
      inspectorOpen: eventId ? openInspector : false,
      selectedTraceId: ev?.trace_id ?? state.selectedTraceId,
    });
  },

  setCompareEvent: (eventId) => set({ compareEventId: eventId }),

  selectTrace: (traceId, navigate = false) => {
    set((state) => ({
      selectedTraceId: traceId,
      activeView: navigate ? 'traces' : state.activeView,
    }));
  },

  selectService: (service, navigate = false) => {
    set((state) => ({
      selectedService: service,
      activeView: navigate ? 'dependencies' : state.activeView,
    }));
  },

  setInspectorOpen: (open) => set({ inspectorOpen: open }),
  setInspectorWidth: (width) => set({ inspectorWidth: Math.max(320, Math.min(680, width)) }),

  updateExplorerFilters: (partial) =>
    set((state) => ({
      explorerFilters: { ...state.explorerFilters, ...partial },
    })),

  resetExplorerFilters: () => set({ explorerFilters: { ...DEFAULT_FILTERS } }),

  setGlobalSearchOpen: (open) => set({ globalSearchOpen: open }),

  markNotificationRead: (id) =>
    set((state) => ({
      notifications: state.notifications.map((n) => (n.id === id ? { ...n, read: true } : n)),
    })),

  markAllNotificationsRead: () =>
    set((state) => ({
      notifications: state.notifications.map((n) => ({ ...n, read: true })),
    })),

  setActiveInvestigation: (id) => set({ activeInvestigationId: id }),

  createInvestigation: (input) => {
    const state = get();
    const activeDs = state.datasets.find((d) => d.id === state.activeDatasetId);
    const now = new Date().toISOString();
    const firstEv = activeDs?.events[0];
    const lastEv = activeDs?.events[activeDs.events.length - 1];

    const selectedEventIds = input.selectedEventIds ?? [];
    const selectedEvents = activeDs
      ? activeDs.events.filter((e) => selectedEventIds.includes(e.id))
      : [];

    const derivedServices = Array.from(
      new Set([...(input.relatedServices ?? []), ...selectedEvents.map((e) => e.service)])
    );
    const derivedTraces = Array.from(
      new Set([
        ...(input.traceIds ?? []),
        ...selectedEvents.map((e) => e.trace_id).filter((t): t is string => Boolean(t)),
      ])
    );

    const inv: Investigation = {
      id: `inv-${Date.now().toString(36)}`,
      title: input.title.trim() || 'Untitled Incident Investigation',
      description: input.description.trim(),
      datasetId: state.activeDatasetId,
      status: 'Open',
      severity: input.severity,
      startTime: input.startTime || selectedEvents[0]?.timestamp || firstEv?.timestamp || now,
      endTime:
        input.endTime ||
        selectedEvents[selectedEvents.length - 1]?.timestamp ||
        lastEv?.timestamp ||
        now,
      selectedEventIds,
      relatedServices: derivedServices,
      traceIds: derivedTraces,
      notes: [],
      hypotheses: [],
      verifiedFindings: [],
      followUpActions: [],
      activityLog: [
        {
          id: `act-${Date.now()}`,
          timestamp: now,
          actor: state.settings.investigatorName,
          action: `Created ${input.severity} investigation on dataset "${activeDs?.name ?? state.activeDatasetId}".`,
        },
      ],
      workflowStepCompleted: selectedEventIds.length > 0 ? [1] : [],
      isDemo: false,
      createdAt: now,
      updatedAt: now,
    };

    set((s) => ({
      investigations: [inv, ...s.investigations],
      activeInvestigationId: inv.id,
      notifications: [
        {
          id: `notif-inv-${inv.id}`,
          title: `Investigation opened: ${inv.title}`,
          detail: `${inv.severity} · ${inv.selectedEventIds.length} linked events`,
          category: 'investigation',
          timestamp: now,
          read: false,
          targetView: 'investigation',
          targetId: inv.id,
        },
        ...s.notifications,
      ],
    }));
    get().persistNow();
    return inv;
  },

  updateInvestigation: (id, patch, activityMessage) => {
    const now = new Date().toISOString();
    const actor = get().settings.investigatorName;
    set((state) => ({
      investigations: state.investigations.map((inv) => {
        if (inv.id !== id) return inv;
        const activityLog = activityMessage
          ? [
              { id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, timestamp: now, actor, action: activityMessage },
              ...inv.activityLog,
            ]
          : inv.activityLog;
        return { ...inv, ...patch, updatedAt: now, activityLog };
      }),
    }));
    get().persistNow();
  },

  deleteInvestigation: (id) => {
    set((state) => {
      const remaining = state.investigations.filter((i) => i.id !== id);
      return {
        investigations: remaining,
        activeInvestigationId:
          state.activeInvestigationId === id ? remaining[0]?.id ?? null : state.activeInvestigationId,
      };
    });
    get().persistNow();
  },

  toggleEventInInvestigation: (investigationId, eventId) => {
    const state = get();
    const ds = state.datasets.find((d) => d.id === state.activeDatasetId);
    const ev = ds?.events.find((e) => e.id === eventId);
    const inv = state.investigations.find((i) => i.id === investigationId);
    if (!inv) return;

    const exists = inv.selectedEventIds.includes(eventId);
    const nextIds = exists
      ? inv.selectedEventIds.filter((x) => x !== eventId)
      : [...inv.selectedEventIds, eventId];

    const nextServices =
      !exists && ev && !inv.relatedServices.includes(ev.service)
        ? [...inv.relatedServices, ev.service]
        : inv.relatedServices;
    const nextTraces =
      !exists && ev?.trace_id && !inv.traceIds.includes(ev.trace_id)
        ? [...inv.traceIds, ev.trace_id]
        : inv.traceIds;

    get().updateInvestigation(
      investigationId,
      {
        selectedEventIds: nextIds,
        relatedServices: nextServices,
        traceIds: nextTraces,
      },
      exists ? `Unlinked event ${eventId}` : `Linked event ${eventId} (${ev?.service ?? 'unknown'})`
    );
  },

  addEventsToInvestigation: (investigationId, eventIds) => {
    const state = get();
    const ds = state.datasets.find((d) => d.id === state.activeDatasetId);
    const inv = state.investigations.find((i) => i.id === investigationId);
    if (!inv || eventIds.length === 0) return;

    const mergedIds = Array.from(new Set([...inv.selectedEventIds, ...eventIds]));
    const addedCount = mergedIds.length - inv.selectedEventIds.length;
    if (addedCount === 0) return;

    const addedEvents = ds ? ds.events.filter((e) => eventIds.includes(e.id)) : [];
    const mergedServices = Array.from(
      new Set([...inv.relatedServices, ...addedEvents.map((e) => e.service)])
    );
    const mergedTraces = Array.from(
      new Set([
        ...inv.traceIds,
        ...addedEvents.map((e) => e.trace_id).filter((t): t is string => Boolean(t)),
      ])
    );

    get().updateInvestigation(
      investigationId,
      {
        selectedEventIds: mergedIds,
        relatedServices: mergedServices,
        traceIds: mergedTraces,
      },
      `Linked ${addedCount} event(s) to investigation`
    );
  },

  addInvestigationNote: (investigationId, content) => {
    const clean = content.trim();
    if (!clean) return;
    const state = get();
    const inv = state.investigations.find((i) => i.id === investigationId);
    if (!inv) return;
    const note = {
      id: `note-${Date.now()}`,
      author: `${state.settings.investigatorName} (${state.settings.investigatorRole})`,
      timestamp: new Date().toISOString(),
      content: clean,
    };
    get().updateInvestigation(
      investigationId,
      { notes: [note, ...inv.notes] },
      'Added investigation note'
    );
  },

  addInvestigationHypothesis: (investigationId, statement, evidenceSummary) => {
    const clean = statement.trim();
    if (!clean) return;
    const inv = get().investigations.find((i) => i.id === investigationId);
    if (!inv) return;
    const hyp: InvestigationHypothesis = {
      id: `hyp-${Date.now()}`,
      statement: clean,
      evidenceSummary: evidenceSummary.trim(),
      status: 'unverified',
      createdAt: new Date().toISOString(),
    };
    get().updateInvestigation(
      investigationId,
      { hypotheses: [hyp, ...inv.hypotheses] },
      `Recorded unverified root-cause hypothesis: "${clean.slice(0, 64)}"`
    );
  },

  updateHypothesisStatus: (investigationId, hypothesisId, status) => {
    const inv = get().investigations.find((i) => i.id === investigationId);
    if (!inv) return;
    const target = inv.hypotheses.find((h) => h.id === hypothesisId);
    if (!target) return;

    const nextHypotheses = inv.hypotheses.map((h) =>
      h.id === hypothesisId ? { ...h, status } : h
    );
    let nextFindings = inv.verifiedFindings;
    if (status === 'promoted') {
      const finding: VerifiedFinding = {
        id: `find-${Date.now()}`,
        summary: target.statement,
        supportingEventIds: inv.selectedEventIds.slice(0, 5),
        verifiedBy: get().settings.investigatorName,
        verifiedAt: new Date().toISOString(),
      };
      nextFindings = [finding, ...inv.verifiedFindings];
    }

    get().updateInvestigation(
      investigationId,
      { hypotheses: nextHypotheses, verifiedFindings: nextFindings },
      status === 'promoted'
        ? `Promoted hypothesis to Verified Finding: "${target.statement.slice(0, 60)}"`
        : `Updated hypothesis status to ${status}`
    );
  },

  addVerifiedFinding: (investigationId, summary, supportingEventIds) => {
    const clean = summary.trim();
    if (!clean) return;
    const inv = get().investigations.find((i) => i.id === investigationId);
    if (!inv) return;
    const finding: VerifiedFinding = {
      id: `find-${Date.now()}`,
      summary: clean,
      supportingEventIds,
      verifiedBy: get().settings.investigatorName,
      verifiedAt: new Date().toISOString(),
    };
    get().updateInvestigation(
      investigationId,
      { verifiedFindings: [finding, ...inv.verifiedFindings] },
      `Recorded verified finding (${supportingEventIds.length} supporting events)`
    );
  },

  addFollowUpAction: (investigationId, text, owner) => {
    const clean = text.trim();
    if (!clean) return;
    const inv = get().investigations.find((i) => i.id === investigationId);
    if (!inv) return;
    const action = {
      id: `act-${Date.now()}`,
      text: clean,
      owner: owner.trim() || get().settings.investigatorName,
      done: false,
    };
    get().updateInvestigation(
      investigationId,
      { followUpActions: [...inv.followUpActions, action] },
      `Added follow-up action for ${action.owner}`
    );
  },

  toggleFollowUpAction: (investigationId, actionId) => {
    const inv = get().investigations.find((i) => i.id === investigationId);
    if (!inv) return;
    const next = inv.followUpActions.map((a) => (a.id === actionId ? { ...a, done: !a.done } : a));
    get().updateInvestigation(investigationId, { followUpActions: next }, 'Toggled follow-up action completion');
  },

  toggleWorkflowStep: (investigationId, stepNumber) => {
    const inv = get().investigations.find((i) => i.id === investigationId);
    if (!inv) return;
    const exists = inv.workflowStepCompleted.includes(stepNumber);
    const next = exists
      ? inv.workflowStepCompleted.filter((n) => n !== stepNumber)
      : [...inv.workflowStepCompleted, stepNumber].sort((a, b) => a - b);
    get().updateInvestigation(investigationId, { workflowStepCompleted: next });
  },

  setInvestigationStatus: (investigationId, status) => {
    get().updateInvestigation(investigationId, { status }, `Status changed to ${status}`);
  },

  updateSettings: (patch) => {
    set((state) => ({
      settings: { ...state.settings, ...patch },
    }));
    get().persistNow();
  },

  updateAnomalyConfig: (patch) => {
    set((state) => {
      const nextSettings: AppSettings = {
        ...state.settings,
        anomalyConfig: { ...state.settings.anomalyConfig, ...patch },
      };
      const activeDs = state.datasets.find((d) => d.id === state.activeDatasetId);
      return {
        settings: nextSettings,
        notifications: activeDs
          ? buildDatasetNotifications(activeDs, nextSettings)
          : state.notifications,
      };
    });
    get().persistNow();
  },

  resetToDemoDefaults: async () => {
    await clearIndexedDbWorkspace();
    const fresh = buildInitialBundle();
    set({
      datasets: fresh.datasets,
      activeDatasetId: fresh.activeDatasetId,
      investigations: fresh.investigations,
      activeInvestigationId: fresh.activeInvestigationId,
      settings: { ...DEFAULT_SETTINGS, anomalyConfig: { ...DEFAULT_ANOMALY_CONFIG } },
      selectedEventId: null,
      compareEventId: null,
      selectedTraceId: null,
      selectedService: null,
      inspectorOpen: false,
      explorerFilters: { ...DEFAULT_FILTERS },
      notifications: buildDatasetNotifications(fresh.datasets[0], DEFAULT_SETTINGS),
    });
    get().persistNow();
  },
}));

export function useActiveDataset(): Dataset {
  const datasets = useBlackboxStore((s) => s.datasets);
  const activeDatasetId = useBlackboxStore((s) => s.activeDatasetId);
  return datasets.find((d) => d.id === activeDatasetId) || datasets[0];
}

export const ALL_SEVERITY_LEVELS: SeverityLevel[] = ['CRITICAL', 'ERROR', 'WARN', 'INFO', 'DEBUG'];
