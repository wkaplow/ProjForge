import {
  AlertTriangle,
  ArrowRight,
  ChevronDown,
  ChevronRight,
  FolderKanban,
  FolderPlus,
  Trash2,
  Users,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { WorkspaceStore } from '../store/useWorkspaceStore';
import {
  DEPENDENCY_STATUS_META,
  PRIORITY_META,
  RELEASE_STATUS_META,
  STORY_STATUS_META,
  TeamMember,
  UserStory,
} from '../types/requirements';
import { Avatar } from './Avatar';

interface PortfolioViewProps {
  store: WorkspaceStore;
  onSwitchProject: (projectId: string) => void;
  onOpenProjectStory: (projectId: string, storyId: string) => void;
  onOpenProjectDependencies: (projectId: string, releaseId?: string) => void;
  onOpenNewProject?: () => void;
  onDeleteAllProjects?: () => void;
}

const PROJECT_COLORS = [
  '#8B2635', // TENICA crimson
  '#1E293B', // slate-800
  '#0D9488', // teal-600
  '#D97706', // amber-600
  '#2563EB', // blue-600
  '#059669', // emerald-600
  '#7C3AED', // violet-600
];

interface MemberWorkloadRow {
  id: string;
  member: TeamMember | null;
  label: string;
  sublabel: string;
  storyCount: number;
  points: number;
  doneStories: number;
  donePoints: number;
  blockedStories: number;
  byProject: Array<{ projectId: string; projectKey: string; color: string; points: number; count: number }>;
  stories: UserStory[];
}

export function PortfolioView({
  store,
  onSwitchProject,
  onOpenProjectStory,
  onOpenProjectDependencies,
  onOpenNewProject,
  onDeleteAllProjects,
}: PortfolioViewProps) {
  const [workloadProjectFilter, setWorkloadProjectFilter] = useState<string>('all');
  const [includeDone, setIncludeDone] = useState(false);
  const [expandedMembers, setExpandedMembers] = useState<Record<string, boolean>>({});
  const [confirmDeleteAll, setConfirmDeleteAll] = useState(false);

  const projectColorById = useMemo(() => {
    const map = new Map<string, string>();
    store.db.projects.forEach((p, idx) => {
      map.set(p.id, PROJECT_COLORS[idx % PROJECT_COLORS.length]);
    });
    return map;
  }, [store.db.projects]);

  const projectById = useMemo(
    () => new Map(store.db.projects.map((p) => [p.id, p])),
    [store.db.projects]
  );

  const memberById = useMemo(
    () => new Map(store.db.teamMembers.map((m) => [m.id, m])),
    [store.db.teamMembers]
  );

  const blockedStoryIds = useMemo(() => {
    const set = new Set<string>();
    store.db.dependencies.forEach((dep) => {
      if (dep.status === 'blocked' || dep.status === 'at_risk') {
        dep.linkedStoryIds.forEach((sid) => set.add(sid));
      }
    });
    store.db.stories.forEach((story) => {
      if (story.tasks.some((t) => t.status === 'blocked')) {
        set.add(story.id);
      }
    });
    return set;
  }, [store.db.dependencies, store.db.stories]);

  // --- Portfolio-wide KPIs ---
  const portfolioStats = useMemo(() => {
    const allStories = store.db.stories;
    const activeStories = allStories.filter((s) => s.status !== 'done');
    const doneStories = allStories.filter((s) => s.status === 'done');
    const activePoints = activeStories.reduce((sum, s) => sum + s.points, 0);
    const totalPoints = allStories.reduce((sum, s) => sum + s.points, 0);
    const donePoints = doneStories.reduce((sum, s) => sum + s.points, 0);

    const activeReleases = store.db.releases.filter((r) => r.status !== 'shipped');
    const atRiskReleases = store.db.releases.filter((r) => r.status === 'at_risk');

    const openDeps = store.db.dependencies.filter((d) => d.status !== 'resolved');
    const blockedDeps = store.db.dependencies.filter((d) => d.status === 'blocked');

    return {
      projectCount: store.db.projects.length,
      activeReleaseCount: activeReleases.length,
      atRiskReleaseCount: atRiskReleases.length,
      activeStoryCount: activeStories.length,
      activePoints,
      totalPoints,
      donePoints,
      completionPct: totalPoints > 0 ? Math.round((donePoints / totalPoints) * 100) : 0,
      openDepCount: openDeps.length,
      blockedDepCount: blockedDeps.length,
    };
  }, [store.db]);

  // --- Team Workload (Story Points & Active Story Count) ---
  const workloadRows = useMemo(() => {
    const scopedStories = store.db.stories.filter((s) => {
      if (workloadProjectFilter !== 'all' && s.projectId !== workloadProjectFilter) return false;
      if (!includeDone && s.status === 'done') return false;
      return true;
    });

    const buildRow = (
      id: string,
      member: TeamMember | null,
      label: string,
      sublabel: string
    ): MemberWorkloadRow => {
      const assigned = scopedStories.filter((s) =>
        member ? s.assigneeId === member.id : s.assigneeId === null
      );
      const allMemberDone = store.db.stories.filter(
        (s) =>
          (workloadProjectFilter === 'all' || s.projectId === workloadProjectFilter) &&
          (member ? s.assigneeId === member.id : s.assigneeId === null) &&
          s.status === 'done'
      );

      const byProjectMap = new Map<
        string,
        { projectId: string; projectKey: string; color: string; points: number; count: number }
      >();

      assigned.forEach((s) => {
        const proj = projectById.get(s.projectId);
        if (!proj) return;
        const curr = byProjectMap.get(proj.id) ?? {
          projectId: proj.id,
          projectKey: proj.key,
          color: projectColorById.get(proj.id) ?? '#8B2635',
          points: 0,
          count: 0,
        };
        curr.points += s.points;
        curr.count += 1;
        byProjectMap.set(proj.id, curr);
      });

      return {
        id,
        member,
        label,
        sublabel,
        storyCount: assigned.length,
        points: assigned.reduce((sum, s) => sum + s.points, 0),
        doneStories: allMemberDone.length,
        donePoints: allMemberDone.reduce((sum, s) => sum + s.points, 0),
        blockedStories: assigned.filter((s) => blockedStoryIds.has(s.id)).length,
        byProject: Array.from(byProjectMap.values()).sort((a, b) => b.points - a.points),
        stories: assigned.sort((a, b) => b.points - a.points),
      };
    };

    const rows: MemberWorkloadRow[] = store.db.teamMembers.map((m) =>
      buildRow(m.id, m, m.name, m.role)
    );

    const unassignedRow = buildRow('unassigned', null, 'Unassigned', 'Needs story owner');
    rows.sort((a, b) => b.points - a.points || b.storyCount - a.storyCount);
    if (unassignedRow.storyCount > 0) {
      rows.push(unassignedRow);
    }

    return rows;
  }, [
    store.db.stories,
    store.db.teamMembers,
    workloadProjectFilter,
    includeDone,
    projectById,
    projectColorById,
    blockedStoryIds,
  ]);

  const maxMemberPoints = useMemo(
    () => Math.max(1, ...workloadRows.map((r) => r.points)),
    [workloadRows]
  );

  // --- Project Health Matrix ---
  const projectHealth = useMemo(() => {
    const todayIso = new Date().toISOString().slice(0, 10);
    return store.db.projects.map((project) => {
      const stories = store.db.stories.filter((s) => s.projectId === project.id);
      const activeStories = stories.filter((s) => s.status !== 'done');
      const doneStories = stories.filter((s) => s.status === 'done');
      const totalPts = stories.reduce((sum, s) => sum + s.points, 0);
      const donePts = doneStories.reduce((sum, s) => sum + s.points, 0);
      const pct = totalPts > 0 ? Math.round((donePts / totalPts) * 100) : 0;

      const releases = store.db.releases
        .filter((r) => r.projectId === project.id)
        .sort((a, b) => a.targetDate.localeCompare(b.targetDate));
      const nextRelease =
        releases.find((r) => r.status !== 'shipped' && r.targetDate >= todayIso) ??
        releases.find((r) => r.status !== 'shipped') ??
        releases[releases.length - 1] ??
        null;

      const deps = store.db.dependencies.filter((d) => d.projectId === project.id);
      const blockedDeps = deps.filter((d) => d.status === 'blocked').length;
      const atRiskDeps = deps.filter((d) => d.status === 'at_risk').length;
      const openDeps = deps.filter((d) => d.status !== 'resolved').length;

      return {
        project,
        color: projectColorById.get(project.id) ?? '#8B2635',
        owner: project.ownerId ? memberById.get(project.ownerId) ?? null : null,
        altOwner: project.alternateOwnerId ? memberById.get(project.alternateOwnerId) ?? null : null,
        totalStories: stories.length,
        activeStories: activeStories.length,
        doneStories: doneStories.length,
        totalPts,
        donePts,
        pct,
        nextRelease,
        releaseCount: releases.length,
        blockedDeps,
        atRiskDeps,
        openDeps,
      };
    });
  }, [store.db, projectColorById, memberById]);

  // --- Cross-project Upcoming Releases & Risk Dependencies ---
  const upcomingReleases = useMemo(() => {
    return store.db.releases
      .filter((r) => r.status !== 'shipped')
      .sort((a, b) => a.targetDate.localeCompare(b.targetDate))
      .slice(0, 6);
  }, [store.db.releases]);

  const riskDependencies = useMemo(() => {
    return store.db.dependencies
      .filter((d) => d.status === 'blocked' || d.status === 'at_risk')
      .sort((a, b) => {
        if (a.status !== b.status) return a.status === 'blocked' ? -1 : 1;
        return (a.dueDate || '9999-12-31').localeCompare(b.dueDate || '9999-12-31');
      })
      .slice(0, 6);
  }, [store.db.dependencies]);

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Portfolio &amp; Team Workload
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Cross-project health, upcoming release milestones, and team allocation measured by story points and active story count.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <div className="text-xs font-mono tabular-nums text-slate-500 whitespace-nowrap">
            {portfolioStats.projectCount} {portfolioStats.projectCount === 1 ? 'project' : 'projects'} ·{' '}
            {store.db.teamMembers.length} team members
          </div>
          {store.canDeleteAllProjects && onDeleteAllProjects && portfolioStats.projectCount > 0 && (
            confirmDeleteAll ? (
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-medium text-red-700">
                  Delete all {portfolioStats.projectCount}?
                </span>
                <button
                  type="button"
                  onClick={() => {
                    onDeleteAllProjects();
                    setConfirmDeleteAll(false);
                  }}
                  className="px-2.5 py-1.5 text-xs font-medium text-white bg-red-600 hover:bg-red-700 rounded-lg whitespace-nowrap"
                >
                  Confirm Delete All
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDeleteAll(false)}
                  className="px-2 py-1.5 text-xs text-slate-600 hover:text-slate-900"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDeleteAll(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-700 bg-white border border-red-200 hover:bg-red-50 rounded-lg transition-colors whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete All Projects
              </button>
            )
          )}
        </div>
      </div>

      {/* Cross-Project KPI Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-slate-200 overflow-hidden">
        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">Portfolio Projects</div>
          <div className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {portfolioStats.projectCount}
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            {portfolioStats.activeReleaseCount} active releases
            {portfolioStats.atRiskReleaseCount > 0 && (
              <span className="text-amber-700 font-medium">
                {' '}
                · {portfolioStats.atRiskReleaseCount} at risk
              </span>
            )}
          </div>
        </div>

        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">Active Workload</div>
          <div className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {portfolioStats.activePoints} <span className="text-sm font-normal text-slate-500">pts</span>
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            {portfolioStats.activeStoryCount} active stories across all projects
          </div>
        </div>

        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">Delivered Scope</div>
          <div className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {portfolioStats.completionPct}%
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            {portfolioStats.donePoints} / {portfolioStats.totalPoints} story points completed
          </div>
        </div>

        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">Portfolio Dependencies</div>
          <div className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {portfolioStats.openDepCount} <span className="text-sm font-normal text-slate-500">open</span>
          </div>
          <div className="mt-1 text-xs tabular-nums">
            {portfolioStats.blockedDepCount > 0 ? (
              <span className="text-red-700 font-medium">
                {portfolioStats.blockedDepCount} blocked across projects
              </span>
            ) : (
              <span className="text-emerald-700">No blocked dependencies</span>
            )}
          </div>
        </div>
      </section>

      {/* Team Workload Breakdown (Story Points & Active Story Count) */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900 flex items-center gap-2">
              <Users className="w-4 h-4 text-slate-500" />
              Team Workload by Story Points &amp; Active Stories
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Expand any team member to inspect assigned stories across projects and jump straight into story details.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter workload by project"
              value={workloadProjectFilter}
              onChange={(e) => setWorkloadProjectFilter(e.target.value)}
              className="px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:ring-2 focus:ring-brand-600"
            >
              <option value="all">All Projects</option>
              {store.db.projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.key} — {p.name}
                </option>
              ))}
            </select>

            <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-lg cursor-pointer select-none">
              <input
                type="checkbox"
                checked={includeDone}
                onChange={(e) => setIncludeDone(e.target.checked)}
                className="rounded border-slate-300 text-brand-600 focus:ring-brand-600"
              />
              Include Done
            </label>
          </div>
        </div>

        {/* Project Color Legend */}
        <div className="px-5 py-2.5 bg-slate-50/70 border-b border-slate-200 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-600">
          <span className="text-[11px] font-medium text-slate-500">Projects:</span>
          {store.db.projects.map((p) => (
            <span key={p.id} className="inline-flex items-center gap-1.5">
              <span
                className="w-2.5 h-2.5 rounded-xs shrink-0"
                style={{ backgroundColor: projectColorById.get(p.id) }}
              />
              <span className="font-mono text-[11px] font-semibold text-slate-700">{p.key}</span>
              <span className="text-slate-500">{p.name}</span>
            </span>
          ))}
        </div>

        {/* Column Header */}
        <div className="hidden md:grid md:grid-cols-[28px_220px_110px_110px_minmax(0,1fr)_96px] items-center gap-3 px-5 py-2.5 text-xs font-medium text-slate-500 border-b border-slate-200 bg-white">
          <span className="sr-only">Expand</span>
          <span>Team Member</span>
          <span className="text-right">{includeDone ? 'Stories' : 'Active Stories'}</span>
          <span className="text-right">{includeDone ? 'Total Pts' : 'Active Pts'}</span>
          <span>Cross-Project Load Distribution</span>
          <span className="text-right">Status</span>
        </div>

        <div className="divide-y divide-slate-200">
          {workloadRows.map((row) => {
            const expanded = Boolean(expandedMembers[row.id]);
            const barWidthPct = row.points > 0 ? Math.max(4, Math.round((row.points / maxMemberPoints) * 100)) : 0;

            return (
              <div key={row.id} className="bg-white">
                <button
                  type="button"
                  onClick={() =>
                    setExpandedMembers((prev) => ({ ...prev, [row.id]: !prev[row.id] }))
                  }
                  className="w-full text-left grid grid-cols-1 md:grid-cols-[28px_220px_110px_110px_minmax(0,1fr)_96px] items-center gap-2 md:gap-3 px-5 py-3.5 hover:bg-slate-50/70 transition-colors"
                >
                  <span className="hidden md:flex items-center text-slate-400">
                    {expanded ? (
                      <ChevronDown className="w-4 h-4" />
                    ) : (
                      <ChevronRight className="w-4 h-4" />
                    )}
                  </span>

                  {/* Member identity */}
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Avatar member={row.member ?? undefined} size="sm" />
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-900 truncate">
                        {row.label}
                      </div>
                      <div className="text-xs text-slate-500 truncate">{row.sublabel}</div>
                    </div>
                  </div>

                  {/* Story Count */}
                  <div className="md:text-right font-mono text-sm font-semibold text-slate-900 tabular-nums">
                    {row.storyCount}
                    <span className="md:hidden text-xs font-sans font-normal text-slate-500 ml-1">
                      {includeDone ? 'stories' : 'active stories'}
                    </span>
                  </div>

                  {/* Story Points */}
                  <div className="md:text-right font-mono text-sm font-semibold text-slate-900 tabular-nums">
                    {row.points} <span className="text-xs font-normal text-slate-500">pt</span>
                  </div>

                  {/* Stacked Cross-Project Bar */}
                  <div className="space-y-1">
                    <div className="h-2.5 w-full bg-slate-100 rounded-xs overflow-hidden flex">
                      {row.points > 0 ? (
                        <div
                          className="h-full flex overflow-hidden"
                          style={{ width: `${barWidthPct}%` }}
                        >
                          {row.byProject.map((seg) => (
                            <div
                              key={seg.projectId}
                              style={{
                                width: `${(seg.points / row.points) * 100}%`,
                                backgroundColor: seg.color,
                              }}
                              title={`${seg.projectKey}: ${seg.points} pts (${seg.count} stories)`}
                              className="h-full border-r border-white/40 last:border-r-0"
                            />
                          ))}
                        </div>
                      ) : null}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-slate-500 tabular-nums">
                      {row.byProject.length === 0 ? (
                        <span className="text-slate-400">No assigned stories in scope</span>
                      ) : (
                        row.byProject.map((seg) => (
                          <span key={seg.projectId}>
                            <span className="font-mono font-medium text-slate-700">
                              {seg.projectKey}
                            </span>{' '}
                            {seg.points}pt ({seg.count})
                          </span>
                        ))
                      )}
                    </div>
                  </div>

                  {/* Risk / Completed Context */}
                  <div className="md:text-right text-xs tabular-nums">
                    {row.blockedStories > 0 ? (
                      <span className="inline-flex items-center gap-1 font-medium text-red-700">
                        <AlertTriangle className="w-3.5 h-3.5" />
                        {row.blockedStories} blocked
                      </span>
                    ) : (
                      <span className="text-slate-500">{row.donePoints}pt done</span>
                    )}
                  </div>
                </button>

                {/* Expanded Story List */}
                {expanded && (
                  <div className="px-5 md:pl-14 pb-4 pt-2 bg-slate-50/70 border-t border-slate-100">
                    {row.stories.length === 0 ? (
                      <p className="text-xs text-slate-400 py-1">
                        No stories assigned in the selected scope.
                      </p>
                    ) : (
                      <div className="divide-y divide-slate-200/80 border border-slate-200 rounded-lg bg-white overflow-hidden">
                        {row.stories.map((story) => {
                          const proj = projectById.get(story.projectId);
                          const statusMeta = STORY_STATUS_META[story.status];
                          const prioMeta = PRIORITY_META[story.priority];
                          const isBlocked = blockedStoryIds.has(story.id);
                          return (
                            <div
                              key={story.id}
                              className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 hover:bg-slate-50"
                            >
                              <div className="flex items-center gap-2 min-w-0 flex-1">
                                <span
                                  className="w-2 h-2 rounded-xs shrink-0"
                                  style={{
                                    backgroundColor:
                                      projectColorById.get(story.projectId) ?? '#8B2635',
                                  }}
                                />
                                <span className="font-mono text-xs font-semibold text-slate-600 shrink-0">
                                  {story.code}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => onOpenProjectStory(story.projectId, story.id)}
                                  className="text-xs font-medium text-slate-900 hover:text-brand-600 truncate text-left"
                                >
                                  {story.title}
                                </button>
                                {isBlocked && (
                                  <span className="inline-flex items-center gap-0.5 text-[11px] font-medium text-red-700 shrink-0">
                                    <AlertTriangle className="w-3 h-3" />
                                    Blocked
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center gap-3 text-xs shrink-0">
                                <span className="text-slate-500 hidden sm:inline">
                                  {proj?.name}
                                </span>
                                <span className={`font-medium ${statusMeta.textClass}`}>
                                  {statusMeta.label}
                                </span>
                                <span className={`font-mono ${prioMeta.textClass}`}>
                                  {prioMeta.shortLabel}
                                </span>
                                <span className="font-mono tabular-nums text-slate-700 w-10 text-right">
                                  {story.points} pt
                                </span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Project Health Matrix */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900 flex items-center gap-2">
              <FolderKanban className="w-4 h-4 text-slate-500" />
              Project Health Matrix
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Compare completion progress, ownership, next release target, and dependency exposure across every project.
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 bg-slate-50/70">
                <th className="py-2.5 px-5">Project</th>
                <th className="py-2.5 px-4">Ownership</th>
                <th className="py-2.5 px-4">Next Release</th>
                <th className="py-2.5 px-4">Progress (Points)</th>
                <th className="py-2.5 px-4">Dependencies</th>
                <th className="py-2.5 px-5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-xs">
              {projectHealth.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 px-5 text-center">
                    <p className="text-sm font-medium text-slate-900">
                      {store.canCreateProject
                        ? 'No active projects in this workspace'
                        : 'No projects assigned to your account'}
                    </p>
                    <p className="text-xs text-slate-500 mt-1">
                      {store.canCreateProject
                        ? 'Create a new project to start tracking releases, stories, and team workload.'
                        : 'Contact an Administrator to assign you to one or more projects.'}
                    </p>
                    {store.canCreateProject && onOpenNewProject && (
                      <button
                        type="button"
                        onClick={onOpenNewProject}
                        className="mt-3 inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-brand-600 hover:bg-brand-700 rounded-lg whitespace-nowrap"
                      >
                        <FolderPlus className="w-3.5 h-3.5" />
                        Create Project
                      </button>
                    )}
                  </td>
                </tr>
              ) : (
                projectHealth.map((item) => {
                  const isActive = item.project.id === store.activeProject?.id;
                  return (
                  <tr key={item.project.id} className="hover:bg-slate-50/70">
                    <td className="py-3.5 px-5">
                      <div className="flex items-start gap-2.5">
                        <span
                          className="w-2.5 h-2.5 rounded-xs mt-1 shrink-0"
                          style={{ backgroundColor: item.color }}
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-semibold text-slate-700">
                              {item.project.key}
                            </span>
                            <span className="font-semibold text-slate-900">
                              {item.project.name}
                            </span>
                            {isActive && (
                              <span className="text-[11px] font-medium text-brand-700">
                                · Active
                              </span>
                            )}
                          </div>
                          {item.project.description && (
                            <p className="mt-0.5 text-slate-500 line-clamp-1 max-w-xs">
                              {item.project.description}
                            </p>
                          )}
                        </div>
                      </div>
                    </td>

                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <div className="text-slate-900 font-medium">
                        {item.owner ? item.owner.name : 'Unassigned'}
                      </div>
                      {item.altOwner && (
                        <div className="text-[11px] text-slate-500">
                          Alt: {item.altOwner.name}
                        </div>
                      )}
                    </td>

                    <td className="py-3.5 px-4 whitespace-nowrap">
                      {item.nextRelease ? (
                        <div>
                          <div className="font-medium text-slate-900">
                            <span className="font-mono">{item.nextRelease.version}</span> ·{' '}
                            {item.nextRelease.name}
                          </div>
                          <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                            Target {item.nextRelease.targetDate} ·{' '}
                            <span className={RELEASE_STATUS_META[item.nextRelease.status].textClass}>
                              {RELEASE_STATUS_META[item.nextRelease.status].label}
                            </span>
                          </div>
                        </div>
                      ) : (
                        <span className="text-slate-400">No releases</span>
                      )}
                    </td>

                    <td className="py-3.5 px-4 min-w-[170px]">
                      <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-600 mb-1">
                        <span>
                          {item.donePts}/{item.totalPts} pts ({item.activeStories} active)
                        </span>
                        <span className="font-semibold text-slate-900">{item.pct}%</span>
                      </div>
                      <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className="h-full transition-all"
                          style={{ width: `${item.pct}%`, backgroundColor: item.color }}
                        />
                      </div>
                    </td>

                    <td className="py-3.5 px-4 whitespace-nowrap tabular-nums">
                      <button
                        type="button"
                        onClick={() => onOpenProjectDependencies(item.project.id, 'all')}
                        className="text-left hover:underline"
                      >
                        {item.blockedDeps > 0 ? (
                          <span className="font-medium text-red-700">
                            {item.blockedDeps} blocked
                          </span>
                        ) : item.atRiskDeps > 0 ? (
                          <span className="font-medium text-amber-700">
                            {item.atRiskDeps} at risk
                          </span>
                        ) : (
                          <span className="text-slate-600">{item.openDeps} open</span>
                        )}
                      </button>
                    </td>

                    <td className="py-3.5 px-5 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onSwitchProject(item.project.id)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg"
                      >
                        Open
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                );
              }))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Cross-Project Upcoming Releases & Dependency Risk Radar */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Upcoming Releases Across Portfolio */}
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200">
            <h2 className="font-display text-base font-bold text-slate-900">
              Upcoming Cross-Project Releases
            </h2>
            <p className="text-xs text-slate-500">
              Chronological schedule of active and planned launches across all projects.
            </p>
          </div>
          {upcomingReleases.length === 0 ? (
            <div className="p-6 text-xs text-slate-400">No upcoming releases scheduled.</div>
          ) : (
            <div className="divide-y divide-slate-100">
              {upcomingReleases.map((rel) => {
                const proj = projectById.get(rel.projectId);
                const relStories = store.db.stories.filter((s) => s.releaseId === rel.id);
                const donePts = relStories
                  .filter((s) => s.status === 'done')
                  .reduce((sum, s) => sum + s.points, 0);
                const totalPts = relStories.reduce((sum, s) => sum + s.points, 0);
                const pct = totalPts > 0 ? Math.round((donePts / totalPts) * 100) : 0;

                return (
                  <button
                    key={rel.id}
                    type="button"
                    onClick={() => onSwitchProject(rel.projectId)}
                    className="w-full text-left px-5 py-3 hover:bg-slate-50 flex items-center justify-between gap-3 transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-xs">
                        <span
                          className="w-2 h-2 rounded-xs shrink-0"
                          style={{ backgroundColor: projectColorById.get(rel.projectId) }}
                        />
                        <span className="font-mono font-semibold text-slate-600">
                          {proj?.key} · {rel.version}
                        </span>
                        <span className="font-medium text-slate-900 truncate">{rel.name}</span>
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-500">
                        {proj?.name} ·{' '}
                        <span className={RELEASE_STATUS_META[rel.status].textClass}>
                          {RELEASE_STATUS_META[rel.status].label}
                        </span>
                      </div>
                    </div>
                    <div className="text-right shrink-0 font-mono text-xs tabular-nums">
                      <div className="text-slate-900">{rel.targetDate}</div>
                      <div className="text-[11px] text-slate-500">
                        {pct}% ({donePts}/{totalPts}pt)
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* Cross-Project Dependency Risk Radar */}
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200">
            <h2 className="font-display text-base font-bold text-slate-900">
              Cross-Project Blocker &amp; Risk Radar
            </h2>
            <p className="text-xs text-slate-500">
              Blocked and at-risk dependencies requiring attention across the portfolio.
            </p>
          </div>
          {riskDependencies.length === 0 ? (
            <div className="p-6 text-xs text-emerald-700">
              All portfolio dependencies are currently clear of blockers and risk flags.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {riskDependencies.map((dep) => {
                const proj = projectById.get(dep.projectId);
                const statusMeta = DEPENDENCY_STATUS_META[dep.status];
                return (
                  <button
                    key={dep.id}
                    type="button"
                    onClick={() => onOpenProjectDependencies(dep.projectId, dep.releaseId ?? 'all')}
                    className="w-full text-left px-5 py-3 hover:bg-slate-50 flex items-center justify-between gap-3 transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-xs">
                        <span
                          className="w-2 h-2 rounded-xs shrink-0"
                          style={{ backgroundColor: projectColorById.get(dep.projectId) }}
                        />
                        <span className="font-mono font-semibold text-slate-600 shrink-0">
                          {proj?.key} · {dep.code}
                        </span>
                        <span className="font-medium text-slate-900 truncate">{dep.title}</span>
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-500">
                        {dep.ownerTeam}
                        {dep.linkedStoryIds.length > 0
                          ? ` · Impacts ${dep.linkedStoryIds.length} ${
                              dep.linkedStoryIds.length === 1 ? 'story' : 'stories'
                            }`
                          : ''}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className={`text-xs font-medium ${statusMeta.textClass}`}>
                        {statusMeta.label}
                      </div>
                      <div className="text-[11px] font-mono tabular-nums text-slate-500">
                        {dep.dueDate || 'No date'}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
