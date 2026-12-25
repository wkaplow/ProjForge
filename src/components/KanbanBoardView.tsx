import {
  CollisionDetection,
  DndContext,
  DragCancelEvent,
  DragEndEvent,
  DragOverEvent,
  DragOverlay,
  DragStartEvent,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  pointerWithin,
  rectIntersection,
  useDroppable,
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
  CheckSquare,
  GripVertical,
  Link2,
  Plus,
  Search,
} from 'lucide-react';
import { useCallback, useMemo, useRef, useState } from 'react';
import { WorkspaceStore } from '../store/useWorkspaceStore';
import {
  DependencyItem,
  PRIORITY_META,
  PriorityLevel,
  REQUIREMENT_ITEM_TYPE_META,
  Release,
  STORY_STATUS_META,
  StoryStatus,
  TeamMember,
  UserStory,
  getRequirementItemType,
} from '../types/requirements';
import { Avatar } from './Avatar';

interface KanbanBoardViewProps {
  store: WorkspaceStore;
  releaseFilter: string;
  onChangeReleaseFilter: (releaseId: string) => void;
  onOpenStory: (storyId: string) => void;
  onOpenCreateStory: (defaultReleaseId?: string | null) => void;
}

const COLUMNS: StoryStatus[] = ['backlog', 'ready', 'in_progress', 'in_review', 'done'];

const containerIdFor = (status: StoryStatus) => `container:${status}`;
const statusFromContainer = (containerId: string): StoryStatus =>
  containerId.replace('container:', '') as StoryStatus;

interface CardContentProps {
  story: UserStory;
  hierarchicalNumber?: string;
  release: Release | null;
  member: TeamMember | undefined;
  linkedDeps: DependencyItem[];
  canEdit?: boolean;
  onChangeStatus?: (status: StoryStatus) => void;
  isOverlay?: boolean;
}

function KanbanCardContent({
  story,
  hierarchicalNumber,
  release,
  member,
  linkedDeps,
  canEdit = true,
  onChangeStatus,
  isOverlay = false,
}: CardContentProps) {
  const itemType = getRequirementItemType(story);
  const typeMeta = REQUIREMENT_ITEM_TYPE_META[itemType];
  const priorityMeta = PRIORITY_META[story.priority];
  const blockedDeps = linkedDeps.filter((d) => d.status === 'blocked');
  const atRiskDeps = linkedDeps.filter((d) => d.status === 'at_risk');
  const doneTasks = story.tasks.filter((t) => t.status === 'done').length;
  const verifiedAc = story.acceptanceCriteria.filter((c) => c.verified).length;
  const blockedTasks = story.tasks.filter((t) => t.status === 'blocked').length;

  return (
    <div
      className={`bg-white border rounded-lg p-3.5 text-left select-none ${
        isOverlay
          ? 'border-brand-500 shadow-xl ring-2 ring-brand-500/20 w-72 cursor-grabbing'
          : blockedDeps.length > 0
          ? 'border-red-200 hover:border-red-300 transition-colors'
          : 'border-slate-200 hover:border-slate-300 transition-colors'
      }`}
    >
      {/* Top Row: Grip + Hierarchical Req # + Code + Priority + Points */}
      <div className="flex items-center justify-between gap-2 text-[11px] mb-1.5">
        <div className="flex items-center gap-1.5 min-w-0">
          {canEdit && (
            <GripVertical
              className="w-3.5 h-3.5 text-slate-300 group-hover:text-slate-500 shrink-0 -ml-1"
              aria-hidden="true"
            />
          )}
          {hierarchicalNumber && (
            <span className="font-mono font-bold text-slate-900 tabular-nums whitespace-nowrap">
              {hierarchicalNumber}
            </span>
          )}
          <span className="font-mono font-medium text-slate-500 whitespace-nowrap">
            {story.code}
          </span>
          <span className={`font-semibold whitespace-nowrap ${priorityMeta.textClass}`}>
            {priorityMeta.shortLabel}
          </span>
        </div>
        <span className="font-mono tabular-nums text-slate-500 shrink-0">
          {story.points} pt
        </span>
      </div>

      {/* Story Title */}
      <p className="text-sm font-medium text-slate-900 leading-snug line-clamp-2">
        {story.title}
      </p>

      {/* Linked Blocking Dependencies Alert */}
      {(blockedDeps.length > 0 || atRiskDeps.length > 0) && (
        <div
          className={`mt-2 px-2 py-1.5 rounded border text-[11px] flex items-start gap-1.5 ${
            blockedDeps.length > 0
              ? 'bg-red-50/70 border-red-200 text-red-800'
              : 'bg-amber-50/70 border-amber-200 text-amber-800'
          }`}
          title={linkedDeps.map((d) => `${d.code}: ${d.title}`).join('\n')}
        >
          <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
          <span className="truncate font-medium">
            {blockedDeps.length > 0
              ? `Blocked by ${blockedDeps.map((d) => d.code).join(', ')}`
              : `At risk: ${atRiskDeps.map((d) => d.code).join(', ')}`}
          </span>
        </div>
      )}

      {/* Quiet Metadata Strip */}
      <div className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-slate-500">
        <span
          className={`${itemType === 'requirement' ? 'font-semibold' : 'font-medium'} ${typeMeta.textClass}`}
        >
          {typeMeta.label}
        </span>
        <span aria-hidden="true">·</span>
        {release ? (
          <span className="font-mono text-slate-700">{release.version}</span>
        ) : (
          <span className="text-slate-400">Unassigned</span>
        )}
        <span aria-hidden="true">·</span>
        <span className="truncate max-w-[100px]">{story.domain}</span>
        {story.tasks.length > 0 && (
          <>
            <span aria-hidden="true">·</span>
            <span
              className={`inline-flex items-center gap-0.5 tabular-nums ${
                blockedTasks > 0 ? 'text-red-700 font-medium' : ''
              }`}
            >
              <CheckSquare className="w-3 h-3" />
              {doneTasks}/{story.tasks.length}
            </span>
          </>
        )}
        {story.acceptanceCriteria.length > 0 && (
          <>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">
              {verifiedAc}/{story.acceptanceCriteria.length} AC
            </span>
          </>
        )}
        {linkedDeps.length > 0 && blockedDeps.length === 0 && atRiskDeps.length === 0 && (
          <>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-0.5 tabular-nums text-slate-600">
              <Link2 className="w-3 h-3" />
              {linkedDeps.length}
            </span>
          </>
        )}
      </div>

      {/* Footer: Assignee + Quick Status Fallback */}
      <div className="mt-2.5 pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <Avatar member={member} size="xs" />
          <span className="text-[11px] text-slate-600 truncate">
            {member ? member.name : 'Unassigned'}
          </span>
        </div>

        {onChangeStatus && !isOverlay && (
          <select
            aria-label={`Move ${story.code} to status`}
            value={story.status}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
            onChange={(e) => onChangeStatus(e.target.value as StoryStatus)}
            className="text-[11px] text-slate-500 hover:text-slate-900 bg-transparent border border-transparent hover:border-slate-200 rounded px-1 py-0.5 focus:outline-none focus:ring-1 focus:ring-brand-600 cursor-pointer"
          >
            {COLUMNS.map((col) => (
              <option key={col} value={col}>
                {STORY_STATUS_META[col].label}
              </option>
            ))}
          </select>
        )}
      </div>
    </div>
  );
}

function SortableKanbanCard({
  story,
  hierarchicalNumber,
  release,
  member,
  linkedDeps,
  canEdit,
  wasDraggingRef,
  onOpen,
  onChangeStatus,
}: {
  story: UserStory;
  hierarchicalNumber?: string;
  release: Release | null;
  member: TeamMember | undefined;
  linkedDeps: DependencyItem[];
  canEdit: boolean;
  wasDraggingRef: React.MutableRefObject<boolean>;
  onOpen: () => void;
  onChangeStatus?: (status: StoryStatus) => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: story.id,
    disabled: !canEdit,
    data: {
      type: 'story',
      containerId: containerIdFor(story.status),
    },
  });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      {...(canEdit ? attributes : {})}
      {...(canEdit ? listeners : {})}
      onClick={() => {
        if (wasDraggingRef.current) return;
        onOpen();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          onOpen();
        }
      }}
      className={`group rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 ${
        canEdit ? 'touch-none cursor-grab active:cursor-grabbing' : 'cursor-pointer'
      } ${isDragging ? 'opacity-30' : ''}`}
    >
      <KanbanCardContent
        story={story}
        hierarchicalNumber={hierarchicalNumber}
        release={release}
        member={member}
        linkedDeps={linkedDeps}
        canEdit={canEdit}
        onChangeStatus={canEdit ? onChangeStatus : undefined}
      />
    </div>
  );
}

function KanbanColumn({
  id,
  status,
  stories,
  hierarchyByStoryId,
  releasesById,
  membersById,
  depsByStoryId,
  canEdit,
  isTargetColumn,
  wasDraggingRef,
  onOpenStory,
  onChangeStatus,
  onAddStory,
}: {
  id: string;
  status: StoryStatus;
  stories: UserStory[];
  hierarchyByStoryId: Map<string, { hierarchicalNumber: string }>;
  releasesById: Map<string, Release>;
  membersById: Map<string, TeamMember>;
  depsByStoryId: Map<string, DependencyItem[]>;
  canEdit: boolean;
  isTargetColumn: boolean;
  wasDraggingRef: React.MutableRefObject<boolean>;
  onOpenStory: (storyId: string) => void;
  onChangeStatus: (storyId: string, status: StoryStatus) => void;
  onAddStory: () => void;
}) {
  const { setNodeRef, isOver } = useDroppable({
    id,
    disabled: !canEdit,
    data: {
      type: 'container',
      containerId: id,
    },
  });

  const meta = STORY_STATUS_META[status];
  const points = stories.reduce((sum, s) => sum + s.points, 0);
  const highlighted = canEdit && (isOver || isTargetColumn);

  return (
    <div
      ref={setNodeRef}
      className={`flex flex-col rounded-xl border transition-colors min-h-[460px] max-h-[calc(100vh-240px)] ${
        highlighted
          ? 'bg-brand-50/60 border-brand-500 ring-1 ring-brand-500/20'
          : 'bg-slate-100/70 border-slate-200'
      }`}
    >
      {/* Column Header */}
      <div className="px-3.5 py-3 border-b border-slate-200 bg-white rounded-t-xl flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className="w-2 h-2 rounded-xs shrink-0"
            style={{ backgroundColor: meta.barColor }}
            aria-hidden="true"
          />
          <h2 className="text-xs font-semibold text-slate-900 truncate">{meta.label}</h2>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span className="text-[11px] font-mono tabular-nums text-slate-500">
            {stories.length} · {points}pt
          </span>
          {canEdit && (
            <button
              type="button"
              onClick={onAddStory}
              className="p-0.5 text-slate-400 hover:text-brand-600 rounded"
              title={`Create story in ${meta.label}`}
              aria-label={`Create story in ${meta.label}`}
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Sortable Cards Stack */}
      <div className="p-2.5 space-y-2.5 overflow-y-auto flex-1 min-h-[180px]">
        <SortableContext
          items={stories.map((s) => s.id)}
          strategy={verticalListSortingStrategy}
        >
          {stories.length === 0 ? (
            <div
              className={`h-28 rounded-lg border border-dashed flex flex-col items-center justify-center px-3 text-center transition-colors ${
                highlighted
                  ? 'border-brand-400 bg-brand-50/70 text-brand-700'
                  : 'border-slate-300 text-slate-500'
              }`}
            >
              <p className="text-xs">
                {highlighted
                  ? `Release here to move to ${meta.label}`
                  : canEdit
                  ? 'Drop stories here'
                  : 'No stories in this stage'}
              </p>
              {canEdit && (
                <button
                  type="button"
                  onClick={onAddStory}
                  className="mt-1.5 text-xs font-medium text-brand-600 hover:text-brand-700"
                >
                  + Add story
                </button>
              )}
            </div>
          ) : (
            stories.map((story) => (
              <SortableKanbanCard
                key={story.id}
                story={story}
                hierarchicalNumber={hierarchyByStoryId.get(story.id)?.hierarchicalNumber}
                release={story.releaseId ? releasesById.get(story.releaseId) ?? null : null}
                member={story.assigneeId ? membersById.get(story.assigneeId) : undefined}
                linkedDeps={depsByStoryId.get(story.id) ?? []}
                canEdit={canEdit}
                wasDraggingRef={wasDraggingRef}
                onOpen={() => onOpenStory(story.id)}
                onChangeStatus={
                  canEdit ? (nextStatus) => onChangeStatus(story.id, nextStatus) : undefined
                }
              />
            ))
          )}
        </SortableContext>
      </div>
    </div>
  );
}

export function KanbanBoardView({
  store,
  releaseFilter,
  onChangeReleaseFilter,
  onOpenStory,
  onOpenCreateStory,
}: KanbanBoardViewProps) {
  const [search, setSearch] = useState('');
  const [priorityFilter, setPriorityFilter] = useState<'all' | PriorityLevel>('all');
  const [assigneeFilter, setAssigneeFilter] = useState<string>('all');
  const [blockedOnly, setBlockedOnly] = useState(false);

  // Release Planner parity drag state
  const [activeStoryId, setActiveStoryId] = useState<string | null>(null);
  const [overContainerId, setOverContainerId] = useState<string | null>(null);
  const wasDraggingRef = useRef(false);
  const lastMovedContainerRef = useRef<string | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const releasesById = useMemo(
    () => new Map(store.projectReleases.map((r) => [r.id, r])),
    [store.projectReleases]
  );

  const membersById = useMemo(
    () => new Map(store.db.teamMembers.map((m) => [m.id, m])),
    [store.db.teamMembers]
  );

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

  const filteredStories = useMemo(() => {
    const q = search.trim().toLowerCase();
    return store.projectStories.filter((story) => {
      if (priorityFilter !== 'all' && story.priority !== priorityFilter) return false;
      if (assigneeFilter === 'unassigned' && story.assigneeId !== null) return false;
      if (
        assigneeFilter !== 'all' &&
        assigneeFilter !== 'unassigned' &&
        story.assigneeId !== assigneeFilter
      ) {
        return false;
      }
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
        const hasBlockingDep = linked.some((d) => d.status === 'blocked' || d.status === 'at_risk');
        const hasBlockedTask = story.tasks.some((t) => t.status === 'blocked');
        if (!hasBlockingDep && !hasBlockedTask) return false;
      }
      if (q) {
        const hier = store.projectDomainHierarchy.byStoryId.get(story.id);
        const hay = [
          hier?.hierarchicalNumber ?? '',
          story.code,
          story.title,
          story.domain,
          story.description,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    store.projectStories,
    store.projectDomainHierarchy.byStoryId,
    search,
    priorityFilter,
    assigneeFilter,
    releaseFilter,
    blockedOnly,
    depsByStoryId,
  ]);

  const storiesByContainer = useMemo(() => {
    const map = new Map<string, UserStory[]>();
    COLUMNS.forEach((status) => {
      map.set(containerIdFor(status), []);
    });
    filteredStories.forEach((story) => {
      const key = containerIdFor(story.status);
      if (map.has(key)) {
        map.get(key)!.push(story);
      }
    });
    return map;
  }, [filteredStories]);

  const findContainerForId = useCallback(
    (id: string): string | null => {
      if (storiesByContainer.has(id)) return id;
      for (const [containerId, list] of storiesByContainer.entries()) {
        if (list.some((story) => story.id === id)) {
          return containerId;
        }
      }
      return null;
    },
    [storiesByContainer]
  );

  // Identical multi-container collision detection as ReleasePlannerView:
  // prefer pointerWithin (prioritizing card hits over container), then rectIntersection, then closestCenter.
  const collisionDetectionStrategy: CollisionDetection = useCallback((args) => {
    const pointerHits = pointerWithin(args);
    if (pointerHits.length > 0) {
      const storyHit = pointerHits.find((hit) => !String(hit.id).startsWith('container:'));
      if (storyHit) return [storyHit];
      return pointerHits;
    }
    const rectHits = rectIntersection(args);
    if (rectHits.length > 0) return rectHits;
    return closestCenter(args);
  }, []);

  const activeStory = activeStoryId
    ? store.projectStories.find((s) => s.id === activeStoryId) ?? null
    : null;

  const canEdit = store.canEditActiveProject;

  const handleDragStart = (event: DragStartEvent) => {
    if (!canEdit) return;
    wasDraggingRef.current = true;
    const id = String(event.active.id);
    const startContainer = findContainerForId(id);
    setActiveStoryId(id);
    setOverContainerId(startContainer);
    lastMovedContainerRef.current = startContainer;
  };

  const handleDragOver = (event: DragOverEvent) => {
    if (!canEdit) return;
    const { active, over } = event;
    if (!over) {
      setOverContainerId(null);
      return;
    }

    const activeId = String(active.id);
    const overId = String(over.id);

    const activeContainer = findContainerForId(activeId);
    const targetContainer = findContainerForId(overId);

    setOverContainerId(targetContainer);

    if (
      !activeContainer ||
      !targetContainer ||
      activeContainer === targetContainer ||
      lastMovedContainerRef.current === targetContainer
    ) {
      return;
    }

    lastMovedContainerRef.current = targetContainer;

    // Move story immediately into the hovered status column while dragging so SortableContext updates live
    const targetStatus = statusFromContainer(targetContainer);
    const isOverContainer = overId.startsWith('container:');
    const overStoryId = isOverContainer ? undefined : overId;

    let insertAfter = false;
    if (!isOverContainer && active.rect.current.translated && over.rect) {
      const activeCenterY =
        active.rect.current.translated.top + active.rect.current.translated.height / 2;
      const overCenterY = over.rect.top + over.rect.height / 2;
      insertAfter = activeCenterY > overCenterY;
    }

    store.moveStoryToStatus(activeId, targetStatus, overStoryId, insertAfter);
  };

  const finishDrag = () => {
    setActiveStoryId(null);
    setOverContainerId(null);
    lastMovedContainerRef.current = null;
    window.setTimeout(() => {
      wasDraggingRef.current = false;
    }, 60);
  };

  const handleDragCancel = (_event: DragCancelEvent) => {
    finishDrag();
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    finishDrag();
    if (!canEdit || !over) return;

    const activeId = String(active.id);
    const overId = String(over.id);
    if (activeId === overId) return;

    const activeContainer = findContainerForId(activeId);
    const targetContainer = findContainerForId(overId);
    if (!activeContainer || !targetContainer) return;

    if (activeContainer === targetContainer) {
      // Reordering vertically within the same column
      const columnStories = storiesByContainer.get(activeContainer) ?? [];
      const oldIndex = columnStories.findIndex((s) => s.id === activeId);
      const newIndex = columnStories.findIndex((s) => s.id === overId);
      if (oldIndex !== -1 && newIndex !== -1 && oldIndex !== newIndex) {
        const nextOrder = arrayMove(columnStories, oldIndex, newIndex).map((s) => s.id);
        store.reorderStories(nextOrder);
      }
      return;
    }

    // Fallback in case drag completed faster than onDragOver
    const targetStatus = statusFromContainer(targetContainer);
    const overStoryId = overId.startsWith('container:') ? undefined : overId;
    store.moveStoryToStatus(activeId, targetStatus, overStoryId, false);
  };

  const totalPoints = filteredStories.reduce((sum, s) => sum + s.points, 0);
  const donePoints = (storiesByContainer.get(containerIdFor('done')) ?? []).reduce(
    (sum, s) => sum + s.points,
    0
  );
  const hasFilters =
    search.trim() !== '' ||
    priorityFilter !== 'all' ||
    assigneeFilter !== 'all' ||
    releaseFilter !== 'all' ||
    blockedOnly;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Kanban Board
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Drag any user story card across workflow stages to update status, or drag vertically to reorder within a column.
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <div className="text-xs font-mono tabular-nums text-slate-500 whitespace-nowrap">
            {filteredStories.length} stories · {donePoints}/{totalPoints} pts done
          </div>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 sm:flex-none sm:w-64">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter board stories..."
            className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600"
          />
        </div>

        <select
          aria-label="Filter board by release"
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
          aria-label="Filter board by priority"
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

        <select
          aria-label="Filter board by assignee"
          value={assigneeFilter}
          onChange={(e) => setAssigneeFilter(e.target.value)}
          className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:ring-2 focus:ring-brand-600"
        >
          <option value="all">All Assignees</option>
          <option value="unassigned">Unassigned</option>
          {store.db.teamMembers.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </select>

        <button
          type="button"
          onClick={() => setBlockedOnly((v) => !v)}
          className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
            blockedOnly
              ? 'bg-red-50 border-red-300 text-red-800'
              : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
          }`}
        >
          <AlertTriangle className="w-3.5 h-3.5" />
          Blocked Only
        </button>

        {hasFilters && (
          <button
            type="button"
            onClick={() => {
              setSearch('');
              setPriorityFilter('all');
              setAssigneeFilter('all');
              setBlockedOnly(false);
              onChangeReleaseFilter('all');
            }}
            className="px-2.5 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap"
          >
            Reset
          </button>
        )}
      </div>

      {/* 5-Column Sortable Drag-and-Drop Board (Release Planner Parity) */}
      <DndContext
        sensors={sensors}
        collisionDetection={collisionDetectionStrategy}
        onDragStart={handleDragStart}
        onDragOver={handleDragOver}
        onDragEnd={handleDragEnd}
        onDragCancel={handleDragCancel}
      >
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-3.5 items-start">
          {COLUMNS.map((status) => {
            const colId = containerIdFor(status);
            return (
              <KanbanColumn
                key={status}
                id={colId}
                status={status}
                stories={storiesByContainer.get(colId) ?? []}
                hierarchyByStoryId={store.projectDomainHierarchy.byStoryId}
                releasesById={releasesById}
                membersById={membersById}
                depsByStoryId={depsByStoryId}
                canEdit={canEdit}
                isTargetColumn={Boolean(activeStoryId) && overContainerId === colId}
                wasDraggingRef={wasDraggingRef}
                onOpenStory={onOpenStory}
                onChangeStatus={(storyId, nextStatus) =>
                  store.moveStoryToStatus(storyId, nextStatus)
                }
                onAddStory={() =>
                  onOpenCreateStory(
                    releaseFilter !== 'all' && releaseFilter !== 'unassigned'
                      ? releaseFilter
                      : null
                  )
                }
              />
            );
          })}
        </div>

        <DragOverlay dropAnimation={null}>
          {activeStory ? (
            <KanbanCardContent
              story={activeStory}
              hierarchicalNumber={
                store.projectDomainHierarchy.byStoryId.get(activeStory.id)?.hierarchicalNumber
              }
              release={
                activeStory.releaseId ? releasesById.get(activeStory.releaseId) ?? null : null
              }
              member={
                activeStory.assigneeId ? membersById.get(activeStory.assigneeId) : undefined
              }
              linkedDeps={depsByStoryId.get(activeStory.id) ?? []}
              isOverlay
            />
          ) : null}
        </DragOverlay>
      </DndContext>
    </div>
  );
}
