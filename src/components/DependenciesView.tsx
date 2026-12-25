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
  ChevronDown,
  ChevronRight,
  FileSpreadsheet,
  GripVertical,
  Link2,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { FormEvent, useEffect, useMemo, useState } from 'react';
import { WorkspaceStore } from '../store/useWorkspaceStore';
import {
  DEPENDENCY_STATUS_META,
  DEPENDENCY_TYPE_META,
  DependencyItem,
  DependencyStatus,
  DependencyType,
  PRIORITY_META,
  PriorityLevel,
  Release,
  STORY_STATUS_META,
  TeamMember,
  UserStory,
} from '../types/requirements';
import { downloadDependenciesCsv } from '../utils/csvTransfer';
import { Avatar } from './Avatar';

interface DependenciesViewProps {
  store: WorkspaceStore;
  initialReleaseFilter?: string;
  onOpenStory: (storyId: string) => void;
  onOpenCsvImport?: () => void;
}

interface SortableDependencyRowProps {
  dep: DependencyItem;
  displayRank: number;
  releases: Release[];
  members: TeamMember[];
  stories: UserStory[];
  expanded: boolean;
  onToggleExpand: () => void;
  onSelect: () => void;
  onOpenStory: (storyId: string) => void;
  onUpdate: WorkspaceStore['updateDependency'];
  canEdit: boolean;
}

function SortableDependencyRow({
  dep,
  displayRank,
  releases,
  members,
  stories,
  expanded,
  onToggleExpand,
  onSelect,
  onOpenStory,
  onUpdate,
  canEdit,
}: SortableDependencyRowProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: dep.id, disabled: !canEdit });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  const statusMeta = DEPENDENCY_STATUS_META[dep.status];
  const prioMeta = PRIORITY_META[dep.priority];
  const typeMeta = DEPENDENCY_TYPE_META[dep.type];
  const member = members.find((m) => m.id === dep.assigneeId);
  const associatedRelease = dep.releaseId
    ? releases.find((r) => r.id === dep.releaseId) ?? null
    : null;
  const linkedStories = dep.linkedStoryIds
    .map((id) => stories.find((s) => s.id === id))
    .filter((s): s is UserStory => Boolean(s));
  const linkedCount = linkedStories.length;

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`border-b border-slate-200 bg-white transition-colors ${
        isDragging
          ? 'relative z-20 shadow-lg ring-1 ring-brand-500/40 bg-brand-50/30'
          : 'hover:bg-slate-50/70'
      }`}
    >
      <div className="grid grid-cols-1 lg:grid-cols-[36px_44px_96px_minmax(0,1fr)_116px_100px_156px_132px_92px] items-center gap-2 lg:gap-3 px-4 py-3">
        {/* Drag Handle */}
        <div className="flex items-center">
          {canEdit && (
            <button
              type="button"
              {...attributes}
              {...listeners}
              className="p-1 text-slate-400 hover:text-slate-700 cursor-grab active:cursor-grabbing rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600"
              aria-label={`Drag to reprioritize ${dep.code}`}
              title="Drag to reprioritize"
            >
              <GripVertical className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Rank */}
        <div className="hidden lg:block text-xs font-mono tabular-nums text-slate-400">
          #{displayRank}
        </div>

        {/* Code with Expand Caret */}
        <div className="flex items-center justify-between lg:justify-start gap-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onToggleExpand}
              aria-expanded={expanded}
              aria-label={
                expanded
                  ? `Collapse details for ${dep.code}`
                  : `Expand details for ${dep.code}`
              }
              title={expanded ? 'Collapse details' : 'Show dependency details'}
              className="p-0.5 text-slate-400 hover:text-slate-800 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600"
            >
              {expanded ? (
                <ChevronDown className="w-3.5 h-3.5" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5" />
              )}
            </button>
            <span className="text-xs font-mono font-medium text-slate-600 whitespace-nowrap">
              {dep.code}
            </span>
          </div>
          <span className="lg:hidden text-xs font-mono tabular-nums text-slate-400">
            Rank #{displayRank}
          </span>
        </div>

        {/* Title & Quiet Metadata */}
        <div className="min-w-0">
          <button
            type="button"
            onClick={onSelect}
            className="text-left text-sm font-medium text-slate-900 hover:text-brand-600 transition-colors block w-full truncate focus-visible:outline-none focus-visible:underline"
          >
            {dep.title}
          </button>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
            <span>{typeMeta.label}</span>
            <span aria-hidden="true">·</span>
            <span className="truncate max-w-[200px]">{dep.ownerTeam}</span>
            {linkedCount > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">
                  {linkedCount} {linkedCount === 1 ? 'story' : 'stories'} impacted
                </span>
              </>
            )}
          </div>
        </div>

        {/* Inline Status */}
        <div>
          <select
            aria-label={`Status for ${dep.code}`}
            value={dep.status}
            disabled={!canEdit}
            onChange={(e) =>
              onUpdate(dep.id, { status: e.target.value as DependencyStatus })
            }
            className={`w-full text-xs font-medium bg-transparent border border-transparent hover:border-slate-200 focus:border-brand-600 focus:bg-white rounded-md px-1.5 py-1 focus:outline-none disabled:opacity-90 disabled:cursor-default disabled:hover:border-transparent ${statusMeta.textClass}`}
          >
            {(Object.keys(DEPENDENCY_STATUS_META) as DependencyStatus[]).map((k) => (
              <option key={k} value={k} className="text-slate-900">
                {DEPENDENCY_STATUS_META[k].label}
              </option>
            ))}
          </select>
        </div>

        {/* Inline Priority */}
        <div>
          <select
            aria-label={`Priority for ${dep.code}`}
            value={dep.priority}
            disabled={!canEdit}
            onChange={(e) =>
              onUpdate(dep.id, { priority: e.target.value as PriorityLevel })
            }
            className={`w-full text-xs font-medium bg-transparent border border-transparent hover:border-slate-200 focus:border-brand-600 focus:bg-white rounded-md px-1.5 py-1 focus:outline-none disabled:opacity-90 disabled:cursor-default disabled:hover:border-transparent ${prioMeta.textClass}`}
          >
            {(Object.keys(PRIORITY_META) as PriorityLevel[]).map((k) => (
              <option key={k} value={k} className="text-slate-900">
                {PRIORITY_META[k].shortLabel} {PRIORITY_META[k].label}
              </option>
            ))}
          </select>
        </div>

        {/* Inline Release Association */}
        <div>
          <select
            aria-label={`Associated release for ${dep.code}`}
            value={dep.releaseId ?? ''}
            disabled={!canEdit}
            onChange={(e) =>
              onUpdate(dep.id, { releaseId: e.target.value || null })
            }
            className="w-full text-xs text-slate-700 bg-transparent border border-transparent hover:border-slate-200 focus:border-brand-600 focus:bg-white rounded-md px-1.5 py-1 focus:outline-none truncate disabled:opacity-90 disabled:cursor-default disabled:hover:border-transparent"
          >
            <option value="">Unassigned</option>
            {releases.map((rel) => (
              <option key={rel.id} value={rel.id}>
                {rel.version} · {rel.name}
              </option>
            ))}
          </select>
        </div>

        {/* Internal Contact */}
        <div className="flex items-center gap-1.5 min-w-0">
          <Avatar member={member} size="xs" />
          <select
            aria-label={`Contact for ${dep.code}`}
            value={dep.assigneeId ?? ''}
            disabled={!canEdit}
            onChange={(e) =>
              onUpdate(dep.id, { assigneeId: e.target.value || null })
            }
            className="w-full min-w-0 text-xs text-slate-700 bg-transparent border border-transparent hover:border-slate-200 focus:border-brand-600 focus:bg-white rounded-md px-1 py-1 focus:outline-none truncate disabled:opacity-90 disabled:cursor-default disabled:hover:border-transparent"
          >
            <option value="">Unassigned</option>
            {members.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </div>

        {/* Needed By Date */}
        <div className="text-right font-mono text-xs tabular-nums text-slate-600 pr-1 whitespace-nowrap">
          {dep.dueDate || '—'}
        </div>
      </div>

      {/* Expandable Inline Dependency Details */}
      {expanded && (
        <div className="px-6 lg:pl-24 lg:pr-6 pb-5 pt-3 bg-slate-50/70 border-t border-slate-100">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Details & Mitigation Notes */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <h4 className="text-xs font-semibold text-slate-700">
                  Details &amp; Mitigation Notes
                </h4>
                <button
                  type="button"
                  onClick={onSelect}
                  className="text-xs text-brand-600 hover:text-brand-700 font-medium whitespace-nowrap"
                >
                  {canEdit ? 'Edit details' : 'View details'}
                </button>
              </div>
              {dep.description ? (
                <p className="text-xs text-slate-600 leading-relaxed whitespace-pre-wrap">
                  {dep.description}
                </p>
              ) : (
                <p className="text-xs text-slate-400">
                  No details or mitigation notes recorded yet.
                </p>
              )}

              <dl className="mt-3.5 pt-3 border-t border-slate-200/80 grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
                <div>
                  <dt className="text-[11px] text-slate-400">Category</dt>
                  <dd className="text-slate-700 font-medium mt-0.5">{typeMeta.label}</dd>
                </div>
                <div>
                  <dt className="text-[11px] text-slate-400">Provider / Team</dt>
                  <dd className="text-slate-700 font-medium mt-0.5 truncate">
                    {dep.ownerTeam || 'Unassigned'}
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] text-slate-400">Associated Release</dt>
                  <dd className="text-slate-700 font-medium mt-0.5 truncate">
                    {associatedRelease ? (
                      <>
                        <span className="font-mono">{associatedRelease.version}</span> ·{' '}
                        {associatedRelease.name}
                      </>
                    ) : (
                      <span className="text-slate-400 font-normal">Unassigned</span>
                    )}
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] text-slate-400">Needed By</dt>
                  <dd className="font-mono tabular-nums text-slate-700 font-medium mt-0.5">
                    {dep.dueDate || 'Not set'}
                  </dd>
                </div>
              </dl>
            </div>

            {/* Impacted User Stories */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <h4 className="text-xs font-semibold text-slate-700">
                  Impacted User Stories ({linkedStories.length})
                </h4>
                <button
                  type="button"
                  onClick={onSelect}
                  className="text-xs text-brand-600 hover:text-brand-700 font-medium whitespace-nowrap"
                >
                  {canEdit ? 'Link stories' : 'View stories'}
                </button>
              </div>
              {linkedStories.length === 0 ? (
                <p className="text-xs text-slate-400">
                  No user stories linked to this dependency yet.
                </p>
              ) : (
                <ul className="space-y-1.5">
                  {linkedStories.map((story) => {
                    const storyMeta = STORY_STATUS_META[story.status];
                    return (
                      <li key={story.id}>
                        <button
                          type="button"
                          onClick={() => onOpenStory(story.id)}
                          className="w-full text-left flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md bg-white border border-slate-200 hover:border-brand-300 transition-colors text-xs"
                        >
                          <span className="truncate text-slate-800">
                            <span className="font-mono text-slate-500 mr-1.5">
                              {story.code}
                            </span>
                            {story.title}
                          </span>
                          <span
                            className={`text-[11px] font-medium whitespace-nowrap shrink-0 ${storyMeta.textClass}`}
                          >
                            {storyMeta.label}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// --- Dependency Inspector / Editor Drawer ---
function DependencyDrawer({
  dep,
  store,
  onClose,
  onOpenStory,
}: {
  dep: DependencyItem | null;
  store: WorkspaceStore;
  onClose: () => void;
  onOpenStory: (storyId: string) => void;
}) {
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    setConfirmDelete(false);
  }, [dep?.id]);

  useEffect(() => {
    if (!dep) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [dep, onClose]);

  if (!dep) return null;

  const canEdit = store.canEditActiveProject;

  const toggleLinkedStory = (storyId: string) => {
    if (!canEdit) return;
    const exists = dep.linkedStoryIds.includes(storyId);
    const next = exists
      ? dep.linkedStoryIds.filter((id) => id !== storyId)
      : [...dep.linkedStoryIds, storyId];
    store.updateDependency(dep.id, { linkedStoryIds: next });
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div
        className="fixed inset-0 bg-slate-900/35"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Dependency ${dep.code}`}
        className="relative z-10 w-full max-w-xl bg-white h-full border-l border-slate-200 flex flex-col shadow-xl"
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-2 text-xs text-slate-500 min-w-0">
            <span className="font-mono font-semibold text-slate-900">{dep.code}</span>
            <span aria-hidden="true">/</span>
            <span>{DEPENDENCY_TYPE_META[dep.type].label}</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {canEdit && (
              confirmDelete ? (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      store.deleteDependency(dep.id);
                      onClose();
                    }}
                    className="px-2.5 py-1 text-xs font-medium text-white bg-red-600 hover:bg-red-700 rounded-md whitespace-nowrap"
                  >
                    Confirm Delete
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="px-2 py-1 text-xs text-slate-600 hover:text-slate-900"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="p-1.5 text-slate-400 hover:text-red-600 rounded-md"
                  aria-label="Delete dependency"
                  title="Delete dependency"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-slate-900 rounded-md"
              aria-label="Close dependency inspector"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-6 space-y-6">
          <div>
            <label htmlFor="dep-title" className="sr-only">
              Dependency title
            </label>
            <input
              id="dep-title"
              type="text"
              readOnly={!canEdit}
              value={dep.title}
              onChange={(e) => store.updateDependency(dep.id, { title: e.target.value })}
              className="w-full font-display text-lg font-bold text-slate-900 bg-transparent border-b border-transparent hover:border-slate-200 focus:border-brand-600 pb-1 focus:outline-none read-only:hover:border-transparent"
            />
          </div>

          <div className="grid grid-cols-2 gap-4 pb-6 border-b border-slate-200">
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">
                Associated Release
              </label>
              <select
                value={dep.releaseId ?? ''}
                disabled={!canEdit}
                onChange={(e) =>
                  store.updateDependency(dep.id, { releaseId: e.target.value || null })
                }
                className="w-full px-2.5 py-2 text-xs font-medium bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600 disabled:opacity-80 disabled:cursor-default"
              >
                <option value="">Unassigned</option>
                {store.projectReleases.map((rel) => (
                  <option key={rel.id} value={rel.id}>
                    {rel.version} · {rel.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">Status</label>
              <select
                value={dep.status}
                disabled={!canEdit}
                onChange={(e) =>
                  store.updateDependency(dep.id, {
                    status: e.target.value as DependencyStatus,
                  })
                }
                className="w-full px-2.5 py-2 text-xs font-medium bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600 disabled:opacity-80 disabled:cursor-default"
              >
                {(Object.keys(DEPENDENCY_STATUS_META) as DependencyStatus[]).map((k) => (
                  <option key={k} value={k}>
                    {DEPENDENCY_STATUS_META[k].label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">Priority</label>
              <select
                value={dep.priority}
                disabled={!canEdit}
                onChange={(e) =>
                  store.updateDependency(dep.id, {
                    priority: e.target.value as PriorityLevel,
                  })
                }
                className="w-full px-2.5 py-2 text-xs font-medium bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600 disabled:opacity-80 disabled:cursor-default"
              >
                {(Object.keys(PRIORITY_META) as PriorityLevel[]).map((k) => (
                  <option key={k} value={k}>
                    {PRIORITY_META[k].shortLabel} — {PRIORITY_META[k].label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">Category</label>
              <select
                value={dep.type}
                disabled={!canEdit}
                onChange={(e) =>
                  store.updateDependency(dep.id, { type: e.target.value as DependencyType })
                }
                className="w-full px-2.5 py-2 text-xs font-medium bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600 disabled:opacity-80 disabled:cursor-default"
              >
                {(Object.keys(DEPENDENCY_TYPE_META) as DependencyType[]).map((k) => (
                  <option key={k} value={k}>
                    {DEPENDENCY_TYPE_META[k].label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">
                Provider / External Team
              </label>
              <input
                type="text"
                readOnly={!canEdit}
                value={dep.ownerTeam}
                onChange={(e) =>
                  store.updateDependency(dep.id, { ownerTeam: e.target.value })
                }
                placeholder="e.g., Platform Security"
                className="w-full px-2.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600 focus:bg-white read-only:cursor-default"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">
                Needed By Date
              </label>
              <input
                type="date"
                readOnly={!canEdit}
                disabled={!canEdit}
                value={dep.dueDate}
                onChange={(e) =>
                  store.updateDependency(dep.id, { dueDate: e.target.value })
                }
                className="w-full px-2.5 py-2 text-xs font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600 focus:bg-white disabled:opacity-80 disabled:cursor-default"
              />
            </div>

            <div className="col-span-2">
              <label className="block text-xs font-medium text-slate-500 mb-1">
                Internal Contact
              </label>
              <select
                value={dep.assigneeId ?? ''}
                disabled={!canEdit}
                onChange={(e) =>
                  store.updateDependency(dep.id, { assigneeId: e.target.value || null })
                }
                className="w-full px-2.5 py-2 text-xs font-medium bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600 disabled:opacity-80 disabled:cursor-default"
              >
                <option value="">Unassigned</option>
                {store.db.teamMembers.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} ({m.role})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="pb-6 border-b border-slate-200">
            <label className="block text-xs font-medium text-slate-500 mb-1.5">
              Details &amp; Mitigation Notes
            </label>
            <textarea
              rows={4}
              readOnly={!canEdit}
              value={dep.description}
              onChange={(e) =>
                store.updateDependency(dep.id, { description: e.target.value })
              }
              placeholder="Document what is required, blocker details, escalation path, or fallback plan..."
              className="w-full px-3 py-2 text-xs text-slate-800 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600 focus:bg-white leading-relaxed read-only:cursor-default"
            />
          </div>

          {/* Linked Impacted User Stories */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <h3 className="font-display text-sm font-semibold text-slate-900">
                Impacted User Stories
              </h3>
              <span className="text-xs font-mono tabular-nums text-slate-500">
                {dep.linkedStoryIds.length} linked
              </span>
            </div>

            {store.projectStories.length === 0 ? (
              <p className="text-xs text-slate-400">No user stories in this project yet.</p>
            ) : (
              <div className="border border-slate-200 rounded-lg divide-y divide-slate-100 max-h-60 overflow-y-auto">
                {store.projectStories.map((story) => {
                  const checked = dep.linkedStoryIds.includes(story.id);
                  return (
                    <div
                      key={story.id}
                      className="px-3 py-2 flex items-center justify-between gap-2 text-xs hover:bg-slate-50"
                    >
                      <label
                        className={`flex items-center gap-2.5 min-w-0 flex-1 ${
                          canEdit ? 'cursor-pointer' : 'cursor-default'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={!canEdit}
                          onChange={() => toggleLinkedStory(story.id)}
                          className="rounded border-slate-300 text-brand-600 focus:ring-brand-600 shrink-0 disabled:opacity-60"
                        />
                        <span className="font-mono text-slate-500 shrink-0">
                          {story.code}
                        </span>
                        <span className="text-slate-800 truncate">{story.title}</span>
                      </label>
                      {checked && (
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onOpenStory(story.id);
                          }}
                          className="text-[11px] font-medium text-brand-600 hover:text-brand-700 whitespace-nowrap shrink-0"
                        >
                          Open
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// --- Create Dependency Modal ---
function CreateDependencyModal({
  open,
  releases,
  members,
  defaultReleaseId,
  defaultAssigneeId,
  onClose,
  onSubmit,
}: {
  open: boolean;
  releases: Release[];
  members: TeamMember[];
  defaultReleaseId: string | null;
  defaultAssigneeId: string;
  onClose: () => void;
  onSubmit: (data: {
    title: string;
    description: string;
    type: DependencyType;
    status: DependencyStatus;
    priority: PriorityLevel;
    ownerTeam: string;
    assigneeId: string | null;
    dueDate: string;
    releaseId: string | null;
  }) => void;
}) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [type, setType] = useState<DependencyType>('external_team');
  const [status, setStatus] = useState<DependencyStatus>('open');
  const [priority, setPriority] = useState<PriorityLevel>('high');
  const [ownerTeam, setOwnerTeam] = useState('');
  const [assigneeId, setAssigneeId] = useState(defaultAssigneeId);
  const [dueDate, setDueDate] = useState('');
  const [releaseId, setReleaseId] = useState(defaultReleaseId ?? '');

  useEffect(() => {
    if (open) {
      setTitle('');
      setDescription('');
      setType('external_team');
      setStatus('open');
      setPriority('high');
      setOwnerTeam('');
      setAssigneeId(defaultAssigneeId);
      setDueDate('');
      setReleaseId(defaultReleaseId ?? '');
    }
  }, [open, defaultReleaseId, defaultAssigneeId]);

  if (!open) return null;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    onSubmit({
      title,
      description,
      type,
      status,
      priority,
      ownerTeam: ownerTeam || 'External Team',
      assigneeId: assigneeId || null,
      dueDate,
      releaseId: releaseId || null,
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="fixed inset-0 bg-slate-900/40" onClick={onClose} aria-hidden="true" />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="New Dependency Item"
        className="relative z-10 w-full max-w-lg bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden"
      >
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <h2 className="font-display text-base font-bold text-slate-900">
            New Dependency Item
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-800 rounded-md"
            aria-label="Close dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="px-6 py-5 space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Dependency Title
            </label>
            <input
              type="text"
              required
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Security sign-off for webhook replay endpoint"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Associated Release
              </label>
              <select
                value={releaseId}
                onChange={(e) => setReleaseId(e.target.value)}
                className="w-full px-2.5 py-2 text-xs border border-slate-200 rounded-lg bg-white"
              >
                <option value="">Unassigned</option>
                {releases.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.version} · {r.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Provider / External Team
              </label>
              <input
                type="text"
                value={ownerTeam}
                onChange={(e) => setOwnerTeam(e.target.value)}
                placeholder="e.g., Platform Security"
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Category</label>
              <select
                value={type}
                onChange={(e) => setType(e.target.value as DependencyType)}
                className="w-full px-2.5 py-2 text-xs border border-slate-200 rounded-lg bg-white"
              >
                {(Object.keys(DEPENDENCY_TYPE_META) as DependencyType[]).map((k) => (
                  <option key={k} value={k}>
                    {DEPENDENCY_TYPE_META[k].label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Status</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as DependencyStatus)}
                className="w-full px-2.5 py-2 text-xs border border-slate-200 rounded-lg bg-white"
              >
                {(Object.keys(DEPENDENCY_STATUS_META) as DependencyStatus[]).map((k) => (
                  <option key={k} value={k}>
                    {DEPENDENCY_STATUS_META[k].label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Priority</label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as PriorityLevel)}
                className="w-full px-2.5 py-2 text-xs border border-slate-200 rounded-lg bg-white"
              >
                {(Object.keys(PRIORITY_META) as PriorityLevel[]).map((k) => (
                  <option key={k} value={k}>
                    {PRIORITY_META[k].shortLabel} {PRIORITY_META[k].label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Needed By Date
              </label>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Internal Contact
            </label>
            <select
              value={assigneeId}
              onChange={(e) => setAssigneeId(e.target.value)}
              className="w-full px-2.5 py-2 text-xs border border-slate-200 rounded-lg bg-white"
            >
              <option value="">Unassigned</option>
              {members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Details &amp; Notes
            </label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe what needs to be delivered and any risk to the target release..."
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600"
            />
          </div>

          <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-medium text-white bg-brand-600 hover:bg-brand-700 rounded-lg"
            >
              Add Dependency
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function DependenciesView({
  store,
  initialReleaseFilter = 'all',
  onOpenStory,
  onOpenCsvImport,
}: DependenciesViewProps) {
  const canEdit = store.canEditActiveProject;
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | DependencyStatus>('all');
  const [releaseFilter, setReleaseFilter] = useState<string>(initialReleaseFilter);
  const [priorityFilter, setPriorityFilter] = useState<'all' | PriorityLevel>('all');
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [selectedDepId, setSelectedDepId] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);

  // Quick-capture bar state
  const [quickTitle, setQuickTitle] = useState('');
  const [quickTeam, setQuickTeam] = useState('');
  const [quickReleaseId, setQuickReleaseId] = useState<string>(
    initialReleaseFilter !== 'all' && initialReleaseFilter !== 'unassigned'
      ? initialReleaseFilter
      : ''
  );

  useEffect(() => {
    setReleaseFilter(initialReleaseFilter);
    if (initialReleaseFilter !== 'all' && initialReleaseFilter !== 'unassigned') {
      setQuickReleaseId(initialReleaseFilter);
    }
  }, [initialReleaseFilter]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const filteredDeps = useMemo(() => {
    const q = search.trim().toLowerCase();
    return store.projectDependencies.filter((dep) => {
      if (statusFilter !== 'all' && dep.status !== statusFilter) return false;
      if (priorityFilter !== 'all' && dep.priority !== priorityFilter) return false;
      if (releaseFilter === 'unassigned' && dep.releaseId !== null) return false;
      if (
        releaseFilter !== 'all' &&
        releaseFilter !== 'unassigned' &&
        dep.releaseId !== releaseFilter
      ) {
        return false;
      }
      if (q) {
        const hay = [
          dep.code,
          dep.title,
          dep.description,
          dep.ownerTeam,
          DEPENDENCY_TYPE_META[dep.type].label,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [store.projectDependencies, search, statusFilter, priorityFilter, releaseFilter]);

  const counts = useMemo(() => {
    const all = store.projectDependencies;
    return {
      total: all.length,
      blocked: all.filter((d) => d.status === 'blocked').length,
      atRisk: all.filter((d) => d.status === 'at_risk').length,
      resolved: all.filter((d) => d.status === 'resolved').length,
    };
  }, [store.projectDependencies]);

  const selectedDep = selectedDepId
    ? store.projectDependencies.find((d) => d.id === selectedDepId) ?? null
    : null;

  const handleDragEnd = (event: DragEndEvent) => {
    if (!canEdit) return;
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIdx = filteredDeps.findIndex((d) => d.id === active.id);
    const newIdx = filteredDeps.findIndex((d) => d.id === over.id);
    if (oldIdx === -1 || newIdx === -1) return;
    const nextOrder = arrayMove(filteredDeps, oldIdx, newIdx).map((d) => d.id);
    store.reorderDependencies(nextOrder);
  };

  const handleQuickAdd = (e: FormEvent) => {
    e.preventDefault();
    if (!canEdit || !store.activeProject || !quickTitle.trim()) return;
    const targetRelease =
      quickReleaseId ||
      (releaseFilter !== 'all' && releaseFilter !== 'unassigned' ? releaseFilter : null);
    const created = store.createDependency(store.activeProject.id, {
      title: quickTitle,
      description: '',
      type: 'external_team',
      status: 'open',
      priority: priorityFilter !== 'all' ? priorityFilter : 'high',
      ownerTeam: quickTeam.trim() || 'External Team',
      assigneeId: store.activeMember.id,
      dueDate: '',
      releaseId: targetRelease || null,
    });
    setQuickTitle('');
    setQuickTeam('');
    setSelectedDepId(created.id);
  };

  const hasFilters =
    search.trim() !== '' ||
    statusFilter !== 'all' ||
    priorityFilter !== 'all' ||
    releaseFilter !== 'all';

  const statusTabs: Array<{ id: 'all' | DependencyStatus; label: string }> = [
    { id: 'all', label: 'All' },
    { id: 'open', label: 'Open' },
    { id: 'at_risk', label: 'At Risk' },
    { id: 'blocked', label: 'Blocked' },
    { id: 'resolved', label: 'Resolved' },
  ];

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Dependencies
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Track external teams, vendor APIs, approvals, and infrastructure prerequisites, and associate each dependency directly to a release.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="text-xs font-mono tabular-nums text-slate-500 whitespace-nowrap mr-1">
            {counts.resolved}/{counts.total} resolved
            {counts.blocked > 0 && (
              <span className="text-red-700 font-medium"> · {counts.blocked} blocked</span>
            )}
            {counts.atRisk > 0 && (
              <span className="text-amber-700 font-medium"> · {counts.atRisk} at risk</span>
            )}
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
              downloadDependenciesCsv(
                store.activeProject,
                filteredDeps,
                store.projectReleases,
                store.db.teamMembers,
                store.projectStories
              );
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
            title="Export currently filtered dependencies to CSV"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-slate-500" />
            Export CSV
          </button>
          {canEdit && (
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              New Dependency
            </button>
          )}
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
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

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 sm:flex-none sm:w-60">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search dependencies or teams..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600"
            />
          </div>

          <select
            aria-label="Filter dependencies by release"
            value={releaseFilter}
            onChange={(e) => setReleaseFilter(e.target.value)}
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
            aria-label="Filter dependencies by priority"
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

          {hasFilters && (
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setStatusFilter('all');
                setPriorityFilter('all');
                setReleaseFilter('all');
              }}
              className="px-2.5 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap"
            >
              Reset
            </button>
          )}
        </div>
      </div>

      {/* Main Dependencies List Surface */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {/* Inline Quick-Capture with Release Selector */}
        {canEdit && (
          <form
            onSubmit={handleQuickAdd}
            className="flex flex-wrap sm:flex-nowrap items-center gap-2.5 px-4 py-2.5 bg-slate-50/80 border-b border-slate-200"
          >
            <Link2 className="w-4 h-4 text-slate-400 shrink-0" />
            <input
              type="text"
              value={quickTitle}
              onChange={(e) => setQuickTitle(e.target.value)}
              placeholder="Quick-add a dependency item..."
              className="flex-1 min-w-[200px] bg-transparent text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
            />
            <input
              type="text"
              value={quickTeam}
              onChange={(e) => setQuickTeam(e.target.value)}
              placeholder="External team / vendor"
              className="w-44 px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600"
            />
            <select
              aria-label="Release for new dependency"
              value={quickReleaseId}
              onChange={(e) => setQuickReleaseId(e.target.value)}
              className="w-44 px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:ring-2 focus:ring-brand-600"
            >
              <option value="">No release yet</option>
              {store.projectReleases.map((rel) => (
                <option key={rel.id} value={rel.id}>
                  {rel.version} · {rel.name}
                </option>
              ))}
            </select>
            <button
              type="submit"
              disabled={!quickTitle.trim()}
              className="px-3 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-40 rounded-lg whitespace-nowrap shrink-0"
            >
              Add
            </button>
          </form>
        )}

        {/* Table Column Headers */}
        <div className="hidden lg:grid lg:grid-cols-[36px_44px_96px_minmax(0,1fr)_116px_100px_156px_132px_92px] items-center gap-3 px-4 py-2.5 text-xs font-medium text-slate-500 border-b border-slate-200 bg-white">
          <span className="sr-only">Reorder</span>
          <span>Rank</span>
          <span>Key</span>
          <span>Dependency &amp; Provider</span>
          <span>Status</span>
          <span>Priority</span>
          <span>Release</span>
          <span>Contact</span>
          <span className="text-right pr-1">Needed By</span>
        </div>

        {filteredDeps.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <p className="text-sm font-medium text-slate-900">
              {store.projectDependencies.length === 0
                ? 'No dependency items tracked for this project yet'
                : 'No dependency items match your current filters'}
            </p>
            <p className="mt-1 text-xs text-slate-500 max-w-md mx-auto">
              {store.projectDependencies.length === 0
                ? 'Capture vendor APIs, cross-team deliverables, or approvals and associate them with target releases.'
                : 'Clear active search or release filters to see all dependencies.'}
            </p>
            <div className="mt-4 flex items-center justify-center gap-3">
              {hasFilters && (
                <button
                  type="button"
                  onClick={() => {
                    setSearch('');
                    setStatusFilter('all');
                    setPriorityFilter('all');
                    setReleaseFilter('all');
                  }}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg whitespace-nowrap"
                >
                  Clear Filters
                </button>
              )}
              {canEdit && (
                <button
                  type="button"
                  onClick={() => setCreateOpen(true)}
                  className="px-4 py-2 text-xs font-medium text-white bg-brand-600 hover:bg-brand-700 rounded-lg whitespace-nowrap"
                >
                  Add Dependency
                </button>
              )}
            </div>
          </div>
        ) : (
          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragEnd={handleDragEnd}
          >
            <SortableContext
              items={filteredDeps.map((d) => d.id)}
              strategy={verticalListSortingStrategy}
            >
              <div>
                {filteredDeps.map((dep, idx) => (
                  <SortableDependencyRow
                    key={dep.id}
                    dep={dep}
                    displayRank={idx + 1}
                    releases={store.projectReleases}
                    members={store.db.teamMembers}
                    stories={store.projectStories}
                    expanded={Boolean(expandedIds[dep.id])}
                    onToggleExpand={() =>
                      setExpandedIds((prev) => ({ ...prev, [dep.id]: !prev[dep.id] }))
                    }
                    onSelect={() => setSelectedDepId(dep.id)}
                    onOpenStory={onOpenStory}
                    onUpdate={store.updateDependency}
                    canEdit={canEdit}
                  />
                ))}
              </div>
            </SortableContext>
          </DndContext>
        )}
      </div>

      {/* Slide-over Inspector */}
      <DependencyDrawer
        dep={selectedDep}
        store={store}
        onClose={() => setSelectedDepId(null)}
        onOpenStory={onOpenStory}
      />

      {/* Create Modal */}
      {canEdit && (
        <CreateDependencyModal
          open={createOpen}
          releases={store.projectReleases}
          members={store.db.teamMembers}
          defaultReleaseId={
            releaseFilter !== 'all' && releaseFilter !== 'unassigned' ? releaseFilter : null
          }
          defaultAssigneeId={store.activeMember.id}
          onClose={() => setCreateOpen(false)}
          onSubmit={(input) => {
            if (!store.activeProject) return;
            const created = store.createDependency(store.activeProject.id, input);
            setSelectedDepId(created.id);
          }}
        />
      )}
    </div>
  );
}
