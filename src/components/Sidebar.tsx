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
  activeProject: Project | null;
  teamMembers: TeamMember[];
  canCreateProject: boolean;
  canEditActiveProject: boolean;
  canEditActiveProjectSettings: boolean;
  canDeleteActiveProject: boolean;
  canDeleteAllProjects: boolean;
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
  onDeleteAllProjects: () => void;
  onOpenNewProject: () => void;
  onSelectView: (view: WorkspaceView) => void;
  onJumpToRelease: (releaseId: string) => void;
  onOpenNewRelease: () => void;
}

export function Sidebar({
  projects,
  activeProject,
  teamMembers,
  canCreateProject,
  canEditActiveProject,
  canEditActiveProjectSettings,
  canDeleteActiveProject,
  canDeleteAllProjects,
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
  onDeleteAllProjects,
  onOpenNewProject,
  onSelectView,
  onJumpToRelease,
  onOpenNewRelease,
}: SidebarProps) {
  const [editingProject, setEditingProject] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmDeleteAll, setConfirmDeleteAll] = useState(false);
  const [draftName, setDraftName] = useState(activeProject?.name ?? '');
  const [draftKey, setDraftKey] = useState(activeProject?.key ?? '');
  const [draftDescription, setDraftDescription] = useState(activeProject?.description ?? '');
  const [draftOwnerId, setDraftOwnerId] = useState<string>(activeProject?.ownerId ?? '');
  const [draftAltOwnerId, setDraftAltOwnerId] = useState<string>(
    activeProject?.alternateOwnerId ?? ''
  );

  useEffect(() => {
    setEditingProject(false);
    setConfirmDelete(false);
    setConfirmDeleteAll(false);
    setDraftName(activeProject?.name ?? '');
    setDraftKey(activeProject?.key ?? '');
    setDraftDescription(activeProject?.description ?? '');
    setDraftOwnerId(activeProject?.ownerId ?? '');
    setDraftAltOwnerId(activeProject?.alternateOwnerId ?? '');
  }, [
    activeProject?.id,
    activeProject?.name,
    activeProject?.key,
    activeProject?.description,
    activeProject?.ownerId,
    activeProject?.alternateOwnerId,
  ]);

  const ownerMember = activeProject
    ? teamMembers.find((m) => m.id === activeProject.ownerId) ?? null
    : null;
  const altOwnerMember = activeProject
    ? teamMembers.find((m) => m.id === activeProject.alternateOwnerId) ?? null
    : null;

  const startEditingProject = () => {
    if (!activeProject || !canEditActiveProjectSettings) return;
    setDraftName(activeProject.name);
    setDraftKey(activeProject.key);
    setDraftDescription(activeProject.description);
    setDraftOwnerId(activeProject.ownerId ?? '');
    setDraftAltOwnerId(activeProject.alternateOwnerId ?? '');
    setConfirmDelete(false);
    setConfirmDeleteAll(false);
    setEditingProject(true);
  };

  const handleSaveProject = () => {
    if (!activeProject || !draftName.trim() || !draftKey.trim()) return;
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
    setConfirmDeleteAll(false);
  };

  const handleCancelProject = () => {
    setDraftName(activeProject?.name ?? '');
    setDraftKey(activeProject?.key ?? '');
    setDraftDescription(activeProject?.description ?? '');
    setDraftOwnerId(activeProject?.ownerId ?? '');
    setDraftAltOwnerId(activeProject?.alternateOwnerId ?? '');
    setConfirmDelete(false);
    setConfirmDeleteAll(false);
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
    { id: 'team', label: 'Users & Database', icon: Database },
  ];

  const sidebarContent = (
    <div className="flex flex-col h-full bg-black text-neutral-100 border-r border-neutral-800 border-t-[3px] border-t-brand-600 w-64 shrink-0">
      {/* TENICA Global Solutions Brand Lockup */}
      <div className="h-14 px-4 flex items-center justify-between gap-2 bg-white text-slate-900 border-b border-slate-200 shrink-0">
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
      <div className="px-4 py-4 bg-black border-b border-neutral-800">
        <div className="flex items-center justify-between mb-1.5">
          <label
            htmlFor="project-switcher"
            className="text-xs font-medium text-neutral-400"
          >
            Active Project
          </label>
          <div className="flex items-center gap-2 shrink-0">
            {activeProject && canEditActiveProjectSettings && (
              <button
                type="button"
                onClick={startEditingProject}
                className="inline-flex items-center gap-1 text-xs font-medium text-neutral-300 hover:text-white whitespace-nowrap shrink-0 transition-colors"
                title="Edit active project details"
              >
                <Pencil className="w-3 h-3" />
                Edit
              </button>
            )}
            {canCreateProject && (
              <button
                type="button"
                onClick={() => {
                  onOpenNewProject();
                  onCloseMobile();
                }}
                className="inline-flex items-center gap-1 text-xs font-medium text-brand-400 hover:text-brand-300 whitespace-nowrap shrink-0 transition-colors"
              >
                <FolderPlus className="w-3.5 h-3.5" />
                New
              </button>
            )}
          </div>
        </div>

        {activeProject ? (
          <>
            <select
              id="project-switcher"
              value={activeProject.id}
              onChange={(e) => onSelectProject(e.target.value)}
              className="w-full px-2.5 py-2 text-sm font-medium text-white bg-neutral-900 border border-neutral-800 hover:border-neutral-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-500 focus:border-brand-500 [color-scheme:dark]"
            >
              {projects.map((proj) => (
                <option key={proj.id} value={proj.id} className="bg-neutral-900 text-white">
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
                    className="w-full px-2 py-1.5 text-xs font-medium text-white placeholder:text-neutral-500 bg-neutral-900 border border-neutral-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-500"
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
                    className="w-full px-2 py-1.5 text-xs font-mono uppercase text-white placeholder:text-neutral-500 bg-neutral-900 border border-neutral-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-500"
                  />
                </div>

                <div className="space-y-1.5">
                  <div>
                    <label className="block text-[10px] font-medium text-neutral-400 mb-0.5">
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
                      className="w-full px-2 py-1 text-xs text-white bg-neutral-900 border border-neutral-700 rounded-md focus:outline-none focus:ring-2 focus:ring-brand-500 [color-scheme:dark]"
                    >
                      <option value="" className="bg-neutral-900 text-white">
                        Unassigned
                      </option>
                      {teamMembers.map((m) => (
                        <option key={m.id} value={m.id} className="bg-neutral-900 text-white">
                          {m.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] font-medium text-neutral-400 mb-0.5">
                      Alternative Owner
                    </label>
                    <select
                      value={draftAltOwnerId}
                      onChange={(e) => setDraftAltOwnerId(e.target.value)}
                      aria-label="Alternative project owner"
                      className="w-full px-2 py-1 text-xs text-white bg-neutral-900 border border-neutral-700 rounded-md focus:outline-none focus:ring-2 focus:ring-brand-500 [color-scheme:dark]"
                    >
                      <option value="" className="bg-neutral-900 text-white">
                        None
                      </option>
                      {teamMembers
                        .filter((m) => m.id !== draftOwnerId)
                        .map((m) => (
                          <option key={m.id} value={m.id} className="bg-neutral-900 text-white">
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
                  className="w-full px-2.5 py-1.5 text-xs text-white placeholder:text-neutral-500 bg-neutral-900 border border-neutral-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-500 resize-none"
                />

                <div className="flex items-center justify-between gap-1.5 pt-0.5">
                  {canDeleteActiveProject ? (
                    confirmDelete ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            onDeleteProject(activeProject.id);
                            setConfirmDelete(false);
                            setConfirmDeleteAll(false);
                            setEditingProject(false);
                          }}
                          className="px-2 py-1 text-[11px] font-medium text-white bg-red-600 hover:bg-red-700 rounded-md whitespace-nowrap"
                        >
                          Delete {activeProject.key}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDelete(false)}
                          className="px-1.5 py-1 text-[11px] text-neutral-400 hover:text-white"
                        >
                          No
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmDelete(true);
                          setConfirmDeleteAll(false);
                        }}
                        className="inline-flex items-center gap-1 px-1.5 py-1 text-[11px] font-medium text-red-400 hover:text-red-300 hover:bg-red-950/60 rounded-md whitespace-nowrap"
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
                      className="px-2.5 py-1 text-[11px] font-medium text-neutral-400 hover:text-white rounded-md"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={!draftName.trim() || !draftKey.trim()}
                      onClick={handleSaveProject}
                      className="px-2.5 py-1 text-[11px] font-medium text-white bg-brand-600 hover:bg-brand-500 disabled:bg-neutral-800 disabled:text-neutral-500 disabled:cursor-not-allowed rounded-md"
                    >
                      Save
                    </button>
                  </div>
                </div>

                {canDeleteAllProjects && projects.length > 1 && (
                  <div className="pt-2 border-t border-neutral-800 flex items-center justify-between gap-1.5">
                    {confirmDeleteAll ? (
                      <div className="flex items-center justify-between w-full gap-1.5">
                        <span className="text-[11px] text-red-400">
                          Delete all {projects.length}?
                        </span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              onDeleteAllProjects();
                              setConfirmDeleteAll(false);
                              setConfirmDelete(false);
                              setEditingProject(false);
                            }}
                            className="px-2 py-1 text-[11px] font-medium text-white bg-red-600 hover:bg-red-700 rounded-md whitespace-nowrap"
                          >
                            Confirm All
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteAll(false)}
                            className="px-1.5 py-1 text-[11px] text-neutral-400 hover:text-white"
                          >
                            No
                          </button>
                        </div>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmDeleteAll(true);
                          setConfirmDelete(false);
                        }}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-red-400/90 hover:text-red-300 transition-colors"
                      >
                        <Trash2 className="w-3 h-3" />
                        Delete all {projects.length} active projects
                      </button>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <div className="mt-2 space-y-1.5">
                {canEditActiveProjectSettings ? (
                  <button
                    type="button"
                    onClick={startEditingProject}
                    className="w-full text-left group rounded-md px-1 -mx-1 py-0.5 hover:bg-neutral-900 transition-colors"
                    title="Click to edit active project details"
                  >
                    {activeProject.description ? (
                      <p className="text-xs text-neutral-300 group-hover:text-white leading-relaxed line-clamp-3">
                        {activeProject.description}
                      </p>
                    ) : (
                      <p className="text-xs text-neutral-500 group-hover:text-neutral-300 italic">
                        Add project description...
                      </p>
                    )}
                  </button>
                ) : activeProject.description ? (
                  <p className="text-xs text-neutral-300 leading-relaxed line-clamp-3">
                    {activeProject.description}
                  </p>
                ) : null}
                <div className="text-[11px] text-neutral-400 leading-snug">
                  <span>
                    Owner:{' '}
                    <span className="font-medium text-neutral-200">
                      {ownerMember ? ownerMember.name : 'Unassigned'}
                    </span>
                  </span>
                  {altOwnerMember && (
                    <>
                      {' '}
                      <span aria-hidden="true">·</span> Alt:{' '}
                      <span className="font-medium text-neutral-200">{altOwnerMember.name}</span>
                    </>
                  )}
                </div>
              </div>
            )}
          </>
        ) : (
          <div className="rounded-lg bg-neutral-900 border border-neutral-800 p-3 space-y-2.5">
            <p className="text-xs text-neutral-300">
              {canCreateProject
                ? 'No active projects in this workspace.'
                : 'No projects assigned to your account.'}
            </p>
            {canCreateProject && (
              <button
                type="button"
                onClick={() => {
                  onOpenNewProject();
                  onCloseMobile();
                }}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-brand-600 hover:bg-brand-500 rounded-md transition-colors"
              >
                <FolderPlus className="w-3.5 h-3.5" />
                Create Project
              </button>
            )}
          </div>
        )}
      </div>

      {/* Primary Workspace Navigation */}
      <nav className="px-3 py-4 space-y-1 bg-black" aria-label="Workspace navigation">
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
              className={`group w-full flex items-center justify-between px-3 py-2 text-sm rounded-lg transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 ${
                isActive
                  ? 'bg-brand-600 text-white font-medium'
                  : 'text-neutral-300 hover:bg-neutral-900 hover:text-white font-normal'
              }`}
            >
              <span className="inline-flex items-center gap-2.5 min-w-0">
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    isActive
                      ? 'text-white'
                      : 'text-neutral-400 group-hover:text-neutral-200'
                  }`}
                />
                <span className="truncate">{item.label}</span>
              </span>
              {typeof item.count === 'number' && (
                <span
                  className={`text-xs font-mono tabular-nums ${
                    isActive
                      ? 'text-brand-100'
                      : 'text-neutral-500 group-hover:text-neutral-300'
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
      <div className="px-4 py-4 bg-black border-t border-neutral-800 flex-1 overflow-y-auto [color-scheme:dark]">
        <div className="flex items-center justify-between mb-2.5">
          <span className="text-xs font-medium text-neutral-400">Releases</span>
          {activeProject && canEditActiveProject && (
            <button
              type="button"
              onClick={() => {
                onOpenNewRelease();
                onCloseMobile();
              }}
              className="inline-flex items-center gap-1 text-xs font-medium text-neutral-300 hover:text-white whitespace-nowrap shrink-0 transition-colors"
              title="Create release"
            >
              <Plus className="w-3.5 h-3.5" />
              Add
            </button>
          )}
        </div>

        {!activeProject ? (
          <p className="text-xs text-neutral-500 py-2">
            {canCreateProject
              ? 'Create a project to schedule releases.'
              : 'No releases available.'}
          </p>
        ) : releases.length === 0 ? (
          <p className="text-xs text-neutral-500 py-2">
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
                    className={`w-full text-left px-2.5 py-2 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 ${
                      isSelected
                        ? 'bg-brand-950/80 text-white ring-1 ring-inset ring-brand-500/40'
                        : 'hover:bg-neutral-900 text-neutral-200'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold truncate">
                        <span className="font-mono">{rel.version}</span>{' '}
                        <span className="font-normal text-neutral-500">·</span>{' '}
                        {rel.name}
                      </span>
                      <span className="text-[11px] font-mono tabular-nums text-neutral-400 shrink-0">
                        {pct}%
                      </span>
                    </div>
                    <div className="mt-1.5 h-1 w-full bg-neutral-800 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-brand-500 transition-all duration-200"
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
      <div className="px-4 py-3 bg-black border-t border-neutral-800 text-[11px] text-neutral-400">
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
