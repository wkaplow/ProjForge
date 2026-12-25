import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createSeedDatabase, createSeedDependencies } from '../data/seedData';
import {
  AcceptanceCriterion,
  AuditActionType,
  AuditEntityType,
  AuditEntry,
  DependencyItem,
  DependencyStatus,
  DependencyType,
  PriorityLevel,
  Project,
  REQUIREMENT_ITEM_TYPE_META,
  Release,
  ReleaseStatus,
  RequirementItemType,
  STORY_STATUS_META,
  StoryStatus,
  Subtask,
  Task,
  TaskStatus,
  TeamMember,
  UserStory,
  WorkspaceDB,
  getRequirementItemType,
} from '../types/requirements';
import { CsvDependencyImportRow, CsvStoryImportRow } from '../utils/csvTransfer';
import { buildProjectDomainHierarchy } from '../utils/domainHierarchy';

const STORAGE_KEY = 'projforge_workspace_db_v1';
const HISTORY_STORAGE_KEY = 'projforge_undo_redo_v1';
const LEGACY_STORAGE_KEYS = ['specforge_workspace_db_v1', 'specflow_workspace_db_v1'];
const MAX_UNDO_HISTORY = 40;
const MAX_PERSISTED_HISTORY = 20;
const MAX_AUDIT_ENTRIES = 300;
const DEFAULT_COALESCE_MS = 1200;

function uid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

interface HistorySnapshot {
  db?: WorkspaceDB;
  label: string;
  timestamp: string;
  coalesceKey?: string;
  coalesceAt?: number;
}

interface HistoryState {
  past: HistorySnapshot[];
  present: WorkspaceDB;
  future: HistorySnapshot[];
}

export interface HistoryActionResult {
  count: number;
  label: string;
}

interface ServerHistoryMeta {
  label: string;
  timestamp: string;
}

interface ServerWorkspaceResponse {
  initialized: boolean;
  present?: WorkspaceDB;
  updatedAt?: string;
  past?: ServerHistoryMeta[];
  future?: ServerHistoryMeta[];
}

interface ServerHistoryMutationResponse {
  ok: boolean;
  count?: number;
  label?: string;
  present?: WorkspaceDB;
  updatedAt?: string;
  past?: ServerHistoryMeta[];
  future?: ServerHistoryMeta[];
}

function loadPersistedHistory(present: WorkspaceDB): HistoryState {
  try {
    const raw = window.sessionStorage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return { past: [], present, future: [] };
    const parsed = JSON.parse(raw) as {
      past?: HistorySnapshot[];
      future?: HistorySnapshot[];
    };
    const sanitize = (items: unknown): HistorySnapshot[] =>
      Array.isArray(items)
        ? items
            .filter(
              (item): item is HistorySnapshot =>
                Boolean(item) &&
                typeof item === 'object' &&
                'label' in item &&
                typeof (item as HistorySnapshot).label === 'string'
            )
            .map((item) => ({
              ...(item.db ? { db: item.db } : {}),
              label: item.label,
              timestamp: item.timestamp || new Date().toISOString(),
            }))
        : [];
    return {
      past: sanitize(parsed.past).slice(-MAX_UNDO_HISTORY),
      present,
      future: sanitize(parsed.future).slice(0, MAX_UNDO_HISTORY),
    };
  } catch {
    return { past: [], present, future: [] };
  }
}

interface AuditSpec {
  entityType: AuditEntityType;
  action: AuditActionType;
  summary: string;
  entityCode?: string;
  projectId?: string | null;
}

function appendAudit(db: WorkspaceDB, spec: AuditSpec): AuditEntry[] {
  const actor = db.teamMembers.find((m) => m.id === db.activeMemberId) ?? db.teamMembers[0];
  const resolvedProjectId =
    spec.projectId !== undefined ? spec.projectId : db.activeProjectId ?? null;
  const project = resolvedProjectId
    ? db.projects.find((p) => p.id === resolvedProjectId) ?? null
    : null;

  const entry: AuditEntry = {
    id: uid('aud'),
    timestamp: new Date().toISOString(),
    actorId: actor?.id ?? 'system',
    actorName: actor?.name ?? 'Workspace User',
    projectId: project?.id ?? resolvedProjectId,
    projectName: project ? `${project.key} — ${project.name}` : null,
    entityType: spec.entityType,
    ...(spec.entityCode ? { entityCode: spec.entityCode } : {}),
    action: spec.action,
    summary: spec.summary,
  };

  const existing = Array.isArray(db.auditLog) ? db.auditLog : [];
  return [entry, ...existing].slice(0, MAX_AUDIT_ENTRIES);
}

function hydrateDatabase(parsed: WorkspaceDB | null | undefined): WorkspaceDB {
  if (
    !parsed ||
    !Array.isArray(parsed.projects) ||
    !Array.isArray(parsed.releases) ||
    !Array.isArray(parsed.stories) ||
    !Array.isArray(parsed.teamMembers)
  ) {
    return { ...createSeedDatabase(), auditLog: [] };
  }
  const fallbackOwnerId =
    parsed.activeMemberId && parsed.teamMembers.some((m) => m.id === parsed.activeMemberId)
      ? parsed.activeMemberId
      : parsed.teamMembers[0]?.id ?? null;

  const hydratedProjects: Project[] = parsed.projects.map((p) => {
    const hasOwnerField = 'ownerId' in p && p.ownerId !== undefined;
    const hasAltField = 'alternateOwnerId' in p && p.alternateOwnerId !== undefined;
    const ownerId = hasOwnerField
      ? p.ownerId
      : p.id === 'proj-northstar' && parsed.teamMembers.some((m) => m.id === 'mem-priya')
      ? 'mem-priya'
      : fallbackOwnerId;
    const defaultAlt =
      p.id === 'proj-atlas' &&
      parsed.teamMembers.some((m) => m.id === 'mem-david') &&
      ownerId !== 'mem-david'
        ? 'mem-david'
        : p.id === 'proj-northstar' &&
          parsed.teamMembers.some((m) => m.id === 'mem-maya') &&
          ownerId !== 'mem-maya'
        ? 'mem-maya'
        : null;
    return {
      ...p,
      ownerId,
      alternateOwnerId: hasAltField ? p.alternateOwnerId : defaultAlt,
    };
  });

  const auditLog = Array.isArray(parsed.auditLog)
    ? parsed.auditLog.slice(0, MAX_AUDIT_ENTRIES)
    : [];

  const resolvedActiveProjectId = hydratedProjects.some(
    (p) => p.id === parsed.activeProjectId
  )
    ? parsed.activeProjectId
    : hydratedProjects[0]?.id ?? null;

  const hydratedStories: UserStory[] = parsed.stories.map((s) => ({
    ...s,
    itemType: getRequirementItemType(s),
    givenPreconditions: s.givenPreconditions ?? '',
    whenTrigger: s.whenTrigger ?? '',
    thenOutcome: s.thenOutcome ?? '',
  }));

  // Seamlessly hydrate dependencies for workspaces created prior to schema v2
  if (!Array.isArray(parsed.dependencies)) {
    const seedDeps = createSeedDependencies().filter((dep) =>
      hydratedProjects.some((p) => p.id === dep.projectId)
    );
    return {
      ...parsed,
      schemaVersion: 2,
      activeProjectId: resolvedActiveProjectId,
      projects: hydratedProjects,
      stories: hydratedStories,
      dependencies: seedDeps,
      auditLog,
      nextDependencySeqByProject: {
        'proj-atlas': 107,
        'proj-northstar': 202,
        ...(parsed.nextDependencySeqByProject ?? {}),
      },
    };
  }
  return {
    ...parsed,
    activeProjectId: resolvedActiveProjectId,
    projects: hydratedProjects,
    stories: hydratedStories,
    auditLog,
  };
}

function loadDatabase(): WorkspaceDB {
  try {
    let raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      for (const legacyKey of LEGACY_STORAGE_KEYS) {
        const legacy = window.localStorage.getItem(legacyKey);
        if (legacy) {
          raw = legacy;
          break;
        }
      }
    }
    if (!raw) {
      const seed: WorkspaceDB = {
        ...createSeedDatabase(),
        auditLog: [],
      };
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(seed));
      return seed;
    }
    const parsed = JSON.parse(raw) as WorkspaceDB;
    return hydrateDatabase(parsed);
  } catch {
    return { ...createSeedDatabase(), auditLog: [] };
  }
}

export interface CreateStoryInput {
  itemType?: RequirementItemType;
  title: string;
  asA: string;
  iWant: string;
  soThat: string;
  givenPreconditions?: string;
  whenTrigger?: string;
  thenOutcome?: string;
  description: string;
  status: StoryStatus;
  priority: PriorityLevel;
  points: number;
  releaseId: string | null;
  assigneeId: string | null;
  domain: string;
  initialCriteria?: string[];
  initialTasks?: string[];
}

export interface CreateReleaseInput {
  version: string;
  name: string;
  goal: string;
  startDate?: string;
  targetDate: string;
  status: ReleaseStatus;
}

export interface CreateDependencyInput {
  title: string;
  description: string;
  type: DependencyType;
  status: DependencyStatus;
  priority: PriorityLevel;
  ownerTeam: string;
  assigneeId: string | null;
  dueDate: string;
  releaseId: string | null;
  linkedStoryIds?: string[];
}

export function useWorkspaceStore() {
  const [history, setHistory] = useState<HistoryState>(() =>
    loadPersistedHistory(loadDatabase())
  );
  const [storageEngine, setStorageEngine] = useState<'sqlite' | 'browser'>('browser');
  const historyRef = useRef<HistoryState>(history);
  historyRef.current = history;

  // FIFO promise chain so rapid edits, undo, and redo hit SQLite in exact order
  const syncQueueRef = useRef<Promise<void>>(Promise.resolve());
  const localMutationSeqRef = useRef(0);

  const enqueueSync = useCallback((task: () => Promise<void>) => {
    syncQueueRef.current = syncQueueRef.current
      .then(task)
      .catch(() => {
        // Keep queue alive if a transient network error occurs
      });
  }, []);

  const applyServerSnapshot = useCallback(
    (present: WorkspaceDB, pastMeta?: ServerHistoryMeta[], futureMeta?: ServerHistoryMeta[]) => {
      const hydrated = hydrateDatabase(present);
      const nextState: HistoryState = {
        present: hydrated,
        past: Array.isArray(pastMeta)
          ? pastMeta.map((item) => ({ label: item.label, timestamp: item.timestamp }))
          : [],
        future: Array.isArray(futureMeta)
          ? futureMeta.map((item) => ({ label: item.label, timestamp: item.timestamp }))
          : [],
      };
      historyRef.current = nextState;
      setHistory(nextState);
    },
    []
  );

  // Hydrate authoritative workspace + undo/redo stacks from container SQLite database
  useEffect(() => {
    let cancelled = false;
    const seqAtMount = localMutationSeqRef.current;

    enqueueSync(async () => {
      try {
        const res = await fetch('/api/workspace', { cache: 'no-store' });
        if (!res.ok) return;
        const data = (await res.json()) as ServerWorkspaceResponse;
        if (cancelled) return;

        if (data.initialized && data.present) {
          setStorageEngine('sqlite');
          // Only overwrite if user hasn't already made edits before hydration finished
          if (localMutationSeqRef.current === seqAtMount) {
            applyServerSnapshot(data.present, data.past, data.future);
          }
          return;
        }

        // First boot with empty SQLite database: seed it with current workspace
        const bootRes = await fetch('/api/workspace/bootstrap', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ db: historyRef.current.present }),
        });
        if (!bootRes.ok || cancelled) return;
        const bootData = (await bootRes.json()) as ServerWorkspaceResponse;
        setStorageEngine('sqlite');
        if (bootData.present && localMutationSeqRef.current === seqAtMount) {
          applyServerSnapshot(bootData.present, bootData.past, bootData.future);
        }
      } catch {
        // Static-only / offline fallback continues using browser storage cleanly
      }
    });

    return () => {
      cancelled = true;
    };
  }, [enqueueSync, applyServerSnapshot]);

  const db = history.present;

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
    } catch {
      // Ignore storage quota errors gracefully
    }
  }, [db]);

  useEffect(() => {
    try {
      const stripMeta = (items: HistorySnapshot[]) =>
        items.map(({ db: snapDb, label, timestamp }) => ({
          ...(snapDb ? { db: snapDb } : {}),
          label,
          timestamp,
        }));
      window.sessionStorage.setItem(
        HISTORY_STORAGE_KEY,
        JSON.stringify({
          past: stripMeta(history.past.slice(-MAX_PERSISTED_HISTORY)),
          future: stripMeta(history.future.slice(0, MAX_PERSISTED_HISTORY)),
        })
      );
    } catch {
      // Ignore sessionStorage quota errors gracefully
    }
  }, [history.past, history.future]);

  const mutate = useCallback(
    (
      updater: (prev: WorkspaceDB) => WorkspaceDB,
      options?: {
        recordHistory?: boolean;
        coalesceKey?: string;
        coalesceWindowMs?: number;
        audit?: AuditSpec | ((prev: WorkspaceDB, next: WorkspaceDB) => AuditSpec | null);
      }
    ) => {
      const recordHistory = options?.recordHistory ?? true;
      const coalesceKey = options?.coalesceKey;
      const coalesceWindowMs = options?.coalesceWindowMs ?? DEFAULT_COALESCE_MS;

      const curr = historyRef.current;
      const prev = curr.present;
      const rawNext = updater(prev);
      if (rawNext === prev) return;

      const nowIso = new Date().toISOString();
      const nowMs = Date.now();
      const auditSpec =
        typeof options?.audit === 'function' ? options.audit(prev, rawNext) : options?.audit;

      const lastPast = curr.past[curr.past.length - 1];
      const canCoalesce =
        recordHistory &&
        Boolean(coalesceKey) &&
        curr.future.length === 0 &&
        Boolean(lastPast) &&
        lastPast.coalesceKey === coalesceKey &&
        lastPast.coalesceAt !== undefined &&
        nowMs - lastPast.coalesceAt <= coalesceWindowMs;

      let nextAuditLog = rawNext.auditLog ?? prev.auditLog ?? [];
      if (auditSpec) {
        if (canCoalesce && nextAuditLog.length > 0) {
          const appended = appendAudit(rawNext, auditSpec);
          nextAuditLog = [appended[0], ...nextAuditLog.slice(1)].slice(0, MAX_AUDIT_ENTRIES);
        } else {
          nextAuditLog = appendAudit(rawNext, auditSpec);
        }
      }

      const nextWithMeta: WorkspaceDB = {
        ...rawNext,
        lastSavedAt: nowIso,
        auditLog: nextAuditLog,
      };

      const snapshotLabel = auditSpec?.summary ?? 'Workspace change';

      let nextState: HistoryState;
      if (!recordHistory) {
        nextState = {
          ...curr,
          present: nextWithMeta,
        };
      } else if (canCoalesce && lastPast) {
        nextState = {
          past: [
            ...curr.past.slice(0, -1),
            {
              ...lastPast,
              label: snapshotLabel,
              timestamp: nowIso,
              coalesceAt: nowMs,
            },
          ],
          present: nextWithMeta,
          future: [],
        };
      } else {
        nextState = {
          past: [
            ...curr.past,
            {
              db: prev,
              label: snapshotLabel,
              timestamp: nowIso,
              ...(coalesceKey ? { coalesceKey, coalesceAt: nowMs } : {}),
            },
          ].slice(-MAX_UNDO_HISTORY),
          present: nextWithMeta,
          future: [],
        };
      }

      localMutationSeqRef.current += 1;
      historyRef.current = nextState;
      setHistory(nextState);

      enqueueSync(async () => {
        const res = await fetch('/api/workspace/commit', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            db: nextWithMeta,
            recordHistory,
            label: snapshotLabel,
            coalesceKey: coalesceKey ?? null,
            coalesceWindowMs,
          }),
        });
        if (res.ok) {
          setStorageEngine('sqlite');
        }
      });
    },
    [enqueueSync]
  );

  // --- Undo / Redo (transactional in SQLite + instant UI update) ---
  const undo = useCallback(
    (steps = 1): HistoryActionResult | null => {
      const curr = historyRef.current;
      if (curr.past.length === 0 || steps < 1) return null;

      const actualCount = Math.min(steps, curr.past.length);
      const removed = curr.past.slice(curr.past.length - actualCount);
      const nextPast = curr.past.slice(0, curr.past.length - actualCount);
      const target = removed[0];
      const result: HistoryActionResult = { count: actualCount, label: target.label };
      const mySeq = ++localMutationSeqRef.current;

      // If full snapshot is cached locally, apply immediately for zero-lag UI
      if (target.db) {
        const nowIso = new Date().toISOString();
        const addedFuture: HistorySnapshot[] = removed.map((row, idx) => ({
          db: idx === removed.length - 1 ? curr.present : removed[idx + 1].db,
          label: row.label,
          timestamp: row.timestamp,
        }));

        const liveAudit = curr.present.auditLog ?? [];
        const summary =
          actualCount === 1
            ? `Undid: ${target.label}`
            : `Undid ${actualCount} changes (back to before "${target.label}")`;

        const restored: WorkspaceDB = {
          ...target.db,
          lastSavedAt: nowIso,
          auditLog: appendAudit(
            { ...target.db, auditLog: liveAudit },
            {
              entityType: 'workspace',
              action: 'undo',
              summary,
              projectId: target.db.activeProjectId,
            }
          ),
        };

        const nextState: HistoryState = {
          past: nextPast,
          present: restored,
          future: [...addedFuture, ...curr.future].slice(0, MAX_UNDO_HISTORY),
        };
        historyRef.current = nextState;
        setHistory(nextState);
      }

      // Persist the transactional rollback in SQLite (and hydrate restored DB if snapshot lived only on disk)
      const needsServerHydration = !target.db;
      enqueueSync(async () => {
        const res = await fetch('/api/workspace/undo', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ steps: actualCount }),
        });
        if (!res.ok) return;
        const data = (await res.json()) as ServerHistoryMutationResponse;
        setStorageEngine('sqlite');
        if (needsServerHydration && data.present && localMutationSeqRef.current === mySeq) {
          applyServerSnapshot(data.present, data.past, data.future);
        }
      });

      return result;
    },
    [enqueueSync, applyServerSnapshot]
  );

  const redo = useCallback(
    (steps = 1): HistoryActionResult | null => {
      const curr = historyRef.current;
      if (curr.future.length === 0 || steps < 1) return null;

      const actualCount = Math.min(steps, curr.future.length);
      const applied = curr.future.slice(0, actualCount);
      const nextFuture = curr.future.slice(actualCount);
      const target = applied[applied.length - 1];
      const result: HistoryActionResult = { count: actualCount, label: target.label };
      const mySeq = ++localMutationSeqRef.current;

      if (target.db) {
        const nowIso = new Date().toISOString();
        const addedPast: HistorySnapshot[] = applied.map((row, idx) => ({
          db: idx === 0 ? curr.present : applied[idx - 1].db,
          label: row.label,
          timestamp: row.timestamp,
        }));

        const liveAudit = curr.present.auditLog ?? [];
        const summary =
          actualCount === 1
            ? `Redid: ${target.label}`
            : `Redid ${actualCount} changes (through "${target.label}")`;

        const restored: WorkspaceDB = {
          ...target.db,
          lastSavedAt: nowIso,
          auditLog: appendAudit(
            { ...target.db, auditLog: liveAudit },
            {
              entityType: 'workspace',
              action: 'redo',
              summary,
              projectId: target.db.activeProjectId,
            }
          ),
        };

        const nextState: HistoryState = {
          past: [...curr.past, ...addedPast].slice(-MAX_UNDO_HISTORY),
          present: restored,
          future: nextFuture,
        };
        historyRef.current = nextState;
        setHistory(nextState);
      }

      const needsServerHydration = !target.db;
      enqueueSync(async () => {
        const res = await fetch('/api/workspace/redo', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ steps: actualCount }),
        });
        if (!res.ok) return;
        const data = (await res.json()) as ServerHistoryMutationResponse;
        setStorageEngine('sqlite');
        if (needsServerHydration && data.present && localMutationSeqRef.current === mySeq) {
          applyServerSnapshot(data.present, data.past, data.future);
        }
      });

      return result;
    },
    [enqueueSync, applyServerSnapshot]
  );

  const clearHistory = useCallback(() => {
    localMutationSeqRef.current += 1;
    const nextState: HistoryState = {
      past: [],
      present: historyRef.current.present,
      future: [],
    };
    historyRef.current = nextState;
    setHistory(nextState);
    try {
      window.sessionStorage.removeItem(HISTORY_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
    enqueueSync(async () => {
      await fetch('/api/workspace/history/clear', { method: 'POST' });
    });
  }, [enqueueSync]);

  const clearAuditLog = useCallback(() => {
    mutate((prev) => ({ ...prev, auditLog: [] }), { recordHistory: false });
  }, [mutate]);

  // --- Project actions ---
  const setActiveProject = useCallback(
    (projectId: string) => {
      mutate((prev) => (prev.activeProjectId === projectId ? prev : { ...prev, activeProjectId: projectId }), {
        recordHistory: false,
      });
    },
    [mutate]
  );

  const setActiveMember = useCallback(
    (memberId: string) => {
      mutate((prev) => (prev.activeMemberId === memberId ? prev : { ...prev, activeMemberId: memberId }), {
        recordHistory: false,
      });
    },
    [mutate]
  );

  const createProject = useCallback(
    (
      name: string,
      key: string,
      description: string,
      ownerId?: string | null,
      alternateOwnerId?: string | null
    ) => {
      const cleanKey = key.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5) || 'PRJ';
      const resolvedOwner = ownerId !== undefined ? ownerId : db.activeMemberId;
      const resolvedAlt =
        alternateOwnerId && alternateOwnerId !== resolvedOwner ? alternateOwnerId : null;
      const newProject: Project = {
        id: uid('proj'),
        name: name.trim(),
        key: cleanKey,
        description: description.trim(),
        ownerId: resolvedOwner,
        alternateOwnerId: resolvedAlt,
        createdAt: new Date().toISOString(),
      };
      mutate(
        (prev) => ({
          ...prev,
          activeProjectId: newProject.id,
          projects: [...prev.projects, newProject],
          nextSequenceByProject: {
            ...prev.nextSequenceByProject,
            [newProject.id]: 101,
          },
          nextDependencySeqByProject: {
            ...(prev.nextDependencySeqByProject ?? {}),
            [newProject.id]: 101,
          },
        }),
        {
          audit: {
            entityType: 'project',
            action: 'create',
            entityCode: newProject.key,
            projectId: newProject.id,
            summary: `Created project ${newProject.key} — ${newProject.name}`,
          },
        }
      );
      return newProject;
    },
    [mutate, db.activeMemberId]
  );

  const updateProject = useCallback(
    (
      projectId: string,
      patch: Partial<Pick<Project, 'name' | 'key' | 'description' | 'ownerId' | 'alternateOwnerId'>>
    ) => {
      mutate(
        (prev) => {
          const current = prev.projects.find((p) => p.id === projectId);
          if (!current) return prev;

          const nextName =
            typeof patch.name === 'string' && patch.name.trim() ? patch.name.trim() : current.name;
          const cleanedKey =
            typeof patch.key === 'string'
              ? patch.key.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5)
              : '';
          const nextKey = cleanedKey || current.key;
          const nextDescription =
            typeof patch.description === 'string' ? patch.description.trim() : current.description;
          const nextOwnerId = patch.ownerId !== undefined ? patch.ownerId : current.ownerId;
          let nextAlternateOwnerId =
            patch.alternateOwnerId !== undefined
              ? patch.alternateOwnerId
              : current.alternateOwnerId;
          if (nextAlternateOwnerId && nextAlternateOwnerId === nextOwnerId) {
            nextAlternateOwnerId = null;
          }
          const keyChanged = nextKey !== current.key;
          const oldPrefix = `${current.key}-`;
          const now = new Date().toISOString();

          return {
            ...prev,
            projects: prev.projects.map((p) =>
              p.id === projectId
                ? {
                    ...p,
                    name: nextName,
                    key: nextKey,
                    description: nextDescription,
                    ownerId: nextOwnerId,
                    alternateOwnerId: nextAlternateOwnerId,
                  }
                : p
            ),
            stories: keyChanged
              ? prev.stories.map((s) =>
                  s.projectId === projectId && s.code.startsWith(oldPrefix)
                    ? {
                        ...s,
                        code: `${nextKey}-${s.code.slice(oldPrefix.length)}`,
                        updatedAt: now,
                      }
                    : s
                )
              : prev.stories,
          };
        },
        {
          audit: (_prev, next) => {
            const updated = next.projects.find((p) => p.id === projectId);
            if (!updated) return null;
            return {
              entityType: 'project',
              action: 'update',
              entityCode: updated.key,
              projectId: updated.id,
              summary: `Updated project details for ${updated.key} — ${updated.name}`,
            };
          },
        }
      );
    },
    [mutate]
  );

  const reorderDomains = useCallback(
    (projectId: string, orderedDomains: string[]) => {
      if (orderedDomains.length === 0) return;
      mutate(
        (prev) => ({
          ...prev,
          projects: prev.projects.map((p) =>
            p.id === projectId ? { ...p, domainOrder: orderedDomains } : p
          ),
        }),
        {
          audit: {
            entityType: 'project',
            action: 'reorder',
            projectId,
            summary: `Updated domain sequence order (${orderedDomains
              .map((d, i) => `${i + 1}. ${d}`)
              .join(', ')})`,
          },
        }
      );
    },
    [mutate]
  );

  const deleteProject = useCallback(
    (projectId: string): { ok: boolean; error?: string } => {
      const target = db.projects.find((p) => p.id === projectId);
      if (!target) {
        return { ok: false, error: 'Project not found.' };
      }

      mutate(
        (prev) => {
          const remainingProjects = prev.projects.filter((p) => p.id !== projectId);

          const nextSeq = { ...prev.nextSequenceByProject };
          delete nextSeq[projectId];
          const nextDepSeq = { ...(prev.nextDependencySeqByProject ?? {}) };
          delete nextDepSeq[projectId];

          return {
            ...prev,
            activeProjectId:
              prev.activeProjectId === projectId
                ? remainingProjects[0]?.id ?? null
                : prev.activeProjectId,
            projects: remainingProjects,
            releases: prev.releases.filter((r) => r.projectId !== projectId),
            stories: prev.stories.filter((s) => s.projectId !== projectId),
            dependencies: prev.dependencies.filter((d) => d.projectId !== projectId),
            nextSequenceByProject: nextSeq,
            nextDependencySeqByProject: nextDepSeq,
          };
        },
        {
          audit: {
            entityType: 'project',
            action: 'delete',
            entityCode: target.key,
            projectId: null,
            summary: `Deleted project ${target.key} — ${target.name}`,
          },
        }
      );
      return { ok: true };
    },
    [db.projects, mutate]
  );

  const deleteAllProjects = useCallback((): { ok: boolean; deletedCount: number } => {
    const count = db.projects.length;
    if (count === 0) {
      return { ok: false, deletedCount: 0 };
    }

    mutate(
      (prev) => ({
        ...prev,
        activeProjectId: null,
        projects: [],
        releases: [],
        stories: [],
        dependencies: [],
        nextSequenceByProject: {},
        nextDependencySeqByProject: {},
      }),
      {
        audit: {
          entityType: 'workspace',
          action: 'delete',
          projectId: null,
          summary: `Deleted all ${count} active ${count === 1 ? 'project' : 'projects'}`,
        },
      }
    );
    return { ok: true, deletedCount: count };
  }, [db.projects.length, mutate]);

  // --- Team Member actions ---
  const addTeamMember = useCallback(
    (name: string, role: string, email: string) => {
      const trimmed = name.trim();
      const parts = trimmed.split(/\s+/).filter(Boolean);
      const initials =
        parts.length >= 2
          ? `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase()
          : trimmed.slice(0, 2).toUpperCase();
      const member: TeamMember = {
        id: uid('mem'),
        name: trimmed,
        role: role.trim() || 'Contributor',
        email: email.trim(),
        avatarUrl: '',
        initials: initials || 'TM',
      };
      mutate(
        (prev) => ({
          ...prev,
          teamMembers: [...prev.teamMembers, member],
        }),
        {
          audit: {
            entityType: 'team',
            action: 'create',
            summary: `Added team member ${member.name} (${member.role})`,
          },
        }
      );
      return member;
    },
    [mutate]
  );

  const removeTeamMember = useCallback(
    (memberId: string) => {
      mutate(
        (prev) => {
          if (prev.teamMembers.length <= 1) return prev;
          const remaining = prev.teamMembers.filter((m) => m.id !== memberId);
          return {
            ...prev,
            activeMemberId:
              prev.activeMemberId === memberId ? remaining[0].id : prev.activeMemberId,
            teamMembers: remaining,
            projects: prev.projects.map((p) => {
              if (p.ownerId !== memberId && p.alternateOwnerId !== memberId) return p;
              if (p.ownerId === memberId) {
                const promotedOwner =
                  p.alternateOwnerId && p.alternateOwnerId !== memberId
                    ? p.alternateOwnerId
                    : remaining[0].id;
                return {
                  ...p,
                  ownerId: promotedOwner,
                  alternateOwnerId: null,
                };
              }
              return {
                ...p,
                alternateOwnerId: null,
              };
            }),
            stories: prev.stories.map((story) => ({
              ...story,
              assigneeId: story.assigneeId === memberId ? null : story.assigneeId,
              tasks: story.tasks.map((task) => ({
                ...task,
                assigneeId: task.assigneeId === memberId ? null : task.assigneeId,
                subtasks: task.subtasks.map((sub) => ({
                  ...sub,
                  assigneeId: sub.assigneeId === memberId ? null : sub.assigneeId,
                })),
              })),
            })),
            dependencies: prev.dependencies.map((dep) =>
              dep.assigneeId === memberId ? { ...dep, assigneeId: null } : dep
            ),
          };
        },
        {
          audit: (prev) => {
            const removed = prev.teamMembers.find((m) => m.id === memberId);
            if (!removed) return null;
            return {
              entityType: 'team',
              action: 'delete',
              summary: `Removed team member ${removed.name}`,
            };
          },
        }
      );
    },
    [mutate]
  );

  // --- Release actions ---
  const createRelease = useCallback(
    (projectId: string, input: CreateReleaseInput) => {
      const release: Release = {
        id: uid('rel'),
        projectId,
        version: input.version.trim(),
        name: input.name.trim(),
        goal: input.goal.trim(),
        ...(input.startDate ? { startDate: input.startDate } : {}),
        targetDate: input.targetDate,
        status: input.status,
        createdAt: new Date().toISOString(),
      };
      mutate(
        (prev) => ({
          ...prev,
          releases: [...prev.releases, release],
        }),
        {
          audit: {
            entityType: 'release',
            action: 'create',
            entityCode: release.version,
            projectId,
            summary: `Created release ${release.version} · ${release.name} (target ${release.targetDate})`,
          },
        }
      );
      return release;
    },
    [mutate]
  );

  const updateRelease = useCallback(
    (releaseId: string, patch: Partial<Omit<Release, 'id' | 'projectId' | 'createdAt'>>) => {
      mutate(
        (prev) => ({
          ...prev,
          releases: prev.releases.map((rel) => (rel.id === releaseId ? { ...rel, ...patch } : rel)),
        }),
        {
          audit: (_prev, next) => {
            const rel = next.releases.find((r) => r.id === releaseId);
            if (!rel) return null;
            return {
              entityType: 'release',
              action: 'update',
              entityCode: rel.version,
              projectId: rel.projectId,
              summary: `Updated release ${rel.version} · ${rel.name}`,
            };
          },
        }
      );
    },
    [mutate]
  );

  const deleteRelease = useCallback(
    (releaseId: string) => {
      const now = new Date().toISOString();
      mutate(
        (prev) => ({
          ...prev,
          releases: prev.releases.filter((r) => r.id !== releaseId),
          stories: prev.stories.map((s) =>
            s.releaseId === releaseId ? { ...s, releaseId: null, updatedAt: now } : s
          ),
          dependencies: prev.dependencies.map((d) =>
            d.releaseId === releaseId ? { ...d, releaseId: null, updatedAt: now } : d
          ),
        }),
        {
          audit: (prev) => {
            const rel = prev.releases.find((r) => r.id === releaseId);
            if (!rel) return null;
            return {
              entityType: 'release',
              action: 'delete',
              entityCode: rel.version,
              projectId: rel.projectId,
              summary: `Deleted release ${rel.version} · ${rel.name}`,
            };
          },
        }
      );
    },
    [mutate]
  );

  // --- Story actions ---
  const createStory = useCallback(
    (projectId: string, input: CreateStoryInput): { id: string } => {
      const now = new Date().toISOString();
      const storyId = uid('story');
      mutate(
        (prev) => {
          const project = prev.projects.find((p) => p.id === projectId);
          const seq = prev.nextSequenceByProject[projectId] ?? 101;
          const projectStories = prev.stories.filter((s) => s.projectId === projectId);
          const maxRank = projectStories.reduce((acc, s) => Math.max(acc, s.rank), -1);

          const criteria: AcceptanceCriterion[] = (input.initialCriteria ?? [])
            .map((t) => t.trim())
            .filter(Boolean)
            .map((text, idx) => ({
              id: uid('ac'),
              text,
              verified: false,
              order: idx,
            }));

          const tasks: Task[] = (input.initialTasks ?? [])
            .map((t) => t.trim())
            .filter(Boolean)
            .map((title, idx) => ({
              id: uid('task'),
              title,
              description: '',
              status: 'todo',
              assigneeId: input.assigneeId,
              estimateHours: 2,
              subtasks: [],
              order: idx,
            }));

          const resolvedType: RequirementItemType =
            input.itemType === 'requirement' ? 'requirement' : 'story';

          const story: UserStory = {
            id: storyId,
            projectId,
            code: `${project?.key ?? 'REQ'}-${seq}`,
            itemType: resolvedType,
            title: input.title.trim(),
            asA: input.asA.trim(),
            iWant: input.iWant.trim(),
            soThat: input.soThat.trim(),
            givenPreconditions: (input.givenPreconditions ?? '').trim(),
            whenTrigger: (input.whenTrigger ?? '').trim(),
            thenOutcome: (input.thenOutcome ?? '').trim(),
            description: input.description.trim(),
            status: input.status,
            priority: input.priority,
            rank: maxRank + 1,
            points: Math.max(0, Math.min(40, Number(input.points) || 0)),
            releaseId: input.releaseId,
            assigneeId: input.assigneeId,
            domain: input.domain.trim() || 'Core',
            acceptanceCriteria: criteria,
            tasks,
            createdAt: now,
            updatedAt: now,
          };

          return {
            ...prev,
            nextSequenceByProject: {
              ...prev.nextSequenceByProject,
              [projectId]: seq + 1,
            },
            stories: [...prev.stories, story],
          };
        },
        {
          audit: (_prev, next) => {
            const created = next.stories.find((s) => s.id === storyId);
            if (!created) return null;
            const kind = getRequirementItemType(created) === 'requirement' ? 'requirement' : 'story';
            return {
              entityType: 'story',
              action: 'create',
              entityCode: created.code,
              projectId,
              summary: `Created ${kind} ${created.code}: ${created.title}`,
            };
          },
        }
      );
      return { id: storyId };
    },
    [mutate]
  );

  const updateStory = useCallback(
    (
      storyId: string,
      patch: Partial<Omit<UserStory, 'id' | 'projectId' | 'code' | 'createdAt'>>
    ) => {
      const patchKeys = Object.keys(patch);
      const textFields = new Set([
        'title',
        'asA',
        'iWant',
        'soThat',
        'givenPreconditions',
        'whenTrigger',
        'thenOutcome',
        'description',
      ]);
      const coalesceKey =
        patchKeys.length === 1 && textFields.has(patchKeys[0])
          ? `story-text:${storyId}:${patchKeys[0]}`
          : undefined;

      mutate(
        (prev) => ({
          ...prev,
          stories: prev.stories.map((s) =>
            s.id === storyId ? { ...s, ...patch, updatedAt: new Date().toISOString() } : s
          ),
        }),
        {
          coalesceKey,
          audit: (prev, next) => {
            const before = prev.stories.find((s) => s.id === storyId);
            const after = next.stories.find((s) => s.id === storyId);
            if (!before || !after) return null;
            let detail = `Updated ${after.code}`;
            if (patch.itemType && patch.itemType !== getRequirementItemType(before)) {
              detail = `Changed ${after.code} type to ${REQUIREMENT_ITEM_TYPE_META[patch.itemType].fullLabel}`;
            } else if (patch.status && patch.status !== before.status) {
              detail = `Moved ${after.code} to ${STORY_STATUS_META[patch.status].label}`;
            } else if (patch.releaseId !== undefined && patch.releaseId !== before.releaseId) {
              const rel = next.releases.find((r) => r.id === patch.releaseId);
              detail = rel
                ? `Assigned ${after.code} to ${rel.version}`
                : `Unassigned ${after.code} from release`;
            } else if (patch.priority && patch.priority !== before.priority) {
              detail = `Changed ${after.code} priority to ${patch.priority}`;
            } else if (patch.assigneeId !== undefined && patch.assigneeId !== before.assigneeId) {
              const mem = next.teamMembers.find((m) => m.id === patch.assigneeId);
              detail = mem
                ? `Assigned ${after.code} to ${mem.name}`
                : `Unassigned ${after.code}`;
            } else if (patch.points !== undefined && patch.points !== before.points) {
              detail = `Updated ${after.code} estimate to ${patch.points} pts`;
            } else if (patch.domain !== undefined && patch.domain !== before.domain) {
              detail = `Moved ${after.code} to domain ${after.domain || 'Core'}`;
            } else if (patch.title !== undefined && patch.title !== before.title) {
              detail = `Edited ${after.code} title`;
            } else if (patch.description !== undefined && patch.description !== before.description) {
              detail = `Edited ${after.code} description`;
            } else if (
              patch.givenPreconditions !== undefined ||
              patch.whenTrigger !== undefined ||
              patch.thenOutcome !== undefined
            ) {
              detail = `Edited ${after.code} requirement specification`;
            } else if (
              patch.asA !== undefined ||
              patch.iWant !== undefined ||
              patch.soThat !== undefined
            ) {
              detail = `Edited ${after.code} user story`;
            }
            return {
              entityType: 'story',
              action: 'update',
              entityCode: after.code,
              projectId: after.projectId,
              summary: detail,
            };
          },
        }
      );
    },
    [mutate]
  );

  const deleteStory = useCallback(
    (storyId: string) => {
      mutate(
        (prev) => ({
          ...prev,
          stories: prev.stories.filter((s) => s.id !== storyId),
          dependencies: prev.dependencies.map((d) =>
            d.linkedStoryIds.includes(storyId)
              ? { ...d, linkedStoryIds: d.linkedStoryIds.filter((id) => id !== storyId) }
              : d
          ),
        }),
        {
          audit: (prev) => {
            const removed = prev.stories.find((s) => s.id === storyId);
            if (!removed) return null;
            return {
              entityType: 'story',
              action: 'delete',
              entityCode: removed.code,
              projectId: removed.projectId,
              summary: `Deleted story ${removed.code}: ${removed.title}`,
            };
          },
        }
      );
    },
    [mutate]
  );

  // Reorder a subset or full list of stories cleanly by reassigning their occupied rank slots
  const reorderStories = useCallback(
    (orderedVisibleIds: string[]) => {
      if (orderedVisibleIds.length < 2) return;
      mutate(
        (prev) => {
          const idSet = new Set(orderedVisibleIds);
          const occupiedRanks = prev.stories
            .filter((s) => idSet.has(s.id))
            .map((s) => s.rank)
            .sort((a, b) => a - b);

          const rankById = new Map<string, number>();
          orderedVisibleIds.forEach((id, idx) => {
            rankById.set(id, occupiedRanks[idx] ?? idx);
          });

          const now = new Date().toISOString();
          return {
            ...prev,
            stories: prev.stories.map((story) =>
              rankById.has(story.id)
                ? { ...story, rank: rankById.get(story.id)!, updatedAt: now }
                : story
            ),
          };
        },
        {
          audit: {
            entityType: 'story',
            action: 'reorder',
            summary: `Reordered ${orderedVisibleIds.length} backlog stories`,
          },
        }
      );
    },
    [mutate]
  );

  // Move a story into a release (or null for unassigned) and optionally place before/after a sibling story
  const moveStoryToRelease = useCallback(
    (
      storyId: string,
      targetReleaseId: string | null,
      overStoryId?: string,
      insertAfter = false
    ) => {
      mutate(
        (prev) => {
          const moving = prev.stories.find((s) => s.id === storyId);
          if (!moving) return prev;

          const now = new Date().toISOString();
          const projectStories = prev.stories
            .filter((s) => s.projectId === moving.projectId)
            .sort((a, b) => a.rank - b.rank);

          const movingOriginalIndex = projectStories.findIndex((s) => s.id === storyId);
          const overOriginalIndex = overStoryId
            ? projectStories.findIndex((s) => s.id === overStoryId)
            : -1;

          const withoutMoving = projectStories.filter((s) => s.id !== storyId);
          const updatedMoving: UserStory = {
            ...moving,
            releaseId: targetReleaseId,
            updatedAt: now,
          };

          let insertIndex = withoutMoving.length;
          if (overStoryId && overStoryId !== storyId) {
            const foundIdx = withoutMoving.findIndex((s) => s.id === overStoryId);
            if (foundIdx !== -1) {
              const sameRelease = moving.releaseId === targetReleaseId;
              if (sameRelease && movingOriginalIndex !== -1 && overOriginalIndex !== -1) {
                insertIndex =
                  movingOriginalIndex < overOriginalIndex ? foundIdx + 1 : foundIdx;
              } else {
                insertIndex = insertAfter ? foundIdx + 1 : foundIdx;
              }
            }
          } else {
            let lastInTarget = -1;
            withoutMoving.forEach((s, i) => {
              if (s.releaseId === targetReleaseId) {
                lastInTarget = i;
              }
            });
            if (lastInTarget !== -1) {
              insertIndex = lastInTarget + 1;
            }
          }

          const nextProjectOrder = [
            ...withoutMoving.slice(0, insertIndex),
            updatedMoving,
            ...withoutMoving.slice(insertIndex),
          ];

          const rankMap = new Map<string, UserStory>();
          nextProjectOrder.forEach((story, idx) => {
            rankMap.set(story.id, { ...story, rank: idx });
          });

          return {
            ...prev,
            stories: prev.stories.map((s) => rankMap.get(s.id) ?? s),
          };
        },
        {
          coalesceKey: `move-release:${storyId}`,
          coalesceWindowMs: 1500,
          audit: (_prev, next) => {
            const moved = next.stories.find((s) => s.id === storyId);
            if (!moved) return null;
            const rel = targetReleaseId
              ? next.releases.find((r) => r.id === targetReleaseId)
              : null;
            return {
              entityType: 'story',
              action: 'update',
              entityCode: moved.code,
              projectId: moved.projectId,
              summary: rel
                ? `Scheduled ${moved.code} into ${rel.version}`
                : `Moved ${moved.code} to Unassigned Backlog`,
            };
          },
        }
      );
    },
    [mutate]
  );

  // Move a story into a workflow status column and optionally insert before/after a sibling story
  const moveStoryToStatus = useCallback(
    (
      storyId: string,
      targetStatus: StoryStatus,
      overStoryId?: string,
      insertAfter = false
    ) => {
      mutate(
        (prev) => {
          const moving = prev.stories.find((s) => s.id === storyId);
          if (!moving) return prev;

          const now = new Date().toISOString();
          const projectStories = prev.stories
            .filter((s) => s.projectId === moving.projectId)
            .sort((a, b) => a.rank - b.rank);

          const movingOriginalIndex = projectStories.findIndex((s) => s.id === storyId);
          const overOriginalIndex = overStoryId
            ? projectStories.findIndex((s) => s.id === overStoryId)
            : -1;

          const withoutMoving = projectStories.filter((s) => s.id !== storyId);
          const updatedMoving: UserStory = {
            ...moving,
            status: targetStatus,
            updatedAt: now,
          };

          let insertIndex = withoutMoving.length;
          if (overStoryId && overStoryId !== storyId) {
            const foundIdx = withoutMoving.findIndex((s) => s.id === overStoryId);
            if (foundIdx !== -1) {
              const sameStatus = moving.status === targetStatus;
              if (sameStatus && movingOriginalIndex !== -1 && overOriginalIndex !== -1) {
                insertIndex =
                  movingOriginalIndex < overOriginalIndex ? foundIdx + 1 : foundIdx;
              } else {
                insertIndex = insertAfter ? foundIdx + 1 : foundIdx;
              }
            }
          } else {
            let lastInTarget = -1;
            withoutMoving.forEach((s, i) => {
              if (s.status === targetStatus) {
                lastInTarget = i;
              }
            });
            if (lastInTarget !== -1) {
              insertIndex = lastInTarget + 1;
            }
          }

          const nextProjectOrder = [
            ...withoutMoving.slice(0, insertIndex),
            updatedMoving,
            ...withoutMoving.slice(insertIndex),
          ];

          const rankMap = new Map<string, UserStory>();
          nextProjectOrder.forEach((story, idx) => {
            rankMap.set(story.id, { ...story, rank: idx });
          });

          return {
            ...prev,
            stories: prev.stories.map((s) => rankMap.get(s.id) ?? s),
          };
        },
        {
          coalesceKey: `move-status:${storyId}`,
          coalesceWindowMs: 1500,
          audit: (_prev, next) => {
            const moved = next.stories.find((s) => s.id === storyId);
            if (!moved) return null;
            return {
              entityType: 'story',
              action: 'update',
              entityCode: moved.code,
              projectId: moved.projectId,
              summary: `Moved ${moved.code} to ${STORY_STATUS_META[targetStatus].label}`,
            };
          },
        }
      );
    },
    [mutate]
  );

  // --- Acceptance Criteria actions ---
  const addAcceptanceCriterion = useCallback(
    (storyId: string, text: string) => {
      const clean = text.trim();
      if (!clean) return;
      mutate(
        (prev) => ({
          ...prev,
          stories: prev.stories.map((story) => {
            if (story.id !== storyId) return story;
            const nextItem: AcceptanceCriterion = {
              id: uid('ac'),
              text: clean,
              verified: false,
              order: story.acceptanceCriteria.length,
            };
            return {
              ...story,
              acceptanceCriteria: [...story.acceptanceCriteria, nextItem],
              updatedAt: new Date().toISOString(),
            };
          }),
        }),
        {
          audit: (prev) => {
            const story = prev.stories.find((s) => s.id === storyId);
            if (!story) return null;
            return {
              entityType: 'story',
              action: 'update',
              entityCode: story.code,
              projectId: story.projectId,
              summary: `Added acceptance criterion on ${story.code}`,
            };
          },
        }
      );
    },
    [mutate]
  );

  const updateAcceptanceCriterion = useCallback(
    (
      storyId: string,
      criterionId: string,
      patch: Partial<Pick<AcceptanceCriterion, 'text' | 'verified'>>
    ) => {
      mutate(
        (prev) => ({
          ...prev,
          stories: prev.stories.map((story) => {
            if (story.id !== storyId) return story;
            return {
              ...story,
              acceptanceCriteria: story.acceptanceCriteria.map((c) =>
                c.id === criterionId ? { ...c, ...patch } : c
              ),
              updatedAt: new Date().toISOString(),
            };
          }),
        }),
        {
          audit: (prev) => {
            const story = prev.stories.find((s) => s.id === storyId);
            if (!story) return null;
            return {
              entityType: 'story',
              action: 'update',
              entityCode: story.code,
              projectId: story.projectId,
              summary:
                patch.verified !== undefined
                  ? `${patch.verified ? 'Verified' : 'Unverified'} acceptance criterion on ${story.code}`
                  : `Edited acceptance criterion on ${story.code}`,
            };
          },
        }
      );
    },
    [mutate]
  );

  const deleteAcceptanceCriterion = useCallback(
    (storyId: string, criterionId: string) => {
      mutate(
        (prev) => ({
          ...prev,
          stories: prev.stories.map((story) => {
            if (story.id !== storyId) return story;
            return {
              ...story,
              acceptanceCriteria: story.acceptanceCriteria
                .filter((c) => c.id !== criterionId)
                .map((c, idx) => ({ ...c, order: idx })),
              updatedAt: new Date().toISOString(),
            };
          }),
        }),
        {
          audit: (prev) => {
            const story = prev.stories.find((s) => s.id === storyId);
            if (!story) return null;
            return {
              entityType: 'story',
              action: 'update',
              entityCode: story.code,
              projectId: story.projectId,
              summary: `Removed acceptance criterion from ${story.code}`,
            };
          },
        }
      );
    },
    [mutate]
  );

  const reorderAcceptanceCriteria = useCallback(
    (storyId: string, orderedIds: string[]) => {
      mutate(
        (prev) => ({
          ...prev,
          stories: prev.stories.map((story) => {
            if (story.id !== storyId) return story;
            const byId = new Map(story.acceptanceCriteria.map((c) => [c.id, c]));
            const reordered = orderedIds
              .map((id) => byId.get(id))
              .filter((c): c is AcceptanceCriterion => Boolean(c))
              .map((c, idx) => ({ ...c, order: idx }));
            return {
              ...story,
              acceptanceCriteria: reordered,
              updatedAt: new Date().toISOString(),
            };
          }),
        }),
        {
          audit: (prev) => {
            const story = prev.stories.find((s) => s.id === storyId);
            if (!story) return null;
            return {
              entityType: 'story',
              action: 'reorder',
              entityCode: story.code,
              projectId: story.projectId,
              summary: `Reordered acceptance criteria on ${story.code}`,
            };
          },
        }
      );
    },
    [mutate]
  );

  // --- Task actions ---
  const addTask = useCallback(
    (storyId: string, title: string, assigneeId: string | null = null, estimateHours = 2) => {
      const clean = title.trim();
      if (!clean) return;
      mutate(
        (prev) => ({
          ...prev,
          stories: prev.stories.map((story) => {
            if (story.id !== storyId) return story;
            const task: Task = {
              id: uid('task'),
              title: clean,
              description: '',
              status: 'todo',
              assigneeId,
              estimateHours: Math.max(0.5, Number(estimateHours) || 2),
              subtasks: [],
              order: story.tasks.length,
            };
            return {
              ...story,
              tasks: [...story.tasks, task],
              updatedAt: new Date().toISOString(),
            };
          }),
        }),
        {
          audit: (prev) => {
            const story = prev.stories.find((s) => s.id === storyId);
            if (!story) return null;
            return {
              entityType: 'story',
              action: 'update',
              entityCode: story.code,
              projectId: story.projectId,
              summary: `Added task "${clean}" to ${story.code}`,
            };
          },
        }
      );
    },
    [mutate]
  );

  const updateTask = useCallback(
    (
      storyId: string,
      taskId: string,
      patch: Partial<Pick<Task, 'title' | 'description' | 'status' | 'assigneeId' | 'estimateHours'>>
    ) => {
      mutate(
        (prev) => ({
          ...prev,
          stories: prev.stories.map((story) => {
            if (story.id !== storyId) return story;
            return {
              ...story,
              tasks: story.tasks.map((t) => (t.id === taskId ? { ...t, ...patch } : t)),
              updatedAt: new Date().toISOString(),
            };
          }),
        }),
        {
          audit: (prev) => {
            const story = prev.stories.find((s) => s.id === storyId);
            const task = story?.tasks.find((t) => t.id === taskId);
            if (!story || !task) return null;
            return {
              entityType: 'story',
              action: 'update',
              entityCode: story.code,
              projectId: story.projectId,
              summary: patch.status
                ? `Set task "${task.title}" on ${story.code} to ${patch.status}`
                : `Updated task "${task.title}" on ${story.code}`,
            };
          },
        }
      );
    },
    [mutate]
  );

  const deleteTask = useCallback(
    (storyId: string, taskId: string) => {
      mutate(
        (prev) => ({
          ...prev,
          stories: prev.stories.map((story) => {
            if (story.id !== storyId) return story;
            return {
              ...story,
              tasks: story.tasks
                .filter((t) => t.id !== taskId)
                .map((t, idx) => ({ ...t, order: idx })),
              updatedAt: new Date().toISOString(),
            };
          }),
        }),
        {
          audit: (prev) => {
            const story = prev.stories.find((s) => s.id === storyId);
            const task = story?.tasks.find((t) => t.id === taskId);
            if (!story || !task) return null;
            return {
              entityType: 'story',
              action: 'update',
              entityCode: story.code,
              projectId: story.projectId,
              summary: `Deleted task "${task.title}" from ${story.code}`,
            };
          },
        }
      );
    },
    [mutate]
  );

  const reorderTasks = useCallback(
    (storyId: string, orderedTaskIds: string[]) => {
      mutate(
        (prev) => ({
          ...prev,
          stories: prev.stories.map((story) => {
            if (story.id !== storyId) return story;
            const byId = new Map(story.tasks.map((t) => [t.id, t]));
            const reordered = orderedTaskIds
              .map((id) => byId.get(id))
              .filter((t): t is Task => Boolean(t))
              .map((t, idx) => ({ ...t, order: idx }));
            return {
              ...story,
              tasks: reordered,
              updatedAt: new Date().toISOString(),
            };
          }),
        }),
        {
          audit: (prev) => {
            const story = prev.stories.find((s) => s.id === storyId);
            if (!story) return null;
            return {
              entityType: 'story',
              action: 'reorder',
              entityCode: story.code,
              projectId: story.projectId,
              summary: `Reordered tasks on ${story.code}`,
            };
          },
        }
      );
    },
    [mutate]
  );

  // --- Subtask actions ---
  const addSubtask = useCallback(
    (storyId: string, taskId: string, title: string, assigneeId: string | null = null) => {
      const clean = title.trim();
      if (!clean) return;
      mutate(
        (prev) => ({
          ...prev,
          stories: prev.stories.map((story) => {
            if (story.id !== storyId) return story;
            return {
              ...story,
              tasks: story.tasks.map((task) => {
                if (task.id !== taskId) return task;
                const sub: Subtask = {
                  id: uid('sub'),
                  title: clean,
                  completed: false,
                  assigneeId,
                  order: task.subtasks.length,
                };
                return {
                  ...task,
                  subtasks: [...task.subtasks, sub],
                };
              }),
              updatedAt: new Date().toISOString(),
            };
          }),
        }),
        {
          audit: (prev) => {
            const story = prev.stories.find((s) => s.id === storyId);
            if (!story) return null;
            return {
              entityType: 'story',
              action: 'update',
              entityCode: story.code,
              projectId: story.projectId,
              summary: `Added subtask "${clean}" on ${story.code}`,
            };
          },
        }
      );
    },
    [mutate]
  );

  const updateSubtask = useCallback(
    (
      storyId: string,
      taskId: string,
      subtaskId: string,
      patch: Partial<Pick<Subtask, 'title' | 'completed' | 'assigneeId'>>
    ) => {
      mutate(
        (prev) => ({
          ...prev,
          stories: prev.stories.map((story) => {
            if (story.id !== storyId) return story;
            return {
              ...story,
              tasks: story.tasks.map((task) => {
                if (task.id !== taskId) return task;
                return {
                  ...task,
                  subtasks: task.subtasks.map((sub) =>
                    sub.id === subtaskId ? { ...sub, ...patch } : sub
                  ),
                };
              }),
              updatedAt: new Date().toISOString(),
            };
          }),
        }),
        {
          audit: (prev) => {
            const story = prev.stories.find((s) => s.id === storyId);
            if (!story) return null;
            return {
              entityType: 'story',
              action: 'update',
              entityCode: story.code,
              projectId: story.projectId,
              summary:
                patch.completed !== undefined
                  ? `${patch.completed ? 'Completed' : 'Reopened'} subtask on ${story.code}`
                  : `Updated subtask on ${story.code}`,
            };
          },
        }
      );
    },
    [mutate]
  );

  const deleteSubtask = useCallback(
    (storyId: string, taskId: string, subtaskId: string) => {
      mutate(
        (prev) => ({
          ...prev,
          stories: prev.stories.map((story) => {
            if (story.id !== storyId) return story;
            return {
              ...story,
              tasks: story.tasks.map((task) => {
                if (task.id !== taskId) return task;
                return {
                  ...task,
                  subtasks: task.subtasks
                    .filter((sub) => sub.id !== subtaskId)
                    .map((sub, idx) => ({ ...sub, order: idx })),
                };
              }),
              updatedAt: new Date().toISOString(),
            };
          }),
        }),
        {
          audit: (prev) => {
            const story = prev.stories.find((s) => s.id === storyId);
            if (!story) return null;
            return {
              entityType: 'story',
              action: 'update',
              entityCode: story.code,
              projectId: story.projectId,
              summary: `Deleted subtask on ${story.code}`,
            };
          },
        }
      );
    },
    [mutate]
  );

  const reorderSubtasks = useCallback(
    (storyId: string, taskId: string, orderedSubtaskIds: string[]) => {
      mutate(
        (prev) => ({
          ...prev,
          stories: prev.stories.map((story) => {
            if (story.id !== storyId) return story;
            return {
              ...story,
              tasks: story.tasks.map((task) => {
                if (task.id !== taskId) return task;
                const byId = new Map(task.subtasks.map((s) => [s.id, s]));
                const reordered = orderedSubtaskIds
                  .map((id) => byId.get(id))
                  .filter((s): s is Subtask => Boolean(s))
                  .map((s, idx) => ({ ...s, order: idx }));
                return { ...task, subtasks: reordered };
              }),
              updatedAt: new Date().toISOString(),
            };
          }),
        }),
        {
          audit: (prev) => {
            const story = prev.stories.find((s) => s.id === storyId);
            if (!story) return null;
            return {
              entityType: 'story',
              action: 'reorder',
              entityCode: story.code,
              projectId: story.projectId,
              summary: `Reordered subtasks on ${story.code}`,
            };
          },
        }
      );
    },
    [mutate]
  );

  // --- Dependency actions ---
  const createDependency = useCallback(
    (projectId: string, input: CreateDependencyInput): { id: string } => {
      const now = new Date().toISOString();
      const depId = uid('dep');
      mutate(
        (prev) => {
          const seqMap = prev.nextDependencySeqByProject ?? {};
          const seq = seqMap[projectId] ?? 101;
          const projectDeps = prev.dependencies.filter((d) => d.projectId === projectId);
          const maxRank = projectDeps.reduce((acc, d) => Math.max(acc, d.rank), -1);

          const dep: DependencyItem = {
            id: depId,
            projectId,
            code: `DEP-${seq}`,
            title: input.title.trim(),
            description: input.description.trim(),
            type: input.type,
            status: input.status,
            priority: input.priority,
            ownerTeam: input.ownerTeam.trim() || 'External Team',
            assigneeId: input.assigneeId,
            dueDate: input.dueDate,
            releaseId: input.releaseId,
            linkedStoryIds: input.linkedStoryIds ?? [],
            rank: maxRank + 1,
            createdAt: now,
            updatedAt: now,
          };

          return {
            ...prev,
            nextDependencySeqByProject: {
              ...seqMap,
              [projectId]: seq + 1,
            },
            dependencies: [...prev.dependencies, dep],
          };
        },
        {
          audit: (_prev, next) => {
            const dep = next.dependencies.find((d) => d.id === depId);
            if (!dep) return null;
            return {
              entityType: 'dependency',
              action: 'create',
              entityCode: dep.code,
              projectId,
              summary: `Created dependency ${dep.code}: ${dep.title}`,
            };
          },
        }
      );
      return { id: depId };
    },
    [mutate]
  );

  const updateDependency = useCallback(
    (
      dependencyId: string,
      patch: Partial<Omit<DependencyItem, 'id' | 'projectId' | 'code' | 'createdAt'>>
    ) => {
      mutate(
        (prev) => ({
          ...prev,
          dependencies: prev.dependencies.map((d) =>
            d.id === dependencyId ? { ...d, ...patch, updatedAt: new Date().toISOString() } : d
          ),
        }),
        {
          audit: (prev, next) => {
            const before = prev.dependencies.find((d) => d.id === dependencyId);
            const after = next.dependencies.find((d) => d.id === dependencyId);
            if (!before || !after) return null;
            let summary = `Updated dependency ${after.code}`;
            if (patch.status && patch.status !== before.status) {
              summary = `Set ${after.code} status to ${patch.status.replace('_', ' ')}`;
            } else if (patch.releaseId !== undefined && patch.releaseId !== before.releaseId) {
              const rel = next.releases.find((r) => r.id === patch.releaseId);
              summary = rel
                ? `Associated ${after.code} with ${rel.version}`
                : `Unassigned ${after.code} from release`;
            }
            return {
              entityType: 'dependency',
              action: 'update',
              entityCode: after.code,
              projectId: after.projectId,
              summary,
            };
          },
        }
      );
    },
    [mutate]
  );

  const toggleStoryDependencyLink = useCallback(
    (storyId: string, dependencyId: string) => {
      mutate(
        (prev) => {
          const now = new Date().toISOString();
          return {
            ...prev,
            dependencies: prev.dependencies.map((dep) => {
              if (dep.id !== dependencyId) return dep;
              const exists = dep.linkedStoryIds.includes(storyId);
              return {
                ...dep,
                linkedStoryIds: exists
                  ? dep.linkedStoryIds.filter((id) => id !== storyId)
                  : [...dep.linkedStoryIds, storyId],
                updatedAt: now,
              };
            }),
          };
        },
        {
          audit: (prev, next) => {
            const story = prev.stories.find((s) => s.id === storyId);
            const depBefore = prev.dependencies.find((d) => d.id === dependencyId);
            const depAfter = next.dependencies.find((d) => d.id === dependencyId);
            if (!story || !depBefore || !depAfter) return null;
            const linked = depAfter.linkedStoryIds.includes(storyId);
            return {
              entityType: 'dependency',
              action: 'update',
              entityCode: depAfter.code,
              projectId: depAfter.projectId,
              summary: linked
                ? `Linked ${depAfter.code} to story ${story.code}`
                : `Unlinked ${depAfter.code} from story ${story.code}`,
            };
          },
        }
      );
    },
    [mutate]
  );

  const deleteDependency = useCallback(
    (dependencyId: string) => {
      mutate(
        (prev) => ({
          ...prev,
          dependencies: prev.dependencies.filter((d) => d.id !== dependencyId),
        }),
        {
          audit: (prev) => {
            const removed = prev.dependencies.find((d) => d.id === dependencyId);
            if (!removed) return null;
            return {
              entityType: 'dependency',
              action: 'delete',
              entityCode: removed.code,
              projectId: removed.projectId,
              summary: `Deleted dependency ${removed.code}: ${removed.title}`,
            };
          },
        }
      );
    },
    [mutate]
  );

  const reorderDependencies = useCallback(
    (orderedVisibleIds: string[]) => {
      if (orderedVisibleIds.length < 2) return;
      mutate(
        (prev) => {
          const idSet = new Set(orderedVisibleIds);
          const occupiedRanks = prev.dependencies
            .filter((d) => idSet.has(d.id))
            .map((d) => d.rank)
            .sort((a, b) => a - b);

          const rankById = new Map<string, number>();
          orderedVisibleIds.forEach((id, idx) => {
            rankById.set(id, occupiedRanks[idx] ?? idx);
          });

          const now = new Date().toISOString();
          return {
            ...prev,
            dependencies: prev.dependencies.map((dep) =>
              rankById.has(dep.id)
                ? { ...dep, rank: rankById.get(dep.id)!, updatedAt: now }
                : dep
            ),
          };
        },
        {
          audit: {
            entityType: 'dependency',
            action: 'reorder',
            summary: `Reordered ${orderedVisibleIds.length} dependencies`,
          },
        }
      );
    },
    [mutate]
  );

  // --- CSV Batch Imports ---
  const importStoriesBatch = useCallback(
    (
      projectId: string,
      rows: CsvStoryImportRow[],
      mode: 'append' | 'upsert'
    ): { created: number; updated: number } => {
      const validRows = rows.filter((r) => !r.error && r.title.trim() !== '');
      if (validRows.length === 0) return { created: 0, updated: 0 };

      let createdCount = 0;
      let updatedCount = 0;

      mutate(
        (prev) => {
          const project = prev.projects.find((p) => p.id === projectId);
          if (!project) return prev;
          const now = new Date().toISOString();
          let seq = prev.nextSequenceByProject[projectId] ?? 101;
          let maxRank = prev.stories
            .filter((s) => s.projectId === projectId)
            .reduce((acc, s) => Math.max(acc, s.rank), -1);

          let nextStories = [...prev.stories];

          validRows.forEach((row) => {
            const matchIndex =
              mode === 'upsert' && row.matchedStoryId
                ? nextStories.findIndex((s) => s.id === row.matchedStoryId)
                : -1;

            if (matchIndex !== -1) {
              const existing = nextStories[matchIndex];
              const nextCriteria: AcceptanceCriterion[] =
                row.acceptanceCriteria.length > 0
                  ? row.acceptanceCriteria.map((text, idx) => ({
                      id: existing.acceptanceCriteria[idx]?.id ?? uid('ac'),
                      text,
                      verified: existing.acceptanceCriteria[idx]?.verified ?? false,
                      order: idx,
                    }))
                  : existing.acceptanceCriteria;

              nextStories[matchIndex] = {
                ...existing,
                itemType: row.itemType,
                title: row.title,
                status: row.status,
                priority: row.priority,
                points: row.points,
                releaseId: row.releaseId,
                assigneeId: row.assigneeId,
                domain: row.domain || existing.domain,
                asA: row.asA || existing.asA,
                iWant: row.iWant || existing.iWant,
                soThat: row.soThat || existing.soThat,
                givenPreconditions: row.givenPreconditions || existing.givenPreconditions || '',
                whenTrigger: row.whenTrigger || existing.whenTrigger || '',
                thenOutcome: row.thenOutcome || existing.thenOutcome || '',
                description: row.description || existing.description,
                acceptanceCriteria: nextCriteria,
                updatedAt: now,
              };
              updatedCount += 1;
            } else {
              maxRank += 1;
              const newStory: UserStory = {
                id: uid('story'),
                projectId,
                code: `${project.key}-${seq}`,
                itemType: row.itemType,
                title: row.title,
                asA: row.asA,
                iWant: row.iWant,
                soThat: row.soThat,
                givenPreconditions: row.givenPreconditions,
                whenTrigger: row.whenTrigger,
                thenOutcome: row.thenOutcome,
                description: row.description,
                status: row.status,
                priority: row.priority,
                rank: maxRank,
                points: row.points,
                releaseId: row.releaseId,
                assigneeId: row.assigneeId,
                domain: row.domain || 'Core',
                acceptanceCriteria: row.acceptanceCriteria.map((text, idx) => ({
                  id: uid('ac'),
                  text,
                  verified: false,
                  order: idx,
                })),
                tasks: [],
                createdAt: now,
                updatedAt: now,
              };
              seq += 1;
              nextStories.push(newStory);
              createdCount += 1;
            }
          });

          return {
            ...prev,
            stories: nextStories,
            nextSequenceByProject: {
              ...prev.nextSequenceByProject,
              [projectId]: seq,
            },
          };
        },
        {
          audit: {
            entityType: 'story',
            action: 'import',
            projectId,
            summary: `Imported stories CSV (${validRows.length} rows, mode: ${mode})`,
          },
        }
      );

      return { created: createdCount, updated: updatedCount };
    },
    [mutate]
  );

  const importDependenciesBatch = useCallback(
    (
      projectId: string,
      rows: CsvDependencyImportRow[],
      mode: 'append' | 'upsert'
    ): { created: number; updated: number } => {
      const validRows = rows.filter((r) => !r.error && r.title.trim() !== '');
      if (validRows.length === 0) return { created: 0, updated: 0 };

      let createdCount = 0;
      let updatedCount = 0;

      mutate(
        (prev) => {
          const now = new Date().toISOString();
          const seqMap = prev.nextDependencySeqByProject ?? {};
          let seq = seqMap[projectId] ?? 101;
          let maxRank = prev.dependencies
            .filter((d) => d.projectId === projectId)
            .reduce((acc, d) => Math.max(acc, d.rank), -1);

          let nextDeps = [...prev.dependencies];

          validRows.forEach((row) => {
            const matchIndex =
              mode === 'upsert' && row.matchedDependencyId
                ? nextDeps.findIndex((d) => d.id === row.matchedDependencyId)
                : -1;

            if (matchIndex !== -1) {
              const existing = nextDeps[matchIndex];
              nextDeps[matchIndex] = {
                ...existing,
                title: row.title,
                type: row.type,
                status: row.status,
                priority: row.priority,
                ownerTeam: row.ownerTeam || existing.ownerTeam,
                assigneeId: row.assigneeId,
                dueDate: row.dueDate || existing.dueDate,
                releaseId: row.releaseId,
                linkedStoryIds:
                  row.linkedStoryIds.length > 0 ? row.linkedStoryIds : existing.linkedStoryIds,
                description: row.description || existing.description,
                updatedAt: now,
              };
              updatedCount += 1;
            } else {
              maxRank += 1;
              const newDep: DependencyItem = {
                id: uid('dep'),
                projectId,
                code: `DEP-${seq}`,
                title: row.title,
                description: row.description,
                type: row.type,
                status: row.status,
                priority: row.priority,
                ownerTeam: row.ownerTeam || 'External Team',
                assigneeId: row.assigneeId,
                dueDate: row.dueDate,
                releaseId: row.releaseId,
                linkedStoryIds: row.linkedStoryIds,
                rank: maxRank,
                createdAt: now,
                updatedAt: now,
              };
              seq += 1;
              nextDeps.push(newDep);
              createdCount += 1;
            }
          });

          return {
            ...prev,
            dependencies: nextDeps,
            nextDependencySeqByProject: {
              ...seqMap,
              [projectId]: seq,
            },
          };
        },
        {
          audit: {
            entityType: 'dependency',
            action: 'import',
            projectId,
            summary: `Imported dependencies CSV (${validRows.length} rows, mode: ${mode})`,
          },
        }
      );

      return { created: createdCount, updated: updatedCount };
    },
    [mutate]
  );

  // --- Database Export / Import / Reset ---
  const exportDatabaseJson = useCallback(() => {
    return JSON.stringify(db, null, 2);
  }, [db]);

  const importDatabaseJson = useCallback(
    (jsonText: string): { ok: boolean; error?: string } => {
      try {
        const parsed = JSON.parse(jsonText) as WorkspaceDB;
        if (
          !parsed ||
          !Array.isArray(parsed.projects) ||
          !Array.isArray(parsed.releases) ||
          !Array.isArray(parsed.stories) ||
          !Array.isArray(parsed.teamMembers) ||
          parsed.teamMembers.length === 0
        ) {
          return { ok: false, error: 'File does not match the ProjForge database schema.' };
        }
        const resolvedMemberId = parsed.teamMembers.some((m) => m.id === parsed.activeMemberId)
          ? parsed.activeMemberId
          : parsed.teamMembers[0].id;
        const next: WorkspaceDB = {
          ...parsed,
          projects: parsed.projects.map((p) => ({
            ...p,
            ownerId: 'ownerId' in p && p.ownerId !== undefined ? p.ownerId : resolvedMemberId,
            alternateOwnerId:
              'alternateOwnerId' in p && p.alternateOwnerId !== undefined
                ? p.alternateOwnerId
                : null,
          })),
          dependencies: Array.isArray(parsed.dependencies) ? parsed.dependencies : [],
          activeProjectId: parsed.projects.some((p) => p.id === parsed.activeProjectId)
            ? parsed.activeProjectId
            : parsed.projects[0]?.id ?? null,
          activeMemberId: resolvedMemberId,
          auditLog: Array.isArray(parsed.auditLog) ? parsed.auditLog.slice(0, MAX_AUDIT_ENTRIES) : [],
          lastSavedAt: new Date().toISOString(),
        };
        mutate(() => next, {
          audit: {
            entityType: 'workspace',
            action: 'import',
            summary: `Restored JSON workspace backup (${next.projects.length} projects, ${next.stories.length} stories)`,
          },
        });
        return { ok: true };
      } catch {
        return { ok: false, error: 'Invalid JSON file. Please select a valid ProjForge backup.' };
      }
    },
    [mutate]
  );

  const resetDatabase = useCallback(() => {
    const fresh: WorkspaceDB = { ...createSeedDatabase(), auditLog: [] };
    mutate(() => fresh, {
      audit: {
        entityType: 'workspace',
        action: 'reset',
        summary: 'Reset workspace to initial sample dataset',
      },
    });
  }, [mutate]);

  const activeProject =
    db.projects.find((p) => p.id === db.activeProjectId) ?? db.projects[0] ?? null;
  const activeMember =
    db.teamMembers.find((m) => m.id === db.activeMemberId) ?? db.teamMembers[0];

  const canDeleteActiveProject = Boolean(activeProject);

  const projectReleases = activeProject
    ? db.releases
        .filter((r) => r.projectId === activeProject.id)
        .sort((a, b) => a.targetDate.localeCompare(b.targetDate))
    : [];

  const projectStories = activeProject
    ? db.stories
        .filter((s) => s.projectId === activeProject.id)
        .sort((a, b) => a.rank - b.rank)
    : [];

  const projectDependencies = activeProject
    ? (db.dependencies ?? [])
        .filter((d) => d.projectId === activeProject.id)
        .sort((a, b) => a.rank - b.rank)
    : [];

  const activeProjectDomainOrder = activeProject?.domainOrder;
  const projectDomainHierarchy = useMemo(
    () => buildProjectDomainHierarchy(projectStories, activeProjectDomainOrder),
    [projectStories, activeProjectDomainOrder]
  );

  const auditLog = db.auditLog ?? [];
  const canUndo = history.past.length > 0;
  const canRedo = history.future.length > 0;
  const lastUndoLabel = history.past[history.past.length - 1]?.label ?? null;
  const nextRedoLabel = history.future[0]?.label ?? null;

  const undoHistory = useMemo(
    () =>
      [...history.past]
        .reverse()
        .map((snap, idx) => ({
          steps: idx + 1,
          label: snap.label,
          timestamp: snap.timestamp,
        })),
    [history.past]
  );

  const redoHistory = useMemo(
    () =>
      history.future.map((snap, idx) => ({
        steps: idx + 1,
        label: snap.label,
        timestamp: snap.timestamp,
      })),
    [history.future]
  );

  return {
    db,
    storageEngine,
    activeProject,
    activeMember,
    canDeleteActiveProject,
    projectReleases,
    projectStories,
    projectDependencies,
    projectDomainHierarchy,
    auditLog,
    canUndo,
    canRedo,
    undoCount: history.past.length,
    redoCount: history.future.length,
    lastUndoLabel,
    nextRedoLabel,
    undoHistory,
    redoHistory,
    undo,
    redo,
    clearHistory,
    clearAuditLog,
    setActiveProject,
    setActiveMember,
    createProject,
    updateProject,
    reorderDomains,
    deleteProject,
    deleteAllProjects,
    addTeamMember,
    removeTeamMember,
    createRelease,
    updateRelease,
    deleteRelease,
    createStory,
    updateStory,
    deleteStory,
    reorderStories,
    moveStoryToRelease,
    moveStoryToStatus,
    addAcceptanceCriterion,
    updateAcceptanceCriterion,
    deleteAcceptanceCriterion,
    reorderAcceptanceCriteria,
    addTask,
    updateTask,
    deleteTask,
    reorderTasks,
    addSubtask,
    updateSubtask,
    deleteSubtask,
    reorderSubtasks,
    createDependency,
    updateDependency,
    toggleStoryDependencyLink,
    deleteDependency,
    reorderDependencies,
    importStoriesBatch,
    importDependenciesBatch,
    exportDatabaseJson,
    importDatabaseJson,
    resetDatabase,
  };
}

export type WorkspaceStore = ReturnType<typeof useWorkspaceStore>;
export type { TaskStatus };
