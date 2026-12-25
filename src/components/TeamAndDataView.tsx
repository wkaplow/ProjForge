import {
  Check,
  Download,
  FileCode2,
  FileSpreadsheet,
  FolderPlus,
  History,
  KeyRound,
  LogOut,
  Pencil,
  Redo2,
  RotateCcw,
  Save,
  Shield,
  Trash2,
  Undo2,
  Upload,
  UserPlus,
  X,
} from 'lucide-react';
import {
  ChangeEvent,
  FormEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AuthController } from '../hooks/useAuth';
import { WorkspaceStore } from '../store/useWorkspaceStore';
import {
  AuditEntityType,
  AuthUser,
  USER_ACCESS_ROLE_META,
  UserAccessRole,
} from '../types/requirements';
import { downloadDependenciesCsv, downloadStoriesCsv } from '../utils/csvTransfer';
import { downloadProjectHtmlReport } from '../utils/exportProjectHtml';
import { Avatar } from './Avatar';
import { CsvImportTarget } from './CsvImportModal';

interface TeamAndDataViewProps {
  store: WorkspaceStore;
  auth: AuthController;
  onSignOut: () => void | Promise<void>;
  onProjectDeleted?: () => void;
  onOpenNewProject?: () => void;
  onOpenCsvImport?: (target: CsvImportTarget) => void;
}

const ROLE_OPTIONS: UserAccessRole[] = [
  'administrator',
  'project_owner',
  'developer',
  'read_only',
];

function roleBadgeTextClass(role: UserAccessRole): string {
  switch (role) {
    case 'administrator':
      return 'text-brand-700';
    case 'project_owner':
      return 'text-emerald-700';
    case 'developer':
      return 'text-slate-700';
    case 'read_only':
      return 'text-amber-700';
  }
}

export function TeamAndDataView({
  store,
  auth,
  onSignOut,
  onProjectDeleted,
  onOpenNewProject,
  onOpenCsvImport,
}: TeamAndDataViewProps) {
  const activeProject = store.activeProject;
  const currentUser = auth.user;
  const canEditProjectSettings = store.permissions.canEditActiveProjectSettings;
  const canDeleteProject = store.canDeleteActiveProject;
  const canCreateProject = store.canCreateProject;
  const canDeleteAllProjects = store.canDeleteAllProjects;
  const canManageUsers = store.canManageUsers;
  const canImportFullWorkspace = store.permissions.canImportFullWorkspace;
  const canResetWorkspace = store.permissions.canResetWorkspace;
  const canEditContent = store.canEditActiveProject;

  // Project details form state
  const [projectName, setProjectName] = useState(activeProject?.name ?? '');
  const [projectKey, setProjectKey] = useState(activeProject?.key ?? '');
  const [projectDescription, setProjectDescription] = useState(activeProject?.description ?? '');
  const [projectOwnerId, setProjectOwnerId] = useState<string>(activeProject?.ownerId ?? '');
  const [projectAltOwnerId, setProjectAltOwnerId] = useState<string>(
    activeProject?.alternateOwnerId ?? ''
  );
  const [confirmDeleteProject, setConfirmDeleteProject] = useState(false);
  const [confirmDeleteAllProjects, setConfirmDeleteAllProjects] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [auditEntityFilter, setAuditEntityFilter] = useState<'all' | AuditEntityType>('all');
  const [auditSearch, setAuditSearch] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Own password change state
  const [showPasswordForm, setShowPasswordForm] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [passwordSaving, setPasswordSaving] = useState(false);

  // Admin user management state
  const [managedUsers, setManagedUsers] = useState<AuthUser[]>([]);
  const [usersLoading, setUsersLoading] = useState(false);
  const [usersError, setUsersError] = useState<string | null>(null);

  // Create new user form
  const [newUserName, setNewUserName] = useState('');
  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUserJobTitle, setNewUserJobTitle] = useState('');
  const [newUserPassword, setNewUserPassword] = useState('');
  const [newUserRole, setNewUserRole] = useState<UserAccessRole>('developer');
  const [newUserProjectIds, setNewUserProjectIds] = useState<string[]>([]);
  const [creatingUser, setCreatingUser] = useState(false);

  // Inline edit user state
  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editJobTitle, setEditJobTitle] = useState('');
  const [editRole, setEditRole] = useState<UserAccessRole>('developer');
  const [editProjectIds, setEditProjectIds] = useState<string[]>([]);
  const [editPassword, setEditPassword] = useState('');
  const [savingUserEdit, setSavingUserEdit] = useState(false);
  const [confirmDeleteUserId, setConfirmDeleteUserId] = useState<string | null>(null);

  useEffect(() => {
    setProjectName(activeProject?.name ?? '');
    setProjectKey(activeProject?.key ?? '');
    setProjectDescription(activeProject?.description ?? '');
    setProjectOwnerId(activeProject?.ownerId ?? '');
    setProjectAltOwnerId(activeProject?.alternateOwnerId ?? '');
    setConfirmDeleteProject(false);
    setConfirmDeleteAllProjects(false);
  }, [
    activeProject?.id,
    activeProject?.name,
    activeProject?.key,
    activeProject?.description,
    activeProject?.ownerId,
    activeProject?.alternateOwnerId,
  ]);

  const loadManagedUsers = useCallback(async () => {
    if (!canManageUsers || !auth.token) {
      setManagedUsers([]);
      return;
    }
    setUsersLoading(true);
    setUsersError(null);
    try {
      const res = await fetch('/api/users', {
        headers: { Authorization: `Bearer ${auth.token}` },
        cache: 'no-store',
      });
      if (res.status === 401) {
        await onSignOut();
        return;
      }
      const data = (await res.json()) as { users?: AuthUser[]; error?: string };
      if (!res.ok) {
        setUsersError(data.error || 'Failed to load user accounts.');
        return;
      }
      setManagedUsers(Array.isArray(data.users) ? data.users : []);
    } catch {
      setUsersError('Network error while loading user accounts.');
    } finally {
      setUsersLoading(false);
    }
  }, [canManageUsers, auth.token, onSignOut]);

  useEffect(() => {
    void loadManagedUsers();
  }, [loadManagedUsers]);

  const normalizedKey = projectKey.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);
  const resolvedOwner = projectOwnerId || null;
  const resolvedAltOwner =
    projectAltOwnerId && projectAltOwnerId !== resolvedOwner ? projectAltOwnerId : null;

  const projectDirty = Boolean(
    activeProject &&
      (projectName.trim() !== activeProject.name ||
        normalizedKey !== activeProject.key ||
        projectDescription.trim() !== activeProject.description ||
        resolvedOwner !== activeProject.ownerId ||
        resolvedAltOwner !== activeProject.alternateOwnerId)
  );

  const handleSaveProject = (e: FormEvent) => {
    e.preventDefault();
    if (!canEditProjectSettings || !activeProject || !projectName.trim() || !normalizedKey) return;
    store.updateProject(activeProject.id, {
      name: projectName,
      key: normalizedKey,
      description: projectDescription,
      ownerId: resolvedOwner,
      alternateOwnerId: resolvedAltOwner,
    });
    setFeedback({
      type: 'ok',
      text: `Updated project details for ${normalizedKey} — ${projectName.trim()}.`,
    });
  };

  const handleDeleteActiveProject = () => {
    if (!canDeleteProject || !activeProject) return;
    const deletedLabel = `${activeProject.key} — ${activeProject.name}`;
    const res = store.deleteProject(activeProject.id);
    if (res.ok) {
      setConfirmDeleteProject(false);
      onProjectDeleted?.();
      setFeedback({ type: 'ok', text: `Deleted project ${deletedLabel}. Use Undo to restore.` });
    } else {
      setConfirmDeleteProject(false);
      setFeedback({ type: 'err', text: res.error ?? 'Unable to delete project.' });
    }
  };

  const handleDeleteAllProjects = () => {
    if (!canDeleteAllProjects) return;
    const res = store.deleteAllProjects();
    setConfirmDeleteAllProjects(false);
    setConfirmDeleteProject(false);
    if (res.ok) {
      onProjectDeleted?.();
      setFeedback({
        type: 'ok',
        text: `Deleted all ${res.deletedCount} active ${
          res.deletedCount === 1 ? 'project' : 'projects'
        }. Use Undo to restore.`,
      });
    } else {
      setFeedback({ type: 'err', text: 'Unable to delete projects.' });
    }
  };

  const handleChangeOwnPassword = async (e: FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 8) {
      setFeedback({ type: 'err', text: 'New password must be at least 8 characters.' });
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setFeedback({ type: 'err', text: 'New passwords do not match.' });
      return;
    }
    setPasswordSaving(true);
    const res = await auth.changePassword(currentPassword, newPassword);
    setPasswordSaving(false);
    if (!res.ok) {
      setFeedback({ type: 'err', text: res.error || 'Failed to update password.' });
      return;
    }
    setCurrentPassword('');
    setNewPassword('');
    setConfirmNewPassword('');
    setShowPasswordForm(false);
    setFeedback({ type: 'ok', text: 'Your password has been updated.' });
  };

  const toggleNewUserProject = (projectId: string) => {
    setNewUserProjectIds((prev) =>
      prev.includes(projectId) ? prev.filter((id) => id !== projectId) : [...prev, projectId]
    );
  };

  const toggleEditUserProject = (projectId: string) => {
    setEditProjectIds((prev) =>
      prev.includes(projectId) ? prev.filter((id) => id !== projectId) : [...prev, projectId]
    );
  };

  const handleCreateUser = async (e: FormEvent) => {
    e.preventDefault();
    if (!canManageUsers || !auth.token) return;
    if (!newUserName.trim() || !newUserEmail.trim() || newUserPassword.length < 8) {
      setFeedback({
        type: 'err',
        text: 'Enter full name, valid email, and an initial password of at least 8 characters.',
      });
      return;
    }
    setCreatingUser(true);
    try {
      const res = await fetch('/api/users', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${auth.token}`,
        },
        body: JSON.stringify({
          name: newUserName.trim(),
          email: newUserEmail.trim(),
          jobTitle: newUserJobTitle.trim() || undefined,
          password: newUserPassword,
          accessRole: newUserRole,
          assignedProjectIds: newUserRole === 'administrator' ? [] : newUserProjectIds,
        }),
      });
      if (res.status === 401) {
        await onSignOut();
        return;
      }
      const data = (await res.json()) as { user?: AuthUser; error?: string };
      if (!res.ok || !data.user) {
        setFeedback({ type: 'err', text: data.error || 'Failed to create user account.' });
        return;
      }
      setNewUserName('');
      setNewUserEmail('');
      setNewUserJobTitle('');
      setNewUserPassword('');
      setNewUserRole('developer');
      setNewUserProjectIds([]);
      await loadManagedUsers();
      await store.refreshWorkspace();
      setFeedback({
        type: 'ok',
        text: `Created ${USER_ACCESS_ROLE_META[data.user.accessRole].label} account for ${data.user.name}.`,
      });
    } catch {
      setFeedback({ type: 'err', text: 'Network error while creating user account.' });
    } finally {
      setCreatingUser(false);
    }
  };

  const startEditingUser = (user: AuthUser) => {
    setEditingUserId(user.id);
    setEditName(user.name);
    setEditEmail(user.email);
    setEditJobTitle(user.jobTitle);
    setEditRole(user.accessRole);
    setEditProjectIds(user.assignedProjectIds);
    setEditPassword('');
    setConfirmDeleteUserId(null);
  };

  const handleSaveUserEdit = async (e: FormEvent, targetUserId: string) => {
    e.preventDefault();
    if (!canManageUsers || !auth.token) return;
    if (editPassword.length > 0 && editPassword.length < 8) {
      setFeedback({ type: 'err', text: 'Reset password must be at least 8 characters.' });
      return;
    }
    setSavingUserEdit(true);
    try {
      const res = await fetch(`/api/users/${encodeURIComponent(targetUserId)}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${auth.token}`,
        },
        body: JSON.stringify({
          name: editName.trim(),
          email: editEmail.trim(),
          jobTitle: editJobTitle.trim(),
          accessRole: editRole,
          assignedProjectIds: editRole === 'administrator' ? [] : editProjectIds,
          ...(editPassword.length > 0 ? { password: editPassword } : {}),
        }),
      });
      if (res.status === 401) {
        await onSignOut();
        return;
      }
      const data = (await res.json()) as { user?: AuthUser; error?: string };
      if (!res.ok || !data.user) {
        setFeedback({ type: 'err', text: data.error || 'Failed to update user account.' });
        return;
      }
      setEditingUserId(null);
      setEditPassword('');
      await loadManagedUsers();
      await store.refreshWorkspace();
      if (currentUser && targetUserId === currentUser.id) {
        await auth.refreshMe();
      }
      setFeedback({
        type: 'ok',
        text: `Updated account and permissions for ${data.user.name}.`,
      });
    } catch {
      setFeedback({ type: 'err', text: 'Network error while updating user account.' });
    } finally {
      setSavingUserEdit(false);
    }
  };

  const handleDeleteUser = async (targetUser: AuthUser) => {
    if (!canManageUsers || !auth.token) return;
    try {
      const res = await fetch(`/api/users/${encodeURIComponent(targetUser.id)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${auth.token}` },
      });
      if (res.status === 401) {
        await onSignOut();
        return;
      }
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok) {
        setFeedback({ type: 'err', text: data.error || 'Failed to delete user account.' });
        return;
      }
      setConfirmDeleteUserId(null);
      if (editingUserId === targetUser.id) {
        setEditingUserId(null);
      }
      await loadManagedUsers();
      await store.refreshWorkspace();
      setFeedback({ type: 'ok', text: `Deleted user account for ${targetUser.name}.` });
    } catch {
      setFeedback({ type: 'err', text: 'Network error while deleting user account.' });
    }
  };

  const totalTasks = store.db.stories.reduce((sum, s) => sum + s.tasks.length, 0);
  const totalSubtasks = store.db.stories.reduce(
    (sum, s) => sum + s.tasks.reduce((tSum, t) => tSum + t.subtasks.length, 0),
    0
  );
  const totalCriteria = store.db.stories.reduce(
    (sum, s) => sum + s.acceptanceCriteria.length,
    0
  );

  const handleExport = () => {
    const json = store.exportDatabaseJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `projforge-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setFeedback({ type: 'ok', text: 'Workspace database exported as JSON.' });
  };

  const handleExportHtml = () => {
    if (!activeProject) return;
    const filename = downloadProjectHtmlReport(
      activeProject,
      store.projectReleases,
      store.projectStories,
      store.db.teamMembers,
      { dependencies: store.projectDependencies }
    );
    setFeedback({
      type: 'ok',
      text: `Exported interactive HTML report (${filename}) for ${activeProject.name}.`,
    });
  };

  const handleImport = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !canImportFullWorkspace) return;
    const reader = new FileReader();
    reader.onload = () => {
      const result = store.importDatabaseJson(String(reader.result ?? ''));
      if (result.ok) {
        setFeedback({ type: 'ok', text: `Imported database snapshot from ${file.name}.` });
      } else {
        setFeedback({ type: 'err', text: result.error ?? 'Failed to import database.' });
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const filteredAuditLog = useMemo(() => {
    const q = auditSearch.trim().toLowerCase();
    return store.auditLog.filter((entry) => {
      if (auditEntityFilter !== 'all' && entry.entityType !== auditEntityFilter) return false;
      if (q) {
        const hay = [
          entry.summary,
          entry.actorName,
          entry.entityCode ?? '',
          entry.projectName ?? '',
          entry.action,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [store.auditLog, auditEntityFilter, auditSearch]);

  const projectById = useMemo(() => {
    const map = new Map(store.db.projects.map((p) => [p.id, p]));
    return map;
  }, [store.db.projects]);

  return (
    <div className="space-y-6 max-w-5xl">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
          Users, Roles &amp; Workspace Database
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Manage your account security, defined user access roles, active project settings, and SQLite database exports.
        </p>
      </div>

      {feedback && (
        <div
          className={`px-4 py-3 rounded-lg border text-xs font-medium flex items-center justify-between ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-xs underline ml-4 shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* My Account & Security */}
      {currentUser && (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <Avatar member={store.activeMember} size="md" />
              <div className="min-w-0">
                <div className="text-sm font-semibold text-slate-900 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span>{currentUser.name}</span>
                  <span
                    className={`text-xs font-medium ${roleBadgeTextClass(currentUser.accessRole)}`}
                  >
                    · {USER_ACCESS_ROLE_META[currentUser.accessRole].label}
                  </span>
                </div>
                <div className="text-xs text-slate-500 truncate">
                  {currentUser.jobTitle} · {currentUser.email}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setShowPasswordForm((prev) => !prev)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg whitespace-nowrap"
              >
                <KeyRound className="w-3.5 h-3.5 text-slate-500" />
                {showPasswordForm ? 'Cancel Password Change' : 'Change Password'}
              </button>
              <button
                type="button"
                onClick={() => void onSignOut()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg whitespace-nowrap"
              >
                <LogOut className="w-3.5 h-3.5 text-slate-500" />
                Sign Out
              </button>
            </div>
          </div>

          <div className="px-5 py-3 bg-slate-50/70 text-xs text-slate-600 flex items-center gap-2">
            <Shield className="w-3.5 h-3.5 text-slate-500 shrink-0" />
            <span>{USER_ACCESS_ROLE_META[currentUser.accessRole].description}</span>
          </div>

          {showPasswordForm && (
            <form
              onSubmit={handleChangeOwnPassword}
              className="p-5 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end"
            >
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Current Password
                </label>
                <input
                  type="password"
                  required
                  autoComplete="current-password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  New Password (min 8)
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Confirm New Password
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={confirmNewPassword}
                  onChange={(e) => setConfirmNewPassword(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600"
                />
              </div>
              <button
                type="submit"
                disabled={passwordSaving}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-50 rounded-lg whitespace-nowrap"
              >
                <Check className="w-3.5 h-3.5" />
                {passwordSaving ? 'Updating...' : 'Update Password'}
              </button>
            </form>
          )}
        </section>
      )}

      {/* User Accounts & Defined Roles (Admin) OR Read-only Team Directory (Non-Admin) */}
      {canManageUsers ? (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
                User Accounts &amp; Defined Roles
              </h2>
              <p className="text-xs text-slate-500">
                Create accounts, assign Administrator, Project Owner, Developer, or Read Only roles, and scope project assignments.
              </p>
            </div>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              {managedUsers.length} {managedUsers.length === 1 ? 'account' : 'accounts'}
            </span>
          </div>

          {usersError && (
            <div className="px-5 py-3 bg-red-50 border-b border-red-200 text-xs text-red-700">
              {usersError}
            </div>
          )}

          {usersLoading && managedUsers.length === 0 ? (
            <div className="px-5 py-6 text-xs text-slate-500">Loading user accounts...</div>
          ) : (
            <div className="divide-y divide-slate-100">
              {managedUsers.map((account) => {
                const isSelf = currentUser?.id === account.id;
                const isEditing = editingUserId === account.id;
                const assignedNames = account.assignedProjectIds
                  .map((pid) => {
                    const p = projectById.get(pid);
                    return p ? `${p.key} · ${p.name}` : null;
                  })
                  .filter((v): v is string => Boolean(v));
                const ownedProjectCount = store.db.projects.filter(
                  (p) => p.ownerId === account.memberId || p.alternateOwnerId === account.memberId
                ).length;

                return (
                  <div key={account.id} className="px-5 py-3.5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm font-medium text-slate-900">
                          <span>{account.name}</span>
                          {isSelf && (
                            <span className="text-xs font-normal text-brand-700">· You</span>
                          )}
                          <span className="text-slate-300" aria-hidden="true">
                            ·
                          </span>
                          <span
                            className={`text-xs font-semibold ${roleBadgeTextClass(
                              account.accessRole
                            )}`}
                          >
                            {USER_ACCESS_ROLE_META[account.accessRole].label}
                          </span>
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5">
                          {account.jobTitle} · {account.email}
                        </div>
                        <div className="text-xs text-slate-500 mt-1">
                          {account.accessRole === 'administrator' ? (
                            <span className="text-slate-600">
                              Project access: All projects (full control)
                            </span>
                          ) : assignedNames.length > 0 ? (
                            <span>
                              Assigned projects:{' '}
                              <span className="text-slate-700 font-medium">
                                {assignedNames.join(', ')}
                              </span>
                            </span>
                          ) : ownedProjectCount > 0 ? (
                            <span>
                              Assigned via Project Ownership ({ownedProjectCount}{' '}
                              {ownedProjectCount === 1 ? 'project' : 'projects'})
                            </span>
                          ) : (
                            <span className="text-amber-700">No projects assigned yet</span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            isEditing ? setEditingUserId(null) : startEditingUser(account)
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg whitespace-nowrap"
                        >
                          {isEditing ? (
                            <>
                              <X className="w-3.5 h-3.5" />
                              Close
                            </>
                          ) : (
                            <>
                              <Pencil className="w-3.5 h-3.5" />
                              Edit Role &amp; Access
                            </>
                          )}
                        </button>

                        {!isSelf &&
                          (confirmDeleteUserId === account.id ? (
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => void handleDeleteUser(account)}
                                className="px-2.5 py-1.5 text-xs font-medium text-white bg-red-600 hover:bg-red-700 rounded-lg whitespace-nowrap"
                              >
                                Confirm
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteUserId(null)}
                                className="px-2 py-1.5 text-xs text-slate-600 hover:text-slate-900"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteUserId(account.id)}
                              className="p-1.5 text-slate-400 hover:text-red-600 rounded-md"
                              aria-label={`Delete user ${account.name}`}
                              title="Delete user account"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          ))}
                      </div>
                    </div>

                    {/* Inline Role & Project Assignment Editor */}
                    {isEditing && (
                      <form
                        onSubmit={(e) => void handleSaveUserEdit(e, account.id)}
                        className="mt-3.5 p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-3.5"
                      >
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                          <div>
                            <label className="block text-[11px] font-medium text-slate-600 mb-1">
                              Full Name
                            </label>
                            <input
                              type="text"
                              required
                              value={editName}
                              onChange={(e) => setEditName(e.target.value)}
                              className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-medium text-slate-600 mb-1">
                              Email
                            </label>
                            <input
                              type="email"
                              required
                              value={editEmail}
                              onChange={(e) => setEditEmail(e.target.value)}
                              className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-medium text-slate-600 mb-1">
                              Job Title
                            </label>
                            <input
                              type="text"
                              value={editJobTitle}
                              onChange={(e) => setEditJobTitle(e.target.value)}
                              className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-medium text-slate-600 mb-1">
                              Defined Role
                            </label>
                            <select
                              value={editRole}
                              onChange={(e) => setEditRole(e.target.value as UserAccessRole)}
                              className="w-full px-2.5 py-1.5 text-xs font-medium bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600"
                            >
                              {ROLE_OPTIONS.map((r) => (
                                <option key={r} value={r}>
                                  {USER_ACCESS_ROLE_META[r].label}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>

                        <p className="text-[11px] text-slate-500">
                          {USER_ACCESS_ROLE_META[editRole].description}
                        </p>

                        {editRole !== 'administrator' && (
                          <div>
                            <div className="text-[11px] font-medium text-slate-600 mb-1.5">
                              Assigned Projects
                            </div>
                            {store.db.projects.length === 0 ? (
                              <p className="text-xs text-slate-400">
                                No projects exist yet. Create a project to assign it.
                              </p>
                            ) : (
                              <div className="flex flex-wrap gap-2">
                                {store.db.projects.map((proj) => {
                                  const checked = editProjectIds.includes(proj.id);
                                  return (
                                    <label
                                      key={proj.id}
                                      className={`inline-flex items-center gap-2 px-2.5 py-1.5 rounded-md border text-xs cursor-pointer transition-colors ${
                                        checked
                                          ? 'bg-brand-50 border-brand-300 text-slate-900 font-medium'
                                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                                      }`}
                                    >
                                      <input
                                        type="checkbox"
                                        checked={checked}
                                        onChange={() => toggleEditUserProject(proj.id)}
                                        className="rounded border-slate-300 text-brand-600 focus:ring-brand-600"
                                      />
                                      <span className="font-mono text-[11px] text-slate-500">
                                        {proj.key}
                                      </span>
                                      <span>{proj.name}</span>
                                    </label>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        )}

                        <div className="flex flex-wrap items-end justify-between gap-3 pt-2 border-t border-slate-200">
                          <div className="w-full sm:w-64">
                            <label className="block text-[11px] font-medium text-slate-600 mb-1">
                              Reset Password (optional, min 8 chars)
                            </label>
                            <input
                              type="password"
                              minLength={8}
                              autoComplete="new-password"
                              value={editPassword}
                              onChange={(e) => setEditPassword(e.target.value)}
                              placeholder="Leave blank to keep current"
                              className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600"
                            />
                          </div>

                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setEditingUserId(null)}
                              className="px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
                            >
                              Cancel
                            </button>
                            <button
                              type="submit"
                              disabled={savingUserEdit}
                              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-50 rounded-lg whitespace-nowrap"
                            >
                              <Save className="w-3.5 h-3.5" />
                              {savingUserEdit ? 'Saving...' : 'Save Changes'}
                            </button>
                          </div>
                        </div>
                      </form>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Create New User Account Form */}
          <form
            onSubmit={(e) => void handleCreateUser(e)}
            className="px-5 py-4 bg-slate-50/80 border-t border-slate-200 space-y-3"
          >
            <div className="text-xs font-semibold text-slate-800">Add New User Account</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
              <input
                type="text"
                required
                value={newUserName}
                onChange={(e) => setNewUserName(e.target.value)}
                placeholder="Full name"
                className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600"
              />
              <input
                type="email"
                required
                value={newUserEmail}
                onChange={(e) => setNewUserEmail(e.target.value)}
                placeholder="Email address"
                className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600"
              />
              <input
                type="text"
                value={newUserJobTitle}
                onChange={(e) => setNewUserJobTitle(e.target.value)}
                placeholder="Job title (optional)"
                className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600"
              />
              <input
                type="password"
                required
                minLength={8}
                autoComplete="new-password"
                value={newUserPassword}
                onChange={(e) => setNewUserPassword(e.target.value)}
                placeholder="Initial password (8+ chars)"
                className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600"
              />
              <select
                aria-label="New user access role"
                value={newUserRole}
                onChange={(e) => setNewUserRole(e.target.value as UserAccessRole)}
                className="px-3 py-2 text-xs font-medium bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600"
              >
                {ROLE_OPTIONS.map((r) => (
                  <option key={r} value={r}>
                    {USER_ACCESS_ROLE_META[r].label}
                  </option>
                ))}
              </select>
            </div>

            {newUserRole !== 'administrator' && store.db.projects.length > 0 && (
              <div className="pt-1">
                <div className="text-[11px] font-medium text-slate-600 mb-1.5">
                  Assign Projects for this {USER_ACCESS_ROLE_META[newUserRole].label}
                </div>
                <div className="flex flex-wrap gap-2">
                  {store.db.projects.map((proj) => {
                    const checked = newUserProjectIds.includes(proj.id);
                    return (
                      <label
                        key={proj.id}
                        className={`inline-flex items-center gap-2 px-2.5 py-1.5 rounded-md border text-xs cursor-pointer transition-colors ${
                          checked
                            ? 'bg-brand-50 border-brand-300 text-slate-900 font-medium'
                            : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleNewUserProject(proj.id)}
                          className="rounded border-slate-300 text-brand-600 focus:ring-brand-600"
                        />
                        <span className="font-mono text-[11px] text-slate-500">{proj.key}</span>
                        <span>{proj.name}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <span className="text-[11px] text-slate-500">
                {USER_ACCESS_ROLE_META[newUserRole].description}
              </span>
              <button
                type="submit"
                disabled={creatingUser}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-lg whitespace-nowrap"
              >
                <UserPlus className="w-3.5 h-3.5" />
                {creatingUser ? 'Creating...' : 'Create User Account'}
              </button>
            </div>
          </form>
        </section>
      ) : (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200">
            <h2 className="font-display text-base font-bold text-slate-900">Team Directory</h2>
            <p className="text-xs text-slate-500">
              Workspace contributors available for assignments. Contact an Administrator to add accounts or modify role permissions.
            </p>
          </div>
          <div className="divide-y divide-slate-100">
            {store.db.teamMembers.map((member) => {
              const isCurrent = member.id === store.activeMember.id;
              return (
                <div
                  key={member.id}
                  className="px-5 py-3 flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Avatar member={member} size="md" />
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-900 flex items-center gap-2">
                        <span>{member.name}</span>
                        {isCurrent && (
                          <span className="text-xs font-normal text-brand-700">· Signed in</span>
                        )}
                      </div>
                      <div className="text-xs text-slate-500">
                        {member.role}
                        {member.email ? ` · ${member.email}` : ''}
                      </div>
                    </div>
                  </div>
                  {member.accessRole && (
                    <span
                      className={`text-xs font-medium ${roleBadgeTextClass(member.accessRole)}`}
                    >
                      {USER_ACCESS_ROLE_META[member.accessRole].label}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Active Project Details */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900">
              Active Project Details
            </h2>
            <p className="text-xs text-slate-500">
              {canEditProjectSettings
                ? 'Update the name, key prefix, and description displayed across the workspace and exported HTML reports.'
                : 'Read-only view of the active project metadata.'}
            </p>
          </div>
          {activeProject && (
            <span className="text-xs font-mono text-slate-500">
              Current key: {activeProject.key}
            </span>
          )}
        </div>

        {activeProject ? (
          <>
            <form onSubmit={handleSaveProject} className="p-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 max-w-2xl">
                <div className="sm:col-span-2">
                  <label
                    htmlFor="active-project-name"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Project Name
                  </label>
                  <input
                    id="active-project-name"
                    type="text"
                    required
                    readOnly={!canEditProjectSettings}
                    value={projectName}
                    onChange={(e) => setProjectName(e.target.value)}
                    className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600 read-only:bg-slate-50 read-only:cursor-default"
                  />
                </div>

                <div>
                  <label
                    htmlFor="active-project-key"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Key Prefix
                  </label>
                  <input
                    id="active-project-key"
                    type="text"
                    required
                    readOnly={!canEditProjectSettings}
                    maxLength={5}
                    value={projectKey}
                    onChange={(e) =>
                      setProjectKey(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))
                    }
                    placeholder="PRJ"
                    className="w-full px-3 py-2 text-sm font-mono uppercase text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600 read-only:bg-slate-50 read-only:cursor-default"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 max-w-2xl">
                <div>
                  <label
                    htmlFor="active-project-owner"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Project Owner
                  </label>
                  <select
                    id="active-project-owner"
                    disabled={!canEditProjectSettings}
                    value={projectOwnerId}
                    onChange={(e) => {
                      const nextOwner = e.target.value;
                      setProjectOwnerId(nextOwner);
                      if (projectAltOwnerId === nextOwner) {
                        setProjectAltOwnerId('');
                      }
                    }}
                    className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600 disabled:bg-slate-50 disabled:cursor-default"
                  >
                    <option value="">Unassigned</option>
                    {store.db.teamMembers.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name} ({m.role})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="active-project-alt-owner"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Alternative Owner
                  </label>
                  <select
                    id="active-project-alt-owner"
                    disabled={!canEditProjectSettings}
                    value={projectAltOwnerId}
                    onChange={(e) => setProjectAltOwnerId(e.target.value)}
                    className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600 disabled:bg-slate-50 disabled:cursor-default"
                  >
                    <option value="">None</option>
                    {store.db.teamMembers
                      .filter((m) => m.id !== projectOwnerId)
                      .map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name} ({m.role})
                        </option>
                      ))}
                  </select>
                </div>
              </div>

              <div>
                <label
                  htmlFor="active-project-description"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Project Description
                </label>
                <textarea
                  id="active-project-description"
                  rows={3}
                  readOnly={!canEditProjectSettings}
                  value={projectDescription}
                  onChange={(e) => setProjectDescription(e.target.value)}
                  placeholder="Brief overview of the project's scope, goals, and key deliverables..."
                  className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600 read-only:bg-slate-50 read-only:cursor-default"
                />
              </div>

              {canEditProjectSettings && (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs text-slate-500">
                    Updating the key prefix also re-prefixes existing user story IDs in this project.
                  </p>
                  <div className="flex items-center gap-2">
                    {projectDirty && (
                      <button
                        type="button"
                        onClick={() => {
                          setProjectName(activeProject.name);
                          setProjectKey(activeProject.key);
                          setProjectDescription(activeProject.description);
                          setProjectOwnerId(activeProject.ownerId ?? '');
                          setProjectAltOwnerId(activeProject.alternateOwnerId ?? '');
                        }}
                        className="px-3.5 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 rounded-lg"
                      >
                        Reset
                      </button>
                    )}
                    <button
                      type="submit"
                      disabled={!projectDirty || !projectName.trim() || !normalizedKey}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-brand-600 hover:bg-brand-700 disabled:bg-slate-300 disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap"
                    >
                      <Save className="w-3.5 h-3.5" />
                      Save Project Details
                    </button>
                  </div>
                </div>
              )}
            </form>

            {/* Project Deletion — Allowed only for Administrators and assigned Project Owners */}
            {canDeleteProject ? (
              <div className="px-5 py-3.5 bg-slate-50/70 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs text-slate-600">
                  Delete <span className="font-medium text-slate-900">{activeProject.name}</span> and
                  all its releases, stories, and dependencies. You can undo this change at any time.
                </div>

                <div className="shrink-0">
                  {confirmDeleteProject ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-medium text-red-700">
                        Delete {activeProject.name}?
                      </span>
                      <button
                        type="button"
                        onClick={handleDeleteActiveProject}
                        className="px-3 py-1.5 text-xs font-medium text-white bg-red-600 hover:bg-red-700 rounded-lg whitespace-nowrap"
                      >
                        Confirm Delete
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteProject(false)}
                        className="px-3 py-1.5 text-xs text-slate-600 hover:text-slate-900"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteProject(true)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-red-700 bg-white border border-red-200 hover:bg-red-50 rounded-lg transition-colors whitespace-nowrap"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Delete Project
                    </button>
                  )}
                </div>
              </div>
            ) : (
              currentUser?.accessRole === 'developer' && (
                <div className="px-5 py-3 bg-slate-50/70 border-t border-slate-200 text-xs text-slate-500">
                  Developers can edit stories, requirements, releases, and dependencies in assigned projects, but cannot delete projects.
                </div>
              )
            )}
          </>
        ) : (
          <div className="p-6 flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-slate-900">No active projects</p>
              <p className="text-xs text-slate-500 mt-0.5">
                {canCreateProject
                  ? 'Create a new project, or ask an Administrator to assign an existing project.'
                  : 'Ask an Administrator to assign you to a project.'}
              </p>
            </div>
            {canCreateProject && onOpenNewProject && (
              <button
                type="button"
                onClick={onOpenNewProject}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-brand-600 hover:bg-brand-700 rounded-lg whitespace-nowrap"
              >
                <FolderPlus className="w-3.5 h-3.5" />
                Create Project
              </button>
            )}
          </div>
        )}
      </section>

      {/* SQLite Requirements Database */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900">
              SQLite Requirements Database
            </h2>
            <p className="text-xs text-slate-500">
              Changes and undo/redo revisions are saved dynamically to the container SQLite database. Export HTML reports, CSVs, or JSON snapshots.
            </p>
          </div>
          <span className="text-xs font-mono tabular-nums text-slate-500">
            Last saved{' '}
            {new Date(store.db.lastSavedAt).toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
            })}
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 divide-x divide-y lg:divide-y-0 divide-slate-200 border-b border-slate-200">
          {[
            { label: 'Projects', value: store.db.projects.length },
            { label: 'Releases', value: store.db.releases.length },
            { label: 'Stories & Reqs', value: store.db.stories.length },
            { label: 'Dependencies', value: store.db.dependencies.length },
            { label: 'Tasks', value: totalTasks },
            { label: 'Subtasks', value: totalSubtasks },
            { label: 'Criteria', value: totalCriteria },
          ].map((stat) => (
            <div key={stat.label} className="p-4">
              <div className="text-xs text-slate-500">{stat.label}</div>
              <div className="mt-1 font-mono text-xl font-semibold text-slate-900 tabular-nums">
                {stat.value}
              </div>
            </div>
          ))}
        </div>

        <div className="p-5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={!activeProject}
              onClick={handleExportHtml}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-brand-600 hover:bg-brand-700 disabled:bg-slate-300 disabled:cursor-not-allowed rounded-lg whitespace-nowrap"
            >
              <FileCode2 className="w-3.5 h-3.5" />
              Export Interactive HTML Report
            </button>

            <button
              type="button"
              onClick={handleExport}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Export JSON Backup
            </button>

            {canImportFullWorkspace && (
              <>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="application/json,.json"
                  onChange={handleImport}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg whitespace-nowrap"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Import JSON Backup
                </button>
              </>
            )}

            {canEditContent && onOpenCsvImport && (
              <button
                type="button"
                disabled={!activeProject}
                onClick={() => onOpenCsvImport('stories')}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-45 disabled:cursor-not-allowed rounded-lg whitespace-nowrap"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-slate-500" />
                Import CSV
              </button>
            )}

            <button
              type="button"
              disabled={!activeProject}
              onClick={() => {
                if (!activeProject) return;
                const file = downloadStoriesCsv(
                  activeProject,
                  store.projectStories,
                  store.projectReleases,
                  store.db.teamMembers,
                  store.projectDependencies,
                  store.projectDomainHierarchy.byStoryId
                );
                setFeedback({ type: 'ok', text: `Exported stories CSV (${file}).` });
              }}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-45 disabled:cursor-not-allowed rounded-lg whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Stories CSV
            </button>

            <button
              type="button"
              disabled={!activeProject}
              onClick={() => {
                if (!activeProject) return;
                const file = downloadDependenciesCsv(
                  activeProject,
                  store.projectDependencies,
                  store.projectReleases,
                  store.db.teamMembers,
                  store.projectStories
                );
                setFeedback({ type: 'ok', text: `Exported dependencies CSV (${file}).` });
              }}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-45 disabled:cursor-not-allowed rounded-lg whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Dependencies CSV
            </button>
          </div>

          {(canDeleteAllProjects || canResetWorkspace) && (
            <div className="flex flex-wrap items-center gap-2">
              {canDeleteAllProjects &&
                store.db.projects.length > 0 &&
                (confirmDeleteAllProjects ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-medium text-red-700">
                      Delete all {store.db.projects.length} active{' '}
                      {store.db.projects.length === 1 ? 'project' : 'projects'}?
                    </span>
                    <button
                      type="button"
                      onClick={handleDeleteAllProjects}
                      className="px-3 py-1.5 text-xs font-medium text-white bg-red-600 hover:bg-red-700 rounded-lg whitespace-nowrap"
                    >
                      Confirm Delete All
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteAllProjects(false)}
                      className="px-3 py-1.5 text-xs text-slate-600 hover:text-slate-900"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmDeleteAllProjects(true);
                      setConfirmReset(false);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-red-700 bg-white border border-red-200 hover:bg-red-50 rounded-lg whitespace-nowrap"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Delete All Projects ({store.db.projects.length})
                  </button>
                ))}

              {canResetWorkspace &&
                (confirmReset ? (
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-red-700">
                      Replace all data with sample project?
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        store.resetDatabase();
                        setConfirmReset(false);
                        setFeedback({
                          type: 'ok',
                          text: 'Workspace reset to initial sample dataset.',
                        });
                      }}
                      className="px-3 py-1.5 text-xs font-medium text-white bg-red-600 hover:bg-red-700 rounded-lg whitespace-nowrap"
                    >
                      Confirm Reset
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmReset(false)}
                      className="px-3 py-1.5 text-xs text-slate-600 hover:text-slate-900"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmReset(true);
                      setConfirmDeleteAllProjects(false);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-600 hover:text-red-700 rounded-lg whitespace-nowrap"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Reset Sample Data
                  </button>
                ))}
            </div>
          )}
        </div>
      </section>

      {/* Change Audit Log & Undo History */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900 flex items-center gap-2">
              <History className="w-4 h-4 text-slate-500" />
              Change Audit Log
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Chronological record of workspace edits saved in SQLite.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!store.isReadOnly && (
              <>
                <button
                  type="button"
                  disabled={!store.canUndo}
                  onClick={() => {
                    const res = store.undo(1);
                    if (res) {
                      setFeedback({ type: 'ok', text: `Undid: ${res.label}` });
                    }
                  }}
                  title={store.lastUndoLabel ? `Undo: ${store.lastUndoLabel}` : 'Nothing to undo'}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed rounded-lg"
                >
                  <Undo2 className="w-3.5 h-3.5" />
                  Undo ({store.undoCount})
                </button>
                <button
                  type="button"
                  disabled={!store.canRedo}
                  onClick={() => {
                    const res = store.redo(1);
                    if (res) {
                      setFeedback({ type: 'ok', text: `Redid: ${res.label}` });
                    }
                  }}
                  title={store.nextRedoLabel ? `Redo: ${store.nextRedoLabel}` : 'Nothing to redo'}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed rounded-lg"
                >
                  <Redo2 className="w-3.5 h-3.5" />
                  Redo ({store.redoCount})
                </button>
              </>
            )}
            {store.permissions.isAdmin && store.auditLog.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  store.clearAuditLog();
                  setFeedback({ type: 'ok', text: 'Cleared change audit log.' });
                }}
                className="px-2.5 py-1.5 text-xs font-medium text-slate-500 hover:text-red-700 rounded-lg"
              >
                Clear Log
              </button>
            )}
          </div>
        </div>

        {/* Filter Bar */}
        <div className="px-5 py-3 bg-slate-50/70 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={auditSearch}
              onChange={(e) => setAuditSearch(e.target.value)}
              placeholder="Search audit entries..."
              className="px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600 w-56"
            />
            <select
              aria-label="Filter audit log by entity type"
              value={auditEntityFilter}
              onChange={(e) => setAuditEntityFilter(e.target.value as 'all' | AuditEntityType)}
              className="px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:ring-2 focus:ring-brand-600"
            >
              <option value="all">All Entities</option>
              <option value="story">Stories</option>
              <option value="dependency">Dependencies</option>
              <option value="release">Releases</option>
              <option value="project">Projects</option>
              <option value="team">Team</option>
              <option value="workspace">Workspace</option>
            </select>
          </div>
          <span className="text-xs font-mono tabular-nums text-slate-500">
            {filteredAuditLog.length} of {store.auditLog.length} entries
          </span>
        </div>

        {filteredAuditLog.length === 0 ? (
          <div className="px-5 py-8 text-center text-xs text-slate-400">
            {store.auditLog.length === 0
              ? 'No edits logged yet. Changes to stories, dependencies, releases, and projects will appear here automatically.'
              : 'No audit log entries match your current filter.'}
          </div>
        ) : (
          <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
            {filteredAuditLog.slice(0, 100).map((entry) => {
              const actionColor =
                entry.action === 'delete'
                  ? 'text-red-700'
                  : entry.action === 'create' || entry.action === 'import'
                  ? 'text-emerald-700'
                  : entry.action === 'undo' || entry.action === 'redo'
                  ? 'text-brand-700'
                  : 'text-slate-600';

              return (
                <div
                  key={entry.id}
                  className="px-5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs hover:bg-slate-50/70"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span
                        className={`font-mono text-[11px] uppercase font-semibold ${actionColor}`}
                      >
                        {entry.action}
                      </span>
                      {entry.entityCode && (
                        <span className="font-mono font-semibold text-slate-700">
                          {entry.entityCode}
                        </span>
                      )}
                      <span className="text-slate-900">{entry.summary}</span>
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-500">
                      {entry.actorName}
                      {entry.projectName ? ` · ${entry.projectName}` : ''}
                    </div>
                  </div>
                  <span className="font-mono text-[11px] tabular-nums text-slate-400 shrink-0">
                    {new Date(entry.timestamp).toLocaleString([], {
                      month: 'short',
                      day: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
