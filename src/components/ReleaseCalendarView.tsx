import {
  DndContext,
  DragEndEvent,
  DragOverlay,
  DragStartEvent,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Download,
  GripVertical,
  Link2,
  Pencil,
  Plus,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { WorkspaceStore } from '../store/useWorkspaceStore';
import {
  DEPENDENCY_STATUS_META,
  DependencyItem,
  DependencyStatus,
  PRIORITY_META,
  RELEASE_STATUS_META,
  Release,
  ReleaseStatus,
  STORY_STATUS_META,
  UserStory,
} from '../types/requirements';
import { downloadProjectHtmlReport } from '../utils/exportProjectHtml';

interface ReleaseCalendarViewProps {
  store: WorkspaceStore;
  onOpenStory: (storyId: string) => void;
  onJumpToRelease: (releaseId: string) => void;
  onOpenReleaseDependencies?: (releaseId: string) => void;
  onEditRelease: (release: Release) => void;
  onCreateReleaseOnDate: (isoDate: string) => void;
}

type CalendarMode = 'week' | 'month' | 'quarter' | 'year';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

function formatIsoDate(year: number, monthIndex: number, day: number): string {
  const m = String(monthIndex + 1).padStart(2, '0');
  const d = String(day).padStart(2, '0');
  return `${year}-${m}-${d}`;
}

function parseIsoDate(iso: string): { year: number; month: number; day: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return null;
  return {
    year: Number(match[1]),
    month: Number(match[2]) - 1,
    day: Number(match[3]),
  };
}

function buildMonthCells(year: number, monthIndex: number) {
  const firstOfMonth = new Date(year, monthIndex, 1);
  const startDayOfWeek = firstOfMonth.getDay();
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const daysInPrevMonth = new Date(year, monthIndex, 0).getDate();

  const cells: Array<{
    iso: string;
    day: number;
    inCurrentMonth: boolean;
  }> = [];

  for (let i = startDayOfWeek - 1; i >= 0; i--) {
    const prevDate = new Date(year, monthIndex - 1, daysInPrevMonth - i);
    cells.push({
      iso: formatIsoDate(prevDate.getFullYear(), prevDate.getMonth(), prevDate.getDate()),
      day: prevDate.getDate(),
      inCurrentMonth: false,
    });
  }

  for (let day = 1; day <= daysInMonth; day++) {
    cells.push({
      iso: formatIsoDate(year, monthIndex, day),
      day,
      inCurrentMonth: true,
    });
  }

  const trailingCount = (7 - (cells.length % 7)) % 7;
  for (let day = 1; day <= trailingCount; day++) {
    const nextDate = new Date(year, monthIndex + 1, day);
    cells.push({
      iso: formatIsoDate(nextDate.getFullYear(), nextDate.getMonth(), nextDate.getDate()),
      day,
      inCurrentMonth: false,
    });
  }

  return cells;
}

function buildWeekCells(year: number, monthIndex: number, day: number) {
  const anchor = new Date(year, monthIndex, day);
  const sunday = new Date(
    anchor.getFullYear(),
    anchor.getMonth(),
    anchor.getDate() - anchor.getDay()
  );

  const cells: Array<{
    iso: string;
    year: number;
    month: number;
    day: number;
    weekday: string;
    inCurrentMonth: boolean;
  }> = [];

  for (let i = 0; i < 7; i++) {
    const d = new Date(sunday.getFullYear(), sunday.getMonth(), sunday.getDate() + i);
    cells.push({
      iso: formatIsoDate(d.getFullYear(), d.getMonth(), d.getDate()),
      year: d.getFullYear(),
      month: d.getMonth(),
      day: d.getDate(),
      weekday: WEEKDAYS[i],
      inCurrentMonth: true,
    });
  }

  return cells;
}

function releaseProgress(releaseId: string, stories: UserStory[]) {
  const relStories = stories.filter((s) => s.releaseId === releaseId);
  const doneStories = relStories.filter((s) => s.status === 'done').length;
  const totalPoints = relStories.reduce((sum, s) => sum + s.points, 0);
  const donePoints = relStories
    .filter((s) => s.status === 'done')
    .reduce((sum, s) => sum + s.points, 0);
  const totalAc = relStories.reduce((sum, s) => sum + s.acceptanceCriteria.length, 0);
  const verifiedAc = relStories.reduce(
    (sum, s) => sum + s.acceptanceCriteria.filter((c) => c.verified).length,
    0
  );
  const pct = relStories.length > 0 ? Math.round((doneStories / relStories.length) * 100) : 0;
  return {
    relStories,
    doneStories,
    totalPoints,
    donePoints,
    totalAc,
    verifiedAc,
    pct,
  };
}

function statusBorderTint(status: ReleaseStatus, selected: boolean) {
  if (selected) return 'border-brand-500 bg-brand-50/70';
  switch (status) {
    case 'shipped':
      return 'border-emerald-200 bg-emerald-50/50 hover:border-emerald-300';
    case 'at_risk':
      return 'border-amber-200 bg-amber-50/60 hover:border-amber-300';
    case 'active':
      return 'border-brand-200 bg-brand-50/40 hover:border-brand-300';
    default:
      return 'border-slate-200 bg-slate-50 hover:border-slate-300';
  }
}

function dependencyBorderTint(status: DependencyStatus) {
  switch (status) {
    case 'blocked':
      return 'border-red-300 bg-red-50/70 hover:border-red-400';
    case 'at_risk':
      return 'border-amber-300 bg-amber-50/70 hover:border-amber-400';
    case 'resolved':
      return 'border-emerald-300 bg-emerald-50/60 hover:border-emerald-400';
    default:
      return 'border-brand-200 bg-brand-50/50 hover:border-brand-300';
  }
}

function dependencyDayTileClass(deps: DependencyItem[]) {
  if (deps.some((d) => d.status === 'blocked')) {
    return 'border border-dashed border-red-400 bg-red-50 text-red-800 font-semibold hover:bg-red-100/70';
  }
  if (deps.some((d) => d.status === 'at_risk')) {
    return 'border border-dashed border-amber-400 bg-amber-50 text-amber-800 font-semibold hover:bg-amber-100/70';
  }
  if (deps.every((d) => d.status === 'resolved')) {
    return 'border border-dashed border-emerald-400 bg-emerald-50 text-emerald-800 font-semibold hover:bg-emerald-100/70';
  }
  return 'border border-dashed border-brand-300 bg-brand-50 text-brand-800 font-semibold hover:bg-brand-100/70';
}

function DraggableCalendarRelease({
  release,
  pct,
  storyCount,
  selected,
  wasDraggingRef,
  onSelect,
  canEdit,
}: {
  release: Release;
  pct: number;
  storyCount: number;
  selected: boolean;
  wasDraggingRef: React.MutableRefObject<boolean>;
  onSelect: () => void;
  canEdit: boolean;
}) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: release.id,
    disabled: !canEdit,
  });

  const meta = RELEASE_STATUS_META[release.status];

  return (
    <div
      ref={setNodeRef}
      {...(canEdit ? attributes : {})}
      {...(canEdit ? listeners : {})}
      onClick={(e) => {
        e.stopPropagation();
        if (wasDraggingRef.current) return;
        onSelect();
      }}
      className={`group px-2 py-1.5 rounded-md border text-left transition-colors touch-none select-none ${
        canEdit ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer'
      } ${statusBorderTint(
        release.status,
        selected
      )} ${isDragging ? 'opacity-30' : ''}`}
      title={
        canEdit
          ? `${release.version} ${release.name} — Drag onto another day to reschedule`
          : `${release.version} ${release.name}`
      }
    >
      <div className="flex items-center justify-between gap-1 text-[11px]">
        <span className="inline-flex items-center gap-1 min-w-0 font-mono font-semibold text-slate-900">
          {canEdit && (
            <GripVertical className="w-3 h-3 text-slate-400 shrink-0 -ml-0.5" aria-hidden="true" />
          )}
          <span className="truncate">{release.version}</span>
        </span>
        <span className="font-mono tabular-nums text-[10px] text-slate-600 shrink-0">
          {pct}%
        </span>
      </div>
      <div className="text-[11px] font-medium text-slate-800 truncate leading-tight mt-0.5">
        {release.name}
      </div>
      <div className="text-[10px] text-slate-500 mt-0.5 flex items-center justify-between gap-1">
        <span className={`truncate ${meta.textClass}`}>{meta.label}</span>
        <span className="font-mono tabular-nums shrink-0">{storyCount} st</span>
      </div>
    </div>
  );
}

function DraggableCalendarDependency({
  dep,
  releaseVersion,
  wasDraggingRef,
  onClick,
  canEdit,
}: {
  dep: DependencyItem;
  releaseVersion: string | null;
  wasDraggingRef: React.MutableRefObject<boolean>;
  onClick: () => void;
  canEdit: boolean;
}) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: `dep:${dep.id}`,
    disabled: !canEdit,
  });

  const meta = DEPENDENCY_STATUS_META[dep.status];

  return (
    <div
      ref={setNodeRef}
      {...(canEdit ? attributes : {})}
      {...(canEdit ? listeners : {})}
      onClick={(e) => {
        e.stopPropagation();
        if (wasDraggingRef.current) return;
        onClick();
      }}
      className={`group px-2 py-1 rounded-md border border-dashed text-left transition-colors touch-none select-none ${
        canEdit ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer'
      } ${dependencyBorderTint(
        dep.status
      )} ${isDragging ? 'opacity-30' : ''}`}
      title={
        canEdit
          ? `${dep.code}: ${dep.title} (${meta.label} · ${dep.ownerTeam}) — Drag onto another day to reschedule`
          : `${dep.code}: ${dep.title} (${meta.label} · ${dep.ownerTeam})`
      }
    >
      <div className="flex items-center justify-between gap-1 text-[10px]">
        <span className="inline-flex items-center gap-1 min-w-0 font-mono font-semibold text-slate-800">
          <Link2 className="w-2.5 h-2.5 text-slate-500 shrink-0" aria-hidden="true" />
          <span className="truncate">{dep.code}</span>
        </span>
        <span className={`font-medium shrink-0 ${meta.textClass}`}>{meta.label}</span>
      </div>
      <div className="text-[11px] font-medium text-slate-800 truncate leading-tight mt-0.5">
        {dep.title}
      </div>
      <div className="text-[10px] text-slate-500 mt-0.5 flex items-center justify-between gap-1">
        <span className="truncate">{dep.ownerTeam}</span>
        {releaseVersion && (
          <span className="font-mono tabular-nums shrink-0 text-slate-600">
            {releaseVersion}
          </span>
        )}
      </div>
    </div>
  );
}

function CalendarDayCell({
  iso,
  day,
  monthLabel,
  inCurrentMonth,
  isToday,
  isWeekView = false,
  releases,
  dependencies,
  releaseVersionById,
  stories,
  selectedReleaseId,
  wasDraggingRef,
  onSelectRelease,
  onClickDependency,
  onCreateReleaseOnDate,
  canEdit,
}: {
  iso: string;
  day: number;
  monthLabel?: string;
  inCurrentMonth: boolean;
  isToday: boolean;
  isWeekView?: boolean;
  releases: Release[];
  dependencies: DependencyItem[];
  releaseVersionById: Map<string, string>;
  stories: UserStory[];
  selectedReleaseId: string | null;
  wasDraggingRef: React.MutableRefObject<boolean>;
  onSelectRelease: (releaseId: string) => void;
  onClickDependency: (dep: DependencyItem) => void;
  onCreateReleaseOnDate: (isoDate: string) => void;
  canEdit: boolean;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: `day:${iso}`, disabled: !canEdit });

  return (
    <div
      ref={setNodeRef}
      className={`group/cell ${
        isWeekView ? 'min-h-[340px] p-2.5' : 'min-h-[112px] p-2'
      } border-b border-r border-slate-200 flex flex-col transition-colors ${
        isOver
          ? 'bg-brand-50/80 ring-1 ring-inset ring-brand-400'
          : inCurrentMonth
          ? 'bg-white'
          : 'bg-slate-50/70'
      }`}
    >
      <div className="flex items-center justify-between gap-1 mb-1.5">
        <div className="flex items-center gap-1.5">
          <span
            className={`text-xs font-mono tabular-nums inline-flex items-center justify-center ${
              isToday
                ? 'w-6 h-6 rounded-md bg-brand-600 text-white font-semibold'
                : inCurrentMonth
                ? 'text-slate-700 font-medium'
                : 'text-slate-400'
            }`}
          >
            {day}
          </span>
          {monthLabel && (
            <span className="text-[11px] font-medium text-slate-400">{monthLabel}</span>
          )}
        </div>

        {canEdit && (
          <button
            type="button"
            onClick={() => onCreateReleaseOnDate(iso)}
            className="opacity-0 group-hover/cell:opacity-100 focus:opacity-100 p-0.5 text-slate-400 hover:text-brand-600 rounded transition-opacity"
            aria-label={`Schedule release on ${iso}`}
            title={`Schedule release on ${iso}`}
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      <div className="space-y-1.5 flex-1">
        {releases.map((rel) => {
          const stats = releaseProgress(rel.id, stories);
          return (
            <DraggableCalendarRelease
              key={rel.id}
              release={rel}
              pct={stats.pct}
              storyCount={stats.relStories.length}
              selected={selectedReleaseId === rel.id}
              wasDraggingRef={wasDraggingRef}
              onSelect={() => onSelectRelease(rel.id)}
              canEdit={canEdit}
            />
          );
        })}

        {dependencies.map((dep) => (
          <DraggableCalendarDependency
            key={dep.id}
            dep={dep}
            releaseVersion={dep.releaseId ? releaseVersionById.get(dep.releaseId) ?? null : null}
            wasDraggingRef={wasDraggingRef}
            onClick={() => onClickDependency(dep)}
            canEdit={canEdit}
          />
        ))}
      </div>
    </div>
  );
}

export function ReleaseCalendarView({
  store,
  onOpenStory,
  onJumpToRelease,
  onOpenReleaseDependencies,
  onEditRelease,
  onCreateReleaseOnDate,
}: ReleaseCalendarViewProps) {
  const canEdit = store.canEditActiveProject;
  const todayIso = useMemo(() => {
    const now = new Date();
    return formatIsoDate(now.getFullYear(), now.getMonth(), now.getDate());
  }, []);

  const getInitialCursor = () => {
    const upcoming = store.projectReleases[0];
    if (upcoming) {
      const parsed = parseIsoDate(upcoming.targetDate);
      if (parsed) return { year: parsed.year, month: parsed.month, day: parsed.day };
    }
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth(), day: now.getDate() };
  };

  const [mode, setMode] = useState<CalendarMode>('month');
  const [cursor, setCursor] = useState<{ year: number; month: number; day: number }>(() =>
    getInitialCursor()
  );
  const [selectedReleaseId, setSelectedReleaseId] = useState<string | null>(
    () => store.projectReleases[0]?.id ?? null
  );
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const wasDraggingRef = useRef(false);

  // Sync selected release when project changes or release is deleted
  useEffect(() => {
    if (
      !selectedReleaseId ||
      !store.projectReleases.some((r) => r.id === selectedReleaseId)
    ) {
      setSelectedReleaseId(store.projectReleases[0]?.id ?? null);
    }
  }, [store.activeProject?.id, store.projectReleases, selectedReleaseId]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } })
  );

  const releasesByDate = useMemo(() => {
    const map = new Map<string, Release[]>();
    store.projectReleases.forEach((rel) => {
      const list = map.get(rel.targetDate) ?? [];
      list.push(rel);
      map.set(rel.targetDate, list);
    });
    return map;
  }, [store.projectReleases]);

  const dependenciesByDate = useMemo(() => {
    const map = new Map<string, DependencyItem[]>();
    store.projectDependencies.forEach((dep) => {
      if (!dep.dueDate) return;
      const list = map.get(dep.dueDate) ?? [];
      list.push(dep);
      map.set(dep.dueDate, list);
    });
    return map;
  }, [store.projectDependencies]);

  const releaseVersionById = useMemo(() => {
    const map = new Map<string, string>();
    store.projectReleases.forEach((rel) => map.set(rel.id, rel.version));
    return map;
  }, [store.projectReleases]);

  const selectedRelease =
    store.projectReleases.find((r) => r.id === selectedReleaseId) ?? null;

  const selectedStats = useMemo(() => {
    if (!selectedRelease) return null;
    return releaseProgress(selectedRelease.id, store.projectStories);
  }, [selectedRelease, store.projectStories]);

  const selectedDependencies = useMemo(() => {
    if (!selectedRelease) return [];
    return store.projectDependencies.filter((d) => d.releaseId === selectedRelease.id);
  }, [selectedRelease, store.projectDependencies]);

  const shiftPeriod = (direction: -1 | 1) => {
    setCursor((prev) => {
      if (mode === 'week') {
        const nextDate = new Date(prev.year, prev.month, prev.day + direction * 7);
        return {
          year: nextDate.getFullYear(),
          month: nextDate.getMonth(),
          day: nextDate.getDate(),
        };
      }
      const deltaMonths =
        mode === 'month' ? direction : mode === 'quarter' ? direction * 3 : direction * 12;
      const nextDate = new Date(prev.year, prev.month + deltaMonths, 1);
      return { year: nextDate.getFullYear(), month: nextDate.getMonth(), day: 1 };
    });
  };

  const jumpToToday = () => {
    const now = new Date();
    setCursor({ year: now.getFullYear(), month: now.getMonth(), day: now.getDate() });
  };

  const focusRelease = (rel: Release) => {
    setSelectedReleaseId(rel.id);
    const parsed = parseIsoDate(rel.targetDate);
    if (parsed) {
      setCursor({ year: parsed.year, month: parsed.month, day: parsed.day });
    }
  };

  const handleClickDependency = (dep: DependencyItem) => {
    if (dep.releaseId && store.projectReleases.some((r) => r.id === dep.releaseId)) {
      setSelectedReleaseId(dep.releaseId);
    } else if (onOpenReleaseDependencies) {
      onOpenReleaseDependencies('unassigned');
    }
  };

  const handleDragStart = (event: DragStartEvent) => {
    if (!canEdit) return;
    wasDraggingRef.current = true;
    setDraggingId(String(event.active.id));
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    setDraggingId(null);
    window.setTimeout(() => {
      wasDraggingRef.current = false;
    }, 60);

    if (!canEdit || !over) return;
    const overId = String(over.id);
    if (!overId.startsWith('day:')) return;
    const nextIsoDate = overId.replace('day:', '');
    const activeId = String(active.id);

    if (activeId.startsWith('dep:')) {
      const depId = activeId.replace('dep:', '');
      const existingDep = store.projectDependencies.find((d) => d.id === depId);
      if (!existingDep || existingDep.dueDate === nextIsoDate) return;
      store.updateDependency(depId, { dueDate: nextIsoDate });
      if (existingDep.releaseId) {
        setSelectedReleaseId(existingDep.releaseId);
      }
      return;
    }

    const existing = store.projectReleases.find((r) => r.id === activeId);
    if (!existing || existing.targetDate === nextIsoDate) return;
    store.updateRelease(activeId, { targetDate: nextIsoDate });
    setSelectedReleaseId(activeId);
  };

  const weekCells = useMemo(
    () => buildWeekCells(cursor.year, cursor.month, cursor.day),
    [cursor.year, cursor.month, cursor.day]
  );

  const monthCells = useMemo(
    () => buildMonthCells(cursor.year, cursor.month),
    [cursor.year, cursor.month]
  );

  const quarterMonths = useMemo(() => {
    return [0, 1, 2].map((offset) => {
      const d = new Date(cursor.year, cursor.month + offset, 1);
      return {
        year: d.getFullYear(),
        month: d.getMonth(),
        label: `${MONTH_NAMES[d.getMonth()]} ${d.getFullYear()}`,
        cells: buildMonthCells(d.getFullYear(), d.getMonth()),
      };
    });
  }, [cursor.year, cursor.month]);

  const yearMonths = useMemo(() => {
    return Array.from({ length: 12 }, (_, monthIndex) => ({
      year: cursor.year,
      month: monthIndex,
      label: MONTH_NAMES[monthIndex],
      cells: buildMonthCells(cursor.year, monthIndex),
    }));
  }, [cursor.year]);

  const yearReleaseCount = useMemo(() => {
    return store.projectReleases.filter((r) => {
      const parsed = parseIsoDate(r.targetDate);
      return parsed?.year === cursor.year;
    }).length;
  }, [store.projectReleases, cursor.year]);

  const yearDependencyCount = useMemo(() => {
    return store.projectDependencies.filter((d) => {
      if (!d.dueDate) return false;
      const parsed = parseIsoDate(d.dueDate);
      return parsed?.year === cursor.year;
    }).length;
  }, [store.projectDependencies, cursor.year]);

  const draggingRelease =
    draggingId && !draggingId.startsWith('dep:')
      ? store.projectReleases.find((r) => r.id === draggingId) ?? null
      : null;

  const draggingDependency =
    draggingId && draggingId.startsWith('dep:')
      ? store.projectDependencies.find((d) => d.id === draggingId.replace('dep:', '')) ??
        null
      : null;

  const weekStart = weekCells[0];
  const weekEnd = weekCells[6];
  const weekHeading =
    weekStart.year !== weekEnd.year
      ? `${MONTH_NAMES[weekStart.month].slice(0, 3)} ${weekStart.day}, ${weekStart.year} – ${MONTH_NAMES[
          weekEnd.month
        ].slice(0, 3)} ${weekEnd.day}, ${weekEnd.year}`
      : weekStart.month !== weekEnd.month
      ? `${MONTH_NAMES[weekStart.month].slice(0, 3)} ${weekStart.day} – ${MONTH_NAMES[
          weekEnd.month
        ].slice(0, 3)} ${weekEnd.day}, ${weekEnd.year}`
      : `${MONTH_NAMES[weekStart.month].slice(0, 3)} ${weekStart.day} – ${weekEnd.day}, ${weekStart.year}`;

  const headingLabel =
    mode === 'week'
      ? weekHeading
      : mode === 'month'
      ? `${MONTH_NAMES[cursor.month]} ${cursor.year}`
      : mode === 'quarter'
      ? `${MONTH_NAMES[quarterMonths[0].month].slice(0, 3)} ${quarterMonths[0].year} – ${MONTH_NAMES[
          quarterMonths[2].month
        ].slice(0, 3)} ${quarterMonths[2].year}`
      : `${cursor.year}`;

  return (
    <div className="space-y-5">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Release Calendar
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Track release target dates and dependency due dates, drag items onto a new date to reschedule, or click any day to add a release.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {/* Segmented Mode Control */}
          <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
            <button
              type="button"
              onClick={() => setMode('week')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                mode === 'week'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Week
            </button>
            <button
              type="button"
              onClick={() => setMode('month')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                mode === 'month'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Month
            </button>
            <button
              type="button"
              onClick={() => setMode('quarter')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                mode === 'quarter'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Quarter
            </button>
            <button
              type="button"
              onClick={() => setMode('year')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                mode === 'year'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Year
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              if (!store.activeProject) return;
              downloadProjectHtmlReport(
                store.activeProject,
                store.projectReleases,
                store.projectStories,
                store.db.teamMembers,
                { dependencies: store.projectDependencies }
              );
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5 text-slate-500" />
            Export HTML
          </button>

          {canEdit && (
            <button
              type="button"
              onClick={() =>
                onCreateReleaseOnDate(
                  formatIsoDate(cursor.year, cursor.month, mode === 'week' ? cursor.day : 15)
                )
              }
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              New Release
            </button>
          )}
        </div>
      </div>

      {/* Main Split: Calendar Grid + Release Inspector */}
      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_360px] gap-6 items-start">
        {/* Calendar Surface */}
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {/* Calendar Navigation Bar */}
          <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => shiftPeriod(-1)}
                className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md border border-slate-200"
                aria-label="Previous period"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={jumpToToday}
                className="px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-md border border-slate-200 whitespace-nowrap"
              >
                Today
              </button>
              <button
                type="button"
                onClick={() => shiftPeriod(1)}
                className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md border border-slate-200"
                aria-label="Next period"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
              <h2 className="ml-2 font-display text-base font-bold text-slate-900 tabular-nums">
                {headingLabel}
              </h2>
              {mode === 'year' && (
                <span className="text-xs font-mono tabular-nums text-slate-500">
                  · {yearReleaseCount} {yearReleaseCount === 1 ? 'release' : 'releases'}
                  {yearDependencyCount > 0 && (
                    <>
                      {' '}
                      · {yearDependencyCount} {yearDependencyCount === 1 ? 'dep' : 'deps'}
                    </>
                  )}
                </span>
              )}
            </div>

            {/* Quick Milestone Jump Links */}
            {store.projectReleases.length > 0 && (
              <div className="flex items-center gap-2 text-xs text-slate-500 overflow-x-auto">
                <span className="shrink-0">Jump:</span>
                {store.projectReleases.map((rel, idx) => (
                  <span key={rel.id} className="inline-flex items-center gap-2 shrink-0">
                    {idx > 0 && <span aria-hidden="true">·</span>}
                    <button
                      type="button"
                      onClick={() => focusRelease(rel)}
                      className={`font-mono hover:text-brand-700 transition-colors whitespace-nowrap ${
                        selectedReleaseId === rel.id
                          ? 'text-brand-700 font-semibold'
                          : 'text-slate-700'
                      }`}
                    >
                      {rel.version}
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>

          {mode === 'week' || mode === 'month' ? (
            <DndContext
              sensors={sensors}
              onDragStart={handleDragStart}
              onDragEnd={handleDragEnd}
            >
              {/* Weekday Header */}
              <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-50/70">
                {mode === 'week'
                  ? weekCells.map((cell) => {
                      const isToday = cell.iso === todayIso;
                      return (
                        <div
                          key={cell.iso}
                          className={`py-2 px-3 text-xs font-medium border-r last:border-r-0 border-slate-200 flex items-center justify-between gap-1 ${
                            isToday ? 'text-brand-700 bg-brand-50/60' : 'text-slate-500'
                          }`}
                        >
                          <span>{cell.weekday}</span>
                          <span className="font-mono tabular-nums text-[11px]">
                            {MONTH_NAMES[cell.month].slice(0, 3)} {cell.day}
                          </span>
                        </div>
                      );
                    })
                  : WEEKDAYS.map((dayName) => (
                      <div
                        key={dayName}
                        className="py-2 px-3 text-xs font-medium text-slate-500 border-r last:border-r-0 border-slate-200"
                      >
                        {dayName}
                      </div>
                    ))}
              </div>

              {/* Day Cells */}
              <div className="grid grid-cols-7 -mr-px -mb-px">
                {(mode === 'week' ? weekCells : monthCells).map((cell) => (
                  <CalendarDayCell
                    key={cell.iso}
                    iso={cell.iso}
                    day={cell.day}
                    monthLabel={
                      mode === 'week' && 'month' in cell && typeof cell.month === 'number'
                        ? MONTH_NAMES[cell.month].slice(0, 3)
                        : undefined
                    }
                    inCurrentMonth={cell.inCurrentMonth}
                    isToday={cell.iso === todayIso}
                    isWeekView={mode === 'week'}
                    releases={releasesByDate.get(cell.iso) ?? []}
                    dependencies={dependenciesByDate.get(cell.iso) ?? []}
                    releaseVersionById={releaseVersionById}
                    stories={store.projectStories}
                    selectedReleaseId={selectedReleaseId}
                    wasDraggingRef={wasDraggingRef}
                    onSelectRelease={(id) => setSelectedReleaseId(id)}
                    onClickDependency={handleClickDependency}
                    onCreateReleaseOnDate={onCreateReleaseOnDate}
                    canEdit={canEdit}
                  />
                ))}
              </div>

              <DragOverlay dropAnimation={null}>
                {draggingRelease ? (
                  <div className="px-2.5 py-2 rounded-md border border-brand-400 bg-white shadow-lg w-44">
                    <div className="font-mono text-xs font-bold text-slate-900">
                      {draggingRelease.version}
                    </div>
                    <div className="text-xs text-slate-700 truncate">
                      {draggingRelease.name}
                    </div>
                  </div>
                ) : draggingDependency ? (
                  <div className="px-2.5 py-2 rounded-md border border-dashed border-brand-400 bg-white shadow-lg w-44">
                    <div className="font-mono text-xs font-bold text-slate-900 flex items-center gap-1">
                      <Link2 className="w-3 h-3 text-slate-500" />
                      {draggingDependency.code}
                    </div>
                    <div className="text-xs text-slate-700 truncate">
                      {draggingDependency.title}
                    </div>
                  </div>
                ) : null}
              </DragOverlay>
            </DndContext>
          ) : mode === 'quarter' ? (
            /* Quarter 3-Month Overview */
            <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-slate-200">
              {quarterMonths.map((m) => {
                const monthReleases = store.projectReleases.filter((r) => {
                  const parsed = parseIsoDate(r.targetDate);
                  return parsed && parsed.year === m.year && parsed.month === m.month;
                });
                const monthDeps = store.projectDependencies.filter((d) => {
                  if (!d.dueDate) return false;
                  const parsed = parseIsoDate(d.dueDate);
                  return parsed && parsed.year === m.year && parsed.month === m.month;
                });

                return (
                  <div key={`${m.year}-${m.month}`} className="p-4">
                    <div className="flex items-center justify-between mb-3">
                      <h3 className="font-display text-sm font-bold text-slate-900">
                        {m.label}
                      </h3>
                      <button
                        type="button"
                        onClick={() => {
                          setCursor({ year: m.year, month: m.month, day: 1 });
                          setMode('month');
                        }}
                        className="text-[11px] font-medium text-brand-600 hover:text-brand-700"
                      >
                        Expand
                      </button>
                    </div>

                    <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-medium text-slate-400 mb-1.5">
                      {WEEKDAYS.map((w) => (
                        <span key={w}>{w.slice(0, 2)}</span>
                      ))}
                    </div>

                    <div className="grid grid-cols-7 gap-1">
                      {m.cells.map((cell) => {
                        const dayReleases = releasesByDate.get(cell.iso) ?? [];
                        const dayDeps = dependenciesByDate.get(cell.iso) ?? [];
                        const hasRelease = dayReleases.length > 0;
                        const hasDeps = dayDeps.length > 0;
                        const isSelectedDay = dayReleases.some(
                          (r) => r.id === selectedReleaseId
                        );
                        const isToday = cell.iso === todayIso;

                        const tooltipParts = [
                          ...dayReleases.map((r) => `${r.version} ${r.name}`),
                          ...dayDeps.map(
                            (d) =>
                              `${d.code} ${d.title} (${DEPENDENCY_STATUS_META[d.status].label})`
                          ),
                        ];

                        return (
                          <button
                            key={cell.iso}
                            type="button"
                            onClick={() => {
                              if (hasRelease) {
                                setSelectedReleaseId(dayReleases[0].id);
                              } else if (hasDeps) {
                                handleClickDependency(dayDeps[0]);
                              } else if (canEdit) {
                                onCreateReleaseOnDate(cell.iso);
                              }
                            }}
                            title={
                              tooltipParts.length > 0
                                ? tooltipParts.join(' · ')
                                : canEdit
                                ? `Schedule release on ${cell.iso}`
                                : undefined
                            }
                            className={`h-8 rounded-md text-xs font-mono tabular-nums flex flex-col items-center justify-center transition-colors relative ${
                              !cell.inCurrentMonth
                                ? 'text-slate-300'
                                : isSelectedDay
                                ? 'bg-brand-600 text-white font-semibold'
                                : hasRelease
                                ? 'bg-slate-900 text-white font-semibold hover:bg-slate-800'
                                : hasDeps
                                ? dependencyDayTileClass(dayDeps)
                                : isToday
                                ? 'border border-brand-300 text-brand-800 font-semibold'
                                : 'text-slate-700 hover:bg-slate-100'
                            }`}
                          >
                            <span>{cell.day}</span>
                            {hasRelease && hasDeps && cell.inCurrentMonth && (
                              <span
                                className="w-1.5 h-0.5 bg-amber-300 rounded-full mt-0.5"
                                aria-hidden="true"
                              />
                            )}
                          </button>
                        );
                      })}
                    </div>

                    {/* Releases & Dependencies falling in this month */}
                    <div className="mt-4 pt-3 border-t border-slate-100 space-y-2">
                      {monthReleases.map((rel) => {
                        const stats = releaseProgress(rel.id, store.projectStories);
                        const meta = RELEASE_STATUS_META[rel.status];
                        return (
                          <button
                            key={rel.id}
                            type="button"
                            onClick={() => setSelectedReleaseId(rel.id)}
                            className={`w-full text-left p-2 rounded-lg border transition-colors ${statusBorderTint(
                              rel.status,
                              selectedReleaseId === rel.id
                            )}`}
                          >
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-mono font-semibold text-slate-900">
                                {rel.version}
                              </span>
                              <span className="font-mono tabular-nums text-[11px] text-slate-500">
                                {rel.targetDate.slice(5)}
                              </span>
                            </div>
                            <div className="text-xs font-medium text-slate-800 truncate mt-0.5">
                              {rel.name}
                            </div>
                            <div className="text-[11px] text-slate-500 mt-1 flex items-center justify-between">
                              <span className={meta.textClass}>{meta.label}</span>
                              <span className="font-mono tabular-nums">{stats.pct}% done</span>
                            </div>
                          </button>
                        );
                      })}

                      {monthDeps.map((dep) => {
                        const meta = DEPENDENCY_STATUS_META[dep.status];
                        const relVer = dep.releaseId
                          ? releaseVersionById.get(dep.releaseId) ?? null
                          : null;
                        return (
                          <button
                            key={dep.id}
                            type="button"
                            onClick={() => handleClickDependency(dep)}
                            className={`w-full text-left p-2 rounded-lg border border-dashed transition-colors ${dependencyBorderTint(
                              dep.status
                            )}`}
                          >
                            <div className="flex items-center justify-between text-xs">
                              <span className="inline-flex items-center gap-1 font-mono font-semibold text-slate-800">
                                <Link2 className="w-3 h-3 text-slate-400" />
                                {dep.code}
                              </span>
                              <span className="font-mono tabular-nums text-[11px] text-slate-500">
                                {dep.dueDate.slice(5)}
                              </span>
                            </div>
                            <div className="text-xs font-medium text-slate-800 truncate mt-0.5">
                              {dep.title}
                            </div>
                            <div className="text-[11px] text-slate-500 mt-1 flex items-center justify-between gap-2">
                              <span className={meta.textClass}>{meta.label}</span>
                              <span className="font-mono tabular-nums truncate">
                                {relVer ?? 'Unassigned'}
                              </span>
                            </div>
                          </button>
                        );
                      })}

                      {monthReleases.length === 0 && monthDeps.length === 0 && (
                        <p className="text-xs text-slate-400">
                          No releases or dependencies due.
                        </p>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            /* Full 12-Month Year Overview */
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 bg-slate-200 gap-px">
              {yearMonths.map((m) => {
                const monthReleases = store.projectReleases.filter((r) => {
                  const parsed = parseIsoDate(r.targetDate);
                  return parsed && parsed.year === m.year && parsed.month === m.month;
                });
                const monthDeps = store.projectDependencies.filter((d) => {
                  if (!d.dueDate) return false;
                  const parsed = parseIsoDate(d.dueDate);
                  return parsed && parsed.year === m.year && parsed.month === m.month;
                });

                return (
                  <div key={`${m.year}-${m.month}`} className="bg-white p-3.5 flex flex-col">
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <button
                        type="button"
                        onClick={() => {
                          setCursor({ year: m.year, month: m.month, day: 1 });
                          setMode('month');
                        }}
                        className="font-display text-xs font-bold text-slate-900 hover:text-brand-600 transition-colors"
                      >
                        {m.label}
                      </button>
                      {(monthReleases.length > 0 || monthDeps.length > 0) && (
                        <span className="text-[11px] font-mono tabular-nums text-slate-500 truncate">
                          {monthReleases.length > 0 && (
                            <span className="text-brand-700 font-medium">
                              {monthReleases.length} rel
                            </span>
                          )}
                          {monthReleases.length > 0 && monthDeps.length > 0 && ' · '}
                          {monthDeps.length > 0 && (
                            <span
                              className={
                                monthDeps.some((d) => d.status === 'blocked')
                                  ? 'text-red-700 font-medium'
                                  : 'text-slate-600'
                              }
                            >
                              {monthDeps.length} {monthDeps.length === 1 ? 'dep' : 'deps'}
                            </span>
                          )}
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-7 gap-0.5 text-center text-[10px] text-slate-400 mb-1">
                      {WEEKDAYS.map((w) => (
                        <span key={w}>{w[0]}</span>
                      ))}
                    </div>

                    <div className="grid grid-cols-7 gap-0.5">
                      {m.cells.map((cell) => {
                        const dayReleases = releasesByDate.get(cell.iso) ?? [];
                        const dayDeps = dependenciesByDate.get(cell.iso) ?? [];
                        const hasRelease = dayReleases.length > 0;
                        const hasDeps = dayDeps.length > 0;
                        const isSelectedDay = dayReleases.some(
                          (r) => r.id === selectedReleaseId
                        );
                        const isToday = cell.iso === todayIso;

                        const tooltipParts = [
                          ...dayReleases.map((r) => `${r.version} ${r.name}`),
                          ...dayDeps.map(
                            (d) =>
                              `${d.code} ${d.title} (${DEPENDENCY_STATUS_META[d.status].label})`
                          ),
                        ];

                        return (
                          <button
                            key={cell.iso}
                            type="button"
                            onClick={() => {
                              if (hasRelease) {
                                setSelectedReleaseId(dayReleases[0].id);
                              } else if (hasDeps) {
                                handleClickDependency(dayDeps[0]);
                              } else if (cell.inCurrentMonth && canEdit) {
                                onCreateReleaseOnDate(cell.iso);
                              }
                            }}
                            title={
                              tooltipParts.length > 0
                                ? tooltipParts.join(' · ')
                                : cell.inCurrentMonth && canEdit
                                ? `Schedule release on ${cell.iso}`
                                : undefined
                            }
                            className={`h-6 rounded text-[11px] font-mono tabular-nums flex items-center justify-center transition-colors ${
                              !cell.inCurrentMonth
                                ? 'text-slate-200 cursor-default'
                                : isSelectedDay
                                ? 'bg-brand-600 text-white font-semibold'
                                : hasRelease
                                ? 'bg-slate-900 text-white font-semibold hover:bg-slate-800'
                                : hasDeps
                                ? dependencyDayTileClass(dayDeps)
                                : isToday
                                ? 'border border-brand-300 text-brand-800 font-semibold'
                                : 'text-slate-700 hover:bg-slate-100'
                            }`}
                          >
                            {cell.day}
                          </button>
                        );
                      })}
                    </div>

                    {(monthReleases.length > 0 || monthDeps.length > 0) && (
                      <div className="mt-2.5 pt-2 border-t border-slate-100 space-y-1">
                        {monthReleases.map((rel) => {
                          const stats = releaseProgress(rel.id, store.projectStories);
                          return (
                            <button
                              key={rel.id}
                              type="button"
                              onClick={() => setSelectedReleaseId(rel.id)}
                              className={`w-full text-left px-2 py-1 rounded text-[11px] flex items-center justify-between gap-2 transition-colors ${
                                selectedReleaseId === rel.id
                                  ? 'bg-brand-50 text-brand-800 font-medium'
                                  : 'hover:bg-slate-50 text-slate-700'
                              }`}
                            >
                              <span className="truncate">
                                <span className="font-mono font-semibold">{rel.version}</span>{' '}
                                <span className="text-slate-400">·</span> {rel.name}
                              </span>
                              <span className="font-mono tabular-nums text-[10px] text-slate-500 shrink-0">
                                {stats.pct}%
                              </span>
                            </button>
                          );
                        })}
                        {monthDeps.map((dep) => (
                          <button
                            key={dep.id}
                            type="button"
                            onClick={() => handleClickDependency(dep)}
                            className="w-full text-left px-2 py-1 rounded text-[11px] flex items-center justify-between gap-2 hover:bg-slate-50 text-slate-600 transition-colors"
                          >
                            <span className="truncate inline-flex items-center gap-1 min-w-0">
                              <Link2 className="w-2.5 h-2.5 text-slate-400 shrink-0" />
                              <span className="font-mono text-slate-700">{dep.code}</span>
                              <span className="text-slate-400">·</span>
                              <span className="truncate">{dep.title}</span>
                            </span>
                            <span
                              className={`font-mono tabular-nums text-[10px] shrink-0 ${
                                DEPENDENCY_STATUS_META[dep.status].textClass
                              }`}
                            >
                              {dep.dueDate.slice(5)}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Right Side: Selected Release Details + Full Chronological Schedule */}
        <div className="space-y-5">
          {selectedRelease && selectedStats ? (
            <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="p-5 border-b border-slate-200">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-xs">
                      <span className="font-mono font-bold text-slate-900">
                        {selectedRelease.version}
                      </span>
                      <span className="text-slate-300" aria-hidden="true">
                        ·
                      </span>
                      <span
                        className={`font-medium ${
                          RELEASE_STATUS_META[selectedRelease.status].textClass
                        }`}
                      >
                        {RELEASE_STATUS_META[selectedRelease.status].label}
                      </span>
                    </div>
                    <h2 className="mt-1 font-display text-base font-bold text-slate-900">
                      {selectedRelease.name}
                    </h2>
                  </div>
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => onEditRelease(selectedRelease)}
                      className="p-1.5 text-slate-400 hover:text-slate-900 rounded-md shrink-0"
                      aria-label="Edit release details"
                      title="Edit release details"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                  )}
                </div>

                {selectedRelease.goal && (
                  <p className="mt-2 text-xs text-slate-600 leading-relaxed">
                    {selectedRelease.goal}
                  </p>
                )}

                {/* Quick Reschedule & Status Controls */}
                <div className="mt-4 grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">
                      Target Date
                    </label>
                    <input
                      type="date"
                      disabled={!canEdit}
                      value={selectedRelease.targetDate}
                      onChange={(e) => {
                        const nextDate = e.target.value;
                        if (!nextDate) return;
                        store.updateRelease(selectedRelease.id, { targetDate: nextDate });
                        const parsed = parseIsoDate(nextDate);
                        if (parsed) {
                          setCursor({ year: parsed.year, month: parsed.month, day: parsed.day });
                        }
                      }}
                      className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600 disabled:opacity-80 disabled:cursor-default"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">
                      Status
                    </label>
                    <select
                      value={selectedRelease.status}
                      disabled={!canEdit}
                      onChange={(e) =>
                        store.updateRelease(selectedRelease.id, {
                          status: e.target.value as ReleaseStatus,
                        })
                      }
                      className="w-full px-2.5 py-1.5 text-xs font-medium bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600 disabled:opacity-80 disabled:cursor-default"
                    >
                      {(Object.keys(RELEASE_STATUS_META) as ReleaseStatus[]).map((k) => (
                        <option key={k} value={k}>
                          {RELEASE_STATUS_META[k].label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Progress Bar & Tabular Summary */}
                <div className="mt-4">
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <span className="text-slate-500">Completion</span>
                    <span className="font-mono tabular-nums font-semibold text-slate-900">
                      {selectedStats.pct}%
                    </span>
                  </div>
                  <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-brand-600 transition-all duration-200"
                      style={{ width: `${selectedStats.pct}%` }}
                    />
                  </div>
                  <div className="mt-2.5 flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-500">
                    <span>
                      {selectedStats.doneStories}/{selectedStats.relStories.length} stories
                    </span>
                    <span>
                      {selectedStats.donePoints}/{selectedStats.totalPoints} pts
                    </span>
                    <span>
                      {selectedStats.verifiedAc}/{selectedStats.totalAc} AC
                    </span>
                  </div>
                </div>
              </div>

              {/* Stories in Selected Release */}
              <div className="p-4">
                <div className="flex items-center justify-between mb-2.5">
                  <h3 className="text-xs font-semibold text-slate-700">
                    Assigned Requirements
                  </h3>
                  <button
                    type="button"
                    onClick={() => onJumpToRelease(selectedRelease.id)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-brand-600 hover:text-brand-700 whitespace-nowrap"
                  >
                    Open in Backlog
                    <ArrowRight className="w-3 h-3" />
                  </button>
                </div>

                {selectedStats.relStories.length === 0 ? (
                  <p className="text-xs text-slate-400 py-3">
                    No user stories assigned to {selectedRelease.version} yet.
                  </p>
                ) : (
                  <ul className="divide-y divide-slate-100">
                    {selectedStats.relStories.map((story) => (
                      <li key={story.id}>
                        <button
                          type="button"
                          onClick={() => onOpenStory(story.id)}
                          className="w-full py-2 text-left hover:bg-slate-50 -mx-2 px-2 rounded-md transition-colors"
                        >
                          <div className="flex items-center justify-between gap-2 text-[11px]">
                            <span className="font-mono text-slate-500">{story.code}</span>
                            <span
                              className={`font-medium ${
                                STORY_STATUS_META[story.status].textClass
                              }`}
                            >
                              {STORY_STATUS_META[story.status].label}
                            </span>
                          </div>
                          <div className="text-xs font-medium text-slate-900 truncate mt-0.5">
                            {story.title}
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5 flex items-center gap-1.5">
                            <span className={PRIORITY_META[story.priority].textClass}>
                              {PRIORITY_META[story.priority].shortLabel}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">{story.points} pt</span>
                          </div>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {/* Associated Dependencies in Selected Release */}
              <div className="p-4 border-t border-slate-200">
                <div className="flex items-center justify-between mb-2.5">
                  <h3 className="text-xs font-semibold text-slate-700">
                    Associated Dependencies{' '}
                    <span className="font-mono font-normal text-slate-400">
                      ({selectedDependencies.length})
                    </span>
                  </h3>
                  {onOpenReleaseDependencies && (
                    <button
                      type="button"
                      onClick={() => onOpenReleaseDependencies(selectedRelease.id)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-brand-600 hover:text-brand-700 whitespace-nowrap"
                    >
                      Manage
                      <ArrowRight className="w-3 h-3" />
                    </button>
                  )}
                </div>

                {selectedDependencies.length === 0 ? (
                  <p className="text-xs text-slate-400 py-2">
                    No dependencies associated with {selectedRelease.version}.
                  </p>
                ) : (
                  <ul className="divide-y divide-slate-100">
                    {selectedDependencies.map((dep) => (
                      <li key={dep.id} className="py-2 first:pt-0 last:pb-0">
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <span className="font-mono text-slate-500">{dep.code}</span>
                          <span
                            className={`font-medium ${DEPENDENCY_STATUS_META[dep.status].textClass}`}
                          >
                            {DEPENDENCY_STATUS_META[dep.status].label}
                          </span>
                        </div>
                        <div className="text-xs font-medium text-slate-900 truncate mt-0.5">
                          {dep.title}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5 flex items-center gap-1.5 truncate">
                          <span className="truncate">{dep.ownerTeam || 'External team'}</span>
                          {dep.dueDate && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono tabular-nums shrink-0">
                                Due {dep.dueDate}
                              </span>
                            </>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </section>
          ) : (
            <section className="bg-white border border-slate-200 rounded-xl p-6 text-center">
              <p className="text-sm font-medium text-slate-900">No releases scheduled</p>
              <p className="mt-1 text-xs text-slate-500">
                Create a release milestone to plot target shipping dates on the calendar.
              </p>
              {canEdit && (
                <button
                  type="button"
                  onClick={() => onCreateReleaseOnDate(todayIso)}
                  className="mt-4 px-4 py-2 text-xs font-medium text-white bg-brand-600 hover:bg-brand-700 rounded-lg"
                >
                  Schedule First Release
                </button>
              )}
            </section>
          )}

          {/* Chronological Release Schedule List */}
          {store.projectReleases.length > 0 && (
            <section className="bg-white border border-slate-200 rounded-xl p-4">
              <h3 className="font-display text-sm font-bold text-slate-900 mb-2.5">
                All Scheduled Releases
              </h3>
              <ul className="divide-y divide-slate-100">
                {store.projectReleases.map((rel) => {
                  const stats = releaseProgress(rel.id, store.projectStories);
                  const active = rel.id === selectedReleaseId;
                  return (
                    <li key={rel.id}>
                      <button
                        type="button"
                        onClick={() => focusRelease(rel)}
                        className={`w-full py-2.5 px-2 -mx-2 rounded-lg text-left transition-colors flex items-center justify-between gap-2 ${
                          active ? 'bg-brand-50/70' : 'hover:bg-slate-50'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-slate-900 truncate">
                            <span className="font-mono">{rel.version}</span>{' '}
                            <span className="text-slate-300" aria-hidden="true">
                              ·
                            </span>{' '}
                            {rel.name}
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5 font-mono tabular-nums">
                            {rel.targetDate} · {RELEASE_STATUS_META[rel.status].label}
                          </div>
                        </div>
                        <span className="text-xs font-mono tabular-nums text-slate-700 shrink-0">
                          {stats.pct}%
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
