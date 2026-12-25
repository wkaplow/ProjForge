import {
  Download,
  FileCode2,
  FileSpreadsheet,
  FolderPlus,
  History,
  Redo2,
  RotateCcw,
  Save,
  Trash2,
  Undo2,
  Upload,
  UserPlus,
} from 'lucide-react';
import { ChangeEvent, FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { WorkspaceStore } from '../store/useWorkspaceStore';
import { AuditEntityType } from '../types/requirements';
import { downloadDependenciesCsv, downloadStoriesCsv } from '../utils/csvTransfer';
import { downloadProjectHtmlReport } from '../utils/exportProjectHtml';
import { Avatar } from './Avatar';
import { CsvImportTarget } from './CsvImportModal';

interface TeamAndDataViewProps {
  store: WorkspaceStore;
  onProjectDeleted?: () => void;
  onOpenNewProject?: () => void;
  onOpenCsvImport?: (target: CsvImportTarget) => void;
}

export function TeamAndDataView({
  store,
  onProjectDeleted,
  onOpenNewProject,
  onOpenCsvImport,
}: TeamAndDataViewProps) {
  const activeProject = store.activeProject;
  const [projectName, setProjectName] = useState(activeProject?.name ?? '');
  const [projectKey, setProjectKey] = useState(activeProject?.key ?? '');
  const [projectDescription, setProjectDescription] = useState(activeProject?.description ?? '');
  const [projectOwnerId, setProjectOwnerId] = useState<string>(activeProject?.ownerId ?? '');
  const [projectAltOwnerId, setProjectAltOwnerId] = useState<string>(
    activeProject?.alternateOwnerId ?? ''
  );
  const [confirmDeleteProject, setConfirmDeleteProject] = useState(false);
  const [confirmDeleteAllProjects, setConfirmDeleteAllProjects] = useState(false);
  const [name, setName] = useState('');
  const [role, setRole] = useState('');
  const [email, setEmail] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [auditEntityFilter, setAuditEntityFilter] = useState<'all' | AuditEntityType>('all');
  const [auditSearch, setAuditSearch] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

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
    if (!activeProject || !projectName.trim() || !normalizedKey) return;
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
    if (!activeProject) return;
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

  const handleAddMember = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    store.addTeamMember(name, role || 'Product Contributor', email);
    setName('');
    setRole('');
    setEmail('');
    setFeedback({ type: 'ok', text: 'Team member added to workspace directory.' });
  };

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
    if (!file) return;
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

  return (
    <div className="space-y-6 max-w-5xl">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
          Team &amp; Workspace Database
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Manage project contributors, switch active user context, and back up or restore your requirements database.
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
            className="text-xs underline ml-4"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Active Project Details */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900">
              Active Project Details
            </h2>
            <p className="text-xs text-slate-500">
              Update the name, key prefix, and description displayed across the workspace and exported HTML reports.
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
                    value={projectName}
                    onChange={(e) => setProjectName(e.target.value)}
                    className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600"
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
                    maxLength={5}
                    value={projectKey}
                    onChange={(e) =>
                      setProjectKey(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))
                    }
                    placeholder="PRJ"
                    className="w-full px-3 py-2 text-sm font-mono uppercase text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600"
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
                    value={projectOwnerId}
                    onChange={(e) => {
                      const nextOwner = e.target.value;
                      setProjectOwnerId(nextOwner);
                      if (projectAltOwnerId === nextOwner) {
                        setProjectAltOwnerId('');
                      }
                    }}
                    className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600"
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
                    value={projectAltOwnerId}
                    onChange={(e) => setProjectAltOwnerId(e.target.value)}
                    className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600"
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
                  value={projectDescription}
                  onChange={(e) => setProjectDescription(e.target.value)}
                  placeholder="Brief overview of the project's scope, goals, and key deliverables..."
                  className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600"
                />
              </div>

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
            </form>

            {/* Project Deletion */}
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
          </>
        ) : (
          <div className="p-6 flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-slate-900">No active projects</p>
              <p className="text-xs text-slate-500 mt-0.5">
                Create a new project, import a JSON backup, or use Undo to restore deleted projects.
              </p>
            </div>
            {onOpenNewProject && (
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

      {/* Team Directory */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200">
          <h2 className="font-display text-base font-bold text-slate-900">Team Members</h2>
          <p className="text-xs text-slate-500">
            Assign stories, tasks, and subtasks to team members across projects.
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
                        <span className="text-xs font-normal text-brand-700">
                          · Active user
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-500">
                      {member.role}
                      {member.email ? ` · ${member.email}` : ''}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {!isCurrent && (
                    <button
                      type="button"
                      onClick={() => store.setActiveMember(member.id)}
                      className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg whitespace-nowrap"
                    >
                      Act as user
                    </button>
                  )}
                  {store.db.teamMembers.length > 1 && (
                    <button
                      type="button"
                      onClick={() => store.removeTeamMember(member.id)}
                      className="p-1.5 text-slate-400 hover:text-red-600 rounded-md"
                      aria-label={`Remove ${member.name}`}
                      title="Remove member"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <form
          onSubmit={handleAddMember}
          className="px-5 py-4 bg-slate-50/70 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-4 gap-2.5"
        >
          <input
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Full name"
            className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600"
          />
          <input
            type="text"
            value={role}
            onChange={(e) => setRole(e.target.value)}
            placeholder="Role (e.g., Backend Engineer)"
            className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600"
          />
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Email (optional)"
            className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600"
          />
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg whitespace-nowrap"
          >
            <UserPlus className="w-3.5 h-3.5" />
            Add Member
          </button>
        </form>
      </section>

      {/* Local Database Management */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900">
              {store.storageEngine === 'sqlite'
                ? 'SQLite Requirements Database'
                : 'Local Requirements Database'}
            </h2>
            <p className="text-xs text-slate-500">
              {store.storageEngine === 'sqlite'
                ? 'Changes and undo/redo revisions are saved dynamically to the container SQLite database. Export JSON snapshots to back up or share across environments.'
                : 'Automatically persisted in browser storage. Export JSON snapshots to share across your team.'}
            </p>
          </div>
          <span className="text-xs font-mono tabular-nums text-slate-500">
            Last saved {new Date(store.db.lastSavedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 divide-x divide-y lg:divide-y-0 divide-slate-200 border-b border-slate-200">
          {[
            { label: 'Projects', value: store.db.projects.length },
            { label: 'Releases', value: store.db.releases.length },
            { label: 'User Stories', value: store.db.stories.length },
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

            {onOpenCsvImport && (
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

          <div className="flex flex-wrap items-center gap-2">
            {store.db.projects.length > 0 &&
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

            {confirmReset ? (
              <div className="flex items-center gap-2">
                <span className="text-xs text-red-700">Replace all data with sample project?</span>
                <button
                  type="button"
                  onClick={() => {
                    store.resetDatabase();
                    setConfirmReset(false);
                    setFeedback({ type: 'ok', text: 'Workspace reset to initial sample dataset.' });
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
            )}
          </div>
        </div>
      </section>

      {/* Local Change Audit Log & Undo History */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900 flex items-center gap-2">
              <History className="w-4 h-4 text-slate-500" />
              Local Change Audit Log
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Chronological record of workspace edits stored locally. Use Undo/Redo (Ctrl/Cmd+Z) to step through session changes.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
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
            {store.auditLog.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  store.clearAuditLog();
                  setFeedback({ type: 'ok', text: 'Cleared local change audit log.' });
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
                      <span className={`font-mono text-[11px] uppercase font-semibold ${actionColor}`}>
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
