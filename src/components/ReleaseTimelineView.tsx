import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Link2,
  Pencil,
  Plus,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { WorkspaceStore } from '../store/useWorkspaceStore';
import {
  DEPENDENCY_STATUS_META,
  DependencyStatus,
  PRIORITY_META,
  RELEASE_STATUS_META,
  Release,
  ReleaseStatus,
  STORY_STATUS_META,
} from '../types/requirements';
import { Avatar } from './Avatar';

interface ReleaseTimelineViewProps {
  store: WorkspaceStore;
  onOpenStory: (storyId: string) => void;
  onEditRelease: (release: Release) => void;
  onOpenNewRelease: () => void;
  onOpenPlanner: () => void;
  onOpenReleaseDependencies?: (releaseId: string) => void;
}

type TimelineHorizon = '1w' | '1m' | '3m' | '6m' | '12m';

const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const MONTH_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

const MONTH_LONG = [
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

const MS_PER_DAY = 86_400_000;

function startOfWeekUtc(year: number, month: number, day: number) {
  const anchor = new Date(Date.UTC(year, month, day));
  const sunday = new Date(
    Date.UTC(anchor.getUTCFullYear(), anchor.getUTCMonth(), anchor.getUTCDate() - anchor.getUTCDay())
  );
  return {
    year: sunday.getUTCFullYear(),
    month: sunday.getUTCMonth(),
    day: sunday.getUTCDate(),
  };
}

function toUtcMs(iso: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return Date.now();
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

function formatUtcIso(ms: number): string {
  const d = new Date(ms);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function statusBarColors(status: ReleaseStatus): {
  track: string;
  fill: string;
  border: string;
  marker: string;
} {
  switch (status) {
    case 'shipped':
      return {
        track: 'bg-emerald-100/80',
        fill: 'bg-emerald-600/25',
        border: 'border-emerald-300',
        marker: 'bg-emerald-600',
      };
    case 'at_risk':
      return {
        track: 'bg-amber-100/80',
        fill: 'bg-amber-500/25',
        border: 'border-amber-300',
        marker: 'bg-amber-600',
      };
    case 'active':
      return {
        track: 'bg-brand-50/80',
        fill: 'bg-brand-500/25',
        border: 'border-brand-300',
        marker: 'bg-brand-600',
      };
    default:
      return {
        track: 'bg-slate-100',
        fill: 'bg-slate-400/25',
        border: 'border-slate-300',
        marker: 'bg-slate-700',
      };
  }
}

function dependencyMarkerStyle(status: DependencyStatus): {
  diamond: string;
  barBg: string;
  barBorder: string;
  text: string;
} {
  switch (status) {
    case 'blocked':
      return {
        diamond: 'bg-red-600 border-red-700',
        barBg: 'bg-red-50',
        barBorder: 'border-red-300',
        text: 'text-red-800',
      };
    case 'at_risk':
      return {
        diamond: 'bg-amber-500 border-amber-600',
        barBg: 'bg-amber-50',
        barBorder: 'border-amber-300',
        text: 'text-amber-800',
      };
    case 'resolved':
      return {
        diamond: 'bg-emerald-600 border-emerald-700',
        barBg: 'bg-emerald-50/80',
        barBorder: 'border-emerald-300',
        text: 'text-emerald-800',
      };
    default:
      return {
        diamond: 'bg-brand-600 border-brand-700',
        barBg: 'bg-brand-50/70',
        barBorder: 'border-brand-300',
        text: 'text-brand-700',
      };
  }
}

export function ReleaseTimelineView({
  store,
  onOpenStory,
  onEditRelease,
  onOpenNewRelease,
  onOpenPlanner,
  onOpenReleaseDependencies,
}: ReleaseTimelineViewProps) {
  const todayIso = useMemo(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
      now.getDate()
    ).padStart(2, '0')}`;
  }, []);

  const getInitialWindowStart = () => {
    const first = store.projectReleases[0];
    if (first) {
      const refIso = first.startDate || first.targetDate;
      const ms = toUtcMs(refIso);
      const d = new Date(ms);
      return { year: d.getUTCFullYear(), month: d.getUTCMonth(), day: d.getUTCDate() };
    }
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth(), day: now.getDate() };
  };

  const [horizon, setHorizon] = useState<TimelineHorizon>('6m');
  const [windowStart, setWindowStart] = useState<{ year: number; month: number; day: number }>(() =>
    getInitialWindowStart()
  );
  const [expandedReleases, setExpandedReleases] = useState<Record<string, boolean>>(() => {
    const init: Record<string, boolean> = {};
    if (store.projectReleases[0]) {
      init[store.projectReleases[0].id] = true;
    }
    return init;
  });

  // Compute axis columns (daily columns for 1 Week, weekly segments for 1 Month, monthly columns for 3/6/12 Months)
  const timelineAxis = useMemo(() => {
    const columns: Array<{
      key: string;
      label: string;
      startMs: number;
      endMs: number;
      widthPct: number;
      isToday?: boolean;
    }> = [];

    let rangeStartMs: number;
    let rangeEndMs: number;

    if (horizon === '1w') {
      const weekStart = startOfWeekUtc(windowStart.year, windowStart.month, windowStart.day);
      rangeStartMs = Date.UTC(weekStart.year, weekStart.month, weekStart.day);
      rangeEndMs = rangeStartMs + 7 * MS_PER_DAY;
      const totalMs = rangeEndMs - rangeStartMs;

      for (let i = 0; i < 7; i++) {
        const startMs = rangeStartMs + i * MS_PER_DAY;
        const endMs = startMs + MS_PER_DAY;
        const d = new Date(startMs);
        const colIso = formatUtcIso(startMs);
        columns.push({
          key: colIso,
          label: `${WEEKDAY_SHORT[d.getUTCDay()]} ${MONTH_SHORT[d.getUTCMonth()]} ${d.getUTCDate()}`,
          startMs,
          endMs,
          widthPct: (MS_PER_DAY / totalMs) * 100,
          isToday: colIso === todayIso,
        });
      }

      const todayMs = toUtcMs(todayIso);
      const todayPct =
        todayMs >= rangeStartMs && todayMs < rangeEndMs
          ? ((todayMs - rangeStartMs) / totalMs) * 100
          : null;

      return { columns, rangeStartMs, rangeEndMs, totalMs, todayPct };
    }

    const horizonMonths =
      horizon === '1m' ? 1 : horizon === '3m' ? 3 : horizon === '6m' ? 6 : 12;

    rangeStartMs = Date.UTC(windowStart.year, windowStart.month, 1);
    rangeEndMs = Date.UTC(windowStart.year, windowStart.month + horizonMonths, 1);
    const totalMs = Math.max(MS_PER_DAY, rangeEndMs - rangeStartMs);

    if (horizon === '1m') {
      const daysInMonth = Math.round((rangeEndMs - rangeStartMs) / MS_PER_DAY);
      const monthName = MONTH_SHORT[windowStart.month];
      for (let startDay = 1; startDay <= daysInMonth; startDay += 7) {
        const endDay = Math.min(startDay + 6, daysInMonth);
        const startMs = Date.UTC(windowStart.year, windowStart.month, startDay);
        const endMs = Date.UTC(windowStart.year, windowStart.month, endDay + 1);
        columns.push({
          key: `${windowStart.year}-${windowStart.month}-d${startDay}`,
          label:
            startDay === endDay
              ? `${monthName} ${startDay}`
              : `${monthName} ${startDay}–${endDay}`,
          startMs,
          endMs,
          widthPct: ((endMs - startMs) / totalMs) * 100,
        });
      }
    } else {
      for (let i = 0; i < horizonMonths; i++) {
        const startMs = Date.UTC(windowStart.year, windowStart.month + i, 1);
        const endMs = Date.UTC(windowStart.year, windowStart.month + i + 1, 1);
        const d = new Date(startMs);
        columns.push({
          key: `${d.getUTCFullYear()}-${d.getUTCMonth()}`,
          label: `${MONTH_SHORT[d.getUTCMonth()]} ${d.getUTCFullYear()}`,
          startMs,
          endMs,
          widthPct: ((endMs - startMs) / totalMs) * 100,
        });
      }
    }

    const todayMs = toUtcMs(todayIso);
    const todayPct =
      todayMs >= rangeStartMs && todayMs <= rangeEndMs
        ? ((todayMs - rangeStartMs) / totalMs) * 100
        : null;

    return { columns, rangeStartMs, rangeEndMs, totalMs, todayPct };
  }, [windowStart, horizon, todayIso]);

  // Resolve start/end dates for each release (graceful fallback if startDate not set)
  const releaseRows = useMemo(() => {
    return store.projectReleases.map((rel, idx) => {
      const endMs = toUtcMs(rel.targetDate);
      let startMs: number;
      if (rel.startDate) {
        startMs = Math.min(toUtcMs(rel.startDate), endMs - 3 * MS_PER_DAY);
      } else if (idx > 0) {
        const prevEnd = toUtcMs(store.projectReleases[idx - 1].targetDate);
        startMs = Math.min(prevEnd, endMs - 21 * MS_PER_DAY);
      } else {
        startMs = endMs - 28 * MS_PER_DAY;
      }

      const stories = store.projectStories.filter((s) => s.releaseId === rel.id);
      const dependencies = store.projectDependencies.filter((d) => d.releaseId === rel.id);
      const blockedDeps = dependencies.filter((d) => d.status === 'blocked').length;
      const atRiskDeps = dependencies.filter((d) => d.status === 'at_risk').length;
      const doneStories = stories.filter((s) => s.status === 'done').length;
      const totalPoints = stories.reduce((sum, s) => sum + s.points, 0);
      const donePoints = stories
        .filter((s) => s.status === 'done')
        .reduce((sum, s) => sum + s.points, 0);
      const pct = stories.length > 0 ? Math.round((doneStories / stories.length) * 100) : 0;

      const durationDays = Math.max(1, Math.round((endMs - startMs) / MS_PER_DAY));
      const daysUntilTarget = Math.round((endMs - toUtcMs(todayIso)) / MS_PER_DAY);

      return {
        release: rel,
        startMs,
        endMs,
        startIso: formatUtcIso(startMs),
        durationDays,
        daysUntilTarget,
        stories,
        dependencies,
        blockedDeps,
        atRiskDeps,
        doneStories,
        totalPoints,
        donePoints,
        pct,
      };
    });
  }, [store.projectReleases, store.projectStories, store.projectDependencies, todayIso]);

  const unassignedStories = useMemo(
    () => store.projectStories.filter((s) => s.releaseId === null),
    [store.projectStories]
  );

  const unassignedDependencies = useMemo(
    () => store.projectDependencies.filter((d) => d.releaseId === null),
    [store.projectDependencies]
  );

  const shiftWindow = (direction: -1 | 1) => {
    setWindowStart((prev) => {
      if (horizon === '1w') {
        const d = new Date(Date.UTC(prev.year, prev.month, prev.day + direction * 7));
        return { year: d.getUTCFullYear(), month: d.getUTCMonth(), day: d.getUTCDate() };
      }
      const deltaMonths = horizon === '12m' ? direction * 6 : direction;
      const d = new Date(Date.UTC(prev.year, prev.month + deltaMonths, 1));
      return { year: d.getUTCFullYear(), month: d.getUTCMonth(), day: 1 };
    });
  };

  const jumpToDate = (isoDate: string) => {
    const ms = toUtcMs(isoDate);
    const d = new Date(ms);
    setWindowStart({ year: d.getUTCFullYear(), month: d.getUTCMonth(), day: d.getUTCDate() });
  };

  const jumpToToday = () => {
    const now = new Date();
    setWindowStart({ year: now.getFullYear(), month: now.getMonth(), day: now.getDate() });
  };

  const allExpanded =
    store.projectReleases.length > 0 &&
    store.projectReleases.every((r) => expandedReleases[r.id]);

  const toggleExpandAll = () => {
    if (allExpanded) {
      setExpandedReleases({});
    } else {
      const next: Record<string, boolean> = {};
      store.projectReleases.forEach((r) => {
        next[r.id] = true;
      });
      setExpandedReleases(next);
    }
  };

  const computeBarGeometry = (startMs: number, endMs: number) => {
    const { rangeStartMs, rangeEndMs, totalMs } = timelineAxis;
    if (endMs < rangeStartMs || startMs > rangeEndMs) {
      return null;
    }
    const clampedStart = Math.max(startMs, rangeStartMs);
    const clampedEnd = Math.min(endMs, rangeEndMs);
    const leftPct = ((clampedStart - rangeStartMs) / totalMs) * 100;
    const widthPct = Math.max(1.5, ((clampedEnd - clampedStart) / totalMs) * 100);
    return {
      leftPct,
      widthPct,
      clippedLeft: startMs < rangeStartMs,
      clippedRight: endMs > rangeEndMs,
    };
  };

  const computeDatePct = (isoDate: string): number | null => {
    const { rangeStartMs, rangeEndMs, totalMs } = timelineAxis;
    const ms = toUtcMs(isoDate);
    if (ms < rangeStartMs || ms > rangeEndMs) return null;
    return ((ms - rangeStartMs) / totalMs) * 100;
  };

  const rangeLabel = (() => {
    if (horizon === '1w') {
      const firstDate = new Date(timelineAxis.rangeStartMs);
      const lastDate = new Date(timelineAxis.rangeEndMs - MS_PER_DAY);
      const y1 = firstDate.getUTCFullYear();
      const y2 = lastDate.getUTCFullYear();
      const m1 = MONTH_SHORT[firstDate.getUTCMonth()];
      const m2 = MONTH_SHORT[lastDate.getUTCMonth()];
      const d1 = firstDate.getUTCDate();
      const d2 = lastDate.getUTCDate();
      if (y1 !== y2) return `${m1} ${d1}, ${y1} – ${m2} ${d2}, ${y2}`;
      if (firstDate.getUTCMonth() !== lastDate.getUTCMonth()) {
        return `${m1} ${d1} – ${m2} ${d2}, ${y2}`;
      }
      return `${m1} ${d1} – ${d2}, ${y1}`;
    }
    if (horizon === '1m') {
      return `${MONTH_LONG[windowStart.month]} ${windowStart.year}`;
    }
    return `${timelineAxis.columns[0].label} – ${
      timelineAxis.columns[timelineAxis.columns.length - 1].label
    }`;
  })();

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Release Timeline
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Roadmap view of release delivery windows, completion progress, and milestone deadlines across your project.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {/* Horizon Segmented Selector */}
          <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
            {(
              [
                { value: '1w' as TimelineHorizon, label: '1 Week' },
                { value: '1m' as TimelineHorizon, label: '1 Month' },
                { value: '3m' as TimelineHorizon, label: '3 Months' },
                { value: '6m' as TimelineHorizon, label: '6 Months' },
                { value: '12m' as TimelineHorizon, label: '1 Year' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setHorizon(opt.value)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  horizon === opt.value
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {store.canEditActiveProject && (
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

      {/* Main Timeline Surface */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {/* Toolbar */}
        <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => shiftWindow(-1)}
              className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md border border-slate-200"
              aria-label="Shift timeline earlier"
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
              onClick={() => shiftWindow(1)}
              className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md border border-slate-200"
              aria-label="Shift timeline later"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
            <h2 className="ml-2 font-display text-sm font-bold text-slate-900 tabular-nums">
              {rangeLabel}
            </h2>
          </div>

          {store.projectReleases.length > 0 && (
            <button
              type="button"
              onClick={toggleExpandAll}
              className="text-xs font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap"
            >
              {allExpanded ? 'Collapse All' : 'Expand All'}
            </button>
          )}
        </div>

        {releaseRows.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <p className="text-sm font-medium text-slate-900">
              No releases scheduled on this timeline yet
            </p>
            <p className="mt-1 text-xs text-slate-500 max-w-md mx-auto">
              Create your first release with a start and target date to map delivery tracks, dependencies, and story progress over time.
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
            <div className="min-w-[860px]">
              {/* Sticky Timeline Axis Header */}
              <div className="grid grid-cols-[280px_minmax(0,1fr)] border-b border-slate-200 bg-slate-50/70">
                <div className="px-5 py-2.5 text-xs font-medium text-slate-500 border-r border-slate-200 flex items-center justify-between">
                  <span>Release / Story / Dependency</span>
                  <span className="font-mono tabular-nums">Progress</span>
                </div>

                <div className="relative flex">
                  {timelineAxis.columns.map((col) => (
                    <div
                      key={col.key}
                      style={{ width: `${col.widthPct}%` }}
                      className={`px-2.5 py-2.5 text-xs font-mono tabular-nums border-r last:border-r-0 border-slate-200 truncate ${
                        col.isToday
                          ? 'bg-brand-50/70 text-brand-700 font-semibold'
                          : 'text-slate-600'
                      }`}
                    >
                      {col.label}
                    </div>
                  ))}
                  {timelineAxis.todayPct !== null && (
                    <div
                      style={{ left: `${timelineAxis.todayPct}%` }}
                      className="absolute top-0 bottom-0 pointer-events-none z-10"
                    >
                      <span className="inline-block -translate-x-1/2 px-1.5 py-0.5 text-[10px] font-mono font-semibold text-white bg-brand-600 rounded-b">
                        Today
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* Release Swimlanes */}
              <div className="divide-y divide-slate-200">
                {releaseRows.map((row) => {
                  const {
                    release,
                    stories,
                    dependencies,
                    blockedDeps,
                    atRiskDeps,
                    pct,
                    doneStories,
                    totalPoints,
                    donePoints,
                  } = row;
                  const expanded = Boolean(expandedReleases[release.id]);
                  const bar = computeBarGeometry(row.startMs, row.endMs);
                  const colors = statusBarColors(release.status);
                  const relMeta = RELEASE_STATUS_META[release.status];

                  const deadlineText =
                    release.status === 'shipped'
                      ? 'Shipped'
                      : row.daysUntilTarget < 0
                      ? `${Math.abs(row.daysUntilTarget)}d past target`
                      : row.daysUntilTarget === 0
                      ? 'Due today'
                      : `${row.daysUntilTarget}d left`;

                  return (
                    <div key={release.id}>
                      {/* Release Track Row */}
                      <div className="grid grid-cols-[280px_minmax(0,1fr)] hover:bg-slate-50/60 transition-colors">
                        {/* Left Info Cell */}
                        <div className="px-4 py-3.5 border-r border-slate-200 flex items-start justify-between gap-2">
                          <div className="flex items-start gap-2 min-w-0">
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedReleases((prev) => ({
                                  ...prev,
                                  [release.id]: !prev[release.id],
                                }))
                              }
                              className="mt-0.5 p-0.5 text-slate-400 hover:text-slate-800 rounded shrink-0"
                              aria-label={
                                expanded
                                  ? `Collapse items in ${release.version}`
                                  : `Expand items in ${release.version}`
                              }
                            >
                              {expanded ? (
                                <ChevronDown className="w-3.5 h-3.5" />
                              ) : (
                                <ChevronRight className="w-3.5 h-3.5" />
                              )}
                            </button>

                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 text-xs">
                                <span className="font-mono font-bold text-slate-900">
                                  {release.version}
                                </span>
                                <span className="text-slate-300" aria-hidden="true">
                                  ·
                                </span>
                                <span className={`font-medium ${relMeta.textClass}`}>
                                  {relMeta.label}
                                </span>
                              </div>
                              <div className="text-xs font-semibold text-slate-900 truncate mt-0.5">
                                {release.name}
                              </div>
                              <div className="text-[11px] font-mono tabular-nums text-slate-500 mt-0.5">
                                {row.startIso.slice(5)} → {release.targetDate.slice(5)} ·{' '}
                                {deadlineText}
                                {dependencies.length > 0 && (
                                  <>
                                    {' '}
                                    ·{' '}
                                    <span
                                      className={
                                        blockedDeps > 0
                                          ? 'text-red-700 font-semibold'
                                          : atRiskDeps > 0
                                          ? 'text-amber-700 font-medium'
                                          : ''
                                      }
                                    >
                                      {dependencies.length}{' '}
                                      {dependencies.length === 1 ? 'dep' : 'deps'}
                                    </span>
                                  </>
                                )}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            <span className="text-xs font-mono tabular-nums font-semibold text-slate-700">
                              {pct}%
                            </span>
                            {store.canEditActiveProject && (
                              <button
                                type="button"
                                onClick={() => onEditRelease(release)}
                                className="p-1 text-slate-400 hover:text-slate-800 rounded"
                                aria-label={`Edit ${release.version}`}
                                title="Edit release dates and details"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>

                        {/* Right Gantt Track Cell */}
                        <div className="relative flex items-center py-3">
                          {/* Background Axis Gridlines */}
                          <div className="absolute inset-0 flex pointer-events-none">
                            {timelineAxis.columns.map((col) => (
                              <div
                                key={col.key}
                                style={{ width: `${col.widthPct}%` }}
                                className="h-full border-r last:border-r-0 border-slate-100"
                              />
                            ))}
                          </div>

                          {/* Today Line */}
                          {timelineAxis.todayPct !== null && (
                            <div
                              style={{ left: `${timelineAxis.todayPct}%` }}
                              className="absolute top-0 bottom-0 w-px bg-brand-500/60 pointer-events-none z-10"
                            />
                          )}

                          {/* Release Span Bar */}
                          {bar ? (
                            <button
                              type="button"
                              onClick={() => {
                                if (store.canEditActiveProject) {
                                  onEditRelease(release);
                                } else {
                                  setExpandedReleases((prev) => ({
                                    ...prev,
                                    [release.id]: !prev[release.id],
                                  }));
                                }
                              }}
                              style={{
                                left: `${bar.leftPct}%`,
                                width: `${bar.widthPct}%`,
                              }}
                              title={`${release.version} ${release.name}: ${row.startIso} to ${release.targetDate} (${pct}% done, ${donePoints}/${totalPoints} pts)`}
                              className={`relative z-10 h-9 border ${colors.border} ${
                                colors.track
                              } overflow-hidden text-left transition-opacity hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 ${
                                bar.clippedLeft ? 'rounded-l-none' : 'rounded-l-lg'
                              } ${bar.clippedRight ? 'rounded-r-none' : 'rounded-r-lg'}`}
                            >
                              {/* Completion Fill */}
                              <div
                                className={`absolute inset-y-0 left-0 ${colors.fill}`}
                                style={{ width: `${pct}%` }}
                              />

                              {/* Target Date End Cap Marker */}
                              {!bar.clippedRight && (
                                <span
                                  className={`absolute right-0 top-0 bottom-0 w-1 ${colors.marker}`}
                                  aria-hidden="true"
                                />
                              )}

                              {/* Inline Bar Label */}
                              <div className="relative z-10 h-full px-2.5 flex items-center justify-between gap-2 text-xs">
                                <span className="font-medium text-slate-900 truncate">
                                  <span className="font-mono font-semibold">
                                    {release.version}
                                  </span>{' '}
                                  {release.name}
                                </span>
                                <span className="font-mono tabular-nums text-[11px] text-slate-700 whitespace-nowrap shrink-0">
                                  {doneStories}/{stories.length} · {donePoints}/{totalPoints} pt
                                </span>
                              </div>
                            </button>
                          ) : (
                            <div className="relative z-10 px-4 text-xs text-slate-400 flex items-center gap-2">
                              <span>Scheduled outside current window ({release.targetDate})</span>
                              <button
                                type="button"
                                onClick={() => jumpToDate(release.targetDate)}
                                className="text-brand-600 hover:text-brand-700 font-medium whitespace-nowrap"
                              >
                                Jump to target
                              </button>
                            </div>
                          )}

                          {/* Dependency Due-Date Diamond Markers along the Release Track */}
                          {dependencies.map((dep) => {
                            const markerDate = dep.dueDate || release.targetDate;
                            const pctPos = computeDatePct(markerDate);
                            if (pctPos === null) return null;
                            const mStyle = dependencyMarkerStyle(dep.status);
                            const depMeta = DEPENDENCY_STATUS_META[dep.status];
                            return (
                              <button
                                key={dep.id}
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onOpenReleaseDependencies?.(release.id);
                                }}
                                style={{ left: `${pctPos}%` }}
                                title={`${dep.code}: ${dep.title} (${depMeta.label} · ${dep.ownerTeam}${
                                  dep.dueDate ? ` · Due ${dep.dueDate}` : ''
                                })`}
                                aria-label={`Dependency ${dep.code}: ${dep.title}`}
                                className="absolute bottom-1 -translate-x-1/2 z-20 p-0.5 group/marker focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 rounded"
                              >
                                <span
                                  className={`block w-2.5 h-2.5 rotate-45 border ${mStyle.diamond} shadow-xs group-hover/marker:scale-125 transition-transform`}
                                />
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Expanded Story Sub-Rows */}
                      {expanded && (
                        <div className="bg-slate-50/50 divide-y divide-slate-100 border-t border-slate-100">
                          {stories.length === 0 ? (
                            <div className="grid grid-cols-[280px_minmax(0,1fr)]">
                              <div className="pl-11 pr-4 py-2.5 text-xs text-slate-400 border-r border-slate-200">
                                No user stories assigned yet.
                              </div>
                              <div className="px-4 py-2.5 text-xs text-slate-400">
                                Assign requirements in the Backlog or Release Planner.
                              </div>
                            </div>
                          ) : (
                            stories.map((story, sIdx) => {
                              const storyStatusMeta = STORY_STATUS_META[story.status];
                              const prioMeta = PRIORITY_META[story.priority];
                              const member = store.db.teamMembers.find(
                                (m) => m.id === story.assigneeId
                              );

                              // Distribute story work segments visually across the release window by priority rank
                              const sliceRatio = 1 / Math.max(1, stories.length);
                              const spanMs = Math.max(MS_PER_DAY, row.endMs - row.startMs);
                              const storyStartMs =
                                row.startMs +
                                Math.min(sIdx * sliceRatio * 0.55, 0.55) * spanMs;
                              const storyEndMs = Math.min(
                                row.endMs,
                                storyStartMs + Math.max(0.4, sliceRatio + 0.25) * spanMs
                              );
                              const storyBar = computeBarGeometry(storyStartMs, storyEndMs);

                              const totalTasks = story.tasks.length;
                              const doneTasks = story.tasks.filter(
                                (t) => t.status === 'done'
                              ).length;
                              const storyPct =
                                story.status === 'done'
                                  ? 100
                                  : totalTasks > 0
                                  ? Math.round((doneTasks / totalTasks) * 100)
                                  : story.status === 'in_review'
                                  ? 80
                                  : story.status === 'in_progress'
                                  ? 45
                                  : 0;

                              return (
                                <div
                                  key={story.id}
                                  className="grid grid-cols-[280px_minmax(0,1fr)] hover:bg-slate-100/60 transition-colors"
                                >
                                  <button
                                    type="button"
                                    onClick={() => onOpenStory(story.id)}
                                    className="pl-10 pr-4 py-2.5 border-r border-slate-200 text-left flex items-center justify-between gap-2 min-w-0"
                                  >
                                    <div className="min-w-0">
                                      <div className="text-xs font-medium text-slate-800 truncate group-hover/row:text-brand-700">
                                        <span className="font-mono text-[11px] text-slate-500 mr-1.5">
                                          {story.code}
                                        </span>
                                        {story.title}
                                      </div>
                                      <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-slate-500">
                                        <span className={storyStatusMeta.textClass}>
                                          {storyStatusMeta.label}
                                        </span>
                                        <span aria-hidden="true">·</span>
                                        <span className={prioMeta.textClass}>
                                          {prioMeta.shortLabel}
                                        </span>
                                        <span aria-hidden="true">·</span>
                                        <span className="font-mono tabular-nums">
                                          {story.points} pt
                                        </span>
                                      </div>
                                    </div>
                                    <Avatar member={member} size="xs" />
                                  </button>

                                  <div className="relative flex items-center py-2">
                                    <div className="absolute inset-0 flex pointer-events-none">
                                      {timelineAxis.columns.map((col) => (
                                        <div
                                          key={col.key}
                                          style={{ width: `${col.widthPct}%` }}
                                          className="h-full border-r last:border-r-0 border-slate-100"
                                        />
                                      ))}
                                    </div>

                                    {timelineAxis.todayPct !== null && (
                                      <div
                                        style={{ left: `${timelineAxis.todayPct}%` }}
                                        className="absolute top-0 bottom-0 w-px bg-brand-500/40 pointer-events-none z-10"
                                      />
                                    )}

                                    {storyBar && (
                                      <button
                                        type="button"
                                        onClick={() => onOpenStory(story.id)}
                                        style={{
                                          left: `${storyBar.leftPct}%`,
                                          width: `${storyBar.widthPct}%`,
                                        }}
                                        className="relative z-10 h-5 rounded border border-slate-200 bg-white overflow-hidden hover:border-brand-300 transition-colors"
                                        title={`${story.code}: ${story.title} (${storyStatusMeta.label}, ${storyPct}%)`}
                                      >
                                        <div
                                          className="absolute inset-y-0 left-0 opacity-25"
                                          style={{
                                            width: `${storyPct}%`,
                                            backgroundColor: storyStatusMeta.barColor,
                                          }}
                                        />
                                        <span className="relative z-10 px-2 text-[10px] font-mono tabular-nums text-slate-700 truncate block leading-5 text-left">
                                          {story.code} · {storyStatusMeta.label}
                                        </span>
                                      </button>
                                    )}
                                  </div>
                                </div>
                              );
                            })
                          )}

                          {/* Associated Dependency Sub-Rows */}
                          {dependencies.length > 0 && (
                            <>
                              <div className="grid grid-cols-[280px_minmax(0,1fr)] bg-slate-100/70">
                                <div className="pl-10 pr-4 py-1.5 border-r border-slate-200 flex items-center justify-between text-[11px] font-semibold text-slate-600">
                                  <span className="inline-flex items-center gap-1.5">
                                    <Link2 className="w-3 h-3 text-slate-400" />
                                    Dependencies ({dependencies.length})
                                  </span>
                                  {onOpenReleaseDependencies && (
                                    <button
                                      type="button"
                                      onClick={() => onOpenReleaseDependencies(release.id)}
                                      className="font-medium text-brand-600 hover:text-brand-700 whitespace-nowrap"
                                    >
                                      Manage
                                    </button>
                                  )}
                                </div>
                                <div className="px-4 py-1.5 text-[11px] text-slate-400 flex items-center gap-3">
                                  <span>Milestone needed-by dates &amp; status</span>
                                </div>
                              </div>

                              {dependencies.map((dep) => {
                                const depStatusMeta = DEPENDENCY_STATUS_META[dep.status];
                                const mStyle = dependencyMarkerStyle(dep.status);
                                const member = store.db.teamMembers.find(
                                  (m) => m.id === dep.assigneeId
                                );

                                const depDueIso = dep.dueDate || release.targetDate;
                                const depDueMs = toUtcMs(depDueIso);
                                const pastTarget =
                                  Boolean(dep.dueDate) &&
                                  depDueMs > row.endMs &&
                                  dep.status !== 'resolved';

                                const depLeadStartMs = Math.max(
                                  row.startMs,
                                  depDueMs - 14 * MS_PER_DAY
                                );
                                const depSpan = computeBarGeometry(
                                  Math.min(depLeadStartMs, depDueMs - MS_PER_DAY),
                                  depDueMs
                                );
                                const depDuePct = computeDatePct(depDueIso);

                                return (
                                  <div
                                    key={dep.id}
                                    className="grid grid-cols-[280px_minmax(0,1fr)] hover:bg-slate-100/60 transition-colors"
                                  >
                                    <button
                                      type="button"
                                      onClick={() => onOpenReleaseDependencies?.(release.id)}
                                      className="pl-10 pr-4 py-2.5 border-r border-slate-200 text-left flex items-center justify-between gap-2 min-w-0"
                                    >
                                      <div className="min-w-0">
                                        <div className="text-xs font-medium text-slate-800 truncate group-hover/row:text-brand-700">
                                          <span className="font-mono text-[11px] text-slate-500 mr-1.5">
                                            {dep.code}
                                          </span>
                                          {dep.title}
                                        </div>
                                        <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-slate-500 truncate">
                                          <span className={`font-medium ${depStatusMeta.textClass}`}>
                                            {depStatusMeta.label}
                                          </span>
                                          <span aria-hidden="true">·</span>
                                          <span className="truncate">{dep.ownerTeam}</span>
                                          {dep.dueDate && (
                                            <>
                                              <span aria-hidden="true">·</span>
                                              <span
                                                className={`font-mono tabular-nums shrink-0 ${
                                                  pastTarget ? 'text-red-700 font-semibold' : ''
                                                }`}
                                              >
                                                {dep.dueDate.slice(5)}
                                              </span>
                                            </>
                                          )}
                                        </div>
                                      </div>
                                      <Avatar member={member} size="xs" />
                                    </button>

                                    <div className="relative flex items-center py-2">
                                      <div className="absolute inset-0 flex pointer-events-none">
                                        {timelineAxis.columns.map((col) => (
                                          <div
                                            key={col.key}
                                            style={{ width: `${col.widthPct}%` }}
                                            className="h-full border-r last:border-r-0 border-slate-100"
                                          />
                                        ))}
                                      </div>

                                      {timelineAxis.todayPct !== null && (
                                        <div
                                          style={{ left: `${timelineAxis.todayPct}%` }}
                                          className="absolute top-0 bottom-0 w-px bg-brand-500/40 pointer-events-none z-10"
                                        />
                                      )}

                                      {depSpan ? (
                                        <button
                                          type="button"
                                          onClick={() => onOpenReleaseDependencies?.(release.id)}
                                          style={{
                                            left: `${depSpan.leftPct}%`,
                                            width: `${depSpan.widthPct}%`,
                                          }}
                                          title={`${dep.code}: ${dep.title} (${depStatusMeta.label} · ${dep.ownerTeam} · Needed by ${depDueIso}${
                                            pastTarget ? ' — Past release target!' : ''
                                          })`}
                                          className={`relative z-10 h-5 rounded border border-dashed ${mStyle.barBorder} ${mStyle.barBg} hover:opacity-90 transition-opacity flex items-center`}
                                        >
                                          <span
                                            className={`px-2 text-[10px] font-mono tabular-nums truncate block leading-5 text-left ${mStyle.text}`}
                                          >
                                            {dep.code} · {depStatusMeta.label}
                                            {dep.dueDate ? ` · ${dep.dueDate.slice(5)}` : ''}
                                            {pastTarget ? ' · Past target' : ''}
                                          </span>
                                          {depDuePct !== null && !depSpan.clippedRight && (
                                            <span
                                              className={`absolute -right-1.5 top-1/2 -translate-y-1/2 w-2.5 h-2.5 rotate-45 border ${mStyle.diamond}`}
                                              aria-hidden="true"
                                            />
                                          )}
                                        </button>
                                      ) : (
                                        <div className="relative z-10 px-4 text-[11px] text-slate-400 font-mono tabular-nums flex items-center gap-2">
                                          <span>Due {depDueIso} (outside current window)</span>
                                          <button
                                            type="button"
                                            onClick={() => jumpToDate(depDueIso)}
                                            className="font-sans text-brand-600 hover:text-brand-700 font-medium whitespace-nowrap"
                                          >
                                            Jump
                                          </button>
                                        </div>
                                      )}
                                    </div>
                                  </div>
                                );
                              })}
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Unassigned Backlog & Dependencies Callout Strips */}
      {(unassignedStories.length > 0 || unassignedDependencies.length > 0) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {unassignedStories.length > 0 && (
            <section className="bg-white border border-slate-200 rounded-xl px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-sm font-bold text-slate-900">
                  Unscheduled Requirements ({unassignedStories.length})
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {unassignedStories.reduce((sum, s) => sum + s.points, 0)} story points in the backlog are not yet assigned to a release window.
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenPlanner}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg whitespace-nowrap shrink-0 self-start sm:self-auto"
              >
                Assign in Release Planner
              </button>
            </section>
          )}

          {unassignedDependencies.length > 0 && (
            <section className="bg-white border border-slate-200 rounded-xl px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-sm font-bold text-slate-900">
                  Unassigned Dependencies ({unassignedDependencies.length})
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {unassignedDependencies.length}{' '}
                  {unassignedDependencies.length === 1 ? 'dependency is' : 'dependencies are'} not yet associated with a release milestone.
                </p>
              </div>
              {onOpenReleaseDependencies && (
                <button
                  type="button"
                  onClick={() => onOpenReleaseDependencies('unassigned')}
                  className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg whitespace-nowrap shrink-0 self-start sm:self-auto"
                >
                  Associate to Release
                </button>
              )}
            </section>
          )}
        </div>
      )}
    </div>
  );
}
