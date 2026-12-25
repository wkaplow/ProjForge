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
import { Calendar, GripVertical, Link2, Pencil, Plus, Search } from 'lucide-react';
import { useCallback, useMemo, useRef, useState } from 'react';
import { WorkspaceStore } from '../store/useWorkspaceStore';
import {
  DEPENDENCY_STATUS_META,
  DependencyItem,
  PRIORITY_META,
  RELEASE_STATUS_META,
  REQUIREMENT_ITEM_TYPE_META,
  Release,
  RequirementItemType,
  STORY_STATUS_META,
  TeamMember,
  UserStory,
  getRequirementItemType,
} from '../types/requirements';
import { Avatar } from './Avatar';

interface ReleasePlannerViewProps {
  store: WorkspaceStore;
  onOpenStory: (storyId: string) => void;
  onOpenNewRelease: () => void;
  onOpenCalendar: () => void;
  onEditRelease: (release: Release) => void;
  onCreateStoryInRelease: (releaseId: string | null) => void;
  onOpenReleaseDependencies?: (releaseId: string) => void;
}

const UNASSIGNED_CONTAINER = 'container:unassigned';
const containerIdFor = (releaseId: string | null) =>
  releaseId ? `container:${releaseId}` : UNASSIGNED_CONTAINER;

const releaseIdFromContainer = (containerId: string): string | null =>
  containerId === UNASSIGNED_CONTAINER ? null : containerId.replace('container:', '');

function StoryCardContent({
  story,
  member,
  canEdit = true,
  isOverlay = false,
}: {
  story: UserStory;
  member: TeamMember | undefined;
  canEdit?: boolean;
  isOverlay?: boolean;
}) {
  const itemType = getRequirementItemType(story);
  const typeMeta = REQUIREMENT_ITEM_TYPE_META[itemType];
  const isRequirement = itemType === 'requirement';
  const priorityMeta = PRIORITY_META[story.priority];
  const statusMeta = STORY_STATUS_META[story.status];
  const verifiedAc = story.acceptanceCriteria.filter((c) => c.verified).length;
  const totalAc = story.acceptanceCriteria.length;
  const doneTasks = story.tasks.filter((t) => t.status === 'done').length;

  return (
    <div
      className={`p-3.5 rounded-lg border bg-white text-left select-none ${
        isOverlay
          ? 'border-brand-500 shadow-xl ring-2 ring-brand-500/20 w-80 cursor-grabbing'
          : 'border-slate-200 hover:border-slate-300 transition-colors'
      }`}
    >
      <div className="flex items-center justify-between gap-2 text-[11px] mb-1.5">
        <div className="flex items-center gap-1.5 min-w-0">
          {canEdit && (
            <GripVertical
              className="w-3.5 h-3.5 text-slate-300 group-hover:text-slate-500 shrink-0 -ml-1"
              aria-hidden="true"
            />
          )}
          <span className="font-mono font-semibold text-slate-600 whitespace-nowrap">
            {story.code}
          </span>
          <span className="text-slate-300" aria-hidden="true">
            ·
          </span>
          <span
            className={`whitespace-nowrap ${
              isRequirement ? 'font-semibold' : 'font-medium'
            } ${typeMeta.textClass}`}
          >
            {typeMeta.label}
          </span>
          <span className="text-slate-300" aria-hidden="true">
            ·
          </span>
          <span className={`font-medium whitespace-nowrap ${priorityMeta.textClass}`}>
            {priorityMeta.shortLabel}
          </span>
        </div>
        <span className="font-mono tabular-nums text-slate-500 shrink-0">
          {story.points} pt
        </span>
      </div>

      <p className="text-sm font-medium text-slate-900 leading-snug line-clamp-2">
        {story.title}
      </p>

      <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2 text-[11px]">
        <div className="flex items-center gap-1.5 text-slate-500 min-w-0 truncate">
          <span className={`font-medium ${statusMeta.textClass}`}>{statusMeta.label}</span>
          <span aria-hidden="true">·</span>
          <span className="tabular-nums">
            {doneTasks}/{story.tasks.length} tasks
          </span>
          <span aria-hidden="true">·</span>
          <span className="tabular-nums">
            {verifiedAc}/{totalAc} AC
          </span>
        </div>
        <Avatar member={member} size="xs" />
      </div>
    </div>
  );
}

function SortableReleaseStoryCard({
  story,
  member,
  canEdit,
  wasDraggingRef,
  onOpen,
}: {
  story: UserStory;
  member: TeamMember | undefined;
  canEdit: boolean;
  wasDraggingRef: React.MutableRefObject<boolean>;
  onOpen: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({
      id: story.id,
      disabled: !canEdit,
      data: {
        type: 'story',
        containerId: containerIdFor(story.releaseId),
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
      <StoryCardContent story={story} member={member} canEdit={canEdit} />
    </div>
  );
}

function ReleaseColumn({
  id,
  release,
  stories,
  totalInColumnCount,
  isFiltered,
  dependencies,
  members,
  canEdit,
  isTargetColumn,
  wasDraggingRef,
  onOpenStory,
  onEditRelease,
  onAddStory,
  onOpenDependencies,
}: {
  id: string;
  release: Release | null;
  stories: UserStory[];
  totalInColumnCount: number;
  isFiltered: boolean;
  dependencies: DependencyItem[];
  members: TeamMember[];
  canEdit: boolean;
  isTargetColumn: boolean;
  wasDraggingRef: React.MutableRefObject<boolean>;
  onOpenStory: (storyId: string) => void;
  onEditRelease?: () => void;
  onAddStory: () => void;
  onOpenDependencies?: () => void;
}) {
  const { setNodeRef, isOver } = useDroppable({
    id,
    disabled: !canEdit,
    data: {
      type: 'container',
      containerId: id,
    },
  });

  const totalPoints = stories.reduce((sum, s) => sum + s.points, 0);
  const donePoints = stories
    .filter((s) => s.status === 'done')
    .reduce((sum, s) => sum + s.points, 0);
  const doneStories = stories.filter((s) => s.status === 'done').length;
  const pct = stories.length > 0 ? Math.round((doneStories / stories.length) * 100) : 0;

  const totalAc = stories.reduce((sum, s) => sum + s.acceptanceCriteria.length, 0);
  const verifiedAc = stories.reduce(
    (sum, s) => sum + s.acceptanceCriteria.filter((c) => c.verified).length,
    0
  );

  const releaseMeta = release ? RELEASE_STATUS_META[release.status] : null;
  const blockedDepsCount = dependencies.filter((d) => d.status === 'blocked').length;
  const resolvedDepsCount = dependencies.filter((d) => d.status === 'resolved').length;
  const highlighted = isOver || isTargetColumn;

  return (
    <div
      ref={setNodeRef}
      className={`w-[336px] shrink-0 flex flex-col rounded-xl border transition-colors max-h-[calc(100vh-220px)] ${
        highlighted
          ? 'bg-brand-50/60 border-brand-500 ring-1 ring-brand-500/20'
          : 'bg-slate-100/70 border-slate-200'
      }`}
    >
      {/* Column Header */}
      <div className="p-4 border-b border-slate-200 bg-white rounded-t-xl">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            {release ? (
              <>
                <div className="flex items-center gap-2 text-xs">
                  <span className="font-mono font-bold text-slate-900">{release.version}</span>
                  <span className="text-slate-300" aria-hidden="true">
                    ·
                  </span>
                  <span className={`font-medium ${releaseMeta?.textClass}`}>
                    {releaseMeta?.label}
                  </span>
                </div>
                <h3 className="mt-0.5 font-display text-sm font-bold text-slate-900 truncate">
                  {release.name}
                </h3>
              </>
            ) : (
              <>
                <div className="text-xs font-medium text-slate-500">Pool</div>
                <h3 className="mt-0.5 font-display text-sm font-bold text-slate-900">
                  Unassigned Backlog
                </h3>
              </>
            )}
          </div>

          {canEdit && (
            <div className="flex items-center gap-1 shrink-0">
              {release && onEditRelease && (
                <button
                  type="button"
                  onClick={onEditRelease}
                  className="p-1.5 text-slate-400 hover:text-slate-800 rounded-md"
                  aria-label={`Edit release ${release.version}`}
                  title="Edit release"
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={onAddStory}
                className="p-1.5 text-slate-400 hover:text-brand-600 rounded-md"
                aria-label={
                  release
                    ? `Add story or requirement to ${release.version}`
                    : 'Add unassigned story or requirement'
                }
                title="Add story or requirement here"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>

        {release && (
          <>
            {release.goal && (
              <p className="mt-2 text-xs text-slate-500 leading-relaxed line-clamp-2">
                {release.goal}
              </p>
            )}
            <div className="mt-3 flex items-center justify-between text-xs text-slate-500">
              <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                <Calendar className="w-3.5 h-3.5 text-slate-400" />
                {release.targetDate}
              </span>
              <span className="font-mono tabular-nums text-slate-700 font-medium">
                {pct}% done
              </span>
            </div>
            <div className="mt-1.5 h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
              <div
                className="h-full bg-brand-600 transition-all duration-200"
                style={{ width: `${pct}%` }}
              />
            </div>
          </>
        )}

        <div className="mt-2.5 flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-500">
          <span>
            {isFiltered && totalInColumnCount !== stories.length
              ? `${stories.length}/${totalInColumnCount}`
              : stories.length}{' '}
            {stories.length === 1 ? 'item' : 'items'} · {donePoints}/{totalPoints} pts
            {dependencies.length > 0 && (
              <>
                {' '}
                ·{' '}
                <span className={blockedDepsCount > 0 ? 'text-red-700 font-semibold' : ''}>
                  {dependencies.length} {dependencies.length === 1 ? 'dep' : 'deps'}
                </span>
              </>
            )}
          </span>
          {totalAc > 0 && (
            <span>
              {verifiedAc}/{totalAc} AC
            </span>
          )}
        </div>
      </div>

      {/* Stories & Requirements List */}
      <div className="p-3 space-y-2.5 overflow-y-auto flex-1 min-h-[180px]">
        <SortableContext
          items={stories.map((s) => s.id)}
          strategy={verticalListSortingStrategy}
        >
          {stories.length === 0 ? (
            <div
              className={`h-28 rounded-lg border border-dashed flex flex-col items-center justify-center px-4 text-center transition-colors ${
                highlighted
                  ? 'border-brand-400 bg-brand-50/70 text-brand-700'
                  : 'border-slate-300 text-slate-500'
              }`}
            >
              <p className="text-xs">
                {highlighted
                  ? 'Release here to assign item'
                  : isFiltered && totalInColumnCount > 0
                  ? 'No matching items in this column'
                  : canEdit
                  ? 'Drop stories or requirements here to assign'
                  : 'No items in this column'}
              </p>
              {canEdit && (
                <button
                  type="button"
                  onClick={onAddStory}
                  className="mt-1.5 text-xs font-medium text-brand-600 hover:text-brand-700"
                >
                  + Add item
                </button>
              )}
            </div>
          ) : (
            stories.map((story) => (
              <SortableReleaseStoryCard
                key={story.id}
                story={story}
                member={members.find((m) => m.id === story.assigneeId)}
                canEdit={canEdit}
                wasDraggingRef={wasDraggingRef}
                onOpen={() => onOpenStory(story.id)}
              />
            ))
          )}
        </SortableContext>
      </div>
      {/* Associated Dependencies Strip */}
      {dependencies.length > 0 && (
        <div className="px-3.5 py-2.5 border-t border-slate-200 bg-white rounded-b-xl">
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-700">
              <Link2 className="w-3 h-3 text-slate-400" />
              Dependencies
              <span className="font-mono font-normal tabular-nums text-slate-400">
                {resolvedDepsCount}/{dependencies.length}
              </span>
            </span>
            {onOpenDependencies && (
              <button
                type="button"
                onClick={onOpenDependencies}
                className="text-[11px] font-medium text-brand-600 hover:text-brand-700 whitespace-nowrap"
              >
                Manage
              </button>
            )}
          </div>
          <ul className="space-y-1">
            {dependencies.slice(0, 3).map((dep) => (
              <li key={dep.id}>
                <button
                  type="button"
                  onClick={onOpenDependencies}
                  className="w-full text-left flex items-center justify-between gap-2 text-[11px] py-0.5 hover:text-brand-700 transition-colors"
                >
                  <span className="truncate text-slate-700">
                    <span className="font-mono text-slate-400 mr-1">{dep.code}</span>
                    {dep.title}
                  </span>
                  <span
                    className={`shrink-0 font-medium ${DEPENDENCY_STATUS_META[dep.status].textClass}`}
                  >
                    {DEPENDENCY_STATUS_META[dep.status].label}
                  </span>
                </button>
              </li>
            ))}
            {dependencies.length > 3 && (
              <li className="text-[11px] text-slate-400 font-mono">
                +{dependencies.length - 3} more
              </li>
            )}
          </ul>
        </div>
      )}
    </div>
  );
}

export function ReleasePlannerView({
  store,
  onOpenStory,
  onOpenNewRelease,
  onOpenCalendar,
  onEditRelease,
  onCreateStoryInRelease,
  onOpenReleaseDependencies,
}: ReleasePlannerViewProps) {
  const [activeStoryId, setActiveStoryId] = useState<string | null>(null);
  const [overContainerId, setOverContainerId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [domainFilter, setDomainFilter] = useState<string>('all');
  const [typeFilter, setTypeFilter] = useState<'all' | RequirementItemType>('all');
  const wasDraggingRef = useRef(false);
  const lastMovedContainerRef = useRef<string | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const hierarchy = store.projectDomainHierarchy;
  const hasActiveFilters =
    search.trim() !== '' || domainFilter !== 'all' || typeFilter !== 'all';

  const totalCountByContainer = useMemo(() => {
    const counts = new Map<string, number>();
    counts.set(UNASSIGNED_CONTAINER, 0);
    store.projectReleases.forEach((rel) => {
      counts.set(containerIdFor(rel.id), 0);
    });
    store.projectStories.forEach((story) => {
      const key = containerIdFor(story.releaseId);
      const targetKey = counts.has(key) ? key : UNASSIGNED_CONTAINER;
      counts.set(targetKey, (counts.get(targetKey) ?? 0) + 1);
    });
    return counts;
  }, [store.projectReleases, store.projectStories]);

  const filteredStories = useMemo(() => {
    const q = search.trim().toLowerCase();
    return store.projectStories.filter((story) => {
      const itemType = getRequirementItemType(story);
      const hier = hierarchy.byStoryId.get(story.id);
      const storyDomain = hier?.domain ?? (story.domain.trim() || 'Core');

      if (typeFilter !== 'all' && itemType !== typeFilter) return false;
      if (domainFilter !== 'all' && storyDomain.toLowerCase() !== domainFilter.toLowerCase()) {
        return false;
      }
      if (q) {
        const typeMeta = REQUIREMENT_ITEM_TYPE_META[itemType];
        const haystack = [
          hier?.hierarchicalNumber ?? '',
          story.code,
          storyDomain,
          typeMeta.label,
          typeMeta.fullLabel,
          story.title,
          story.asA,
          story.iWant,
          story.soThat,
          story.givenPreconditions ?? '',
          story.whenTrigger ?? '',
          story.thenOutcome ?? '',
          story.description,
          ...story.tasks.map((t) => t.title),
          ...story.acceptanceCriteria.map((c) => c.text),
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [store.projectStories, hierarchy.byStoryId, domainFilter, typeFilter, search]);

  const storiesByContainer = useMemo(() => {
    const map = new Map<string, UserStory[]>();
    map.set(UNASSIGNED_CONTAINER, []);
    store.projectReleases.forEach((rel) => {
      map.set(containerIdFor(rel.id), []);
    });

    filteredStories.forEach((story) => {
      const key = containerIdFor(story.releaseId);
      if (map.has(key)) {
        map.get(key)!.push(story);
      } else {
        map.get(UNASSIGNED_CONTAINER)!.push(story);
      }
    });
    return map;
  }, [store.projectReleases, filteredStories]);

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

  // Multi-container collision detection: prefer pointerWithin so columns/cards under the cursor win,
  // then fall back to rectIntersection and closestCenter.
  const collisionDetectionStrategy: CollisionDetection = useCallback(
    (args) => {
      const pointerHits = pointerWithin(args);
      if (pointerHits.length > 0) {
        // If pointer is inside a story card AND its parent column, prioritize the specific story card
        const storyHit = pointerHits.find((hit) => !String(hit.id).startsWith('container:'));
        if (storyHit) return [storyHit];
        return pointerHits;
      }
      const rectHits = rectIntersection(args);
      if (rectHits.length > 0) return rectHits;
      return closestCenter(args);
    },
    []
  );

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

    // Move story immediately into the new release column while dragging so SortableContext updates live
    const targetReleaseId = releaseIdFromContainer(targetContainer);
    const isOverContainer = overId.startsWith('container:');
    const overStoryId = isOverContainer ? undefined : overId;

    let insertAfter = false;
    if (!isOverContainer && active.rect.current.translated && over.rect) {
      const activeCenterY =
        active.rect.current.translated.top + active.rect.current.translated.height / 2;
      const overCenterY = over.rect.top + over.rect.height / 2;
      insertAfter = activeCenterY > overCenterY;
    }

    store.moveStoryToRelease(activeId, targetReleaseId, overStoryId, insertAfter);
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
    const targetReleaseId = releaseIdFromContainer(targetContainer);
    const overStoryId = overId.startsWith('container:') ? undefined : overId;
    store.moveStoryToRelease(activeId, targetReleaseId, overStoryId, false);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Release Planner
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Drag any user story or requirement card between the unassigned backlog and release milestones, or drag vertically to prioritize within a release.
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto shrink-0">
          <button
            type="button"
            onClick={onOpenCalendar}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Calendar className="w-3.5 h-3.5 text-slate-500" />
            Release Calendar
          </button>
          {canEdit && (
            <button
              type="button"
              onClick={onOpenNewRelease}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              New Release
            </button>
          )}
        </div>
      </div>

      {/* Filter Toolbar for Unassigned Pool & Releases */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-0">
          <div className="relative flex-1 sm:flex-none sm:w-64 min-w-[200px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search pool & releases..."
              aria-label="Search stories and requirements in pool and releases"
              className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600 focus:border-brand-600"
            />
          </div>

          <select
            aria-label="Filter pool and releases by domain"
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
            aria-label="Filter pool and releases by type"
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as 'all' | RequirementItemType)}
            className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:ring-2 focus:ring-brand-600"
          >
            <option value="all">All Types</option>
            <option value="story">Stories</option>
            <option value="requirement">Requirements</option>
          </select>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setDomainFilter('all');
                setTypeFilter('all');
              }}
              className="px-2.5 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap"
            >
              Reset
            </button>
          )}
        </div>

        <div className="text-xs font-mono tabular-nums text-slate-500 whitespace-nowrap">
          {hasActiveFilters
            ? `Showing ${filteredStories.length} of ${store.projectStories.length} items`
            : `${store.projectStories.length} ${store.projectStories.length === 1 ? 'item' : 'items'}`}
        </div>
      </div>

      <DndContext
        sensors={sensors}
        collisionDetection={collisionDetectionStrategy}
        onDragStart={handleDragStart}
        onDragOver={handleDragOver}
        onDragEnd={handleDragEnd}
        onDragCancel={handleDragCancel}
      >
        <div className="flex items-start gap-4 overflow-x-auto pb-4">
          <ReleaseColumn
            id={UNASSIGNED_CONTAINER}
            release={null}
            stories={storiesByContainer.get(UNASSIGNED_CONTAINER) ?? []}
            totalInColumnCount={totalCountByContainer.get(UNASSIGNED_CONTAINER) ?? 0}
            isFiltered={hasActiveFilters}
            dependencies={store.projectDependencies.filter((d) => d.releaseId === null)}
            members={store.db.teamMembers}
            canEdit={canEdit}
            isTargetColumn={
              Boolean(activeStoryId) && overContainerId === UNASSIGNED_CONTAINER
            }
            wasDraggingRef={wasDraggingRef}
            onOpenStory={onOpenStory}
            onAddStory={() => onCreateStoryInRelease(null)}
            onOpenDependencies={
              onOpenReleaseDependencies
                ? () => onOpenReleaseDependencies('unassigned')
                : undefined
            }
          />

          {store.projectReleases.map((rel) => {
            const colId = containerIdFor(rel.id);
            return (
              <ReleaseColumn
                key={rel.id}
                id={colId}
                release={rel}
                stories={storiesByContainer.get(colId) ?? []}
                totalInColumnCount={totalCountByContainer.get(colId) ?? 0}
                isFiltered={hasActiveFilters}
                dependencies={store.projectDependencies.filter((d) => d.releaseId === rel.id)}
                members={store.db.teamMembers}
                canEdit={canEdit}
                isTargetColumn={Boolean(activeStoryId) && overContainerId === colId}
                wasDraggingRef={wasDraggingRef}
                onOpenStory={onOpenStory}
                onEditRelease={canEdit ? () => onEditRelease(rel) : undefined}
                onAddStory={() => onCreateStoryInRelease(rel.id)}
                onOpenDependencies={
                  onOpenReleaseDependencies
                    ? () => onOpenReleaseDependencies(rel.id)
                    : undefined
                }
              />
            );
          })}

          {canEdit && (
            <button
              type="button"
              onClick={onOpenNewRelease}
              className="w-64 h-40 shrink-0 rounded-xl border border-dashed border-slate-300 hover:border-brand-400 hover:bg-brand-50/30 flex flex-col items-center justify-center gap-2 text-slate-500 hover:text-brand-700 transition-colors"
            >
              <Plus className="w-5 h-5" />
              <span className="text-xs font-medium">Add Release Milestone</span>
            </button>
          )}
        </div>

        <DragOverlay dropAnimation={null}>
          {activeStory ? (
            <StoryCardContent
              story={activeStory}
              member={store.db.teamMembers.find((m) => m.id === activeStory.assigneeId)}
              isOverlay
            />
          ) : null}
        </DragOverlay>
      </DndContext>
    </div>
  );
}
