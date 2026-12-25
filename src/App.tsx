import {
  Database,
  FolderPlus,
  Lock,
  LogOut,
  Menu,
  Plus,
  RotateCcw,
  Undo2,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Avatar } from './components/Avatar';
import { BacklogView } from './components/BacklogView';
import { TenicaLogo } from './components/BrandMark';
import { CsvImportModal, CsvImportTarget } from './components/CsvImportModal';
import { DashboardView } from './components/DashboardView';
import { DependenciesView } from './components/DependenciesView';
import { KanbanBoardView } from './components/KanbanBoardView';
import { LoginPage } from './components/LoginPage';
import { CreateProjectModal, CreateStoryModal, ReleaseModal } from './components/Modals';
import { PortfolioView } from './components/PortfolioView';
import { ReleaseCalendarView } from './components/ReleaseCalendarView';
import { ReleasePlannerView } from './components/ReleasePlannerView';
import { ReleaseTimelineView } from './components/ReleaseTimelineView';
import { Sidebar } from './components/Sidebar';
import { StoryDrawer } from './components/StoryDrawer';
import { TeamAndDataView } from './components/TeamAndDataView';
import { UndoRedoControls } from './components/UndoRedoControls';
import { useAuth } from './hooks/useAuth';
import { useWorkspaceStore } from './store/useWorkspaceStore';
import { Release, USER_ACCESS_ROLE_META, WorkspaceView } from './types/requirements';

interface AppToast {
  message: string;
  tone: 'success' | 'history';
  actionLabel?: string;
  onAction?: () => void;
}

const VIEW_LABELS: Record<WorkspaceView, string> = {
  dashboard: 'Dashboard',
  portfolio: 'Portfolio & Workload',
  requirements: 'Requirements',
  kanban: 'Kanban Board',
  dependencies: 'Dependencies',
  releases: 'Release Planner',
  calendar: 'Release Calendar',
  timeline: 'Timeline',
  team: 'Users & Database',
};

export default function App() {
  const auth = useAuth();

  const [activeView, setActiveView] = useState<WorkspaceView>('dashboard');
  const [releaseFilter, setReleaseFilter] = useState<string>('all');
  const [dependencyReleaseFilter, setDependencyReleaseFilter] = useState<string>('all');
  const [selectedStoryId, setSelectedStoryId] = useState<string | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Modals
  const [createStoryOpen, setCreateStoryOpen] = useState(false);
  const [createStoryReleaseId, setCreateStoryReleaseId] = useState<string | null>(null);
  const [releaseModalOpen, setReleaseModalOpen] = useState(false);
  const [editingRelease, setEditingRelease] = useState<Release | null>(null);
  const [releaseDefaultDate, setReleaseDefaultDate] = useState<string | null>(null);
  const [projectModalOpen, setProjectModalOpen] = useState(false);
  const [csvImportOpen, setCsvImportOpen] = useState(false);
  const [csvImportTarget, setCsvImportTarget] = useState<CsvImportTarget>('stories');
  const [toast, setToast] = useState<AppToast | null>(null);

  const handlePermissionError = useCallback((message: string) => {
    setToast({ message, tone: 'history' });
  }, []);

  const handleAuthExpired = useCallback(() => {
    setSelectedStoryId(null);
    setCreateStoryOpen(false);
    setReleaseModalOpen(false);
    setProjectModalOpen(false);
    setCsvImportOpen(false);
    void auth.logout();
  }, [auth.logout]);

  const store = useWorkspaceStore({
    token: auth.token,
    user: auth.user,
    onUserUpdated: auth.updateCurrentUser,
    onAuthExpired: handleAuthExpired,
    onPermissionError: handlePermissionError,
  });

  const handleSignOut = useCallback(async () => {
    setSelectedStoryId(null);
    setCreateStoryOpen(false);
    setReleaseModalOpen(false);
    setProjectModalOpen(false);
    setCsvImportOpen(false);
    setReleaseFilter('all');
    setDependencyReleaseFilter('all');
    setActiveView('dashboard');
    setToast(null);
    await auth.logout();
  }, [auth.logout]);

  const handleUndo = useCallback(
    (steps = 1) => {
      if (store.isReadOnly) return;
      const res = store.undo(steps);
      if (!res) return;
      const msg =
        res.count === 1
          ? `Undid: ${res.label}`
          : `Undid ${res.count} changes (before "${res.label}")`;
      setToast({
        message: msg,
        tone: 'history',
        actionLabel: res.count === 1 ? 'Redo' : `Redo ${res.count}`,
        onAction: () => {
          const redone = store.redo(res.count);
          if (redone) {
            setToast({
              message:
                redone.count === 1
                  ? `Redid: ${redone.label}`
                  : `Redid ${redone.count} changes`,
              tone: 'history',
            });
          }
        },
      });
    },
    [store.isReadOnly, store.undo, store.redo]
  );

  const handleRedo = useCallback(
    (steps = 1) => {
      if (store.isReadOnly) return;
      const res = store.redo(steps);
      if (!res) return;
      const msg =
        res.count === 1
          ? `Redid: ${res.label}`
          : `Redid ${res.count} changes (through "${res.label}")`;
      setToast({
        message: msg,
        tone: 'history',
        actionLabel: res.count === 1 ? 'Undo' : `Undo ${res.count}`,
        onAction: () => {
          const undone = store.undo(res.count);
          if (undone) {
            setToast({
              message:
                undone.count === 1
                  ? `Undid: ${undone.label}`
                  : `Undid ${undone.count} changes`,
              tone: 'history',
            });
          }
        },
      });
    },
    [store.isReadOnly, store.redo, store.undo]
  );

  // Global keyboard shortcuts for Undo (Cmd/Ctrl+Z) and Redo (Cmd/Ctrl+Shift+Z or Ctrl+Y)
  useEffect(() => {
    if (!auth.isAuthenticated || store.isReadOnly) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }
      const mod = e.metaKey || e.ctrlKey;
      if (!mod) return;
      const key = e.key.toLowerCase();
      if (key === 'z' && !e.shiftKey) {
        if (store.canUndo) {
          e.preventDefault();
          handleUndo(1);
        }
      } else if ((key === 'z' && e.shiftKey) || key === 'y') {
        if (store.canRedo) {
          e.preventDefault();
          handleRedo(1);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [auth.isAuthenticated, store.isReadOnly, store.canUndo, store.canRedo, handleUndo, handleRedo]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4500);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const handleDeleteAllActiveProjects = useCallback(() => {
    if (!store.canDeleteAllProjects) return;
    const res = store.deleteAllProjects();
    if (!res.ok) return;
    setReleaseFilter('all');
    setDependencyReleaseFilter('all');
    setSelectedStoryId(null);
    setToast({
      message: `Deleted all ${res.deletedCount} active ${
        res.deletedCount === 1 ? 'project' : 'projects'
      }`,
      tone: 'history',
      actionLabel: 'Undo',
      onAction: () => handleUndo(1),
    });
  }, [store.canDeleteAllProjects, store.deleteAllProjects, handleUndo]);

  // Initial auth status check
  if (auth.loading) {
    return (
      <div className="min-h-screen bg-black text-white flex flex-col items-center justify-center p-6">
        <div className="bg-white rounded-lg px-4 py-2.5 flex items-center gap-2.5">
          <TenicaLogo className="h-6 w-auto" />
          <span className="h-4 w-px bg-slate-200" aria-hidden="true" />
          <span className="font-display text-sm font-bold text-slate-900">ProjForge</span>
        </div>
        <p className="mt-4 text-xs text-neutral-400">Checking workspace authentication...</p>
      </div>
    );
  }

  // Require login or first-run admin setup
  if (!auth.isAuthenticated || !auth.user) {
    return (
      <LoginPage
        setupRequired={auth.setupRequired}
        loading={auth.loading}
        connectionError={auth.connectionError}
        onSetupAdmin={auth.setupAdmin}
        onLogin={auth.login}
        onRetryConnection={auth.refreshStatus}
      />
    );
  }

  // Wait for authorized workspace hydration before rendering empty states
  if (store.isHydrating) {
    return (
      <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col items-center justify-center p-6">
        <div className="inline-flex items-center gap-2.5">
          <TenicaLogo className="h-7 w-auto" />
          <span className="h-5 w-px bg-slate-200" aria-hidden="true" />
          <span className="font-display text-sm font-bold text-slate-900">ProjForge</span>
        </div>
        <p className="mt-3 text-xs text-slate-500">
          Loading authorized projects for {auth.user.name}...
        </p>
      </div>
    );
  }

  const roleMeta = USER_ACCESS_ROLE_META[auth.user.accessRole];

  const selectedStory = selectedStoryId
    ? store.projectStories.find((s) => s.id === selectedStoryId) ?? null
    : null;

  const handleJumpToRelease = (releaseId: string) => {
    setReleaseFilter(releaseId);
    setActiveView('requirements');
  };

  const handleJumpToReleaseDependencies = (releaseId: string = 'all') => {
    setDependencyReleaseFilter(releaseId);
    setActiveView('dependencies');
  };

  const handleOpenCreateStory = (defaultReleaseId: string | null = null) => {
    if (!store.canEditActiveProject) return;
    setCreateStoryReleaseId(defaultReleaseId);
    setCreateStoryOpen(true);
  };

  const handleOpenNewRelease = (defaultDate: string | null = null) => {
    if (!store.canEditActiveProject) return;
    setEditingRelease(null);
    setReleaseDefaultDate(defaultDate);
    setReleaseModalOpen(true);
  };

  const handleEditRelease = (release: Release) => {
    if (!store.canEditActiveProject) return;
    setEditingRelease(release);
    setReleaseDefaultDate(null);
    setReleaseModalOpen(true);
  };

  const handleOpenCsvImport = (target: CsvImportTarget) => {
    if (!store.canEditActiveProject) return;
    setCsvImportTarget(target);
    setCsvImportOpen(true);
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex">
      {/* Persistent Workspace Sidebar */}
      <Sidebar
        projects={store.db.projects}
        activeProject={store.activeProject}
        teamMembers={store.db.teamMembers}
        canCreateProject={store.canCreateProject}
        canEditActiveProject={store.canEditActiveProject}
        canEditActiveProjectSettings={store.permissions.canEditActiveProjectSettings}
        canDeleteActiveProject={store.canDeleteActiveProject}
        canDeleteAllProjects={store.canDeleteAllProjects}
        releases={store.projectReleases}
        stories={store.projectStories}
        dependencies={store.projectDependencies}
        activeView={activeView}
        selectedReleaseFilter={releaseFilter !== 'all' ? releaseFilter : null}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        onSelectProject={(projectId) => {
          store.setActiveProject(projectId);
          setReleaseFilter('all');
          setDependencyReleaseFilter('all');
          setSelectedStoryId(null);
        }}
        onUpdateProject={(patch) => {
          if (!store.activeProject || !store.permissions.canEditActiveProjectSettings) return;
          store.updateProject(store.activeProject.id, patch);
        }}
        onDeleteProject={(projectId) => {
          if (!store.canDeleteActiveProject) return;
          const target = store.db.projects.find((p) => p.id === projectId);
          const res = store.deleteProject(projectId);
          if (res.ok) {
            setReleaseFilter('all');
            setDependencyReleaseFilter('all');
            setSelectedStoryId(null);
            setToast({
              message: target
                ? `Deleted project ${target.key} — ${target.name}`
                : 'Deleted active project',
              tone: 'history',
              actionLabel: 'Undo',
              onAction: () => handleUndo(1),
            });
          }
        }}
        onDeleteAllProjects={handleDeleteAllActiveProjects}
        onOpenNewProject={() => {
          if (store.canCreateProject) setProjectModalOpen(true);
        }}
        onSelectView={(view) => {
          if (view === 'dependencies') {
            setDependencyReleaseFilter('all');
          }
          setActiveView(view);
        }}
        onJumpToRelease={handleJumpToRelease}
        onOpenNewRelease={() => handleOpenNewRelease(null)}
      />

      {/* Main Content Shell */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Clean Contextual Top Bar */}
        <header className="h-14 bg-white border-b border-slate-200 border-t-[3px] border-t-brand-600 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-1.5 -ml-1.5 text-slate-600 hover:text-slate-900 rounded-md"
              aria-label="Open navigation menu"
            >
              <Menu className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={() => setActiveView('dashboard')}
              className="lg:hidden inline-flex items-center shrink-0"
              aria-label="TENICA Global Solutions — ProjForge"
            >
              <TenicaLogo className="h-6 w-auto" />
            </button>

            <span className="lg:hidden h-4 w-px bg-slate-200 shrink-0" aria-hidden="true" />

            {/* Breadcrumb Trail */}
            <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-500 truncate max-w-[160px] sm:max-w-xs">
                {activeView === 'portfolio'
                  ? 'Assigned Projects'
                  : store.activeProject?.name ??
                    (activeView === 'team' ? 'Workspace' : 'No Active Project')}
              </span>
              <span className="text-slate-300" aria-hidden="true">
                /
              </span>
              <span className="font-medium text-slate-900 whitespace-nowrap shrink-0">
                {VIEW_LABELS[activeView]}
              </span>
            </nav>
          </div>

          {/* Undo/Redo + Primary Action + Authenticated User + Sign Out */}
          <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
            {store.isReadOnly ? (
              <span
                className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 whitespace-nowrap"
                title="Your role allows viewing assigned projects only"
              >
                <Lock className="w-3.5 h-3.5 text-slate-400" />
                Read Only
              </span>
            ) : (
              <UndoRedoControls
                canUndo={store.canUndo}
                canRedo={store.canRedo}
                undoCount={store.undoCount}
                redoCount={store.redoCount}
                lastUndoLabel={store.lastUndoLabel}
                nextRedoLabel={store.nextRedoLabel}
                undoHistory={store.undoHistory}
                redoHistory={store.redoHistory}
                onUndo={handleUndo}
                onRedo={handleRedo}
                onClearHistory={() => {
                  store.clearHistory();
                  setToast({
                    message: 'Cleared undo and redo history',
                    tone: 'history',
                  });
                }}
              />
            )}

            {store.activeProject && store.canEditActiveProject ? (
              <button
                type="button"
                onClick={() =>
                  handleOpenCreateStory(
                    releaseFilter !== 'all' && releaseFilter !== 'unassigned'
                      ? releaseFilter
                      : null
                  )
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-brand-600 hover:bg-brand-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                New Requirement
              </button>
            ) : !store.activeProject && store.canCreateProject ? (
              <button
                type="button"
                onClick={() => setProjectModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-brand-600 hover:bg-brand-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <FolderPlus className="w-4 h-4" />
                New Project
              </button>
            ) : null}

            <div className="flex items-center gap-2 pl-2.5 border-l border-slate-200">
              <button
                type="button"
                onClick={() => setActiveView('team')}
                className="hidden sm:inline-flex items-center gap-2 hover:opacity-80 transition-opacity text-left"
                title={`Signed in as ${auth.user.name} (${roleMeta.label})`}
              >
                <Avatar member={store.activeMember} size="sm" />
                <div className="leading-tight">
                  <div className="text-xs font-semibold text-slate-900 max-w-[130px] truncate">
                    {auth.user.name}
                  </div>
                  <div className={`text-[11px] font-medium ${roleMeta.textClass}`}>
                    {roleMeta.label}
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors whitespace-nowrap"
                title="Sign out"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span className="hidden md:inline">Sign Out</span>
              </button>
            </div>
          </div>
        </header>

        {/* Subtle Transient Toast */}
        {toast && (
          <div className="px-4 sm:px-6 lg:px-8 pt-4 max-w-[1440px] w-full mx-auto">
            <div
              role="status"
              aria-live="polite"
              className={`px-4 py-2.5 rounded-lg text-xs font-medium flex items-center justify-between gap-4 border ${
                toast.tone === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-slate-900 border-slate-800 text-white'
              }`}
            >
              <span className="truncate">{toast.message}</span>
              <div className="flex items-center gap-3 shrink-0">
                {toast.actionLabel && toast.onAction && (
                  <button
                    type="button"
                    onClick={toast.onAction}
                    className={`px-2 py-0.5 text-xs font-semibold rounded transition-colors ${
                      toast.tone === 'success'
                        ? 'bg-emerald-100 hover:bg-emerald-200 text-emerald-950'
                        : 'bg-white/15 hover:bg-white/25 text-white'
                    }`}
                  >
                    {toast.actionLabel}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setToast(null)}
                  className="text-xs underline opacity-80 hover:opacity-100"
                >
                  Dismiss
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Main Viewport */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {!store.activeProject && activeView !== 'portfolio' && activeView !== 'team' ? (
            <section className="max-w-xl mx-auto mt-10 bg-white border border-slate-200 rounded-xl p-8 text-center">
              <div className="mx-auto w-11 h-11 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center">
                <FolderPlus className="w-5 h-5" />
              </div>
              <h1 className="mt-4 font-display text-xl font-bold tracking-tight text-slate-900">
                {store.canCreateProject ? 'No active projects' : 'No assigned projects'}
              </h1>
              <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                {store.canCreateProject
                  ? 'There are currently no active projects in your view. Create a new project to begin tracking requirements, releases, and dependencies.'
                  : 'No projects are currently assigned to your account. Contact an Administrator to assign you to one or more projects.'}
              </p>
              <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
                {store.canCreateProject && (
                  <button
                    type="button"
                    onClick={() => setProjectModalOpen(true)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-brand-600 hover:bg-brand-700 rounded-lg transition-colors whitespace-nowrap"
                  >
                    <FolderPlus className="w-4 h-4" />
                    Create Project
                  </button>
                )}
                {store.canUndo && !store.isReadOnly && (
                  <button
                    type="button"
                    onClick={() => handleUndo(1)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
                  >
                    <Undo2 className="w-3.5 h-3.5" />
                    Undo Deletion
                  </button>
                )}
                {store.permissions.canResetWorkspace && (
                  <button
                    type="button"
                    onClick={() => {
                      store.resetDatabase();
                      setToast({
                        message: 'Restored sample projects to workspace',
                        tone: 'success',
                      });
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Restore Sample Projects
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setActiveView('team')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 rounded-lg transition-colors whitespace-nowrap"
                >
                  <Database className="w-3.5 h-3.5" />
                  Users &amp; Database
                </button>
              </div>
            </section>
          ) : (
            <>
              {activeView === 'dashboard' && (
                <DashboardView
                  store={store}
                  onOpenStory={(id) => setSelectedStoryId(id)}
                  onJumpToRelease={handleJumpToRelease}
                  onOpenDependencies={handleJumpToReleaseDependencies}
                  onOpenCreateStory={() => handleOpenCreateStory(null)}
                  onOpenNewRelease={() => handleOpenNewRelease(null)}
                />
              )}

              {activeView === 'portfolio' && (
                <PortfolioView
                  store={store}
                  onSwitchProject={(projectId) => {
                    store.setActiveProject(projectId);
                    setReleaseFilter('all');
                    setDependencyReleaseFilter('all');
                    setSelectedStoryId(null);
                    setActiveView('dashboard');
                  }}
                  onOpenProjectStory={(projectId, storyId) => {
                    if (store.activeProject?.id !== projectId) {
                      store.setActiveProject(projectId);
                      setReleaseFilter('all');
                      setDependencyReleaseFilter('all');
                    }
                    setSelectedStoryId(storyId);
                  }}
                  onOpenProjectDependencies={(projectId, releaseId = 'all') => {
                    if (store.activeProject?.id !== projectId) {
                      store.setActiveProject(projectId);
                      setReleaseFilter('all');
                    }
                    setDependencyReleaseFilter(releaseId);
                    setActiveView('dependencies');
                  }}
                  onOpenNewProject={
                    store.canCreateProject ? () => setProjectModalOpen(true) : undefined
                  }
                  onDeleteAllProjects={
                    store.canDeleteAllProjects ? handleDeleteAllActiveProjects : undefined
                  }
                />
              )}

              {activeView === 'requirements' && (
                <BacklogView
                  store={store}
                  releaseFilter={releaseFilter}
                  onChangeReleaseFilter={setReleaseFilter}
                  onOpenStory={(id) => setSelectedStoryId(id)}
                  onOpenCreateStory={() =>
                    handleOpenCreateStory(
                      releaseFilter !== 'all' && releaseFilter !== 'unassigned'
                        ? releaseFilter
                        : null
                    )
                  }
                  onOpenDependencies={handleJumpToReleaseDependencies}
                  onOpenCsvImport={() => handleOpenCsvImport('stories')}
                />
              )}

              {activeView === 'kanban' && (
                <KanbanBoardView
                  store={store}
                  releaseFilter={releaseFilter}
                  onChangeReleaseFilter={setReleaseFilter}
                  onOpenStory={(id) => setSelectedStoryId(id)}
                  onOpenCreateStory={(relId) => handleOpenCreateStory(relId ?? null)}
                />
              )}

              {activeView === 'dependencies' && (
                <DependenciesView
                  store={store}
                  initialReleaseFilter={dependencyReleaseFilter}
                  onOpenStory={(id) => setSelectedStoryId(id)}
                  onOpenCsvImport={() => handleOpenCsvImport('dependencies')}
                />
              )}

              {activeView === 'releases' && (
                <ReleasePlannerView
                  store={store}
                  onOpenStory={(id) => setSelectedStoryId(id)}
                  onOpenNewRelease={() => handleOpenNewRelease(null)}
                  onOpenCalendar={() => setActiveView('calendar')}
                  onEditRelease={handleEditRelease}
                  onCreateStoryInRelease={(relId) => handleOpenCreateStory(relId)}
                  onOpenReleaseDependencies={handleJumpToReleaseDependencies}
                />
              )}

              {activeView === 'calendar' && (
                <ReleaseCalendarView
                  store={store}
                  onOpenStory={(id) => setSelectedStoryId(id)}
                  onJumpToRelease={handleJumpToRelease}
                  onOpenReleaseDependencies={handleJumpToReleaseDependencies}
                  onEditRelease={handleEditRelease}
                  onCreateReleaseOnDate={(isoDate) => handleOpenNewRelease(isoDate)}
                />
              )}

              {activeView === 'timeline' && (
                <ReleaseTimelineView
                  store={store}
                  onOpenStory={(id) => setSelectedStoryId(id)}
                  onEditRelease={handleEditRelease}
                  onOpenNewRelease={() => handleOpenNewRelease(null)}
                  onOpenPlanner={() => setActiveView('releases')}
                  onOpenReleaseDependencies={handleJumpToReleaseDependencies}
                />
              )}

              {activeView === 'team' && (
                <TeamAndDataView
                  store={store}
                  auth={auth}
                  onSignOut={handleSignOut}
                  onProjectDeleted={() => {
                    setReleaseFilter('all');
                    setDependencyReleaseFilter('all');
                    setSelectedStoryId(null);
                  }}
                  onOpenNewProject={() => {
                    if (store.canCreateProject) setProjectModalOpen(true);
                  }}
                  onOpenCsvImport={handleOpenCsvImport}
                />
              )}
            </>
          )}
        </main>
      </div>

      {/* Story Detail & Requirements Inspector Drawer */}
      <StoryDrawer
        story={selectedStory}
        store={store}
        onClose={() => setSelectedStoryId(null)}
        onOpenDependencies={handleJumpToReleaseDependencies}
      />

      {/* Modals */}
      {store.canEditActiveProject && (
        <CreateStoryModal
          open={createStoryOpen}
          releases={store.projectReleases}
          members={store.db.teamMembers}
          existingDomains={store.projectDomainHierarchy.groups.map((g) => ({
            name: g.domain,
            seq: g.domainSeq,
          }))}
          defaultAssigneeId={store.activeMember.id}
          defaultReleaseId={createStoryReleaseId}
          onClose={() => setCreateStoryOpen(false)}
          onSubmit={(input) => {
            if (!store.activeProject) return;
            const created = store.createStory(store.activeProject.id, input);
            if (created) {
              setSelectedStoryId(created.id);
            }
          }}
        />
      )}

      {store.canEditActiveProject && (
        <ReleaseModal
          open={releaseModalOpen}
          editingRelease={editingRelease}
          defaultDate={releaseDefaultDate}
          onClose={() => setReleaseModalOpen(false)}
          onSubmit={(input) => {
            if (editingRelease) {
              store.updateRelease(editingRelease.id, input);
            } else if (store.activeProject) {
              store.createRelease(store.activeProject.id, input);
            }
          }}
          onDelete={(releaseId) => {
            store.deleteRelease(releaseId);
            if (releaseFilter === releaseId) {
              setReleaseFilter('all');
            }
            if (dependencyReleaseFilter === releaseId) {
              setDependencyReleaseFilter('all');
            }
          }}
        />
      )}

      {store.canCreateProject && (
        <CreateProjectModal
          open={projectModalOpen}
          members={store.db.teamMembers}
          defaultOwnerId={store.activeMember.id}
          onClose={() => setProjectModalOpen(false)}
          onSubmit={(name, key, description, ownerId, alternateOwnerId) => {
            store.createProject(name, key, description, ownerId, alternateOwnerId);
            setReleaseFilter('all');
            setDependencyReleaseFilter('all');
            setSelectedStoryId(null);
          }}
        />
      )}

      {store.canEditActiveProject && (
        <CsvImportModal
          open={csvImportOpen}
          initialTarget={csvImportTarget}
          store={store}
          onClose={() => setCsvImportOpen(false)}
          onImported={(msg) => setToast({ message: msg, tone: 'success' })}
        />
      )}
    </div>
  );
}

