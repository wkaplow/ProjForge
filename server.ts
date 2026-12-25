import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const MAX_UNDO_HISTORY = 40;
const MAX_AUDIT_ENTRIES = 300;
const DEFAULT_COALESCE_MS = 1200;
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const MIN_PASSWORD_LENGTH = 8;

type UserAccessRole = 'administrator' | 'project_owner' | 'developer' | 'read_only';
const VALID_ROLES = new Set<UserAccessRole>([
  'administrator',
  'project_owner',
  'developer',
  'read_only',
]);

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

interface UserRow {
  id: string;
  member_id: string;
  email: string;
  name: string;
  job_title: string;
  access_role: UserAccessRole;
  assigned_project_ids: string;
  password_hash: string;
  created_at: string;
  updated_at: string;
}

interface PublicAuthUser {
  id: string;
  memberId: string;
  email: string;
  name: string;
  jobTitle: string;
  accessRole: UserAccessRole;
  assignedProjectIds: string[];
  createdAt: string;
  updatedAt: string;
}

interface MinimalProject {
  id: string;
  key?: string;
  name?: string;
  ownerId?: string | null;
  alternateOwnerId?: string | null;
  [key: string]: unknown;
}

interface MinimalProjectScopedItem {
  id?: string;
  projectId: string;
  [key: string]: unknown;
}

interface MinimalTeamMember {
  id: string;
  name: string;
  role: string;
  email: string;
  avatarUrl: string;
  initials: string;
  accessRole?: UserAccessRole;
  [key: string]: unknown;
}

interface MinimalWorkspaceDB {
  projects: MinimalProject[];
  releases: MinimalProjectScopedItem[];
  stories: MinimalProjectScopedItem[];
  dependencies?: MinimalProjectScopedItem[];
  teamMembers: MinimalTeamMember[];
  nextSequenceByProject?: Record<string, number>;
  nextDependencySeqByProject?: Record<string, number>;
  activeProjectId?: string | null;
  activeMemberId?: string;
  lastSavedAt?: string;
  auditLog?: Array<{ projectId?: string | null; [key: string]: unknown }>;
  [key: string]: unknown;
}

interface AuthenticatedRequest extends Request {
  authUser?: PublicAuthUser;
  authTokenHash?: string;
}

class HttpError extends Error {
  public readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function normalizeEmail(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value.trim().toLowerCase();
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 200;
}

function computeInitials(name: string): string {
  const trimmed = name.trim();
  const parts = trimmed.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
  }
  return trimmed.slice(0, 2).toUpperCase() || 'US';
}

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function hashSessionToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function parseProjectIds(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return Array.from(
      new Set(parsed.filter((item): item is string => typeof item === 'string' && item.trim().length > 0))
    );
  } catch {
    return [];
  }
}

function sanitizeProjectIds(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return Array.from(
    new Set(
      value
        .filter((item): item is string => typeof item === 'string')
        .map((s) => s.trim())
        .filter(Boolean)
    )
  );
}

function toPublicUser(row: UserRow): PublicAuthUser {
  return {
    id: row.id,
    memberId: row.member_id,
    email: row.email,
    name: row.name,
    jobTitle: row.job_title,
    accessRole: row.access_role,
    assignedProjectIds: parseProjectIds(row.assigned_project_ids),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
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

function getAllowedProjectIdSet(user: PublicAuthUser, projects: MinimalProject[]): Set<string> {
  if (user.accessRole === 'administrator') {
    return new Set(projects.map((p) => p.id));
  }
  const explicit = new Set(user.assignedProjectIds);
  const allowed = new Set<string>();
  for (const project of projects) {
    if (
      explicit.has(project.id) ||
      (project.ownerId && project.ownerId === user.memberId) ||
      (project.alternateOwnerId && project.alternateOwnerId === user.memberId)
    ) {
      allowed.add(project.id);
    }
  }
  return allowed;
}

function filterWorkspaceForUser(
  fullDb: MinimalWorkspaceDB,
  user: PublicAuthUser,
  allUsers: PublicAuthUser[]
): MinimalWorkspaceDB {
  const allowedIds = getAllowedProjectIdSet(user, fullDb.projects);
  const roleByMemberId = new Map<string, UserAccessRole>();
  for (const u of allUsers) {
    roleByMemberId.set(u.memberId, u.accessRole);
  }

  const enrichedMembers = fullDb.teamMembers.map((m) => {
    const mappedRole = roleByMemberId.get(m.id);
    return mappedRole ? { ...m, accessRole: mappedRole } : m;
  });

  if (user.accessRole === 'administrator') {
    return {
      ...fullDb,
      teamMembers: enrichedMembers,
      activeMemberId: user.memberId,
    };
  }

  const visibleProjects = fullDb.projects.filter((p) => allowedIds.has(p.id));
  const visibleReleases = fullDb.releases.filter((r) => allowedIds.has(r.projectId));
  const visibleStories = fullDb.stories.filter((s) => allowedIds.has(s.projectId));
  const visibleDependencies = Array.isArray(fullDb.dependencies)
    ? fullDb.dependencies.filter((d) => allowedIds.has(d.projectId))
    : [];

  const nextSeq: Record<string, number> = {};
  if (fullDb.nextSequenceByProject && typeof fullDb.nextSequenceByProject === 'object') {
    for (const [pid, seq] of Object.entries(fullDb.nextSequenceByProject)) {
      if (allowedIds.has(pid)) nextSeq[pid] = seq;
    }
  }

  const nextDepSeq: Record<string, number> = {};
  if (fullDb.nextDependencySeqByProject && typeof fullDb.nextDependencySeqByProject === 'object') {
    for (const [pid, seq] of Object.entries(fullDb.nextDependencySeqByProject)) {
      if (allowedIds.has(pid)) nextDepSeq[pid] = seq;
    }
  }

  const visibleAudit = Array.isArray(fullDb.auditLog)
    ? fullDb.auditLog.filter((entry) => {
        if (!entry || typeof entry !== 'object') return false;
        if (!entry.projectId) return false;
        return allowedIds.has(entry.projectId);
      })
    : [];

  const activeProjectId =
    fullDb.activeProjectId && allowedIds.has(fullDb.activeProjectId)
      ? fullDb.activeProjectId
      : visibleProjects[0]?.id ?? null;

  return {
    ...fullDb,
    activeProjectId,
    activeMemberId: user.memberId,
    projects: visibleProjects,
    teamMembers: enrichedMembers,
    releases: visibleReleases,
    stories: visibleStories,
    dependencies: visibleDependencies,
    nextSequenceByProject: nextSeq,
    nextDependencySeqByProject: nextDepSeq,
    auditLog: visibleAudit,
  };
}

function appendHistoryAudit(
  targetDb: MinimalWorkspaceDB,
  liveAuditLog: Array<{ projectId?: string | null; [key: string]: unknown }>,
  actor: PublicAuthUser,
  action: 'undo' | 'redo',
  summary: string
): Array<{ projectId?: string | null; [key: string]: unknown }> {
  const projects = Array.isArray(targetDb.projects) ? targetDb.projects : [];
  const project =
    projects.find((p) => p && p.id === targetDb.activeProjectId) ?? projects[0] ?? null;

  const entry = {
    id: `aud-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    timestamp: new Date().toISOString(),
    actorId: actor.memberId,
    actorName: actor.name,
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
    this.bootstrapEnvAdminIfConfigured();
  }

  private init(): void {
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = NORMAL;
      PRAGMA busy_timeout = 5000;
      PRAGMA foreign_keys = ON;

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

      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        member_id TEXT NOT NULL UNIQUE,
        email TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        job_title TEXT NOT NULL DEFAULT '',
        access_role TEXT NOT NULL CHECK (access_role IN ('administrator', 'project_owner', 'developer', 'read_only')),
        assigned_project_ids TEXT NOT NULL DEFAULT '[]',
        password_hash TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS user_sessions (
        token_hash TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        expires_at TEXT NOT NULL,
        created_at TEXT NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_user_sessions_user_id
        ON user_sessions (user_id);
    `);
  }

  private bootstrapEnvAdminIfConfigured(): void {
    const envPass = process.env.ADMIN_INITIAL_PASSWORD?.trim();
    if (!envPass || envPass.length < MIN_PASSWORD_LENGTH) return;

    const countRow = this.db.prepare('SELECT COUNT(*) as cnt FROM users').get() as { cnt: number };
    if (countRow.cnt > 0) return;

    const rawEmail = process.env.ADMIN_INITIAL_EMAIL?.trim() || 'admin@tenica.local';
    const email = isValidEmail(normalizeEmail(rawEmail))
      ? normalizeEmail(rawEmail)
      : 'admin@tenica.local';
    const nowIso = new Date().toISOString();
    const userId = `usr-${crypto.randomBytes(8).toString('hex')}`;
    const memberId = `mem-admin-${crypto.randomBytes(4).toString('hex')}`;

    this.db
      .prepare(
        `INSERT INTO users (id, member_id, email, name, job_title, access_role, assigned_project_ids, password_hash, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        userId,
        memberId,
        email,
        'Workspace Administrator',
        'System Administrator',
        'administrator',
        '[]',
        hashPassword(envPass),
        nowIso,
        nowIso
      );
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

  private purgeExpiredSessions(): void {
    this.db
      .prepare('DELETE FROM user_sessions WHERE expires_at <= ?')
      .run(new Date().toISOString());
  }

  private createSessionForUser(userId: string): string {
    this.purgeExpiredSessions();
    const token = crypto.randomBytes(32).toString('hex');
    const tokenHash = hashSessionToken(token);
    const nowIso = new Date().toISOString();
    const expiresIso = new Date(Date.now() + SESSION_TTL_MS).toISOString();
    this.db
      .prepare(
        'INSERT INTO user_sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)'
      )
      .run(tokenHash, userId, expiresIso, nowIso);
    return token;
  }

  private syncUserIntoWorkspaceMembers(user: PublicAuthUser): void {
    const row = this.getStateRow();
    if (!row) return;
    const dbObj = JSON.parse(row.data) as MinimalWorkspaceDB;
    const members = Array.isArray(dbObj.teamMembers) ? [...dbObj.teamMembers] : [];
    const existingIdx = members.findIndex(
      (m) => m.id === user.memberId || m.email.toLowerCase() === user.email.toLowerCase()
    );
    const memberRecord: MinimalTeamMember = {
      id: user.memberId,
      name: user.name,
      role: user.jobTitle || (user.accessRole === 'administrator' ? 'Administrator' : 'Team Member'),
      email: user.email,
      avatarUrl: existingIdx >= 0 ? members[existingIdx].avatarUrl || '' : '',
      initials: computeInitials(user.name),
      accessRole: user.accessRole,
    };
    if (existingIdx >= 0) {
      members[existingIdx] = { ...members[existingIdx], ...memberRecord };
    } else {
      members.push(memberRecord);
    }
    const nowIso = new Date().toISOString();
    dbObj.teamMembers = members;
    dbObj.lastSavedAt = nowIso;
    this.db
      .prepare('UPDATE workspace_state SET data = ?, updated_at = ? WHERE id = 1')
      .run(JSON.stringify(dbObj), nowIso);
  }

  private removeMemberFromWorkspaceState(memberId: string): void {
    const row = this.getStateRow();
    if (!row) return;
    const dbObj = JSON.parse(row.data) as MinimalWorkspaceDB;
    if (!Array.isArray(dbObj.teamMembers) || dbObj.teamMembers.length <= 1) return;
    const remaining = dbObj.teamMembers.filter((m) => m.id !== memberId);
    if (remaining.length === dbObj.teamMembers.length || remaining.length === 0) return;

    dbObj.teamMembers = remaining;
    if (dbObj.activeMemberId === memberId) {
      dbObj.activeMemberId = remaining[0].id;
    }
    dbObj.projects = dbObj.projects.map((p) => {
      if (p.ownerId === memberId) {
        return {
          ...p,
          ownerId: p.alternateOwnerId && p.alternateOwnerId !== memberId ? p.alternateOwnerId : remaining[0].id,
          alternateOwnerId: null,
        };
      }
      if (p.alternateOwnerId === memberId) {
        return { ...p, alternateOwnerId: null };
      }
      return p;
    });
    const nowIso = new Date().toISOString();
    dbObj.lastSavedAt = nowIso;
    this.db
      .prepare('UPDATE workspace_state SET data = ?, updated_at = ? WHERE id = 1')
      .run(JSON.stringify(dbObj), nowIso);
  }

  private pruneDeletedProjectsFromUsers(existingProjectIds: Set<string>): void {
    const rows = this.db.prepare('SELECT id, assigned_project_ids FROM users').all() as Array<{
      id: string;
      assigned_project_ids: string;
    }>;
    const updateStmt = this.db.prepare('UPDATE users SET assigned_project_ids = ? WHERE id = ?');
    for (const row of rows) {
      const current = parseProjectIds(row.assigned_project_ids);
      const filtered = current.filter((pid) => existingProjectIds.has(pid));
      if (filtered.length !== current.length) {
        updateStmt.run(JSON.stringify(filtered), row.id);
      }
    }
  }

  // --- Auth & User Account Methods ---

  public getAuthStatus(): { setupRequired: boolean; userCount: number } {
    const row = this.db.prepare('SELECT COUNT(*) as cnt FROM users').get() as { cnt: number };
    return {
      setupRequired: row.cnt === 0,
      userCount: row.cnt,
    };
  }

  public listUsers(): PublicAuthUser[] {
    const rows = this.db
      .prepare('SELECT * FROM users ORDER BY created_at ASC')
      .all() as unknown as UserRow[];
    return rows.map(toPublicUser);
  }

  public getUserById(userId: string): PublicAuthUser | null {
    const row = this.db
      .prepare('SELECT * FROM users WHERE id = ?')
      .get(userId) as UserRow | undefined;
    return row ? toPublicUser(row) : null;
  }

  public setupFirstAdmin(input: {
    name: string;
    email: string;
    password: string;
    jobTitle?: string;
  }): { token: string; user: PublicAuthUser } {
    return this.runInTransaction(() => {
      const countRow = this.db.prepare('SELECT COUNT(*) as cnt FROM users').get() as { cnt: number };
      if (countRow.cnt > 0) {
        throw new HttpError(409, 'Administrator setup has already been completed.');
      }

      const name = input.name.trim();
      const email = normalizeEmail(input.email);
      const jobTitle = (input.jobTitle ?? '').trim() || 'System Administrator';
      if (name.length < 2) {
        throw new HttpError(400, 'Please enter your full name.');
      }
      if (!isValidEmail(email)) {
        throw new HttpError(400, 'Please enter a valid email address.');
      }
      if (input.password.length < MIN_PASSWORD_LENGTH) {
        throw new HttpError(
          400,
          `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`
        );
      }

      // Link to an existing team member with matching email if workspace is already initialized
      let memberId = `mem-${crypto.randomBytes(5).toString('hex')}`;
      const stateRow = this.getStateRow();
      if (stateRow) {
        const dbObj = JSON.parse(stateRow.data) as MinimalWorkspaceDB;
        const matched = dbObj.teamMembers.find((m) => m.email.toLowerCase() === email);
        if (matched) memberId = matched.id;
      }

      const nowIso = new Date().toISOString();
      const userId = `usr-${crypto.randomBytes(8).toString('hex')}`;
      const passwordHash = hashPassword(input.password);

      this.db
        .prepare(
          `INSERT INTO users (id, member_id, email, name, job_title, access_role, assigned_project_ids, password_hash, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          userId,
          memberId,
          email,
          name,
          jobTitle,
          'administrator',
          '[]',
          passwordHash,
          nowIso,
          nowIso
        );

      const userRow = this.db
        .prepare('SELECT * FROM users WHERE id = ?')
        .get(userId) as unknown as UserRow;
      const publicUser = toPublicUser(userRow);
      this.syncUserIntoWorkspaceMembers(publicUser);
      const token = this.createSessionForUser(userId);
      return { token, user: publicUser };
    });
  }

  public login(emailRaw: string, password: string): { token: string; user: PublicAuthUser } {
    return this.runInTransaction(() => {
      const email = normalizeEmail(emailRaw);
      const row = this.db
        .prepare('SELECT * FROM users WHERE email = ?')
        .get(email) as UserRow | undefined;
      if (!row || !verifyPassword(password, row.password_hash)) {
        throw new HttpError(401, 'Invalid email or password.');
      }
      const token = this.createSessionForUser(row.id);
      return { token, user: toPublicUser(row) };
    });
  }

  public authenticateToken(token: string): { user: PublicAuthUser; tokenHash: string } | null {
    if (!token || token.length < 32) return null;
    const tokenHash = hashSessionToken(token);
    const nowIso = new Date().toISOString();
    const row = this.db
      .prepare(
        `SELECT u.* FROM user_sessions s
         INNER JOIN users u ON u.id = s.user_id
         WHERE s.token_hash = ? AND s.expires_at > ?`
      )
      .get(tokenHash, nowIso) as UserRow | undefined;
    if (!row) return null;
    return { user: toPublicUser(row), tokenHash };
  }

  public revokeSession(tokenHash: string): void {
    this.db.prepare('DELETE FROM user_sessions WHERE token_hash = ?').run(tokenHash);
  }

  public changeOwnPassword(userId: string, currentPassword: string, newPassword: string): void {
    this.runInTransaction(() => {
      const row = this.db
        .prepare('SELECT * FROM users WHERE id = ?')
        .get(userId) as UserRow | undefined;
      if (!row) {
        throw new HttpError(404, 'User account not found.');
      }
      if (!verifyPassword(currentPassword, row.password_hash)) {
        throw new HttpError(401, 'Current password is incorrect.');
      }
      if (newPassword.length < MIN_PASSWORD_LENGTH) {
        throw new HttpError(
          400,
          `New password must be at least ${MIN_PASSWORD_LENGTH} characters.`
        );
      }
      this.db
        .prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?')
        .run(hashPassword(newPassword), new Date().toISOString(), userId);
    });
  }

  public createUserAccount(input: {
    name: string;
    email: string;
    password: string;
    jobTitle?: string;
    accessRole: UserAccessRole;
    assignedProjectIds: string[];
  }): PublicAuthUser {
    return this.runInTransaction(() => {
      const name = input.name.trim();
      const email = normalizeEmail(input.email);
      const jobTitle = (input.jobTitle ?? '').trim() || 'Contributor';
      if (name.length < 2) {
        throw new HttpError(400, 'User name must be at least 2 characters.');
      }
      if (!isValidEmail(email)) {
        throw new HttpError(400, 'Please enter a valid email address.');
      }
      if (!VALID_ROLES.has(input.accessRole)) {
        throw new HttpError(400, 'Invalid user role.');
      }
      if (input.password.length < MIN_PASSWORD_LENGTH) {
        throw new HttpError(
          400,
          `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`
        );
      }

      const dup = this.db.prepare('SELECT id FROM users WHERE email = ?').get(email);
      if (dup) {
        throw new HttpError(409, 'A user with this email already exists.');
      }

      // Reuse matching seed TeamMember ID if one exists with the same email and isn't already bound
      let memberId = `mem-${crypto.randomBytes(5).toString('hex')}`;
      const stateRow = this.getStateRow();
      if (stateRow) {
        const dbObj = JSON.parse(stateRow.data) as MinimalWorkspaceDB;
        const matched = dbObj.teamMembers.find((m) => m.email.toLowerCase() === email);
        if (matched) {
          const bound = this.db
            .prepare('SELECT id FROM users WHERE member_id = ?')
            .get(matched.id);
          if (!bound) {
            memberId = matched.id;
          }
        }
      }

      const nowIso = new Date().toISOString();
      const userId = `usr-${crypto.randomBytes(8).toString('hex')}`;
      const assignedIds =
        input.accessRole === 'administrator' ? [] : sanitizeProjectIds(input.assignedProjectIds);

      this.db
        .prepare(
          `INSERT INTO users (id, member_id, email, name, job_title, access_role, assigned_project_ids, password_hash, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          userId,
          memberId,
          email,
          name,
          jobTitle,
          input.accessRole,
          JSON.stringify(assignedIds),
          hashPassword(input.password),
          nowIso,
          nowIso
        );

      const created = toPublicUser(
        this.db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as unknown as UserRow
      );
      this.syncUserIntoWorkspaceMembers(created);
      return created;
    });
  }

  public updateUserAccount(
    targetUserId: string,
    patch: {
      name?: string;
      email?: string;
      jobTitle?: string;
      accessRole?: UserAccessRole;
      assignedProjectIds?: string[];
      password?: string;
    }
  ): PublicAuthUser {
    return this.runInTransaction(() => {
      const existing = this.db
        .prepare('SELECT * FROM users WHERE id = ?')
        .get(targetUserId) as UserRow | undefined;
      if (!existing) {
        throw new HttpError(404, 'User account not found.');
      }

      const nextName =
        typeof patch.name === 'string' && patch.name.trim().length >= 2
          ? patch.name.trim()
          : existing.name;
      const nextEmail =
        typeof patch.email === 'string' && patch.email.trim()
          ? normalizeEmail(patch.email)
          : existing.email;
      if (!isValidEmail(nextEmail)) {
        throw new HttpError(400, 'Please enter a valid email address.');
      }
      if (nextEmail !== existing.email) {
        const dup = this.db
          .prepare('SELECT id FROM users WHERE email = ? AND id != ?')
          .get(nextEmail, targetUserId);
        if (dup) {
          throw new HttpError(409, 'Another user already uses this email.');
        }
      }

      const nextRole = patch.accessRole ?? existing.access_role;
      if (!VALID_ROLES.has(nextRole)) {
        throw new HttpError(400, 'Invalid user role.');
      }

      if (existing.access_role === 'administrator' && nextRole !== 'administrator') {
        const adminCount = this.db
          .prepare("SELECT COUNT(*) as cnt FROM users WHERE access_role = 'administrator'")
          .get() as { cnt: number };
        if (adminCount.cnt <= 1) {
          throw new HttpError(400, 'At least one Administrator account must remain active.');
        }
      }

      const nextJobTitle =
        typeof patch.jobTitle === 'string' ? patch.jobTitle.trim() : existing.job_title;
      const nextAssignedIds =
        nextRole === 'administrator'
          ? []
          : patch.assignedProjectIds !== undefined
          ? sanitizeProjectIds(patch.assignedProjectIds)
          : parseProjectIds(existing.assigned_project_ids);

      let nextPasswordHash = existing.password_hash;
      if (typeof patch.password === 'string' && patch.password.length > 0) {
        if (patch.password.length < MIN_PASSWORD_LENGTH) {
          throw new HttpError(
            400,
            `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`
          );
        }
        nextPasswordHash = hashPassword(patch.password);
      }

      const nowIso = new Date().toISOString();
      this.db
        .prepare(
          `UPDATE users
           SET name = ?, email = ?, job_title = ?, access_role = ?, assigned_project_ids = ?, password_hash = ?, updated_at = ?
           WHERE id = ?`
        )
        .run(
          nextName,
          nextEmail,
          nextJobTitle,
          nextRole,
          JSON.stringify(nextAssignedIds),
          nextPasswordHash,
          nowIso,
          targetUserId
        );

      const updated = toPublicUser(
        this.db
          .prepare('SELECT * FROM users WHERE id = ?')
          .get(targetUserId) as unknown as UserRow
      );
      this.syncUserIntoWorkspaceMembers(updated);
      return updated;
    });
  }

  public deleteUserAccount(targetUserId: string, actingUserId: string): void {
    this.runInTransaction(() => {
      if (targetUserId === actingUserId) {
        throw new HttpError(400, 'You cannot delete your own signed-in account.');
      }
      const existing = this.db
        .prepare('SELECT * FROM users WHERE id = ?')
        .get(targetUserId) as UserRow | undefined;
      if (!existing) {
        throw new HttpError(404, 'User account not found.');
      }
      if (existing.access_role === 'administrator') {
        const adminCount = this.db
          .prepare("SELECT COUNT(*) as cnt FROM users WHERE access_role = 'administrator'")
          .get() as { cnt: number };
        if (adminCount.cnt <= 1) {
          throw new HttpError(400, 'Cannot delete the last Administrator account.');
        }
      }
      this.db.prepare('DELETE FROM user_sessions WHERE user_id = ?').run(targetUserId);
      this.db.prepare('DELETE FROM users WHERE id = ?').run(targetUserId);
      this.removeMemberFromWorkspaceState(existing.member_id);
    });
  }

  // --- Workspace Methods (Role-Enforced) ---

  public hasData(): boolean {
    return this.getStateRow() !== null;
  }

  public getWorkspaceForUser(user: PublicAuthUser) {
    const row = this.getStateRow();
    if (!row) {
      return { initialized: false as const };
    }
    const fullDb = JSON.parse(row.data) as MinimalWorkspaceDB;
    const allUsers = this.listUsers();
    const scoped = filterWorkspaceForUser(fullDb, user, allUsers);
    return {
      initialized: true as const,
      present: scoped,
      updatedAt: row.updated_at,
      past: user.accessRole === 'read_only' ? [] : this.getStackMeta('past'),
      future: user.accessRole === 'read_only' ? [] : this.getStackMeta('future'),
    };
  }

  public bootstrap(initialDb: MinimalWorkspaceDB, user: PublicAuthUser) {
    if (user.accessRole === 'read_only') {
      throw new HttpError(403, 'Read-only users cannot initialize the workspace.');
    }
    return this.runInTransaction(() => {
      const existing = this.getStateRow();
      if (!existing) {
        const nowIso = new Date().toISOString();
        const allUsers = this.listUsers();
        const members = [...initialDb.teamMembers];
        for (const u of allUsers) {
          const idx = members.findIndex(
            (m) => m.id === u.memberId || m.email.toLowerCase() === u.email.toLowerCase()
          );
          const rec: MinimalTeamMember = {
            id: u.memberId,
            name: u.name,
            role: u.jobTitle || 'Team Member',
            email: u.email,
            avatarUrl: idx >= 0 ? members[idx].avatarUrl || '' : '',
            initials: computeInitials(u.name),
            accessRole: u.accessRole,
          };
          if (idx >= 0) {
            members[idx] = { ...members[idx], ...rec };
          } else {
            members.push(rec);
          }
        }
        const payload: MinimalWorkspaceDB = {
          ...initialDb,
          teamMembers: members,
          activeMemberId: user.memberId,
          lastSavedAt: initialDb.lastSavedAt || nowIso,
        };
        this.db
          .prepare('INSERT INTO workspace_state (id, data, updated_at) VALUES (1, ?, ?)')
          .run(JSON.stringify(payload), nowIso);
      }
      const row = this.getStateRow()!;
      const fullDb = JSON.parse(row.data) as MinimalWorkspaceDB;
      return {
        initialized: true as const,
        present: filterWorkspaceForUser(fullDb, user, this.listUsers()),
        updatedAt: row.updated_at,
        past: this.getStackMeta('past'),
        future: this.getStackMeta('future'),
      };
    });
  }

  public commitForUser(
    user: PublicAuthUser,
    input: {
      db: MinimalWorkspaceDB;
      recordHistory: boolean;
      label: string;
      coalesceKey: string | null;
      coalesceWindowMs: number;
    }
  ) {
    if (user.accessRole === 'read_only') {
      throw new HttpError(403, 'Read-only users cannot modify workspace data.');
    }

    return this.runInTransaction(() => {
      const nowIso = new Date().toISOString();
      const nowMs = Date.now();
      const existing = this.getStateRow();

      let nextPayload: MinimalWorkspaceDB;
      let newlyCreatedProjectIds: string[] = [];

      if (!existing) {
        if (user.accessRole !== 'administrator') {
          throw new HttpError(403, 'Only an Administrator can initialize an empty workspace.');
        }
        nextPayload = {
          ...input.db,
          lastSavedAt: input.db.lastSavedAt || nowIso,
        };
      } else if (user.accessRole === 'administrator') {
        nextPayload = {
          ...input.db,
          lastSavedAt: input.db.lastSavedAt || nowIso,
        };
      } else {
        // Non-admin (project_owner or developer): strictly merge ONLY allowed projects
        const currentDb = JSON.parse(existing.data) as MinimalWorkspaceDB;
        const allowedIds = getAllowedProjectIdSet(user, currentDb.projects);
        const existingProjectIds = new Set(currentDb.projects.map((p) => p.id));
        const incomingProjectIds = new Set(input.db.projects.map((p) => p.id));

        // Reject if client tries to send an existing project they are NOT assigned to
        for (const proj of input.db.projects) {
          if (existingProjectIds.has(proj.id) && !allowedIds.has(proj.id)) {
            throw new HttpError(403, 'You are not assigned to modify this project.');
          }
        }

        const deletedAllowedIds = Array.from(allowedIds).filter(
          (pid) => !incomingProjectIds.has(pid)
        );
        const addedNewProjects = input.db.projects.filter(
          (p) => !existingProjectIds.has(p.id)
        );

        if (user.accessRole === 'developer') {
          if (deletedAllowedIds.length > 0) {
            throw new HttpError(403, 'Developers cannot delete projects.');
          }
          if (addedNewProjects.length > 0) {
            throw new HttpError(403, 'Developers cannot create new projects.');
          }
        }

        // For project_owner creating a new project, ensure ownership & auto-assignment
        const sanitizedNewProjects = addedNewProjects.map((p) => ({
          ...p,
          ownerId: p.ownerId ?? user.memberId,
        }));
        newlyCreatedProjectIds = sanitizedNewProjects.map((p) => p.id);

        const editableIds = new Set<string>([
          ...Array.from(allowedIds).filter((pid) => !deletedAllowedIds.includes(pid)),
          ...newlyCreatedProjectIds,
        ]);

        const untouchedProjects = currentDb.projects.filter((p) => !allowedIds.has(p.id));
        const updatedAllowedProjects = input.db.projects
          .filter((p) => allowedIds.has(p.id))
          .map((p) => p);
        const mergedProjects = [
          ...untouchedProjects,
          ...updatedAllowedProjects,
          ...sanitizedNewProjects,
        ];

        const untouchedReleases = currentDb.releases.filter((r) => !allowedIds.has(r.projectId));
        const incomingReleases = input.db.releases.filter((r) => editableIds.has(r.projectId));

        const untouchedStories = currentDb.stories.filter((s) => !allowedIds.has(s.projectId));
        const incomingStories = input.db.stories.filter((s) => editableIds.has(s.projectId));

        const existingDeps = Array.isArray(currentDb.dependencies) ? currentDb.dependencies : [];
        const incomingDepsRaw = Array.isArray(input.db.dependencies) ? input.db.dependencies : [];
        const untouchedDeps = existingDeps.filter((d) => !allowedIds.has(d.projectId));
        const incomingDeps = incomingDepsRaw.filter((d) => editableIds.has(d.projectId));

        const mergedNextSeq: Record<string, number> = {
          ...(currentDb.nextSequenceByProject ?? {}),
        };
        for (const delId of deletedAllowedIds) delete mergedNextSeq[delId];
        if (input.db.nextSequenceByProject) {
          for (const [pid, seq] of Object.entries(input.db.nextSequenceByProject)) {
            if (editableIds.has(pid)) mergedNextSeq[pid] = seq;
          }
        }

        const mergedNextDepSeq: Record<string, number> = {
          ...(currentDb.nextDependencySeqByProject ?? {}),
        };
        for (const delId of deletedAllowedIds) delete mergedNextDepSeq[delId];
        if (input.db.nextDependencySeqByProject) {
          for (const [pid, seq] of Object.entries(input.db.nextDependencySeqByProject)) {
            if (editableIds.has(pid)) mergedNextDepSeq[pid] = seq;
          }
        }

        // Preserve existing global audit entries and prepend new scoped audit entries
        const existingAudit = Array.isArray(currentDb.auditLog) ? currentDb.auditLog : [];
        const existingAuditIds = new Set(
          existingAudit
            .map((e) => (typeof e?.id === 'string' ? e.id : ''))
            .filter(Boolean)
        );
        const incomingAudit = Array.isArray(input.db.auditLog) ? input.db.auditLog : [];
        const newAuditEntries = incomingAudit.filter(
          (e) => e && typeof e.id === 'string' && !existingAuditIds.has(e.id)
        );
        const mergedAudit = [...newAuditEntries, ...existingAudit].slice(0, MAX_AUDIT_ENTRIES);

        nextPayload = {
          ...currentDb,
          projects: mergedProjects,
          releases: [...untouchedReleases, ...incomingReleases],
          stories: [...untouchedStories, ...incomingStories],
          dependencies: [...untouchedDeps, ...incomingDeps],
          nextSequenceByProject: mergedNextSeq,
          nextDependencySeqByProject: mergedNextDepSeq,
          auditLog: mergedAudit,
          lastSavedAt: nowIso,
        };
      }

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

      // Update user assigned_project_ids if a project_owner created new projects or projects were deleted
      if (newlyCreatedProjectIds.length > 0) {
        const currentUserRow = this.db
          .prepare('SELECT assigned_project_ids FROM users WHERE id = ?')
          .get(user.id) as { assigned_project_ids: string } | undefined;
        if (currentUserRow) {
          const updatedIds = Array.from(
            new Set([
              ...parseProjectIds(currentUserRow.assigned_project_ids),
              ...newlyCreatedProjectIds,
            ])
          );
          this.db
            .prepare('UPDATE users SET assigned_project_ids = ?, updated_at = ? WHERE id = ?')
            .run(JSON.stringify(updatedIds), nowIso, user.id);
        }
      }

      const validProjectIds = new Set(nextPayload.projects.map((p) => p.id));
      this.pruneDeletedProjectsFromUsers(validProjectIds);

      const refreshedUser = this.getUserById(user.id) ?? user;

      return {
        ok: true as const,
        updatedAt: nowIso,
        present: filterWorkspaceForUser(nextPayload, refreshedUser, this.listUsers()),
        user: refreshedUser,
        past: this.getStackMeta('past'),
        future: this.getStackMeta('future'),
      };
    });
  }

  private applyScopedHistoryTarget(
    user: PublicAuthUser,
    currentDb: MinimalWorkspaceDB,
    targetDb: MinimalWorkspaceDB
  ): MinimalWorkspaceDB {
    if (user.accessRole === 'administrator') {
      return targetDb;
    }

    const allowedCurrent = getAllowedProjectIdSet(user, currentDb.projects);
    const allowedTarget = getAllowedProjectIdSet(user, targetDb.projects);
    const allowedUnion = new Set<string>([
      ...Array.from(allowedCurrent),
      ...Array.from(allowedTarget),
    ]);

    if (user.accessRole === 'developer') {
      const targetProjectIds = new Set(targetDb.projects.map((p) => p.id));
      for (const pid of allowedCurrent) {
        if (!targetProjectIds.has(pid)) {
          throw new HttpError(403, 'Developers cannot undo or redo a project deletion.');
        }
      }
    }

    const preservedProjects = currentDb.projects.filter((p) => !allowedUnion.has(p.id));
    const restoredAllowedProjects = targetDb.projects.filter((p) => allowedUnion.has(p.id));

    const preservedReleases = currentDb.releases.filter((r) => !allowedUnion.has(r.projectId));
    const restoredAllowedReleases = targetDb.releases.filter((r) => allowedUnion.has(r.projectId));

    const preservedStories = currentDb.stories.filter((s) => !allowedUnion.has(s.projectId));
    const restoredAllowedStories = targetDb.stories.filter((s) => allowedUnion.has(s.projectId));

    const currentDeps = Array.isArray(currentDb.dependencies) ? currentDb.dependencies : [];
    const targetDeps = Array.isArray(targetDb.dependencies) ? targetDb.dependencies : [];
    const preservedDeps = currentDeps.filter((d) => !allowedUnion.has(d.projectId));
    const restoredAllowedDeps = targetDeps.filter((d) => allowedUnion.has(d.projectId));

    return {
      ...currentDb,
      projects: [...preservedProjects, ...restoredAllowedProjects],
      releases: [...preservedReleases, ...restoredAllowedReleases],
      stories: [...preservedStories, ...restoredAllowedStories],
      dependencies: [...preservedDeps, ...restoredAllowedDeps],
    };
  }

  public undoForUser(user: PublicAuthUser, steps: number) {
    if (user.accessRole === 'read_only') {
      throw new HttpError(403, 'Read-only users cannot undo workspace changes.');
    }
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
      const rawTargetDb = JSON.parse(target.data) as MinimalWorkspaceDB;
      const mergedTargetDb = this.applyScopedHistoryTarget(user, currentDb, rawTargetDb);
      const liveAudit = Array.isArray(currentDb.auditLog) ? currentDb.auditLog : [];

      const summary =
        actualCount === 1
          ? `Undid: ${target.label}`
          : `Undid ${actualCount} changes (back to before "${target.label}")`;

      const restoredDb: MinimalWorkspaceDB = {
        ...mergedTargetDb,
        lastSavedAt: nowIso,
        auditLog: appendHistoryAudit(mergedTargetDb, liveAudit, user, 'undo', summary),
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

      const refreshedUser = this.getUserById(user.id) ?? user;
      return {
        ok: true as const,
        count: actualCount,
        label: target.label,
        present: filterWorkspaceForUser(restoredDb, refreshedUser, this.listUsers()),
        updatedAt: nowIso,
        past: this.getStackMeta('past'),
        future: this.getStackMeta('future'),
      };
    });
  }

  public redoForUser(user: PublicAuthUser, steps: number) {
    if (user.accessRole === 'read_only') {
      throw new HttpError(403, 'Read-only users cannot redo workspace changes.');
    }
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
      const rawTargetDb = JSON.parse(target.data) as MinimalWorkspaceDB;
      const mergedTargetDb = this.applyScopedHistoryTarget(user, currentDb, rawTargetDb);
      const liveAudit = Array.isArray(currentDb.auditLog) ? currentDb.auditLog : [];

      const summary =
        actualCount === 1
          ? `Redid: ${target.label}`
          : `Redid ${actualCount} changes (through "${target.label}")`;

      const restoredDb: MinimalWorkspaceDB = {
        ...mergedTargetDb,
        lastSavedAt: nowIso,
        auditLog: appendHistoryAudit(mergedTargetDb, liveAudit, user, 'redo', summary),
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

      const refreshedUser = this.getUserById(user.id) ?? user;
      return {
        ok: true as const,
        count: actualCount,
        label: target.label,
        present: filterWorkspaceForUser(restoredDb, refreshedUser, this.listUsers()),
        updatedAt: nowIso,
        past: this.getStackMeta('past'),
        future: this.getStackMeta('future'),
      };
    });
  }

  public clearHistoryForUser(user: PublicAuthUser) {
    if (user.accessRole === 'read_only') {
      throw new HttpError(403, 'Read-only users cannot clear history.');
    }
    return this.runInTransaction(() => {
      this.db.exec('DELETE FROM workspace_revisions');
      return { ok: true as const, past: [] as HistoryMetaItem[], future: [] as HistoryMetaItem[] };
    });
  }
}

function handleRouteError(res: Response, err: unknown, fallbackMessage: string): void {
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: err.message });
    return;
  }
  console.error(fallbackMessage, err);
  res.status(500).json({ error: fallbackMessage });
}

async function startServer() {
  const app = express();
  const port = Number(process.env.PORT) || 3000;
  const isProd = process.env.NODE_ENV === 'production';
  const store = new WorkspaceSqliteStore(process.env.DATABASE_PATH);

  app.disable('x-powered-by');
  app.use(express.json({ limit: '10mb' }));

  const requireAuth = (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const token = authHeader.slice(7).trim();
    const session = store.authenticateToken(token);
    if (!session) {
      res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
      return;
    }
    req.authUser = session.user;
    req.authTokenHash = session.tokenHash;
    next();
  };

  const requireAdmin = (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    if (!req.authUser || req.authUser.accessRole !== 'administrator') {
      res.status(403).json({ error: 'Administrator privileges are required.' });
      return;
    }
    next();
  };

  // --- Public Health & Auth Endpoints ---
  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      engine: 'sqlite',
      hasData: store.hasData(),
    });
  });

  app.get('/api/auth/status', (_req, res) => {
    try {
      res.json(store.getAuthStatus());
    } catch (err) {
      handleRouteError(res, err, 'Failed to check authentication status.');
    }
  });

  app.post('/api/auth/setup', (req, res) => {
    try {
      const body = req.body as {
        name?: unknown;
        email?: unknown;
        password?: unknown;
        jobTitle?: unknown;
      } | null;
      if (
        !body ||
        typeof body.name !== 'string' ||
        typeof body.email !== 'string' ||
        typeof body.password !== 'string'
      ) {
        res.status(400).json({ error: 'Name, email, and password are required.' });
        return;
      }
      const result = store.setupFirstAdmin({
        name: body.name,
        email: body.email,
        password: body.password,
        jobTitle: typeof body.jobTitle === 'string' ? body.jobTitle : undefined,
      });
      res.status(201).json(result);
    } catch (err) {
      handleRouteError(res, err, 'Failed to initialize administrator account.');
    }
  });

  app.post('/api/auth/login', (req, res) => {
    try {
      const body = req.body as { email?: unknown; password?: unknown } | null;
      if (!body || typeof body.email !== 'string' || typeof body.password !== 'string') {
        res.status(400).json({ error: 'Email and password are required.' });
        return;
      }
      const result = store.login(body.email, body.password);
      res.json(result);
    } catch (err) {
      handleRouteError(res, err, 'Failed to sign in.');
    }
  });

  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
    res.json({ user: req.authUser });
  });

  app.post('/api/auth/logout', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      if (req.authTokenHash) {
        store.revokeSession(req.authTokenHash);
      }
      res.json({ ok: true });
    } catch (err) {
      handleRouteError(res, err, 'Failed to sign out.');
    }
  });

  app.post('/api/auth/password', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      const body = req.body as { currentPassword?: unknown; newPassword?: unknown } | null;
      if (
        !body ||
        typeof body.currentPassword !== 'string' ||
        typeof body.newPassword !== 'string'
      ) {
        res.status(400).json({ error: 'Current password and new password are required.' });
        return;
      }
      store.changeOwnPassword(req.authUser!.id, body.currentPassword, body.newPassword);
      res.json({ ok: true });
    } catch (err) {
      handleRouteError(res, err, 'Failed to update password.');
    }
  });

  // --- Administrator User & Role Management Endpoints ---
  app.get('/api/users', requireAuth, requireAdmin, (_req, res) => {
    try {
      res.json({ users: store.listUsers() });
    } catch (err) {
      handleRouteError(res, err, 'Failed to list user accounts.');
    }
  });

  app.post('/api/users', requireAuth, requireAdmin, (req, res) => {
    try {
      const body = req.body as {
        name?: unknown;
        email?: unknown;
        password?: unknown;
        jobTitle?: unknown;
        accessRole?: unknown;
        assignedProjectIds?: unknown;
      } | null;
      if (
        !body ||
        typeof body.name !== 'string' ||
        typeof body.email !== 'string' ||
        typeof body.password !== 'string' ||
        typeof body.accessRole !== 'string'
      ) {
        res.status(400).json({ error: 'Name, email, password, and role are required.' });
        return;
      }
      const user = store.createUserAccount({
        name: body.name,
        email: body.email,
        password: body.password,
        jobTitle: typeof body.jobTitle === 'string' ? body.jobTitle : undefined,
        accessRole: body.accessRole as UserAccessRole,
        assignedProjectIds: sanitizeProjectIds(body.assignedProjectIds),
      });
      res.status(201).json({ user });
    } catch (err) {
      handleRouteError(res, err, 'Failed to create user account.');
    }
  });

  app.patch('/api/users/:id', requireAuth, requireAdmin, (req, res) => {
    try {
      const targetId = String(req.params.id || '');
      const body = req.body as {
        name?: unknown;
        email?: unknown;
        jobTitle?: unknown;
        accessRole?: unknown;
        assignedProjectIds?: unknown;
        password?: unknown;
      } | null;
      if (!body || typeof body !== 'object') {
        res.status(400).json({ error: 'Invalid user update payload.' });
        return;
      }
      const user = store.updateUserAccount(targetId, {
        ...(typeof body.name === 'string' ? { name: body.name } : {}),
        ...(typeof body.email === 'string' ? { email: body.email } : {}),
        ...(typeof body.jobTitle === 'string' ? { jobTitle: body.jobTitle } : {}),
        ...(typeof body.accessRole === 'string'
          ? { accessRole: body.accessRole as UserAccessRole }
          : {}),
        ...(Array.isArray(body.assignedProjectIds)
          ? { assignedProjectIds: sanitizeProjectIds(body.assignedProjectIds) }
          : {}),
        ...(typeof body.password === 'string' && body.password.length > 0
          ? { password: body.password }
          : {}),
      });
      res.json({ user });
    } catch (err) {
      handleRouteError(res, err, 'Failed to update user account.');
    }
  });

  app.delete('/api/users/:id', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
    try {
      const targetId = String(req.params.id || '');
      store.deleteUserAccount(targetId, req.authUser!.id);
      res.json({ ok: true });
    } catch (err) {
      handleRouteError(res, err, 'Failed to delete user account.');
    }
  });

  // --- Protected SQLite-backed Workspace API ---
  app.get('/api/workspace', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      res.json(store.getWorkspaceForUser(req.authUser!));
    } catch (err) {
      handleRouteError(res, err, 'Failed to read workspace database.');
    }
  });

  app.post('/api/workspace/bootstrap', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      const body = req.body as { db?: unknown } | null;
      if (!body || !isValidWorkspaceDb(body.db)) {
        res.status(400).json({ error: 'Invalid workspace payload' });
        return;
      }
      res.json(store.bootstrap(body.db, req.authUser!));
    } catch (err) {
      handleRouteError(res, err, 'Failed to initialize workspace database.');
    }
  });

  app.post('/api/workspace/commit', requireAuth, (req: AuthenticatedRequest, res) => {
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
        store.commitForUser(req.authUser!, {
          db: body.db,
          recordHistory,
          label,
          coalesceKey,
          coalesceWindowMs,
        })
      );
    } catch (err) {
      handleRouteError(res, err, 'Failed to save workspace change.');
    }
  });

  app.post('/api/workspace/undo', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      const body = req.body as { steps?: unknown } | null;
      const steps = sanitizeSteps(body?.steps);
      const result = store.undoForUser(req.authUser!, steps);
      if (!result) {
        res.status(409).json({ error: 'Nothing to undo' });
        return;
      }
      res.json(result);
    } catch (err) {
      handleRouteError(res, err, 'Failed to undo workspace change.');
    }
  });

  app.post('/api/workspace/redo', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      const body = req.body as { steps?: unknown } | null;
      const steps = sanitizeSteps(body?.steps);
      const result = store.redoForUser(req.authUser!, steps);
      if (!result) {
        res.status(409).json({ error: 'Nothing to redo' });
        return;
      }
      res.json(result);
    } catch (err) {
      handleRouteError(res, err, 'Failed to redo workspace change.');
    }
  });

  app.post('/api/workspace/history/clear', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      res.json(store.clearHistoryForUser(req.authUser!));
    } catch (err) {
      handleRouteError(res, err, 'Failed to clear history.');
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
