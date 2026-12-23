import {
  BarChart3,
  Briefcase,
  Calendar,
  Columns3,
  Database,
  FolderPlus,
  GanttChart,
  Layers,
  Link2,
  ListChecks,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  DependencyItem,
  Project,
  Release,
  TeamMember,
  UserStory,
  WorkspaceView,
} from '../types/requirements';
import { TenicaLogo } from './BrandMark';

interface SidebarProps {
  projects: Project[];
  activeProject: Project;
  teamMembers: TeamMember[];
  canDeleteActiveProject: boolean;
  releases: Release[];
  stories: UserStory[];
  dependencies: DependencyItem[];
  activeView: WorkspaceView;
  selectedReleaseFilter: string | null;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onSelectProject: (projectId: string) => void;
  onUpdateProject: (patch: {
    name: string;
    key: string;
    description: string;
    ownerId: string | null;
    alternateOwnerId: string | null;
  }) => void;
  onDeleteProject: (projectId: string) => void;
  onOpenNewProject: () => void;
  onSelectView: (view: WorkspaceView) => void;
  onJumpToRelease: (releaseId: string) => void;
  onOpenNewRelease: () => void;
}

export function Sidebar({
  projects,
  activeProject,
  teamMembers,
  canDeleteActiveProject,
  releases,
  stories,
  dependencies,
  activeView,
  selectedReleaseFilter,
  mobileOpen,
  onCloseMobile,
  onSelectProject,
  onUpdateProject,
  onDeleteProject,
  onOpenNewProject,
  onSelectView,
  onJumpToRelease,
  onOpenNewRelease,
}: SidebarProps) {
  const [editingProject, setEditingProject] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [draftName, setDraftName] = useState(activeProject.name);
  const [draftKey, setDraftKey] = useState(activeProject.key);
  const [draftDescription, setDraftDescription] = useState(activeProject.description);
  const [draftOwnerId, setDraftOwnerId] = useState<string>(activeProject.ownerId ?? '');
  const [draftAltOwnerId, setDraftAltOwnerId] = useState<string>(
    activeProject.alternateOwnerId ?? ''
  );

  useEffect(() => {
    setEditingProject(false);
    setConfirmDelete(false);
    setDraftName(activeProject.name);
    setDraftKey(activeProject.key);
    setDraftDescription(activeProject.description);
    setDraftOwnerId(activeProject.ownerId ?? '');
    setDraftAltOwnerId(activeProject.alternateOwnerId ?? '');
  }, [
    activeProject.id,
    activeProject.name,
    activeProject.key,
    activeProject.description,
    activeProject.ownerId,
    activeProject.alternateOwnerId,
  ]);

  const ownerMember = teamMembers.find((m) => m.id === activeProject.ownerId) ?? null;
  const altOwnerMember = teamMembers.find((m) => m.id === activeProject.alternateOwnerId) ?? null;

  const startEditingProject = () => {
    setDraftName(activeProject.name);
    setDraftKey(activeProject.key);
    setDraftDescription(activeProject.description);
    setDraftOwnerId(activeProject.ownerId ?? '');
    setDraftAltOwnerId(activeProject.alternateOwnerId ?? '');
    setConfirmDelete(false);
    setEditingProject(true);
  };

  const handleSaveProject = () => {
    if (!draftName.trim() || !draftKey.trim()) return;
    const resolvedOwner = draftOwnerId || null;
    const resolvedAlt =
      draftAltOwnerId && draftAltOwnerId !== resolvedOwner ? draftAltOwnerId : null;
    onUpdateProject({
      name: draftName,
      key: draftKey,
      description: draftDescription,
      ownerId: resolvedOwner,
      alternateOwnerId: resolvedAlt,
    });
    setEditingProject(false);
    setConfirmDelete(false);
  };

  const handleCancelProject = () => {
    setDraftName(activeProject.name);
    setDraftKey(activeProject.key);
    setDraftDescription(activeProject.description);
    setDraftOwnerId(activeProject.ownerId ?? '');
    setDraftAltOwnerId(activeProject.alternateOwnerId ?? '');
    setConfirmDelete(false);
    setEditingProject(false);
  };
  const navItems: Array<{
    id: WorkspaceView;
    label: string;
    icon: typeof BarChart3;
    count?: number;
  }> = [
    { id: 'dashboard', label: 'Dashboard', icon: BarChart3 },
    { id: 'requirements', label: 'Requirements', icon: ListChecks, count: stories.length },
    { id: 'dependencies', label: 'Dependencies', icon: Link2, count: dependencies.length },
    { id: 'releases', label: 'Release Planner', icon: Layers, count: releases.length },
    { id: 'calendar', label: 'Release Calendar', icon: Calendar },
    { id: 'kanban', label: 'Kanban Board', icon: Columns3, count: stories.length },
    { id: 'timeline', label: 'Timeline', icon: GanttChart },
    { id: 'portfolio', label: 'Portfolio & Workload', icon: Briefcase, count: projects.length },
    { id: 'team', label: 'Team & Database', icon: Database },
  ];

  const sidebarContent = (
    <div className="flex flex-col h-full bg-white border-r border-slate-200 border-t-[3px] border-t-brand-600 w-64 shrink-0">
      {/* TENICA Global Solutions Brand Lockup */}
      <div className="h-14 px-4 flex items-center justify-between gap-2 border-b border-slate-200">
        <button
          type="button"
          onClick={() => {
            onSelectView('dashboard');
            onCloseMobile();
          }}
          className="inline-flex items-center gap-2.5 min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 rounded"
          title="TENICA Global Solutions — ProjForge"
        >
          <TenicaLogo className="h-7 w-auto" />
          <span className="h-5 w-px bg-slate-200 shrink-0" aria-hidden="true" />
          <span className="font-display text-sm font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            ProjForge
          </span>
        </button>
        <button
          type="button"
          onClick={onCloseMobile}
          className="lg:hidden p-1.5 text-slate-500 hover:text-slate-900 rounded-md"
          aria-label="Close navigation"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Project Switcher */}
      <div className="px-4 py-4 border-b border-slate-200">
        <div className="flex items-center justify-between mb-1.5">
          <label
            htmlFor="project-switcher"
            className="text-xs font-medium text-slate-500"
          >
            Active Project
          </label>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={startEditingProject}
              className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap shrink-0"
              title="Edit active project details"
            >
              <Pencil className="w-3 h-3" />
              Edit
            </button>
            <button
              type="button"
              onClick={() => {
                onOpenNewProject();
                onCloseMobile();
              }}
              className="inline-flex items-center gap-1 text-xs font-medium text-brand-600 hover:text-brand-700 whitespace-nowrap shrink-0"
            >
              <FolderPlus className="w-3.5 h-3.5" />
              New
            </button>
          </div>
        </div>
        <select
          id="project-switcher"
          value={activeProject.id}
          onChange={(e) => onSelectProject(e.target.value)}
          className="w-full px-2.5 py-2 text-sm font-medium text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600 focus:border-brand-600"
        >
          {projects.map((proj) => (
            <option key={proj.id} value={proj.id}>
              {proj.key} — {proj.name}
            </option>
          ))}
        </select>

        {editingProject ? (
          <div className="mt-2.5 space-y-2">
            <div className="grid grid-cols-[minmax(0,1fr)_68px] gap-1.5">
              <input
                type="text"
                value={draftName}
                onChange={(e) => setDraftName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    e.preventDefault();
                    handleCancelProject();
                  } else if (e.key === 'Enter') {
                    e.preventDefault();
                    handleSaveProject();
                  }
                }}
                placeholder="Project name"
                aria-label="Active project name"
                className="w-full px-2 py-1.5 text-xs font-medium text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600"
              />
              <input
                type="text"
                maxLength={5}
                value={draftKey}
                onChange={(e) =>
                  setDraftKey(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))
                }
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    e.preventDefault();
                    handleCancelProject();
                  } else if (e.key === 'Enter') {
                    e.preventDefault();
                    handleSaveProject();
                  }
                }}
                placeholder="KEY"
                aria-label="Active project key prefix"
                title="Key prefix (up to 5 letters/numbers)"
                className="w-full px-2 py-1.5 text-xs font-mono uppercase text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600"
              />
            </div>

            <div className="space-y-1.5">
              <div>
                <label className="block text-[10px] font-medium text-slate-500 mb-0.5">
                  Owner
                </label>
                <select
                  value={draftOwnerId}
                  onChange={(e) => {
                    const nextOwner = e.target.value;
                    setDraftOwnerId(nextOwner);
                    if (draftAltOwnerId === nextOwner) setDraftAltOwnerId('');
                  }}
                  aria-label="Project owner"
                  className="w-full px-2 py-1 text-xs text-slate-800 bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-brand-600"
                >
                  <option value="">Unassigned</option>
                  {teamMembers.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-medium text-slate-500 mb-0.5">
                  Alternative Owner
                </label>
                <select
                  value={draftAltOwnerId}
                  onChange={(e) => setDraftAltOwnerId(e.target.value)}
                  aria-label="Alternative project owner"
                  className="w-full px-2 py-1 text-xs text-slate-800 bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-brand-600"
                >
                  <option value="">None</option>
                  {teamMembers
                    .filter((m) => m.id !== draftOwnerId)
                    .map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                </select>
              </div>
            </div>

            <textarea
              rows={3}
              autoFocus
              value={draftDescription}
              onChange={(e) => setDraftDescription(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.preventDefault();
                  handleCancelProject();
                } else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                  e.preventDefault();
                  handleSaveProject();
                }
              }}
              placeholder="Describe the project's scope and goals..."
              aria-label="Active project description"
              className="w-full px-2.5 py-1.5 text-xs text-slate-800 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600 resize-none"
            />

            <div className="flex items-center justify-between gap-1.5 pt-0.5">
              {canDeleteActiveProject && projects.length > 1 ? (
                confirmDelete ? (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        onDeleteProject(activeProject.id);
                        setConfirmDelete(false);
                        setEditingProject(false);
                      }}
                      className="px-2 py-1 text-[11px] font-medium text-white bg-red-600 hover:bg-red-700 rounded-md whitespace-nowrap"
                    >
                      Delete {activeProject.key}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(false)}
                      className="px-1.5 py-1 text-[11px] text-slate-500 hover:text-slate-900"
                    >
                      No
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    className="inline-flex items-center gap-1 px-1.5 py-1 text-[11px] font-medium text-red-600 hover:text-red-700 hover:bg-red-50 rounded-md whitespace-nowrap"
                    title="Delete active project"
                  >
                    <Trash2 className="w-3 h-3" />
                    Delete
                  </button>
                )
              ) : (
                <span />
              )}

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleCancelProject}
                  className="px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:text-slate-900 rounded-md"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={!draftName.trim() || !draftKey.trim()}
                  onClick={handleSaveProject}
                  className="px-2.5 py-1 text-[11px] font-medium text-white bg-brand-600 hover:bg-brand-700 disabled:bg-slate-300 disabled:cursor-not-allowed rounded-md"
                >
                  Save
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="mt-2 space-y-1.5">
            <button
              type="button"
              onClick={startEditingProject}
              className="w-full text-left group rounded-md px-1 -mx-1 py-0.5 hover:bg-slate-50 transition-colors"
              title="Click to edit active project details"
            >
              {activeProject.description ? (
                <p className="text-xs text-slate-500 group-hover:text-slate-700 leading-relaxed line-clamp-3">
                  {activeProject.description}
                </p>
              ) : (
                <p className="text-xs text-slate-400 group-hover:text-slate-600 italic">
                  Add project description...
                </p>
              )}
            </button>
            <div className="text-[11px] text-slate-500 leading-snug">
              <span>
                Owner:{' '}
                <span className="font-medium text-slate-700">
                  {ownerMember ? ownerMember.name : 'Unassigned'}
                </span>
              </span>
              {altOwnerMember && (
                <>
                  {' '}
                  <span aria-hidden="true">·</span> Alt:{' '}
                  <span className="font-medium text-slate-700">{altOwnerMember.name}</span>
                </>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Primary Workspace Navigation */}
      <nav className="px-3 py-4 space-y-1" aria-label="Workspace navigation">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectView(item.id);
                onCloseMobile();
              }}
              className={`w-full flex items-center justify-between px-3 py-2 text-sm rounded-lg transition-colors whitespace-nowrap ${
                isActive
                  ? 'bg-brand-600 text-white font-medium'
                  : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900 font-normal'
              }`}
            >
              <span className="inline-flex items-center gap-2.5 min-w-0">
                <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-white' : 'text-slate-400'}`} />
                <span className="truncate">{item.label}</span>
              </span>
              {typeof item.count === 'number' && (
                <span
                  className={`text-xs font-mono tabular-nums ${
                    isActive ? 'text-brand-100' : 'text-slate-400'
                  }`}
                >
                  {item.count}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Releases Quick Access */}
      <div className="px-4 py-4 border-t border-slate-200 flex-1 overflow-y-auto">
        <div className="flex items-center justify-between mb-2.5">
          <span className="text-xs font-medium text-slate-500">Releases</span>
          <button
            type="button"
            onClick={() => {
              onOpenNewRelease();
              onCloseMobile();
            }}
            className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-brand-600 whitespace-nowrap shrink-0"
            title="Create release"
          >
            <Plus className="w-3.5 h-3.5" />
            Add
          </button>
        </div>

        {releases.length === 0 ? (
          <p className="text-xs text-slate-400 py-2">
            No releases scheduled yet.
          </p>
        ) : (
          <ul className="space-y-1">
            {releases.map((rel) => {
              const relStories = stories.filter((s) => s.releaseId === rel.id);
              const doneStories = relStories.filter((s) => s.status === 'done').length;
              const pct =
                relStories.length > 0
                  ? Math.round((doneStories / relStories.length) * 100)
                  : 0;
              const isSelected =
                activeView === 'requirements' && selectedReleaseFilter === rel.id;

              return (
                <li key={rel.id}>
                  <button
                    type="button"
                    onClick={() => {
                      onJumpToRelease(rel.id);
                      onCloseMobile();
                    }}
                    className={`w-full text-left px-2.5 py-2 rounded-lg transition-colors ${
                      isSelected
                        ? 'bg-brand-50 text-brand-900'
                        : 'hover:bg-slate-100 text-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold truncate">
                        <span className="font-mono">{rel.version}</span>{' '}
                        <span className="font-normal text-slate-500">·</span>{' '}
                        {rel.name}
                      </span>
                      <span className="text-[11px] font-mono tabular-nums text-slate-500 shrink-0">
                        {pct}%
                      </span>
                    </div>
                    <div className="mt-1.5 h-1 w-full bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-brand-600 transition-all duration-200"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* Subtle Footer Attribution */}
      <div className="px-4 py-3 border-t border-slate-200 text-[11px] text-slate-500">
        TENICA Global Solutions · ProjForge
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:flex h-screen sticky top-0 shrink-0">{sidebarContent}</aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 flex h-full">{sidebarContent}</div>
        </div>
      )}
    </>
  );
}
