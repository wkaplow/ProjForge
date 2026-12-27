import {
  DndContext,
  DragEndEvent,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Check,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  Download,
  FileSpreadsheet,
  GripVertical,
  Link2,
  Pencil,
  Plus,
  Search,
  Square,
  Upload,
  X,
} from 'lucide-react';
import { FormEvent, useMemo, useState } from 'react';
import { WorkspaceStore } from '../store/useWorkspaceStore';
import {
  DEPENDENCY_STATUS_META,
  DependencyItem,
  PRIORITY_META,
  PriorityLevel,
  REQUIREMENT_ITEM_TYPE_META,
  Release,
  RequirementItemType,
  STORY_STATUS_META,
  StoryStatus,
  TASK_STATUS_META,
  TeamMember,
  UserStory,
  getRequirementItemType,
} from '../types/requirements';
import { downloadStoriesCsv } from '../utils/csvTransfer';
import { normalizeDomainName } from '../utils/domainHierarchy';
import { downloadProjectHtmlReport } from '../utils/exportProjectHtml';
import { Avatar } from './Avatar';

interface BacklogViewProps {
  store: WorkspaceStore;
  releaseFilter: string;
  onChangeReleaseFilter: (releaseId: string) => void;
  onOpenStory: (storyId: string) => void;
  onOpenCreateStory: () => void;
  onOpenDependencies?: (releaseId?: string) => void;
  onOpenCsvImport?: () => void;
}

interface SortableStoryRowProps {
  story: UserStory;
  hierarchicalNumber: string;
  releases: Release[];
  members: TeamMember[];
  linkedDependencies: DependencyItem[];
  expanded: boolean;
  canEdit: boolean;
  onToggleExpand: () => void;
  onOpenStory: () => void;
  onOpenDependencies?: (releaseId?: string) => void;
  onUpdateStory: WorkspaceStore['updateStory'];
  onUpdateCriterion: WorkspaceStore['updateAcceptanceCriterion'];
  onUpdateTask: WorkspaceStore['updateTask'];
  onUpdateSubtask: WorkspaceStore['updateSubtask'];
}

function SortableStoryRow({
  story,
  hierarchicalNumber,
  releases,
  members,
  linkedDependencies,
  expanded,
  canEdit,
  onToggleExpand,
  onOpenStory,
  onOpenDependencies,
  onUpdateStory,
  onUpdateCriterion,
  onUpdateTask,
  onUpdateSubtask,
}: SortableStoryRowProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: story.id, disabled: !canEdit });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  const verifiedAc = story.acceptanceCriteria.filter((c) => c.verified).length;
  const totalAc = story.acceptanceCriteria.length;
  const doneTasks = story.tasks.filter((t) => t.status === 'done').length;
  const totalTasks = story.tasks.length;
  const totalSubtasks = story.tasks.reduce((sum, t) => sum + t.subtasks.length, 0);
  const doneSubtasks = story.tasks.reduce(
    (sum, t) => sum + t.subtasks.filter((sub) => sub.completed).length,
    0
  );

  const member = members.find((m) => m.id === story.assigneeId);
  const itemType = getRequirementItemType(story);
  const typeMeta = REQUIREMENT_ITEM_TYPE_META[itemType];
  const isRequirement = itemType === 'requirement';
  const priorityMeta = PRIORITY_META[story.priority];
  const statusMeta = STORY_STATUS_META[story.status];
  const blockedDepsCount = linkedDependencies.filter((d) => d.status === 'blocked').length;
  const atRiskDepsCount = linkedDependencies.filter((d) => d.status === 'at_risk').length;
  const openDepsCount = linkedDependencies.filter((d) => d.status !== 'resolved').length;

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`border-b border-slate-200 bg-white transition-colors ${
        isDragging ? 'relative z-20 shadow-lg ring-1 ring-brand-500/40 bg-brand-50/30' : 'hover:bg-slate-50/70'
      }`}
    >
      {/* Main High-Density Row */}
      <div className="grid grid-cols-1 lg:grid-cols-[36px_54px_86px_92px_minmax(0,1fr)_120px_100px_144px_128px_54px] items-center gap-2 lg:gap-3 px-4 py-3">
        {/* Drag Handle */}
        <div className="flex items-center gap-1">
          {canEdit && (
            <button
              type="button"
              {...attributes}
              {...listeners}
              className="p-1 text-slate-400 hover:text-slate-700 cursor-grab active:cursor-grabbing rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600"
              aria-label={`Drag to reorder ${typeMeta.label.toLowerCase()} ${hierarchicalNumber} (${story.code}) within domain`}
              title="Drag to reorder within domain"
            >
              <GripVertical className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Hierarchical Requirement Number (e.g. 1.1, 1.2, 2.1) */}
        <div className="hidden lg:block text-xs font-mono font-semibold tabular-nums text-slate-700">
          {hierarchicalNumber}
        </div>

        {/* Code */}
        <div className="flex items-center justify-between lg:justify-start gap-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onToggleExpand}
              className="p-0.5 text-slate-400 hover:text-slate-800 rounded"
              aria-label={expanded ? 'Collapse details' : 'Expand details'}
            >
              {expanded ? (
                <ChevronDown className="w-3.5 h-3.5" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5" />
              )}
            </button>
            <span className="text-xs font-mono font-medium text-slate-600 whitespace-nowrap">
              {story.code}
            </span>
          </div>
          <div className="lg:hidden flex items-center gap-2 text-xs">
            <span className={`${isRequirement ? 'font-semibold' : 'font-medium'} ${typeMeta.textClass}`}>
              {typeMeta.label}
            </span>
            <span aria-hidden="true" className="text-slate-300">
              ·
            </span>
            <span className="font-mono font-semibold tabular-nums text-slate-600">
              Req {hierarchicalNumber}
            </span>
          </div>
        </div>

        {/* Type Column (Story vs Requirement) */}
        <div className="hidden lg:block">
          <span
            className={`text-xs whitespace-nowrap ${
              isRequirement ? 'font-semibold' : 'font-medium'
            } ${typeMeta.textClass}`}
          >
            {typeMeta.label}
          </span>
        </div>

        {/* Title & Quiet Unboxed Metadata */}
        <div className="min-w-0">
          <button
            type="button"
            onClick={onOpenStory}
            className="text-left text-sm font-medium text-slate-900 hover:text-brand-600 transition-colors block w-full truncate focus-visible:outline-none focus-visible:underline"
          >
            {story.title}
          </button>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
            <span className="tabular-nums">
              {doneTasks}/{totalTasks} tasks
            </span>
            {totalSubtasks > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">
                  {doneSubtasks}/{totalSubtasks} subtasks
                </span>
              </>
            )}
            <span aria-hidden="true">·</span>
            <span
              className={`tabular-nums ${
                totalAc > 0 && verifiedAc === totalAc ? 'text-emerald-700' : ''
              }`}
            >
              {verifiedAc}/{totalAc} criteria verified
            </span>
            {linkedDependencies.length > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={onOpenStory}
                  className={`inline-flex items-center gap-1 tabular-nums hover:underline ${
                    blockedDepsCount > 0
                      ? 'text-red-700 font-medium'
                      : atRiskDepsCount > 0
                      ? 'text-amber-700 font-medium'
                      : openDepsCount === 0
                      ? 'text-emerald-700'
                      : 'text-slate-600'
                  }`}
                  title={linkedDependencies.map((d) => `${d.code}: ${d.title}`).join('\n')}
                >
                  {blockedDepsCount > 0 || atRiskDepsCount > 0 ? (
                    <AlertTriangle className="w-3 h-3 shrink-0" />
                  ) : (
                    <Link2 className="w-3 h-3 shrink-0" />
                  )}
                  {blockedDepsCount > 0
                    ? `${blockedDepsCount} blocked ${blockedDepsCount === 1 ? 'dep' : 'deps'}`
                    : atRiskDepsCount > 0
                    ? `${atRiskDepsCount} at-risk ${atRiskDepsCount === 1 ? 'dep' : 'deps'}`
                    : openDepsCount === 0
                    ? `${linkedDependencies.length} deps resolved`
                    : `${linkedDependencies.length} linked ${
                        linkedDependencies.length === 1 ? 'dep' : 'deps'
                      }`}
                </button>
              </>
            )}
          </div>
        </div>

        {/* Inline Status Select */}
        <div>
          <select
            aria-label={`Status for ${story.code}`}
            value={story.status}
            disabled={!canEdit}
            onChange={(e) => onUpdateStory(story.id, { status: e.target.value as StoryStatus })}
            className={`w-full text-xs font-medium bg-transparent border border-transparent hover:border-slate-200 focus:border-brand-600 focus:bg-white rounded-md px-1.5 py-1 focus:outline-none disabled:hover:border-transparent disabled:opacity-90 ${statusMeta.textClass}`}
          >
            {(Object.keys(STORY_STATUS_META) as StoryStatus[]).map((key) => (
              <option key={key} value={key} className="text-slate-900">
                {STORY_STATUS_META[key].label}
              </option>
            ))}
          </select>
        </div>

        {/* Inline Priority Select */}
        <div>
          <select
            aria-label={`Priority for ${story.code}`}
            value={story.priority}
            disabled={!canEdit}
            onChange={(e) =>
              onUpdateStory(story.id, { priority: e.target.value as PriorityLevel })
            }
            className={`w-full text-xs font-medium bg-transparent border border-transparent hover:border-slate-200 focus:border-brand-600 focus:bg-white rounded-md px-1.5 py-1 focus:outline-none disabled:hover:border-transparent disabled:opacity-90 ${priorityMeta.textClass}`}
          >
            {(Object.keys(PRIORITY_META) as PriorityLevel[]).map((key) => (
              <option key={key} value={key} className="text-slate-900">
                {PRIORITY_META[key].shortLabel} {PRIORITY_META[key].label}
              </option>
            ))}
          </select>
        </div>

        {/* Inline Release Assignment */}
        <div>
          <select
            aria-label={`Release for ${story.code}`}
            value={story.releaseId ?? ''}
            disabled={!canEdit}
            onChange={(e) =>
              onUpdateStory(story.id, { releaseId: e.target.value || null })
            }
            className="w-full text-xs text-slate-700 bg-transparent border border-transparent hover:border-slate-200 focus:border-brand-600 focus:bg-white rounded-md px-1.5 py-1 focus:outline-none truncate disabled:hover:border-transparent disabled:opacity-90"
          >
            <option value="">Unassigned</option>
            {releases.map((rel) => (
              <option key={rel.id} value={rel.id}>
                {rel.version} · {rel.name}
              </option>
            ))}
          </select>
        </div>

        {/* Assignee */}
        <div className="flex items-center gap-1.5 min-w-0">
          <Avatar member={member} size="xs" />
          <select
            aria-label={`Assignee for ${story.code}`}
            value={story.assigneeId ?? ''}
            disabled={!canEdit}
            onChange={(e) =>
              onUpdateStory(story.id, { assigneeId: e.target.value || null })
            }
            className="w-full min-w-0 text-xs text-slate-700 bg-transparent border border-transparent hover:border-slate-200 focus:border-brand-600 focus:bg-white rounded-md px-1 py-1 focus:outline-none truncate disabled:hover:border-transparent disabled:opacity-90"
          >
            <option value="">Unassigned</option>
            {members.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </div>

        {/* Story Points */}
        <div className="text-right font-mono text-xs tabular-nums text-slate-600 pr-1">
          {story.points} pt
        </div>
      </div>

      {/* Expandable Inline Breakdown (Specification/Story, Tasks, Subtasks, Acceptance Criteria & Linked Dependencies) */}
      {expanded && (
        <div className="px-6 lg:pl-24 lg:pr-6 pb-5 pt-2 bg-slate-50/70 border-t border-slate-100">
          {isRequirement ? (
            (story.givenPreconditions || story.whenTrigger || story.thenOutcome) && (
              <dl className="grid grid-cols-1 md:grid-cols-3 gap-3 mb-4 max-w-5xl text-xs">
                <div className="bg-white border border-slate-200/80 rounded-lg px-3 py-2">
                  <dt className="font-semibold text-slate-700 mb-0.5">Given (Preconditions)</dt>
                  <dd className="text-slate-600 leading-relaxed">
                    {story.givenPreconditions || '—'}
                  </dd>
                </div>
                <div className="bg-white border border-slate-200/80 rounded-lg px-3 py-2">
                  <dt className="font-semibold text-slate-700 mb-0.5">When (Action / Trigger)</dt>
                  <dd className="text-slate-600 leading-relaxed">
                    {story.whenTrigger || '—'}
                  </dd>
                </div>
                <div className="bg-white border border-slate-200/80 rounded-lg px-3 py-2">
                  <dt className="font-semibold text-slate-700 mb-0.5">Then (Expected Outcome)</dt>
                  <dd className="text-slate-600 leading-relaxed">
                    {story.thenOutcome || '—'}
                  </dd>
                </div>
              </dl>
            )
          ) : (
            (story.asA || story.iWant || story.soThat) && (
              <p className="text-xs text-slate-600 leading-relaxed mb-4 max-w-3xl">
                <span className="font-medium text-slate-800">As a</span> {story.asA || 'user'},{' '}
                <span className="font-medium text-slate-800">I want</span> {story.iWant || '…'},{' '}
                <span className="font-medium text-slate-800">so that</span> {story.soThat || '…'}.
              </p>
            )
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Acceptance Criteria Preview */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <h4 className="text-xs font-semibold text-slate-700">
                  Acceptance Criteria ({verifiedAc}/{totalAc})
                </h4>
                <button
                  type="button"
                  onClick={onOpenStory}
                  className="text-xs text-brand-600 hover:text-brand-700 font-medium whitespace-nowrap"
                >
                  {canEdit ? 'Edit criteria' : 'View criteria'}
                </button>
              </div>
              {story.acceptanceCriteria.length === 0 ? (
                <p className="text-xs text-slate-400">No acceptance criteria defined yet.</p>
              ) : (
                <ul className="space-y-2">
                  {story.acceptanceCriteria.map((criterion) => (
                    <li key={criterion.id} className="flex items-start gap-2 text-xs">
                      <button
                        type="button"
                        disabled={!canEdit}
                        onClick={() =>
                          canEdit &&
                          onUpdateCriterion(story.id, criterion.id, {
                            verified: !criterion.verified,
                          })
                        }
                        className={`mt-0.5 text-slate-500 shrink-0 ${
                          canEdit ? 'hover:text-brand-600' : 'cursor-default'
                        }`}
                        aria-label={criterion.verified ? 'Mark criterion unverified' : 'Verify criterion'}
                      >
                        {criterion.verified ? (
                          <CheckSquare className="w-4 h-4 text-emerald-600" />
                        ) : (
                          <Square className="w-4 h-4" />
                        )}
                      </button>
                      <span
                        className={`leading-relaxed ${
                          criterion.verified ? 'text-slate-400 line-through' : 'text-slate-700'
                        }`}
                      >
                        {criterion.text}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Tasks & Subtasks Preview */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <h4 className="text-xs font-semibold text-slate-700">
                  Tasks &amp; Subtasks ({doneTasks}/{totalTasks} tasks)
                </h4>
                <button
                  type="button"
                  onClick={onOpenStory}
                  className="text-xs text-brand-600 hover:text-brand-700 font-medium whitespace-nowrap"
                >
                  {canEdit ? 'Manage tasks' : 'View tasks'}
                </button>
              </div>
              {story.tasks.length === 0 ? (
                <p className="text-xs text-slate-400">No implementation tasks added yet.</p>
              ) : (
                <ul className="space-y-2.5">
                  {story.tasks.map((task) => {
                    const taskMeta = TASK_STATUS_META[task.status];
                    return (
                      <li key={task.id} className="text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <button
                            type="button"
                            disabled={!canEdit}
                            onClick={() =>
                              canEdit &&
                              onUpdateTask(story.id, task.id, {
                                status: task.status === 'done' ? 'todo' : 'done',
                              })
                            }
                            className={`flex items-center gap-2 text-left min-w-0 ${
                              !canEdit ? 'cursor-default' : ''
                            }`}
                          >
                            {task.status === 'done' ? (
                              <CheckSquare className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                            ) : (
                              <Square className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            )}
                            <span
                              className={`font-medium truncate ${
                                task.status === 'done'
                                  ? 'text-slate-400 line-through'
                                  : 'text-slate-800'
                              }`}
                            >
                              {task.title}
                            </span>
                          </button>
                          <span className={`text-[11px] whitespace-nowrap shrink-0 ${taskMeta.textClass}`}>
                            {taskMeta.label} · {task.estimateHours}h
                          </span>
                        </div>
                        {task.subtasks.length > 0 && (
                          <ul className="mt-1.5 pl-5 space-y-1">
                            {task.subtasks.map((sub) => (
                              <li key={sub.id} className="flex items-center gap-2 text-slate-600">
                                <input
                                  type="checkbox"
                                  checked={sub.completed}
                                  disabled={!canEdit}
                                  onChange={() =>
                                    canEdit &&
                                    onUpdateSubtask(story.id, task.id, sub.id, {
                                      completed: !sub.completed,
                                    })
                                  }
                                  className="rounded border-slate-300 text-brand-600 focus:ring-brand-600 disabled:opacity-70"
                                />
                                <span className={sub.completed ? 'line-through text-slate-400' : ''}>
                                  {sub.title}
                                </span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>

          {linkedDependencies.length > 0 && (
            <div className="mt-5 pt-4 border-t border-slate-200/80">
              <div className="flex items-center justify-between mb-2">
                <h4 className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                  <Link2 className="w-3.5 h-3.5 text-slate-500" />
                  Linked Dependencies ({linkedDependencies.length})
                </h4>
                {onOpenDependencies && (
                  <button
                    type="button"
                    onClick={() => onOpenDependencies(story.releaseId ?? 'all')}
                    className="text-xs text-brand-600 hover:text-brand-700 font-medium whitespace-nowrap"
                  >
                    View dependencies
                  </button>
                )}
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                {linkedDependencies.map((dep) => {
                  const dMeta = DEPENDENCY_STATUS_META[dep.status];
                  return (
                    <div
                      key={dep.id}
                      className={`px-3 py-2 rounded-lg border text-xs flex items-center justify-between gap-2 ${
                        dep.status === 'blocked'
                          ? 'bg-red-50/50 border-red-200'
                          : dep.status === 'at_risk'
                          ? 'bg-amber-50/50 border-amber-200'
                          : 'bg-white border-slate-200'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono font-semibold text-slate-700 shrink-0">
                            {dep.code}
                          </span>
                          <span className="font-medium text-slate-900 truncate">{dep.title}</span>
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          {dep.ownerTeam}
                          {dep.dueDate ? ` · Due ${dep.dueDate}` : ''}
                        </div>
                      </div>
                      <span className={`text-[11px] font-medium shrink-0 ${dMeta.textClass}`}>
                        {dMeta.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function BacklogView({
  store,
  releaseFilter,
  onChangeReleaseFilter,
  onOpenStory,
  onOpenCreateStory,
  onOpenDependencies,
  onOpenCsvImport,
}: BacklogViewProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | StoryStatus>('all');
  const [typeFilter, setTypeFilter] = useState<'all' | RequirementItemType>('all');
  const [priorityFilter, setPriorityFilter] = useState<'all' | PriorityLevel>('all');
  const [domainFilter, setDomainFilter] = useState<string>('all');
  const [blockedOnly, setBlockedOnly] = useState(false);
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [collapsedDomains, setCollapsedDomains] = useState<Record<string, boolean>>({});
  const [quickItemType, setQuickItemType] = useState<RequirementItemType>('story');
  const [quickTitle, setQuickTitle] = useState('');
  const [quickDomainSelection, setQuickDomainSelection] = useState<string>('');
  const [quickNewDomain, setQuickNewDomain] = useState('');
  const [renamingDomain, setRenamingDomain] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const hierarchy = store.projectDomainHierarchy;
  const NEW_DOMAIN_VALUE = '__new_domain__';

  const effectiveQuickDomainSelection = useMemo(() => {
    if (quickDomainSelection === NEW_DOMAIN_VALUE) return NEW_DOMAIN_VALUE;
    if (
      quickDomainSelection &&
      hierarchy.orderedDomains.some(
        (d) => d.toLowerCase() === quickDomainSelection.toLowerCase()
      )
    ) {
      return (
        hierarchy.orderedDomains.find(
          (d) => d.toLowerCase() === quickDomainSelection.toLowerCase()
        ) ?? quickDomainSelection
      );
    }
    if (domainFilter !== 'all') {
      const matched = hierarchy.orderedDomains.find(
        (d) => d.toLowerCase() === domainFilter.toLowerCase()
      );
      if (matched) return matched;
    }
    return hierarchy.orderedDomains[0] ?? NEW_DOMAIN_VALUE;
  }, [quickDomainSelection, hierarchy.orderedDomains, domainFilter]);

  const isQuickAddingNewDomain = effectiveQuickDomainSelection === NEW_DOMAIN_VALUE;

  const depsByStoryId = useMemo(() => {
    const map = new Map<string, DependencyItem[]>();
    store.projectDependencies.forEach((dep) => {
      dep.linkedStoryIds.forEach((sid) => {
        const list = map.get(sid) ?? [];
        list.push(dep);
        map.set(sid, list);
      });
    });
    return map;
  }, [store.projectDependencies]);

  const filteredGroups = useMemo(() => {
    const q = search.trim().toLowerCase();
    return hierarchy.groups
      .filter((group) => {
        if (domainFilter !== 'all' && group.domain.toLowerCase() !== domainFilter.toLowerCase()) {
          return false;
        }
        return true;
      })
      .map((group) => {
        const matchingStories = group.stories.filter(({ story, hierarchicalNumber }) => {
          const itemType = getRequirementItemType(story);
          if (statusFilter !== 'all' && story.status !== statusFilter) return false;
          if (typeFilter !== 'all' && itemType !== typeFilter) return false;
          if (priorityFilter !== 'all' && story.priority !== priorityFilter) return false;
          if (releaseFilter === 'unassigned' && story.releaseId !== null) return false;
          if (
            releaseFilter !== 'all' &&
            releaseFilter !== 'unassigned' &&
            story.releaseId !== releaseFilter
          ) {
            return false;
          }
          if (blockedOnly) {
            const linked = depsByStoryId.get(story.id) ?? [];
            const hasBlockingDep = linked.some(
              (d) => d.status === 'blocked' || d.status === 'at_risk'
            );
            const hasBlockedTask = story.tasks.some((t) => t.status === 'blocked');
            if (!hasBlockingDep && !hasBlockedTask) return false;
          }
          if (q) {
            const typeMeta = REQUIREMENT_ITEM_TYPE_META[itemType];
            const haystack = [
              hierarchicalNumber,
              `${group.domainSeq}`,
              group.domain,
              typeMeta.label,
              typeMeta.fullLabel,
              story.code,
              story.title,
              story.domain,
              story.asA,
              story.iWant,
              story.soThat,
              story.givenPreconditions ?? '',
              story.whenTrigger ?? '',
              story.thenOutcome ?? '',
              ...story.tasks.map((t) => t.title),
              ...story.acceptanceCriteria.map((c) => c.text),
            ]
              .join(' ')
              .toLowerCase();
            if (!haystack.includes(q)) return false;
          }
          return true;
        });

        return {
          ...group,
          stories: matchingStories,
          shownPoints: matchingStories.reduce((sum, item) => sum + item.story.points, 0),
          shownDone: matchingStories.filter((item) => item.story.status === 'done').length,
          storyCount: matchingStories.filter(
            (item) => getRequirementItemType(item.story) === 'story'
          ).length,
          requirementCount: matchingStories.filter(
            (item) => getRequirementItemType(item.story) === 'requirement'
          ).length,
        };
      })
      .filter((group) => group.stories.length > 0);
  }, [
    hierarchy.groups,
    search,
    statusFilter,
    typeFilter,
    priorityFilter,
    domainFilter,
    releaseFilter,
    blockedOnly,
    depsByStoryId,
  ]);

  const filteredStories = useMemo(
    () => filteredGroups.flatMap((g) => g.stories.map((item) => item.story)),
    [filteredGroups]
  );

  const totalPoints = filteredStories.reduce((sum, s) => sum + s.points, 0);

  const canEdit = store.canEditActiveProject;

  const handleDomainStoriesDragEnd = (
    domainStories: Array<{ story: UserStory }>,
    event: DragEndEvent
  ) => {
    if (!canEdit) return;
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIndex = domainStories.findIndex((item) => item.story.id === active.id);
    const newIndex = domainStories.findIndex((item) => item.story.id === over.id);
    if (oldIndex === -1 || newIndex === -1) return;
    const nextOrder = arrayMove(domainStories, oldIndex, newIndex).map((item) => item.story.id);
    store.reorderStories(nextOrder);
  };

  const handleMoveDomain = (domainName: string, direction: -1 | 1) => {
    if (!canEdit || !store.activeProject) return;
    const list = [...hierarchy.orderedDomains];
    const idx = list.findIndex((d) => d.toLowerCase() === domainName.toLowerCase());
    if (idx === -1) return;
    const targetIdx = idx + direction;
    if (targetIdx < 0 || targetIdx >= list.length) return;
    const next = arrayMove(list, idx, targetIdx);
    store.reorderDomains(store.activeProject.id, next);
  };

  const handleStartRenameDomain = (domainName: string) => {
    if (!canEdit) return;
    setRenamingDomain(domainName);
    setRenameDraft(domainName);
  };

  const handleCancelRenameDomain = () => {
    setRenamingDomain(null);
    setRenameDraft('');
  };

  const handleCommitRenameDomain = (e: FormEvent, oldDomain: string) => {
    e.preventDefault();
    if (!canEdit || !store.activeProject) return;
    const trimmed = renameDraft.trim();
    if (!trimmed || trimmed === oldDomain) {
      handleCancelRenameDomain();
      return;
    }
    const res = store.renameDomain(store.activeProject.id, oldDomain, trimmed);
    if (res.ok && res.renamedTo) {
      const nextName = res.renamedTo;
      if (domainFilter.toLowerCase() === oldDomain.toLowerCase()) {
        setDomainFilter(nextName);
      }
      if (quickDomainSelection.toLowerCase() === oldDomain.toLowerCase()) {
        setQuickDomainSelection(nextName);
      }
      setCollapsedDomains((prev) => {
        if (!(oldDomain in prev)) return prev;
        const copy = { ...prev };
        const wasCollapsed = copy[oldDomain];
        delete copy[oldDomain];
        copy[nextName] = wasCollapsed;
        return copy;
      });
    }
    handleCancelRenameDomain();
  };

  const handleQuickAdd = (e: FormEvent) => {
    e.preventDefault();
    if (!canEdit || !store.activeProject) return;
    const title = quickTitle.trim();
    if (!title) return;
    if (isQuickAddingNewDomain && !quickNewDomain.trim()) return;
    const resolvedDomain = normalizeDomainName(
      isQuickAddingNewDomain
        ? quickNewDomain.trim()
        : effectiveQuickDomainSelection
    );
    const created = store.createStory(store.activeProject.id, {
      itemType: quickItemType,
      title,
      asA: '',
      iWant: '',
      soThat: '',
      givenPreconditions: '',
      whenTrigger: '',
      thenOutcome: '',
      description: '',
      status: 'backlog',
      priority: priorityFilter !== 'all' ? priorityFilter : 'medium',
      points: 3,
      releaseId:
        releaseFilter !== 'all' && releaseFilter !== 'unassigned' ? releaseFilter : null,
      assigneeId: store.activeMember.id,
      domain: resolvedDomain,
    });
    setQuickTitle('');
    if (isQuickAddingNewDomain) {
      setQuickDomainSelection(resolvedDomain);
      setQuickNewDomain('');
    }
    if (created) {
      onOpenStory(created.id);
    }
  };

  const statusTabs: Array<{ id: 'all' | StoryStatus; label: string }> = [
    { id: 'all', label: 'All' },
    { id: 'backlog', label: 'Backlog' },
    { id: 'ready', label: 'Ready' },
    { id: 'in_progress', label: 'In Progress' },
    { id: 'in_review', label: 'In Review' },
    { id: 'done', label: 'Done' },
  ];

  const hasActiveFilters =
    search.trim() !== '' ||
    statusFilter !== 'all' ||
    typeFilter !== 'all' ||
    priorityFilter !== 'all' ||
    domainFilter !== 'all' ||
    releaseFilter !== 'all' ||
    blockedOnly;

  return (
    <div className="space-y-5">
      {/* Page Heading + Summary */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Requirements Backlog
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Grouped by numbered Domain with hierarchical requirement numbers (1.1, 1.2, 2.1). Reorder domains or drag requirements within a domain to update sequence numbers.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="text-xs text-slate-500 font-mono tabular-nums whitespace-nowrap mr-1">
            {filteredGroups.length} {filteredGroups.length === 1 ? 'domain' : 'domains'} ·{' '}
            {filteredStories.length} reqs · {totalPoints} pts
          </div>
          {canEdit && onOpenCsvImport && (
            <button
              type="button"
              onClick={onOpenCsvImport}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Upload className="w-3.5 h-3.5 text-slate-500" />
              Import CSV
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              if (!store.activeProject) return;
              downloadStoriesCsv(
                store.activeProject,
                filteredStories,
                store.projectReleases,
                store.db.teamMembers,
                store.projectDependencies,
                hierarchy.byStoryId
              );
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
            title="Export currently filtered stories to CSV"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-slate-500" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => {
              if (!store.activeProject) return;
              downloadProjectHtmlReport(
                store.activeProject,
                store.projectReleases,
                store.projectStories,
                store.db.teamMembers,
                { scopeReleaseId: releaseFilter, dependencies: store.projectDependencies }
              );
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5 text-slate-500" />
            Export HTML
          </button>
        </div>
      </div>

      {/* Filter & Search Toolbar */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        {/* Segmented Status Filter */}
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg overflow-x-auto">
          {statusTabs.map((tab) => {
            const active = statusFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Search + Dropdown Filters */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 sm:flex-none sm:w-56">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search req #, domain, stories..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600 focus:border-brand-600"
            />
          </div>

          <select
            aria-label="Filter by type"
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as 'all' | RequirementItemType)}
            className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:ring-2 focus:ring-brand-600"
          >
            <option value="all">All Types</option>
            <option value="story">Stories</option>
            <option value="requirement">Requirements</option>
          </select>

          <select
            aria-label="Filter by domain"
            value={domainFilter}
            onChange={(e) => setDomainFilter(e.target.value)}
            className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:ring-2 focus:ring-brand-600"
          >
            <option value="all">All Domains</option>
            {hierarchy.groups.map((g) => (
              <option key={g.domain} value={g.domain}>
                {g.domainSeq}. {g.domain}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by release"
            value={releaseFilter}
            onChange={(e) => onChangeReleaseFilter(e.target.value)}
            className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:ring-2 focus:ring-brand-600"
          >
            <option value="all">All Releases</option>
            <option value="unassigned">Unassigned Only</option>
            {store.projectReleases.map((rel) => (
              <option key={rel.id} value={rel.id}>
                {rel.version} · {rel.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by priority"
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value as 'all' | PriorityLevel)}
            className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:ring-2 focus:ring-brand-600"
          >
            <option value="all">All Priorities</option>
            <option value="critical">P0 Critical</option>
            <option value="high">P1 High</option>
            <option value="medium">P2 Medium</option>
            <option value="low">P3 Low</option>
          </select>

          <button
            type="button"
            onClick={() => setBlockedOnly((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
              blockedOnly
                ? 'bg-red-50 border-red-300 text-red-800'
                : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
            title="Show only items with blocked/at-risk dependencies or blocked tasks"
          >
            <AlertTriangle className="w-3.5 h-3.5" />
            Blocked Only
          </button>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setStatusFilter('all');
                setTypeFilter('all');
                setPriorityFilter('all');
                setDomainFilter('all');
                setBlockedOnly(false);
                onChangeReleaseFilter('all');
              }}
              className="px-2.5 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap"
            >
              Reset
            </button>
          )}
        </div>
      </div>

      {/* Main Requirements Table Surface */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {/* Quick Capture Row with Type & Domain Selector */}
        {canEdit && (
          <form
            onSubmit={handleQuickAdd}
            className="flex flex-wrap sm:flex-nowrap items-center gap-2.5 px-4 py-2.5 bg-slate-50/80 border-b border-slate-200"
          >
            <Plus className="w-4 h-4 text-slate-400 shrink-0" />
            <select
              aria-label="Quick capture item type"
              value={quickItemType}
              onChange={(e) => setQuickItemType(e.target.value as RequirementItemType)}
              className="px-2.5 py-1.5 text-xs font-medium bg-white border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-brand-600 shrink-0"
            >
              <option value="story">Story</option>
              <option value="requirement">Requirement</option>
            </select>
            <input
              type="text"
              value={quickTitle}
              onChange={(e) => setQuickTitle(e.target.value)}
              placeholder={
                quickItemType === 'requirement'
                  ? 'Quick-capture a new requirement title and press Enter...'
                  : 'Quick-capture a new user story title and press Enter...'
              }
              className="flex-1 min-w-[200px] bg-transparent text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
            />
            <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 shrink-0 w-full sm:w-auto">
              <select
                value={effectiveQuickDomainSelection}
                onChange={(e) => {
                  const val = e.target.value;
                  setQuickDomainSelection(val);
                  if (val === NEW_DOMAIN_VALUE) {
                    setQuickNewDomain('');
                  }
                }}
                aria-label="Domain area for quick-captured item"
                className="flex-1 sm:w-44 px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-brand-600"
              >
                {hierarchy.groups.map((g) => (
                  <option key={g.domain} value={g.domain}>
                    {g.domainSeq}. {g.domain}
                  </option>
                ))}
                <option value={NEW_DOMAIN_VALUE}>+ New domain...</option>
              </select>
              {isQuickAddingNewDomain && (
                <input
                  type="text"
                  required
                  autoFocus
                  value={quickNewDomain}
                  onChange={(e) => setQuickNewDomain(e.target.value)}
                  placeholder="New domain name..."
                  aria-label="New domain name"
                  className="flex-1 sm:w-40 px-2.5 py-1.5 text-xs bg-white border border-brand-300 rounded-lg text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-brand-600"
                />
              )}
              <button
                type="submit"
                disabled={!quickTitle.trim() || (isQuickAddingNewDomain && !quickNewDomain.trim())}
                className="px-3 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-40 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                {quickItemType === 'requirement' ? 'Add Requirement' : 'Add Story'}
              </button>
            </div>
          </form>
        )}

        {/* Table Column Header */}
        <div className="hidden lg:grid lg:grid-cols-[36px_54px_86px_92px_minmax(0,1fr)_120px_100px_144px_128px_54px] items-center gap-3 px-4 py-2.5 text-xs font-medium text-slate-500 border-b border-slate-200 bg-white">
          <span className="sr-only">Reorder</span>
          <span>Req #</span>
          <span>Key</span>
          <span>Type</span>
          <span>Title &amp; Scope</span>
          <span>Status</span>
          <span>Priority</span>
          <span>Release</span>
          <span>Owner</span>
          <span className="text-right pr-1">Pts</span>
        </div>

        {/* Grouped Domain Sections */}
        {filteredGroups.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <p className="text-sm font-medium text-slate-900">
              {store.projectStories.length === 0
                ? 'No requirements or stories captured for this project yet'
                : 'No items match your current filters'}
            </p>
            <p className="mt-1 text-xs text-slate-500 max-w-md mx-auto">
              {store.projectStories.length === 0
                ? 'Capture your first user story or structured requirement (Given / When / Then) with a domain to begin release planning.'
                : 'Clear active search or filters to view all domain-grouped stories and requirements.'}
            </p>
            <div className="mt-4 flex items-center justify-center gap-3">
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={() => {
                    setSearch('');
                    setStatusFilter('all');
                    setTypeFilter('all');
                    setPriorityFilter('all');
                    setDomainFilter('all');
                    setBlockedOnly(false);
                    onChangeReleaseFilter('all');
                  }}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg whitespace-nowrap"
                >
                  Clear Filters
                </button>
              )}
              {canEdit && (
                <button
                  type="button"
                  onClick={onOpenCreateStory}
                  className="px-4 py-2 text-xs font-medium text-white bg-brand-600 hover:bg-brand-700 rounded-lg whitespace-nowrap"
                >
                  New Story or Requirement
                </button>
              )}
            </div>
          </div>
        ) : (
          <div>
            {filteredGroups.map((group) => {
              const isCollapsed = Boolean(collapsedDomains[group.domain]);
              const domainIdx = hierarchy.orderedDomains.findIndex(
                (d) => d.toLowerCase() === group.domain.toLowerCase()
              );
              const canMoveUp = domainIdx > 0;
              const canMoveDown =
                domainIdx !== -1 && domainIdx < hierarchy.orderedDomains.length - 1;

              const typeBreakdown = [
                group.storyCount > 0
                  ? `${group.storyCount} ${group.storyCount === 1 ? 'story' : 'stories'}`
                  : null,
                group.requirementCount > 0
                  ? `${group.requirementCount} ${group.requirementCount === 1 ? 'req' : 'reqs'}`
                  : null,
              ]
                .filter(Boolean)
                .join(', ');

              return (
                <section key={group.domain} aria-label={`Domain ${group.domainSeq}: ${group.domain}`}>
                  {/* Domain Group Header */}
                  <div className="px-4 py-2.5 bg-slate-100/85 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <button
                        type="button"
                        onClick={() =>
                          setCollapsedDomains((prev) => ({
                            ...prev,
                            [group.domain]: !prev[group.domain],
                          }))
                        }
                        className="p-0.5 text-slate-500 hover:text-slate-900 rounded"
                        aria-label={
                          isCollapsed
                            ? `Expand domain ${group.domainSeq} ${group.domain}`
                            : `Collapse domain ${group.domainSeq} ${group.domain}`
                        }
                      >
                        {isCollapsed ? (
                          <ChevronRight className="w-4 h-4" />
                        ) : (
                          <ChevronDown className="w-4 h-4" />
                        )}
                      </button>

                      <span
                        className="inline-flex items-center justify-center min-w-[24px] px-1.5 py-0.5 text-xs font-mono font-bold tabular-nums bg-slate-900 text-white rounded"
                        title={`Domain sequence #${group.domainSeq}`}
                      >
                        {group.domainSeq}
                      </span>

                      {renamingDomain === group.domain ? (
                        <form
                          onSubmit={(e) => handleCommitRenameDomain(e, group.domain)}
                          className="flex items-center gap-1.5 min-w-0"
                        >
                          <input
                            type="text"
                            autoFocus
                            value={renameDraft}
                            onChange={(e) => setRenameDraft(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Escape') {
                                e.preventDefault();
                                handleCancelRenameDomain();
                              }
                            }}
                            aria-label={`New name for domain ${group.domain}`}
                            className="px-2 py-1 text-xs font-medium text-slate-900 bg-white border border-brand-400 rounded-md focus:outline-none focus:ring-2 focus:ring-brand-600 w-52 max-w-full"
                          />
                          <button
                            type="submit"
                            disabled={!renameDraft.trim()}
                            className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-40 rounded-md whitespace-nowrap"
                            title="Save domain name"
                          >
                            <Check className="w-3.5 h-3.5" />
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={handleCancelRenameDomain}
                            className="p-1 text-slate-500 hover:text-slate-900 hover:bg-white/80 rounded-md"
                            aria-label="Cancel renaming domain"
                            title="Cancel"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </form>
                      ) : (
                        <>
                          <h2 className="font-display text-sm font-bold text-slate-900 truncate">
                            {group.domain}
                          </h2>

                          <span className="text-xs font-mono tabular-nums text-slate-500 whitespace-nowrap">
                            · {typeBreakdown} · {group.shownPoints} pts · {group.shownDone} done
                          </span>
                        </>
                      )}
                    </div>

                    {canEdit && (
                      <div className="flex items-center gap-1 shrink-0">
                        {renamingDomain !== group.domain && (
                          <button
                            type="button"
                            onClick={() => handleStartRenameDomain(group.domain)}
                            className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-white/80 rounded transition-colors whitespace-nowrap"
                            title={`Rename domain "${group.domain}"`}
                            aria-label={`Rename domain ${group.domain}`}
                          >
                            <Pencil className="w-3 h-3" />
                            Rename
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={!canMoveUp}
                          onClick={() => handleMoveDomain(group.domain, -1)}
                          className="p-1 text-slate-500 hover:text-slate-900 hover:bg-white/80 disabled:opacity-30 disabled:cursor-not-allowed rounded"
                          title="Move domain earlier in sequence"
                          aria-label={`Move domain ${group.domain} up`}
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={!canMoveDown}
                          onClick={() => handleMoveDomain(group.domain, 1)}
                          className="p-1 text-slate-500 hover:text-slate-900 hover:bg-white/80 disabled:opacity-30 disabled:cursor-not-allowed rounded"
                          title="Move domain later in sequence"
                          aria-label={`Move domain ${group.domain} down`}
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Domain Requirements (Sortable within Domain) */}
                  {!isCollapsed && (
                    <DndContext
                      sensors={sensors}
                      collisionDetection={closestCenter}
                      onDragEnd={(event) => handleDomainStoriesDragEnd(group.stories, event)}
                    >
                      <SortableContext
                        items={group.stories.map((item) => item.story.id)}
                        strategy={verticalListSortingStrategy}
                      >
                        <div>
                          {group.stories.map(({ story, hierarchicalNumber }) => (
                            <SortableStoryRow
                              key={story.id}
                              story={story}
                              hierarchicalNumber={hierarchicalNumber}
                              releases={store.projectReleases}
                              members={store.db.teamMembers}
                              linkedDependencies={depsByStoryId.get(story.id) ?? []}
                              expanded={Boolean(expandedIds[story.id])}
                              canEdit={canEdit}
                              onToggleExpand={() =>
                                setExpandedIds((prev) => ({
                                  ...prev,
                                  [story.id]: !prev[story.id],
                                }))
                              }
                              onOpenStory={() => onOpenStory(story.id)}
                              onOpenDependencies={onOpenDependencies}
                              onUpdateStory={store.updateStory}
                              onUpdateCriterion={store.updateAcceptanceCriterion}
                              onUpdateTask={store.updateTask}
                              onUpdateSubtask={store.updateSubtask}
                            />
                          ))}
                        </div>
                      </SortableContext>
                    </DndContext>
                  )}
                </section>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
