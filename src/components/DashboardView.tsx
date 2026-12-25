import { AlertTriangle, ArrowRight, Download, Plus } from 'lucide-react';
import { useMemo, useState } from 'react';
import { WorkspaceStore } from '../store/useWorkspaceStore';
import {
  DEPENDENCY_STATUS_META,
  PRIORITY_META,
  PriorityLevel,
  RELEASE_STATUS_META,
  STORY_STATUS_META,
  StoryStatus,
} from '../types/requirements';
import { downloadProjectHtmlReport } from '../utils/exportProjectHtml';
import { Avatar } from './Avatar';

interface DashboardViewProps {
  store: WorkspaceStore;
  onOpenStory: (storyId: string) => void;
  onJumpToRelease: (releaseId: string) => void;
  onOpenDependencies?: (releaseId?: string) => void;
  onOpenCreateStory: () => void;
  onOpenNewRelease: () => void;
}

const STATUS_ORDER: StoryStatus[] = ['backlog', 'ready', 'in_progress', 'in_review', 'done'];
const PRIORITY_ORDER: PriorityLevel[] = ['critical', 'high', 'medium', 'low'];

export function DashboardView({
  store,
  onOpenStory,
  onJumpToRelease,
  onOpenDependencies,
  onOpenCreateStory,
  onOpenNewRelease,
}: DashboardViewProps) {
  const [scopeReleaseId, setScopeReleaseId] = useState<string>('all');

  const scopedStories = useMemo(() => {
    if (scopeReleaseId === 'all') return store.projectStories;
    if (scopeReleaseId === 'unassigned') {
      return store.projectStories.filter((s) => s.releaseId === null);
    }
    return store.projectStories.filter((s) => s.releaseId === scopeReleaseId);
  }, [store.projectStories, scopeReleaseId]);

  const scopedDependencies = useMemo(() => {
    if (scopeReleaseId === 'all') return store.projectDependencies;
    if (scopeReleaseId === 'unassigned') {
      return store.projectDependencies.filter((d) => d.releaseId === null);
    }
    return store.projectDependencies.filter((d) => d.releaseId === scopeReleaseId);
  }, [store.projectDependencies, scopeReleaseId]);

  const metrics = useMemo(() => {
    const totalStories = scopedStories.length;
    const doneStories = scopedStories.filter((s) => s.status === 'done').length;
    const totalPoints = scopedStories.reduce((s, item) => s + item.points, 0);
    const donePoints = scopedStories
      .filter((s) => s.status === 'done')
      .reduce((s, item) => s + item.points, 0);

    let totalTasks = 0;
    let doneTasks = 0;
    let blockedTasks = 0;
    let totalSubtasks = 0;
    let doneSubtasks = 0;
    let totalAc = 0;
    let verifiedAc = 0;

    scopedStories.forEach((story) => {
      totalAc += story.acceptanceCriteria.length;
      verifiedAc += story.acceptanceCriteria.filter((c) => c.verified).length;
      story.tasks.forEach((t) => {
        totalTasks += 1;
        if (t.status === 'done') doneTasks += 1;
        if (t.status === 'blocked') blockedTasks += 1;
        totalSubtasks += t.subtasks.length;
        doneSubtasks += t.subtasks.filter((sub) => sub.completed).length;
      });
    });

    return {
      totalStories,
      doneStories,
      storyPct: totalStories > 0 ? Math.round((doneStories / totalStories) * 100) : 0,
      totalPoints,
      donePoints,
      pointsPct: totalPoints > 0 ? Math.round((donePoints / totalPoints) * 100) : 0,
      totalTasks,
      doneTasks,
      blockedTasks,
      totalSubtasks,
      doneSubtasks,
      totalAc,
      verifiedAc,
      acPct: totalAc > 0 ? Math.round((verifiedAc / totalAc) * 100) : 0,
    };
  }, [scopedStories]);

  const statusBreakdown = useMemo(() => {
    return STATUS_ORDER.map((status) => {
      const items = scopedStories.filter((s) => s.status === status);
      const pts = items.reduce((sum, s) => sum + s.points, 0);
      const share =
        scopedStories.length > 0 ? Math.round((items.length / scopedStories.length) * 100) : 0;
      return { status, count: items.length, pts, share };
    });
  }, [scopedStories]);

  const priorityBreakdown = useMemo(() => {
    return PRIORITY_ORDER.map((priority) => {
      const items = scopedStories.filter((s) => s.priority === priority);
      const done = items.filter((s) => s.status === 'done').length;
      return {
        priority,
        total: items.length,
        done,
        pct: items.length > 0 ? Math.round((done / items.length) * 100) : 0,
      };
    });
  }, [scopedStories]);

  const memberWorkload = useMemo(() => {
    return store.db.teamMembers.map((member) => {
      const assigned = scopedStories.filter((s) => s.assigneeId === member.id);
      const done = assigned.filter((s) => s.status === 'done').length;
      const pts = assigned.reduce((sum, s) => sum + s.points, 0);
      const openTasks = scopedStories.reduce(
        (sum, s) =>
          sum +
          s.tasks.filter((t) => t.assigneeId === member.id && t.status !== 'done').length,
        0
      );
      return {
        member,
        total: assigned.length,
        done,
        pts,
        openTasks,
        pct: assigned.length > 0 ? Math.round((done / assigned.length) * 100) : 0,
      };
    });
  }, [store.db.teamMembers, scopedStories]);

  const attentionItems = useMemo(() => {
    const items: Array<{
      id: string;
      kind: 'story' | 'dependency';
      releaseId?: string | null;
      code: string;
      title: string;
      reason: string;
      severity: 'critical' | 'warning';
    }> = [];

    scopedDependencies.forEach((dep) => {
      if (dep.status === 'blocked' || dep.status === 'at_risk') {
        const provider = dep.ownerTeam ? ` (${dep.ownerTeam})` : '';
        items.push({
          id: dep.id,
          kind: 'dependency',
          releaseId: dep.releaseId,
          code: dep.code,
          title: dep.title,
          reason: `${DEPENDENCY_STATUS_META[dep.status].label} dependency${provider}${
            dep.dueDate ? ` · Due ${dep.dueDate}` : ''
          }`,
          severity: dep.status === 'blocked' ? 'critical' : 'warning',
        });
      }
    });

    scopedStories.forEach((story) => {
      const blocked = story.tasks.filter((t) => t.status === 'blocked');
      if (blocked.length > 0) {
        items.push({
          id: story.id,
          kind: 'story',
          code: story.code,
          title: story.title,
          reason: `${blocked.length} blocked ${blocked.length === 1 ? 'task' : 'tasks'}: ${blocked[0].title}`,
          severity: 'critical',
        });
        return;
      }

      const unverified = story.acceptanceCriteria.filter((c) => !c.verified).length;
      if (story.status === 'in_review' && unverified > 0) {
        items.push({
          id: story.id,
          kind: 'story',
          code: story.code,
          title: story.title,
          reason: `In Review with ${unverified} unverified acceptance ${unverified === 1 ? 'criterion' : 'criteria'}`,
          severity: 'warning',
        });
        return;
      }

      if (
        (story.priority === 'critical' || story.priority === 'high') &&
        story.releaseId === null &&
        story.status !== 'done'
      ) {
        items.push({
          id: story.id,
          kind: 'story',
          code: story.code,
          title: story.title,
          reason: `${PRIORITY_META[story.priority].label} priority story not yet assigned to a release`,
          severity: 'warning',
        });
      }
    });

    return items.slice(0, 6);
  }, [scopedStories, scopedDependencies]);

  const selectedReleaseObj =
    scopeReleaseId !== 'all' && scopeReleaseId !== 'unassigned'
      ? store.projectReleases.find((r) => r.id === scopeReleaseId)
      : null;

  return (
    <div className="space-y-6">
      {/* Header + Scope Filter */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Progress Dashboard
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {selectedReleaseObj
              ? `${selectedReleaseObj.version} · ${selectedReleaseObj.name} — Target ${selectedReleaseObj.targetDate}`
              : `Delivery health, release readiness, and requirement verification across ${store.activeProject?.name ?? 'your workspace'}.`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <label htmlFor="dashboard-scope" className="text-xs font-medium text-slate-500">
            Scope
          </label>
          <select
            id="dashboard-scope"
            value={scopeReleaseId}
            onChange={(e) => setScopeReleaseId(e.target.value)}
            className="px-3 py-2 text-xs font-medium bg-white border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-brand-600"
          >
            <option value="all">All Project Releases</option>
            {store.projectReleases.map((rel) => (
              <option key={rel.id} value={rel.id}>
                {rel.version} · {rel.name}
              </option>
            ))}
            <option value="unassigned">Unassigned Backlog</option>
          </select>
          <button
            type="button"
            onClick={() => {
              if (!store.activeProject) return;
              downloadProjectHtmlReport(
                store.activeProject,
                store.projectReleases,
                store.projectStories,
                store.db.teamMembers,
                { scopeReleaseId, dependencies: store.projectDependencies }
              );
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5 text-slate-500" />
            Export HTML
          </button>
        </div>
      </div>

      {/* Flat 4-Column KPI Strip */}
      <section
        aria-label="Key progress metrics"
        className="bg-white border border-slate-200 rounded-xl grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200"
      >
        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">Stories Completed</div>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <span className="font-display text-2xl font-bold text-slate-900 tabular-nums">
              {metrics.doneStories}
              <span className="text-base font-normal text-slate-400">
                /{metrics.totalStories}
              </span>
            </span>
            <span className="text-xs font-mono tabular-nums font-medium text-emerald-700">
              {metrics.storyPct}%
            </span>
          </div>
          <div className="mt-3 h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
            <div
              className="h-full bg-emerald-600 transition-all duration-200"
              style={{ width: `${metrics.storyPct}%` }}
            />
          </div>
        </div>

        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">Story Points Delivered</div>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <span className="font-display text-2xl font-bold text-slate-900 tabular-nums">
              {metrics.donePoints}
              <span className="text-base font-normal text-slate-400">
                /{metrics.totalPoints}
              </span>
            </span>
            <span className="text-xs font-mono tabular-nums font-medium text-brand-700">
              {metrics.pointsPct}%
            </span>
          </div>
          <div className="mt-3 h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
            <div
              className="h-full bg-brand-600 transition-all duration-200"
              style={{ width: `${metrics.pointsPct}%` }}
            />
          </div>
        </div>

        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">Tasks &amp; Subtasks</div>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <span className="font-display text-2xl font-bold text-slate-900 tabular-nums">
              {metrics.doneTasks}
              <span className="text-base font-normal text-slate-400">
                /{metrics.totalTasks}
              </span>
            </span>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              {metrics.doneSubtasks}/{metrics.totalSubtasks} subtasks
            </span>
          </div>
          <p className="mt-2.5 text-xs text-slate-500">
            {metrics.blockedTasks > 0 ? (
              <span className="text-red-700 font-medium">
                {metrics.blockedTasks} blocked {metrics.blockedTasks === 1 ? 'task' : 'tasks'}
              </span>
            ) : (
              'No blocked tasks'
            )}
          </p>
        </div>

        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">Acceptance Criteria Verified</div>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <span className="font-display text-2xl font-bold text-slate-900 tabular-nums">
              {metrics.verifiedAc}
              <span className="text-base font-normal text-slate-400">/{metrics.totalAc}</span>
            </span>
            <span className="text-xs font-mono tabular-nums font-medium text-slate-700">
              {metrics.acPct}%
            </span>
          </div>
          <div className="mt-3 h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
            <div
              className="h-full bg-slate-900 transition-all duration-200"
              style={{ width: `${metrics.acPct}%` }}
            />
          </div>
        </div>
      </section>

      {/* Release Progress Matrix */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900">
              Release Readiness
            </h2>
            <p className="text-xs text-slate-500">
              Completion progress by milestone — click any release to inspect its requirements
            </p>
          </div>
          {store.canEditActiveProject && (
            <button
              type="button"
              onClick={onOpenNewRelease}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              New Release
            </button>
          )}
        </div>

        {store.projectReleases.length === 0 ? (
          <div className="px-6 py-10 text-center">
            <p className="text-sm font-medium text-slate-900">No releases created yet</p>
            <p className="mt-1 text-xs text-slate-500">
              {store.canEditActiveProject
                ? 'Create your first release milestone to track scope, story points, and acceptance criteria readiness.'
                : 'No release milestones have been scheduled for this project yet.'}
            </p>
            {store.canEditActiveProject && (
              <button
                type="button"
                onClick={onOpenNewRelease}
                className="mt-4 px-4 py-2 text-xs font-medium text-white bg-brand-600 hover:bg-brand-700 rounded-lg"
              >
                Create First Release
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 bg-slate-50/70">
                  <th className="py-2.5 pl-5 pr-3">Release</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3">Target Date</th>
                  <th className="py-2.5 px-3 text-right">Stories</th>
                  <th className="py-2.5 px-3 text-right">Points</th>
                  <th className="py-2.5 px-3 text-right">Criteria Verified</th>
                  <th className="py-2.5 px-3 text-right">Dependencies</th>
                  <th className="py-2.5 pl-3 pr-5 w-48">Progress</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {store.projectReleases.map((rel) => {
                  const relStories = store.projectStories.filter((s) => s.releaseId === rel.id);
                  const relDeps = store.projectDependencies.filter((d) => d.releaseId === rel.id);
                  const resolvedDeps = relDeps.filter((d) => d.status === 'resolved').length;
                  const blockedDeps = relDeps.filter((d) => d.status === 'blocked').length;
                  const doneStories = relStories.filter((s) => s.status === 'done').length;
                  const ptsTotal = relStories.reduce((sum, s) => sum + s.points, 0);
                  const ptsDone = relStories
                    .filter((s) => s.status === 'done')
                    .reduce((sum, s) => sum + s.points, 0);
                  const acTotal = relStories.reduce(
                    (sum, s) => sum + s.acceptanceCriteria.length,
                    0
                  );
                  const acDone = relStories.reduce(
                    (sum, s) =>
                      sum + s.acceptanceCriteria.filter((c) => c.verified).length,
                    0
                  );
                  const pct =
                    relStories.length > 0
                      ? Math.round((doneStories / relStories.length) * 100)
                      : 0;
                  const statusMeta = RELEASE_STATUS_META[rel.status];

                  return (
                    <tr
                      key={rel.id}
                      onClick={() => onJumpToRelease(rel.id)}
                      className="hover:bg-slate-50 cursor-pointer transition-colors"
                    >
                      <td className="py-3 pl-5 pr-3">
                        <div className="font-medium text-slate-900 flex items-center gap-2">
                          <span className="font-mono font-semibold text-slate-700">
                            {rel.version}
                          </span>
                          <span className="text-slate-300" aria-hidden="true">
                            ·
                          </span>
                          <span>{rel.name}</span>
                        </div>
                      </td>
                      <td className={`py-3 px-3 font-medium whitespace-nowrap ${statusMeta.textClass}`}>
                        {statusMeta.label}
                      </td>
                      <td className="py-3 px-3 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                        {rel.targetDate}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700">
                        {doneStories}/{relStories.length}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700">
                        {ptsDone}/{ptsTotal} pt
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700">
                        {acDone}/{acTotal}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                        {relDeps.length === 0 ? (
                          <span className="text-slate-400">—</span>
                        ) : (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpenDependencies?.(rel.id);
                            }}
                            className={`hover:underline ${
                              blockedDeps > 0
                                ? 'text-red-700 font-semibold'
                                : 'text-slate-700'
                            }`}
                            title={
                              blockedDeps > 0
                                ? `${blockedDeps} blocked dependency item(s)`
                                : `${resolvedDeps} of ${relDeps.length} resolved`
                            }
                          >
                            {resolvedDeps}/{relDeps.length}
                            {blockedDeps > 0 ? ` (${blockedDeps} blk)` : ''}
                          </button>
                        )}
                      </td>
                      <td className="py-3 pl-3 pr-5">
                        <div className="flex items-center gap-2.5">
                          <div className="flex-1 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                            <div
                              className="h-full bg-brand-600"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <span className="w-9 text-right font-mono tabular-nums text-slate-700">
                            {pct}%
                          </span>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Two-Column Analytics & Action Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        {/* Left: Status & Priority Distribution */}
        <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-6">
          <div>
            <div className="flex items-center justify-between mb-3">
              <h2 className="font-display text-base font-bold text-slate-900">
                Workflow Breakdown
              </h2>
              <span className="text-xs font-mono tabular-nums text-slate-500">
                {metrics.totalStories} stories · {metrics.totalPoints} pts
              </span>
            </div>

            {/* Stacked Horizontal Bar */}
            <div className="h-3 w-full bg-slate-100 rounded-full overflow-hidden flex">
              {statusBreakdown.map((item) =>
                item.count > 0 ? (
                  <div
                    key={item.status}
                    style={{
                      width: `${(item.count / Math.max(1, metrics.totalStories)) * 100}%`,
                      backgroundColor: STORY_STATUS_META[item.status].barColor,
                    }}
                    title={`${STORY_STATUS_META[item.status].label}: ${item.count} stories (${item.pts} pts)`}
                  />
                ) : null
              )}
            </div>

            {/* Breakdown Table */}
            <div className="mt-4 divide-y divide-slate-100">
              {statusBreakdown.map((item) => (
                <div
                  key={item.status}
                  className="py-2 flex items-center justify-between text-xs"
                >
                  <div className="flex items-center gap-2.5">
                    <span
                      className="w-2.5 h-2.5 rounded-xs shrink-0"
                      style={{ backgroundColor: STORY_STATUS_META[item.status].barColor }}
                      aria-hidden="true"
                    />
                    <span className="font-medium text-slate-700">
                      {STORY_STATUS_META[item.status].label}
                    </span>
                  </div>
                  <div className="flex items-center gap-4 font-mono tabular-nums text-slate-600">
                    <span>{item.count} stories</span>
                    <span className="w-14 text-right text-slate-400">{item.pts} pt</span>
                    <span className="w-10 text-right font-medium text-slate-900">
                      {item.share}%
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="pt-5 border-t border-slate-200">
            <h3 className="font-display text-sm font-bold text-slate-900 mb-3">
              Completion by Priority Tier
            </h3>
            <div className="space-y-3">
              {priorityBreakdown.map((row) => {
                const meta = PRIORITY_META[row.priority];
                return (
                  <div key={row.priority} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className={`font-medium ${meta.textClass}`}>
                        {meta.shortLabel} {meta.label}
                      </span>
                      <span className="font-mono tabular-nums text-slate-600">
                        {row.done}/{row.total} done ({row.pct}%)
                      </span>
                    </div>
                    <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full transition-all duration-200"
                        style={{ width: `${row.pct}%`, backgroundColor: meta.barColor }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Right: Team Workload & Attention Items */}
        <div className="space-y-6">
          {/* Team Workload */}
          <section className="bg-white border border-slate-200 rounded-xl p-5">
            <h2 className="font-display text-base font-bold text-slate-900 mb-3">
              Team Ownership &amp; Velocity
            </h2>
            <div className="divide-y divide-slate-100">
              {memberWorkload.map(({ member, total, done, pts, openTasks, pct }) => (
                <div
                  key={member.id}
                  className="py-2.5 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Avatar member={member} size="md" />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900 truncate">
                        {member.name}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate">{member.role}</div>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-xs font-mono tabular-nums text-slate-900">
                      {done}/{total} stories · {pts} pt
                    </div>
                    <div className="text-[11px] font-mono tabular-nums text-slate-500">
                      {openTasks} open tasks · {pct}% done
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Attention Needed */}
          <section className="bg-white border border-slate-200 rounded-xl p-5">
            <div className="flex items-center justify-between mb-3">
              <h2 className="font-display text-base font-bold text-slate-900">
                Attention Needed
              </h2>
              <span className="text-xs font-mono tabular-nums text-slate-500">
                {attentionItems.length} flagged
              </span>
            </div>

            {attentionItems.length === 0 ? (
              <div className="py-6 text-center">
                <p className="text-xs text-slate-600">
                  All active requirements are unblocked and properly scheduled.
                </p>
                {metrics.totalStories === 0 && store.canEditActiveProject && (
                  <button
                    type="button"
                    onClick={onOpenCreateStory}
                    className="mt-3 px-3.5 py-1.5 text-xs font-medium text-white bg-brand-600 hover:bg-brand-700 rounded-lg"
                  >
                    Capture First Story
                  </button>
                )}
              </div>
            ) : (
              <ul className="divide-y divide-slate-100">
                {attentionItems.map((item) => (
                  <li key={`${item.kind}-${item.id}-${item.reason}`}>
                    <button
                      type="button"
                      onClick={() => {
                        if (item.kind === 'story') {
                          onOpenStory(item.id);
                        } else {
                          onOpenDependencies?.(item.releaseId ?? 'all');
                        }
                      }}
                      className="w-full py-2.5 flex items-start justify-between gap-3 text-left hover:bg-slate-50 -mx-2 px-2 rounded-lg transition-colors"
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
                        <AlertTriangle
                          className={`w-4 h-4 mt-0.5 shrink-0 ${
                            item.severity === 'critical' ? 'text-red-600' : 'text-amber-600'
                          }`}
                        />
                        <div className="min-w-0">
                          <div className="text-xs font-medium text-slate-900 truncate">
                            <span className="font-mono text-slate-500 mr-1.5">
                              {item.code}
                            </span>
                            {item.title}
                          </div>
                          <div
                            className={`text-[11px] mt-0.5 ${
                              item.severity === 'critical'
                                ? 'text-red-700'
                                : 'text-amber-700'
                            }`}
                          >
                            {item.reason}
                          </div>
                        </div>
                      </div>
                      <ArrowRight className="w-3.5 h-3.5 text-slate-400 mt-1 shrink-0" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
