import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const MAX_UNDO_HISTORY = 40;
const MAX_AUDIT_ENTRIES = 300;
const DEFAULT_COALESCE_MS = 1200;

interface HistoryMetaItem {
  label: string;
  timestamp: string;
}

interface RevisionRow {
  id: number;
  stack: 'past' | 'future';
  position: number;
  label: string;
  timestamp: string;
  data: string;
  coalesce_key: string | null;
  coalesce_at: number | null;
}

interface WorkspaceStateRow {
  data: string;
  updated_at: string;
}

interface MinimalWorkspaceDB {
  projects: Array<{ id: string; key?: string; name?: string }>;
  releases: unknown[];
  stories: unknown[];
  teamMembers: Array<{ id: string; name?: string }>;
  activeProjectId?: string | null;
  activeMemberId?: string;
  lastSavedAt?: string;
  auditLog?: unknown[];
  [key: string]: unknown;
}

function isValidWorkspaceDb(value: unknown): value is MinimalWorkspaceDB {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const obj = value as Record<string, unknown>;
  return (
    Array.isArray(obj.projects) &&
    Array.isArray(obj.releases) &&
    Array.isArray(obj.stories) &&
    Array.isArray(obj.teamMembers)
  );
}

function sanitizeLabel(value: unknown, fallback = 'Workspace change'): string {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, 240) : fallback;
}

function sanitizeCoalesceKey(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, 160) : null;
}

function sanitizeSteps(value: unknown): number {
  const num = typeof value === 'number' ? Math.floor(value) : 1;
  if (!Number.isFinite(num) || num < 1) return 1;
  return Math.min(num, MAX_UNDO_HISTORY);
}

function appendHistoryAudit(
  targetDb: MinimalWorkspaceDB,
  liveAuditLog: unknown[],
  action: 'undo' | 'redo',
  summary: string
): unknown[] {
  const members = Array.isArray(targetDb.teamMembers) ? targetDb.teamMembers : [];
  const actor =
    members.find((m) => m && m.id === targetDb.activeMemberId) ?? members[0] ?? null;
  const projects = Array.isArray(targetDb.projects) ? targetDb.projects : [];
  const project =
    projects.find((p) => p && p.id === targetDb.activeProjectId) ?? projects[0] ?? null;

  const entry = {
    id: `aud-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    timestamp: new Date().toISOString(),
    actorId: actor?.id ?? 'system',
    actorName: actor?.name ?? 'Workspace User',
    projectId: project?.id ?? null,
    projectName: project ? `${project.key ?? ''} — ${project.name ?? ''}` : null,
    entityType: 'workspace',
    action,
    summary,
  };

  const existing = Array.isArray(liveAuditLog) ? liveAuditLog : [];
  return [entry, ...existing].slice(0, MAX_AUDIT_ENTRIES);
}

class WorkspaceSqliteStore {
  private db: DatabaseSync;
  public readonly dbPath: string;

  constructor(configuredPath?: string) {
    const resolved = configuredPath
      ? path.resolve(configuredPath)
      : path.resolve(process.cwd(), 'data', 'projforge.db');
    fs.mkdirSync(path.dirname(resolved), { recursive: true });
    this.dbPath = resolved;
    this.db = new DatabaseSync(resolved);
    this.init();
  }

  private init(): void {
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = NORMAL;
      PRAGMA busy_timeout = 5000;

      CREATE TABLE IF NOT EXISTS workspace_state (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        data TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS workspace_revisions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        stack TEXT NOT NULL CHECK (stack IN ('past', 'future')),
        position INTEGER NOT NULL,
        label TEXT NOT NULL,
        timestamp TEXT NOT NULL,
        data TEXT NOT NULL,
        coalesce_key TEXT,
        coalesce_at INTEGER
      );

      CREATE INDEX IF NOT EXISTS idx_workspace_revisions_stack_pos
        ON workspace_revisions (stack, position);
    `);
  }

  private runInTransaction<T>(fn: () => T): T {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const result = fn();
      this.db.exec('COMMIT');
      return result;
    } catch (err) {
      try {
        this.db.exec('ROLLBACK');
      } catch {
        // Ignore rollback failure
      }
      throw err;
    }
  }

  private getStateRow(): WorkspaceStateRow | null {
    const row = this.db
      .prepare('SELECT data, updated_at FROM workspace_state WHERE id = 1')
      .get() as WorkspaceStateRow | undefined;
    return row ?? null;
  }

  private getStackRows(stack: 'past' | 'future'): RevisionRow[] {
    return this.db
      .prepare(
        'SELECT id, stack, position, label, timestamp, data, coalesce_key, coalesce_at FROM workspace_revisions WHERE stack = ? ORDER BY position ASC'
      )
      .all(stack) as unknown as RevisionRow[];
  }

  private getStackMeta(stack: 'past' | 'future'): HistoryMetaItem[] {
    const rows = this.db
      .prepare(
        'SELECT label, timestamp FROM workspace_revisions WHERE stack = ? ORDER BY position ASC'
      )
      .all(stack) as unknown as HistoryMetaItem[];
    return rows.map((r) => ({ label: r.label, timestamp: r.timestamp }));
  }

  private replaceStack(
    stack: 'past' | 'future',
    items: Array<{
      label: string;
      timestamp: string;
      data: string;
      coalesceKey?: string | null;
      coalesceAt?: number | null;
    }>
  ): void {
    this.db.prepare('DELETE FROM workspace_revisions WHERE stack = ?').run(stack);
    const insertStmt = this.db.prepare(
      'INSERT INTO workspace_revisions (stack, position, label, timestamp, data, coalesce_key, coalesce_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
    );
    items.forEach((item, idx) => {
      insertStmt.run(
        stack,
        idx,
        item.label,
        item.timestamp,
        item.data,
        item.coalesceKey ?? null,
        item.coalesceAt ?? null
      );
    });
  }

  public hasData(): boolean {
    return this.getStateRow() !== null;
  }

  public getWorkspace() {
    const row = this.getStateRow();
    if (!row) {
      return { initialized: false as const };
    }
    return {
      initialized: true as const,
      present: JSON.parse(row.data) as MinimalWorkspaceDB,
      updatedAt: row.updated_at,
      past: this.getStackMeta('past'),
      future: this.getStackMeta('future'),
    };
  }

  public bootstrap(initialDb: MinimalWorkspaceDB) {
    return this.runInTransaction(() => {
      const existing = this.getStateRow();
      if (!existing) {
        const nowIso = new Date().toISOString();
        const payload: MinimalWorkspaceDB = {
          ...initialDb,
          lastSavedAt: initialDb.lastSavedAt || nowIso,
        };
        this.db
          .prepare(
            'INSERT INTO workspace_state (id, data, updated_at) VALUES (1, ?, ?)'
          )
          .run(JSON.stringify(payload), nowIso);
      }
      const row = this.getStateRow()!;
      return {
        initialized: true as const,
        present: JSON.parse(row.data) as MinimalWorkspaceDB,
        updatedAt: row.updated_at,
        past: this.getStackMeta('past'),
        future: this.getStackMeta('future'),
      };
    });
  }

  public commit(input: {
    db: MinimalWorkspaceDB;
    recordHistory: boolean;
    label: string;
    coalesceKey: string | null;
    coalesceWindowMs: number;
  }) {
    return this.runInTransaction(() => {
      const nowIso = new Date().toISOString();
      const nowMs = Date.now();
      const existing = this.getStateRow();
      const nextPayload: MinimalWorkspaceDB = {
        ...input.db,
        lastSavedAt: input.db.lastSavedAt || nowIso,
      };
      const nextJson = JSON.stringify(nextPayload);

      if (input.recordHistory && existing) {
        const pastRows = this.getStackRows('past');
        const futureCountRow = this.db
          .prepare('SELECT COUNT(*) as cnt FROM workspace_revisions WHERE stack = ?')
          .get('future') as { cnt: number };
        const lastPast = pastRows[pastRows.length - 1];
        const canCoalesce =
          Boolean(input.coalesceKey) &&
          futureCountRow.cnt === 0 &&
          Boolean(lastPast) &&
          lastPast.coalesce_key === input.coalesceKey &&
          lastPast.coalesce_at !== null &&
          nowMs - lastPast.coalesce_at <= input.coalesceWindowMs;

        if (canCoalesce && lastPast) {
          this.db
            .prepare(
              'UPDATE workspace_revisions SET label = ?, timestamp = ?, coalesce_at = ? WHERE id = ?'
            )
            .run(input.label, nowIso, nowMs, lastPast.id);
        } else {
          this.db.prepare('DELETE FROM workspace_revisions WHERE stack = ?').run('future');
          const nextPast = [
            ...pastRows.map((r) => ({
              label: r.label,
              timestamp: r.timestamp,
              data: r.data,
              coalesceKey: r.coalesce_key,
              coalesceAt: r.coalesce_at,
            })),
            {
              label: input.label,
              timestamp: nowIso,
              data: existing.data,
              coalesceKey: input.coalesceKey,
              coalesceAt: input.coalesceKey ? nowMs : null,
            },
          ].slice(-MAX_UNDO_HISTORY);
          this.replaceStack('past', nextPast);
        }
      }

      this.db
        .prepare(
          'INSERT INTO workspace_state (id, data, updated_at) VALUES (1, ?, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at'
        )
        .run(nextJson, nowIso);

      return {
        ok: true as const,
        updatedAt: nowIso,
        past: this.getStackMeta('past'),
        future: this.getStackMeta('future'),
      };
    });
  }

  public undo(steps: number) {
    return this.runInTransaction(() => {
      const existing = this.getStateRow();
      if (!existing) return null;

      const pastRows = this.getStackRows('past');
      if (pastRows.length === 0) return null;

      const actualCount = Math.min(steps, pastRows.length);
      const removed = pastRows.slice(pastRows.length - actualCount);
      const remainingPast = pastRows.slice(0, pastRows.length - actualCount);
      const target = removed[0];
      const nowIso = new Date().toISOString();

      const currentDb = JSON.parse(existing.data) as MinimalWorkspaceDB;
      const targetDb = JSON.parse(target.data) as MinimalWorkspaceDB;
      const liveAudit = Array.isArray(currentDb.auditLog) ? currentDb.auditLog : [];

      const summary =
        actualCount === 1
          ? `Undid: ${target.label}`
          : `Undid ${actualCount} changes (back to before "${target.label}")`;

      const restoredDb: MinimalWorkspaceDB = {
        ...targetDb,
        lastSavedAt: nowIso,
        auditLog: appendHistoryAudit(targetDb, liveAudit, 'undo', summary),
      };

      const addedFuture = removed.map((row, idx) => ({
        label: row.label,
        timestamp: row.timestamp,
        data: idx === removed.length - 1 ? existing.data : removed[idx + 1].data,
        coalesceKey: null,
        coalesceAt: null,
      }));

      const existingFuture = this.getStackRows('future').map((r) => ({
        label: r.label,
        timestamp: r.timestamp,
        data: r.data,
        coalesceKey: null,
        coalesceAt: null,
      }));

      this.replaceStack(
        'past',
        remainingPast.map((r) => ({
          label: r.label,
          timestamp: r.timestamp,
          data: r.data,
          coalesceKey: null,
          coalesceAt: null,
        }))
      );
      this.replaceStack(
        'future',
        [...addedFuture, ...existingFuture].slice(0, MAX_UNDO_HISTORY)
      );

      this.db
        .prepare('UPDATE workspace_state SET data = ?, updated_at = ? WHERE id = 1')
        .run(JSON.stringify(restoredDb), nowIso);

      return {
        ok: true as const,
        count: actualCount,
        label: target.label,
        present: restoredDb,
        updatedAt: nowIso,
        past: this.getStackMeta('past'),
        future: this.getStackMeta('future'),
      };
    });
  }

  public redo(steps: number) {
    return this.runInTransaction(() => {
      const existing = this.getStateRow();
      if (!existing) return null;

      const futureRows = this.getStackRows('future');
      if (futureRows.length === 0) return null;

      const actualCount = Math.min(steps, futureRows.length);
      const applied = futureRows.slice(0, actualCount);
      const remainingFuture = futureRows.slice(actualCount);
      const target = applied[applied.length - 1];
      const nowIso = new Date().toISOString();

      const currentDb = JSON.parse(existing.data) as MinimalWorkspaceDB;
      const targetDb = JSON.parse(target.data) as MinimalWorkspaceDB;
      const liveAudit = Array.isArray(currentDb.auditLog) ? currentDb.auditLog : [];

      const summary =
        actualCount === 1
          ? `Redid: ${target.label}`
          : `Redid ${actualCount} changes (through "${target.label}")`;

      const restoredDb: MinimalWorkspaceDB = {
        ...targetDb,
        lastSavedAt: nowIso,
        auditLog: appendHistoryAudit(targetDb, liveAudit, 'redo', summary),
      };

      const addedPast = applied.map((row, idx) => ({
        label: row.label,
        timestamp: row.timestamp,
        data: idx === 0 ? existing.data : applied[idx - 1].data,
        coalesceKey: null,
        coalesceAt: null,
      }));

      const existingPast = this.getStackRows('past').map((r) => ({
        label: r.label,
        timestamp: r.timestamp,
        data: r.data,
        coalesceKey: null,
        coalesceAt: null,
      }));

      this.replaceStack(
        'past',
        [...existingPast, ...addedPast].slice(-MAX_UNDO_HISTORY)
      );
      this.replaceStack(
        'future',
        remainingFuture.map((r) => ({
          label: r.label,
          timestamp: r.timestamp,
          data: r.data,
          coalesceKey: null,
          coalesceAt: null,
        }))
      );

      this.db
        .prepare('UPDATE workspace_state SET data = ?, updated_at = ? WHERE id = 1')
        .run(JSON.stringify(restoredDb), nowIso);

      return {
        ok: true as const,
        count: actualCount,
        label: target.label,
        present: restoredDb,
        updatedAt: nowIso,
        past: this.getStackMeta('past'),
        future: this.getStackMeta('future'),
      };
    });
  }

  public clearHistory() {
    return this.runInTransaction(() => {
      this.db.exec('DELETE FROM workspace_revisions');
      return { ok: true as const, past: [] as HistoryMetaItem[], future: [] as HistoryMetaItem[] };
    });
  }
}

async function startServer() {
  const app = express();
  const port = Number(process.env.PORT) || 3000;
  const isProd = process.env.NODE_ENV === 'production';
  const store = new WorkspaceSqliteStore(process.env.DATABASE_PATH);

  app.disable('x-powered-by');
  app.use(express.json({ limit: '10mb' }));

  // --- SQLite-backed Workspace API ---
  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      engine: 'sqlite',
      hasData: store.hasData(),
    });
  });

  app.get('/api/workspace', (_req, res) => {
    try {
      res.json(store.getWorkspace());
    } catch (err) {
      console.error('Failed to read workspace from SQLite:', err);
      res.status(500).json({ error: 'Failed to read workspace database' });
    }
  });

  app.post('/api/workspace/bootstrap', (req, res) => {
    try {
      const body = req.body as { db?: unknown } | null;
      if (!body || !isValidWorkspaceDb(body.db)) {
        res.status(400).json({ error: 'Invalid workspace payload' });
        return;
      }
      res.json(store.bootstrap(body.db));
    } catch (err) {
      console.error('Failed to bootstrap SQLite workspace:', err);
      res.status(500).json({ error: 'Failed to initialize workspace database' });
    }
  });

  app.post('/api/workspace/commit', (req, res) => {
    try {
      const body = req.body as {
        db?: unknown;
        recordHistory?: unknown;
        label?: unknown;
        coalesceKey?: unknown;
        coalesceWindowMs?: unknown;
      } | null;
      if (!body || !isValidWorkspaceDb(body.db)) {
        res.status(400).json({ error: 'Invalid workspace payload' });
        return;
      }
      const recordHistory = body.recordHistory !== false;
      const label = sanitizeLabel(body.label);
      const coalesceKey = sanitizeCoalesceKey(body.coalesceKey);
      const coalesceWindowMs =
        typeof body.coalesceWindowMs === 'number' &&
        Number.isFinite(body.coalesceWindowMs) &&
        body.coalesceWindowMs >= 0 &&
        body.coalesceWindowMs <= 10000
          ? body.coalesceWindowMs
          : DEFAULT_COALESCE_MS;

      res.json(
        store.commit({
          db: body.db,
          recordHistory,
          label,
          coalesceKey,
          coalesceWindowMs,
        })
      );
    } catch (err) {
      console.error('Failed to commit workspace change to SQLite:', err);
      res.status(500).json({ error: 'Failed to save workspace change' });
    }
  });

  app.post('/api/workspace/undo', (req, res) => {
    try {
      const body = req.body as { steps?: unknown } | null;
      const steps = sanitizeSteps(body?.steps);
      const result = store.undo(steps);
      if (!result) {
        res.status(409).json({ error: 'Nothing to undo' });
        return;
      }
      res.json(result);
    } catch (err) {
      console.error('Failed to undo workspace change in SQLite:', err);
      res.status(500).json({ error: 'Failed to undo workspace change' });
    }
  });

  app.post('/api/workspace/redo', (req, res) => {
    try {
      const body = req.body as { steps?: unknown } | null;
      const steps = sanitizeSteps(body?.steps);
      const result = store.redo(steps);
      if (!result) {
        res.status(409).json({ error: 'Nothing to redo' });
        return;
      }
      res.json(result);
    } catch (err) {
      console.error('Failed to redo workspace change in SQLite:', err);
      res.status(500).json({ error: 'Failed to redo workspace change' });
    }
  });

  app.post('/api/workspace/history/clear', (_req, res) => {
    try {
      res.json(store.clearHistory());
    } catch (err) {
      console.error('Failed to clear SQLite history:', err);
      res.status(500).json({ error: 'Failed to clear history' });
    }
  });

  // Return JSON 404 for unknown API routes
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API route not found' });
  });

  if (isProd) {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir, { index: false }));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(
      `ProjForge server listening on http://0.0.0.0:${port} (SQLite: ${store.dbPath})`
    );
  });
}

startServer().catch((err) => {
  console.error('Fatal error starting ProjForge server:', err);
  process.exit(1);
});
