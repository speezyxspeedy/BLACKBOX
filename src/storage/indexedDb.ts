import { AppSettings, Dataset, Investigation } from '../types/blackbox';

const DB_NAME = 'blackbox_investigation_lab_v1';
const DB_VERSION = 1;
const STORE_KV = 'kv_state';

function isIndexedDbAvailable(): boolean {
  return typeof window !== 'undefined' && 'indexedDB' in window && window.indexedDB !== null;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!isIndexedDbAvailable()) {
      reject(new Error('IndexedDB is unavailable in this browser context.'));
      return;
    }
    const req = window.indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_KV)) {
        db.createObjectStore(STORE_KV);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open IndexedDB.'));
  });
}

async function idbGet<T>(key: string): Promise<T | null> {
  try {
    const db = await openDb();
    return await new Promise<T | null>((resolve, reject) => {
      const tx = db.transaction(STORE_KV, 'readonly');
      const store = tx.objectStore(STORE_KV);
      const req = store.get(key);
      req.onsuccess = () => resolve((req.result as T) ?? null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

async function idbSet<T>(key: string, value: T): Promise<boolean> {
  try {
    const db = await openDb();
    return await new Promise<boolean>((resolve, reject) => {
      const tx = db.transaction(STORE_KV, 'readwrite');
      const store = tx.objectStore(STORE_KV);
      const req = store.put(value, key);
      req.onsuccess = () => resolve(true);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return false;
  }
}

async function idbClearAll(): Promise<boolean> {
  try {
    const db = await openDb();
    return await new Promise<boolean>((resolve, reject) => {
      const tx = db.transaction(STORE_KV, 'readwrite');
      const store = tx.objectStore(STORE_KV);
      const req = store.clear();
      req.onsuccess = () => resolve(true);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return false;
  }
}

export interface PersistedWorkspaceState {
  datasets: Dataset[];
  activeDatasetId: string;
  investigations: Investigation[];
  activeInvestigationId: string | null;
  settings: AppSettings;
  savedAt: string;
}

const WORKSPACE_KEY = 'blackbox_workspace_v1';

export async function loadWorkspaceFromIndexedDb(): Promise<PersistedWorkspaceState | null> {
  return idbGet<PersistedWorkspaceState>(WORKSPACE_KEY);
}

export async function saveWorkspaceToIndexedDb(state: PersistedWorkspaceState): Promise<boolean> {
  return idbSet<PersistedWorkspaceState>(WORKSPACE_KEY, state);
}

export async function clearIndexedDbWorkspace(): Promise<boolean> {
  return idbClearAll();
}

export async function getStorageDiagnostics(): Promise<{
  engine: string;
  available: boolean;
  estimatedUsageKb: number | null;
}> {
  const available = isIndexedDbAvailable();
  let estimatedUsageKb: number | null = null;
  try {
    if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
      const est = await navigator.storage.estimate();
      if (typeof est.usage === 'number') {
        estimatedUsageKb = Math.round(est.usage / 1024);
      }
    }
  } catch {
    estimatedUsageKb = null;
  }
  return {
    engine: 'Local Browser Engine (IndexedDB)',
    available,
    estimatedUsageKb,
  };
}
