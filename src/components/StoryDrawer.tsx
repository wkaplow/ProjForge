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
  CheckSquare,
  ChevronDown,
  ChevronRight,
  GripVertical,
  Link2,
  Plus,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import { FormEvent, useEffect, useState } from 'react';
import { WorkspaceStore } from '../store/useWorkspaceStore';
import {
  AcceptanceCriterion,
  DEPENDENCY_STATUS_META,
  DependencyStatus,
  PRIORITY_META,
  PriorityLevel,
  REQUIREMENT_ITEM_TYPE_META,
  STORY_STATUS_META,
  StoryStatus,
  Subtask,
  TASK_STATUS_META,
  Task,
  TaskStatus,
  TeamMember,
  UserStory,
  getRequirementItemType,
} from '../types/requirements';

interface StoryDrawerProps {
  story: UserStory | null;
  store: WorkspaceStore;
  onClose: () => void;
  onOpenDependencies?: (releaseId?: string) => void;
}

// --- Sortable Acceptance Criterion Item ---
function SortableCriterionItem({
  criterion,
  canEdit,
  onToggle,
  onEdit,
  onDelete,
}: {
  criterion: AcceptanceCriterion;
  canEdit: boolean;
  onToggle: () => void;
  onEdit: (text: string) => void;
  onDelete: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: criterion.id, disabled: !canEdit });
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(criterion.text);

  useEffect(() => {
    setDraft(criterion.text);
  }, [criterion.text]);

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  const commit = () => {
    setEditing(false);
    if (!canEdit) return;
    const trimmed = draft.trim();
    if (trimmed && trimmed !== criterion.text) {
      onEdit(trimmed);
    } else {
      setDraft(criterion.text);
    }
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`group flex items-start gap-2.5 py-2 px-2.5 rounded-lg border transition-colors ${
        isDragging
          ? 'bg-brand-50/60 border-brand-300 shadow-sm z-20 relative'
          : 'bg-white border-slate-200 hover:border-slate-300'
      }`}
    >
      {canEdit && (
        <button
          type="button"
          {...attributes}
          {...listeners}
          className="mt-0.5 text-slate-300 hover:text-slate-600 cursor-grab active:cursor-grabbing shrink-0"
          aria-label="Drag to reorder criterion"
        >
          <GripVertical className="w-3.5 h-3.5" />
        </button>
      )}

      <button
        type="button"
        disabled={!canEdit}
        onClick={() => canEdit && onToggle()}
        className={`mt-0.5 text-slate-400 shrink-0 ${
          canEdit ? 'hover:text-brand-600' : 'cursor-default'
        }`}
        aria-label={criterion.verified ? 'Mark unverified' : 'Verify acceptance criterion'}
      >
        {criterion.verified ? (
          <CheckSquare className="w-4 h-4 text-emerald-600" />
        ) : (
          <Square className="w-4 h-4" />
        )}
      </button>

      <div className="flex-1 min-w-0">
        {editing && canEdit ? (
          <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commit}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                commit();
              }
              if (e.key === 'Escape') {
                setDraft(criterion.text);
                setEditing(false);
              }
            }}
            rows={2}
            autoFocus
            className="w-full text-xs text-slate-900 bg-slate-50 border border-brand-300 rounded p-1.5 focus:outline-none"
          />
        ) : (
          <p
            onClick={() => canEdit && setEditing(true)}
            className={`text-xs leading-relaxed ${canEdit ? 'cursor-text' : ''} ${
              criterion.verified ? 'text-slate-400 line-through' : 'text-slate-700'
            }`}
            title={canEdit ? 'Click to edit' : undefined}
          >
            {criterion.text}
          </p>
        )}
      </div>

      {canEdit && (
        <button
          type="button"
          onClick={onDelete}
          className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-1 text-slate-400 hover:text-red-600 transition-opacity shrink-0"
          aria-label="Delete criterion"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  );
}

// --- Sortable Subtask Item ---
function SortableSubtaskItem({
  subtask,
  members,
  canEdit,
  onToggle,
  onChangeAssignee,
  onDelete,
}: {
  subtask: Subtask;
  members: TeamMember[];
  canEdit: boolean;
  onToggle: () => void;
  onChangeAssignee: (assigneeId: string | null) => void;
  onDelete: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: subtask.id, disabled: !canEdit });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`group flex items-center gap-2 py-1.5 px-2 rounded-md ${
        isDragging ? 'bg-brand-50 shadow-xs z-20 relative' : 'hover:bg-slate-100/80'
      }`}
    >
      {canEdit && (
        <button
          type="button"
          {...attributes}
          {...listeners}
          className="text-slate-300 hover:text-slate-600 cursor-grab active:cursor-grabbing shrink-0"
          aria-label="Drag to reorder subtask"
        >
          <GripVertical className="w-3 h-3" />
        </button>
      )}
      <input
        type="checkbox"
        checked={subtask.completed}
        disabled={!canEdit}
        onChange={onToggle}
        className="rounded border-slate-300 text-brand-600 focus:ring-brand-600 shrink-0 disabled:opacity-70"
      />
      <span
        className={`flex-1 text-xs min-w-0 truncate ${
          subtask.completed ? 'line-through text-slate-400' : 'text-slate-700'
        }`}
      >
        {subtask.title}
      </span>
      <select
        aria-label={`Assignee for subtask ${subtask.title}`}
        value={subtask.assigneeId ?? ''}
        disabled={!canEdit}
        onChange={(e) => onChangeAssignee(e.target.value || null)}
        className="text-[11px] text-slate-500 bg-transparent hover:text-slate-900 focus:outline-none max-w-[110px] truncate disabled:opacity-80"
      >
        <option value="">Unassigned</option>
        {members.map((m) => (
          <option key={m.id} value={m.id}>
            {m.name}
          </option>
        ))}
      </select>
      {canEdit && (
        <button
          type="button"
          onClick={onDelete}
          className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-0.5 text-slate-400 hover:text-red-600"
          aria-label="Delete subtask"
        >
          <Trash2 className="w-3 h-3" />
        </button>
      )}
    </div>
  );
}

// --- Sortable Task Block with Nested Sortable Subtasks ---
function SortableTaskBlock({
  storyId,
  task,
  members,
  store,
  canEdit,
}: {
  storyId: string;
  task: Task;
  members: TeamMember[];
  store: WorkspaceStore;
  canEdit: boolean;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: task.id, disabled: !canEdit });
  const [open, setOpen] = useState(true);
  const [newSubtaskTitle, setNewSubtaskTitle] = useState('');
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState(task.title);

  useEffect(() => {
    setTitleDraft(task.title);
  }, [task.title]);

  const subtaskSensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  const doneSubtasks = task.subtasks.filter((s) => s.completed).length;

  const handleAddSubtask = (e: FormEvent) => {
    e.preventDefault();
    if (!canEdit || !newSubtaskTitle.trim()) return;
    store.addSubtask(storyId, task.id, newSubtaskTitle, task.assigneeId);
    setNewSubtaskTitle('');
  };

  const handleSubtaskDragEnd = (event: DragEndEvent) => {
    if (!canEdit) return;
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIdx = task.subtasks.findIndex((s) => s.id === active.id);
    const newIdx = task.subtasks.findIndex((s) => s.id === over.id);
    if (oldIdx === -1 || newIdx === -1) return;
    const ordered = arrayMove(task.subtasks, oldIdx, newIdx).map((s) => s.id);
    store.reorderSubtasks(storyId, task.id, ordered);
  };

  const commitTitle = () => {
    setEditingTitle(false);
    if (!canEdit) return;
    const trimmed = titleDraft.trim();
    if (trimmed && trimmed !== task.title) {
      store.updateTask(storyId, task.id, { title: trimmed });
    } else {
      setTitleDraft(task.title);
    }
  };

  const taskMeta = TASK_STATUS_META[task.status];

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`rounded-lg border transition-colors ${
        isDragging
          ? 'border-brand-400 bg-brand-50/40 shadow-md z-20 relative'
          : 'bg-white border-slate-200'
      }`}
    >
      {/* Task Header Row */}
      <div className="flex items-center gap-2 px-3 py-2.5">
        {canEdit && (
          <button
            type="button"
            {...attributes}
            {...listeners}
            className="text-slate-300 hover:text-slate-600 cursor-grab active:cursor-grabbing shrink-0"
            aria-label="Drag to prioritize task"
          >
            <GripVertical className="w-3.5 h-3.5" />
          </button>
        )}

        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          className="text-slate-400 hover:text-slate-700 shrink-0"
          aria-label={open ? 'Collapse subtasks' : 'Expand subtasks'}
        >
          {open ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
        </button>

        <div className="flex-1 min-w-0">
          {editingTitle && canEdit ? (
            <input
              type="text"
              value={titleDraft}
              onChange={(e) => setTitleDraft(e.target.value)}
              onBlur={commitTitle}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commitTitle();
                if (e.key === 'Escape') {
                  setTitleDraft(task.title);
                  setEditingTitle(false);
                }
              }}
              autoFocus
              className="w-full text-xs font-medium text-slate-900 bg-slate-50 border border-brand-300 rounded px-1.5 py-0.5 focus:outline-none"
            />
          ) : (
            <button
              type="button"
              disabled={!canEdit}
              onClick={() => canEdit && setEditingTitle(true)}
              className={`text-left text-xs font-medium block w-full truncate ${
                task.status === 'done' ? 'text-slate-400 line-through' : 'text-slate-900'
              } ${!canEdit ? 'cursor-default' : ''}`}
              title={canEdit ? 'Click to rename task' : undefined}
            >
              {task.title}
            </button>
          )}
        </div>

        <select
          aria-label="Task status"
          value={task.status}
          disabled={!canEdit}
          onChange={(e) =>
            store.updateTask(storyId, task.id, { status: e.target.value as TaskStatus })
          }
          className={`text-xs font-medium bg-transparent hover:bg-slate-50 rounded px-1.5 py-1 focus:outline-none disabled:hover:bg-transparent ${taskMeta.textClass}`}
        >
          {(Object.keys(TASK_STATUS_META) as TaskStatus[]).map((key) => (
            <option key={key} value={key} className="text-slate-900">
              {TASK_STATUS_META[key].label}
            </option>
          ))}
        </select>

        <select
          aria-label="Task assignee"
          value={task.assigneeId ?? ''}
          disabled={!canEdit}
          onChange={(e) =>
            store.updateTask(storyId, task.id, { assigneeId: e.target.value || null })
          }
          className="hidden sm:block text-xs text-slate-600 bg-transparent hover:bg-slate-50 rounded px-1 py-1 focus:outline-none max-w-[105px] truncate disabled:hover:bg-transparent"
        >
          <option value="">Unassigned</option>
          {members.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </select>

        <div className="flex items-center gap-0.5 text-xs font-mono tabular-nums text-slate-500">
          <input
            type="number"
            min={0.5}
            max={80}
            step={0.5}
            value={task.estimateHours}
            disabled={!canEdit}
            onChange={(e) =>
              store.updateTask(storyId, task.id, {
                estimateHours: Math.max(0.5, Number(e.target.value) || 0.5),
              })
            }
            aria-label="Estimated hours"
            className="w-11 text-right bg-transparent hover:bg-slate-50 border border-transparent focus:border-brand-500 rounded px-1 py-0.5 focus:outline-none disabled:hover:bg-transparent"
          />
          <span>h</span>
        </div>

        {canEdit && (
          <button
            type="button"
            onClick={() => store.deleteTask(storyId, task.id)}
            className="p-1 text-slate-400 hover:text-red-600 shrink-0"
            aria-label="Delete task"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Subtasks Area */}
      {open && (
        <div className="border-t border-slate-100 bg-slate-50/60 px-3 py-2.5 pl-8 space-y-1.5">
          <div className="flex items-center justify-between text-[11px] text-slate-500 mb-1">
            <span>Subtasks</span>
            <span className="font-mono tabular-nums">
              {doneSubtasks}/{task.subtasks.length} done
            </span>
          </div>

          {task.subtasks.length > 0 && (
            <DndContext
              sensors={subtaskSensors}
              collisionDetection={closestCenter}
              onDragEnd={handleSubtaskDragEnd}
            >
              <SortableContext
                items={task.subtasks.map((s) => s.id)}
                strategy={verticalListSortingStrategy}
              >
                <div className="space-y-0.5">
                  {task.subtasks.map((sub) => (
                    <SortableSubtaskItem
                      key={sub.id}
                      subtask={sub}
                      members={members}
                      canEdit={canEdit}
                      onToggle={() =>
                        store.updateSubtask(storyId, task.id, sub.id, {
                          completed: !sub.completed,
                        })
                      }
                      onChangeAssignee={(assigneeId) =>
                        store.updateSubtask(storyId, task.id, sub.id, { assigneeId })
                      }
                      onDelete={() => store.deleteSubtask(storyId, task.id, sub.id)}
                    />
                  ))}
                </div>
              </SortableContext>
            </DndContext>
          )}

          {canEdit && (
            <form onSubmit={handleAddSubtask} className="flex items-center gap-2 pt-1">
              <Plus className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <input
                type="text"
                value={newSubtaskTitle}
                onChange={(e) => setNewSubtaskTitle(e.target.value)}
                placeholder="Add subtask and press Enter..."
                className="flex-1 text-xs bg-transparent text-slate-800 placeholder:text-slate-400 focus:outline-none py-1"
              />
              {newSubtaskTitle.trim() && (
                <button
                  type="submit"
                  className="text-xs font-medium text-brand-600 hover:text-brand-700 whitespace-nowrap"
                >
                  Add
                </button>
              )}
            </form>
          )}
        </div>
      )}
    </div>
  );
}

export function StoryDrawer({
  story,
  store,
  onClose,
  onOpenDependencies,
}: StoryDrawerProps) {
  const [newCriterion, setNewCriterion] = useState('');
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskHours, setNewTaskHours] = useState('3');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [addingNewDomain, setAddingNewDomain] = useState(false);
  const [newDomainDraft, setNewDomainDraft] = useState('');

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  useEffect(() => {
    setConfirmDelete(false);
    setNewCriterion('');
    setNewTaskTitle('');
    setAddingNewDomain(false);
    setNewDomainDraft('');
  }, [story?.id]);

  useEffect(() => {
    if (!story) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (addingNewDomain) {
          setAddingNewDomain(false);
          setNewDomainDraft('');
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [story, onClose, addingNewDomain]);

  if (!story) return null;

  const canEdit = store.canEditActiveProject;
  const itemType = getRequirementItemType(story);
  const isRequirement = itemType === 'requirement';
  const typeMeta = REQUIREMENT_ITEM_TYPE_META[itemType];
  const verifiedAc = story.acceptanceCriteria.filter((c) => c.verified).length;
  const doneTasks = story.tasks.filter((t) => t.status === 'done').length;
  const linkedDependencies = store.projectDependencies.filter((d) =>
    d.linkedStoryIds.includes(story.id)
  );
  const unlinkedDependencies = store.projectDependencies.filter(
    (d) => !d.linkedStoryIds.includes(story.id)
  );
  const blockingDeps = linkedDependencies.filter(
    (d) => d.status === 'blocked' || d.status === 'at_risk'
  );

  const handleAddCriterion = (e: FormEvent) => {
    e.preventDefault();
    if (!canEdit || !newCriterion.trim()) return;
    store.addAcceptanceCriterion(story.id, newCriterion);
    setNewCriterion('');
  };

  const handleCriteriaDragEnd = (event: DragEndEvent) => {
    if (!canEdit) return;
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIdx = story.acceptanceCriteria.findIndex((c) => c.id === active.id);
    const newIdx = story.acceptanceCriteria.findIndex((c) => c.id === over.id);
    if (oldIdx === -1 || newIdx === -1) return;
    const ordered = arrayMove(story.acceptanceCriteria, oldIdx, newIdx).map((c) => c.id);
    store.reorderAcceptanceCriteria(story.id, ordered);
  };

  const handleAddTask = (e: FormEvent) => {
    e.preventDefault();
    if (!canEdit || !newTaskTitle.trim()) return;
    store.addTask(story.id, newTaskTitle, story.assigneeId, Number(newTaskHours) || 2);
    setNewTaskTitle('');
    setNewTaskHours('3');
  };

  const handleTasksDragEnd = (event: DragEndEvent) => {
    if (!canEdit) return;
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIdx = story.tasks.findIndex((t) => t.id === active.id);
    const newIdx = story.tasks.findIndex((t) => t.id === over.id);
    if (oldIdx === -1 || newIdx === -1) return;
    const ordered = arrayMove(story.tasks, oldIdx, newIdx).map((t) => t.id);
    store.reorderTasks(story.id, ordered);
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div
        className="fixed inset-0 bg-slate-900/35 transition-opacity"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Requirement ${story.code}`}
        className="relative z-10 w-full max-w-2xl bg-white h-full border-l border-slate-200 flex flex-col shadow-xl"
      >
        {/* Drawer Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-2 text-xs text-slate-500 min-w-0">
            <span className={`font-semibold whitespace-nowrap ${typeMeta.textClass}`}>
              {typeMeta.label}
            </span>
            <span aria-hidden="true">·</span>
            {(() => {
              const hier = store.projectDomainHierarchy.byStoryId.get(story.id);
              return hier ? (
                <>
                  <span className="font-mono font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                    Req {hier.hierarchicalNumber}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono font-medium text-slate-600 whitespace-nowrap">
                    {story.code}
                  </span>
                  <span aria-hidden="true">/</span>
                  <span className="truncate">
                    {hier.domainSeq}. {hier.domain}
                  </span>
                </>
              ) : (
                <>
                  <span className="font-mono font-semibold text-slate-900 whitespace-nowrap">
                    {story.code}
                  </span>
                  <span aria-hidden="true">/</span>
                  <span className="truncate">{story.domain}</span>
                </>
              );
            })()}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {canEdit &&
              (confirmDelete ? (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      store.deleteStory(story.id);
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
                  aria-label={isRequirement ? 'Delete requirement' : 'Delete user story'}
                  title={isRequirement ? 'Delete requirement' : 'Delete user story'}
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              ))}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-slate-900 rounded-md"
              aria-label="Close inspector"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Drawer Body */}
        <div className="flex-1 overflow-y-auto px-6 py-6 space-y-7">
          {/* Title */}
          <div>
            <label htmlFor="story-title" className="sr-only">
              Story title
            </label>
            <input
              id="story-title"
              type="text"
              readOnly={!canEdit}
              value={story.title}
              onChange={(e) => canEdit && store.updateStory(story.id, { title: e.target.value })}
              className="w-full font-display text-xl font-bold text-slate-900 bg-transparent border-b border-transparent hover:border-slate-200 focus:border-brand-600 pb-1 focus:outline-none read-only:hover:border-transparent"
            />
          </div>

          {/* Structured Properties Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 pb-6 border-b border-slate-200">
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">Status</label>
              <select
                value={story.status}
                disabled={!canEdit}
                onChange={(e) =>
                  store.updateStory(story.id, { status: e.target.value as StoryStatus })
                }
                className="w-full px-2.5 py-1.5 text-xs font-medium bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600 disabled:opacity-80"
              >
                {(Object.keys(STORY_STATUS_META) as StoryStatus[]).map((key) => (
                  <option key={key} value={key}>
                    {STORY_STATUS_META[key].label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">Priority</label>
              <select
                value={story.priority}
                disabled={!canEdit}
                onChange={(e) =>
                  store.updateStory(story.id, { priority: e.target.value as PriorityLevel })
                }
                className="w-full px-2.5 py-1.5 text-xs font-medium bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600 disabled:opacity-80"
              >
                {(Object.keys(PRIORITY_META) as PriorityLevel[]).map((key) => (
                  <option key={key} value={key}>
                    {PRIORITY_META[key].shortLabel} — {PRIORITY_META[key].label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">Release</label>
              <select
                value={story.releaseId ?? ''}
                disabled={!canEdit}
                onChange={(e) =>
                  store.updateStory(story.id, { releaseId: e.target.value || null })
                }
                className="w-full px-2.5 py-1.5 text-xs font-medium bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600 disabled:opacity-80"
              >
                <option value="">Unassigned Backlog</option>
                {store.projectReleases.map((rel) => (
                  <option key={rel.id} value={rel.id}>
                    {rel.version} · {rel.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">Owner</label>
              <select
                value={story.assigneeId ?? ''}
                disabled={!canEdit}
                onChange={(e) =>
                  store.updateStory(story.id, { assigneeId: e.target.value || null })
                }
                className="w-full px-2.5 py-1.5 text-xs font-medium bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600 disabled:opacity-80"
              >
                <option value="">Unassigned</option>
                {store.db.teamMembers.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">Story Points</label>
              <select
                value={story.points}
                disabled={!canEdit}
                onChange={(e) =>
                  store.updateStory(story.id, { points: Number(e.target.value) })
                }
                className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600 disabled:opacity-80"
              >
                {[1, 2, 3, 5, 8, 13, 21].map((pt) => (
                  <option key={pt} value={pt}>
                    {pt} points
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">Domain Area</label>
              {addingNewDomain && canEdit ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const trimmed = newDomainDraft.trim();
                    if (!trimmed) return;
                    store.updateStory(story.id, { domain: trimmed });
                    setAddingNewDomain(false);
                    setNewDomainDraft('');
                  }}
                  className="flex items-center gap-1"
                >
                  <input
                    type="text"
                    autoFocus
                    value={newDomainDraft}
                    onChange={(e) => setNewDomainDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') {
                        e.stopPropagation();
                        setAddingNewDomain(false);
                        setNewDomainDraft('');
                      }
                    }}
                    placeholder="New domain..."
                    aria-label="New domain name"
                    className="min-w-0 flex-1 px-2 py-1.5 text-xs bg-white border border-brand-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600"
                  />
                  <button
                    type="submit"
                    disabled={!newDomainDraft.trim()}
                    className="px-2 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-40 rounded-lg shrink-0"
                  >
                    Save
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAddingNewDomain(false);
                      setNewDomainDraft('');
                    }}
                    className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg shrink-0"
                    aria-label="Cancel new domain"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </form>
              ) : (
                <select
                  value={
                    store.projectDomainHierarchy.groups.find(
                      (g) => g.domain.toLowerCase() === (story.domain.trim() || 'Core').toLowerCase()
                    )?.domain ?? (story.domain.trim() || 'Core')
                  }
                  disabled={!canEdit}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val === '__new_domain__') {
                      setAddingNewDomain(true);
                      setNewDomainDraft('');
                    } else {
                      store.updateStory(story.id, { domain: val });
                    }
                  }}
                  aria-label="Domain area"
                  className="w-full px-2.5 py-1.5 text-xs font-medium bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600 disabled:opacity-80"
                >
                  {store.projectDomainHierarchy.groups.map((g) => (
                    <option key={g.domain} value={g.domain}>
                      {g.domainSeq}. {g.domain}
                    </option>
                  ))}
                  {canEdit && <option value="__new_domain__">+ New domain area...</option>}
                </select>
              )}
            </div>
          </div>

          {/* User Story Narrative or Requirement Specification */}
          <div className="space-y-3 pb-6 border-b border-slate-200">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display text-sm font-semibold text-slate-900">
                {isRequirement ? 'Requirement Specification' : 'User Story Statement'}
              </h3>
              {canEdit ? (
                <div
                  role="group"
                  aria-label="Item type"
                  className="inline-flex items-center p-0.5 bg-slate-100 border border-slate-200 rounded-lg"
                >
                  <button
                    type="button"
                    onClick={() => {
                      if (itemType !== 'story') {
                        store.updateStory(story.id, { itemType: 'story' });
                      }
                    }}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      !isRequirement
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Story
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (itemType !== 'requirement') {
                        store.updateStory(story.id, { itemType: 'requirement' });
                      }
                    }}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      isRequirement
                        ? 'bg-white text-brand-700 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Requirement
                  </button>
                </div>
              ) : (
                <span className={`text-xs font-semibold ${typeMeta.textClass}`}>
                  {typeMeta.fullLabel}
                </span>
              )}
            </div>

            {isRequirement ? (
              <div className="space-y-3">
                <div>
                  <label
                    htmlFor="drawer-req-given"
                    className="block text-xs font-medium text-slate-600 mb-1"
                  >
                    Given (Preconditions)
                  </label>
                  <textarea
                    id="drawer-req-given"
                    rows={2}
                    readOnly={!canEdit}
                    value={story.givenPreconditions ?? ''}
                    onChange={(e) =>
                      canEdit &&
                      store.updateStory(story.id, { givenPreconditions: e.target.value })
                    }
                    placeholder="Describe the initial state, user permissions, or preconditions..."
                    className="w-full px-3 py-2 text-xs text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600 focus:bg-white leading-relaxed"
                  />
                </div>
                <div>
                  <label
                    htmlFor="drawer-req-when"
                    className="block text-xs font-medium text-slate-600 mb-1"
                  >
                    When (Action / Trigger)
                  </label>
                  <textarea
                    id="drawer-req-when"
                    rows={2}
                    readOnly={!canEdit}
                    value={story.whenTrigger ?? ''}
                    onChange={(e) =>
                      canEdit && store.updateStory(story.id, { whenTrigger: e.target.value })
                    }
                    placeholder="Describe the user action, system event, or API trigger..."
                    className="w-full px-3 py-2 text-xs text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600 focus:bg-white leading-relaxed"
                  />
                </div>
                <div>
                  <label
                    htmlFor="drawer-req-then"
                    className="block text-xs font-medium text-slate-600 mb-1"
                  >
                    Then (Expected Outcome)
                  </label>
                  <textarea
                    id="drawer-req-then"
                    rows={2}
                    readOnly={!canEdit}
                    value={story.thenOutcome ?? ''}
                    onChange={(e) =>
                      canEdit && store.updateStory(story.id, { thenOutcome: e.target.value })
                    }
                    placeholder="Describe the verifiable system behavior, output, or state change..."
                    className="w-full px-3 py-2 text-xs text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600 focus:bg-white leading-relaxed"
                  />
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-2.5">
                <div className="flex items-center gap-3">
                  <label className="w-16 text-xs font-medium text-slate-500 shrink-0">As a</label>
                  <input
                    type="text"
                    readOnly={!canEdit}
                    value={story.asA}
                    onChange={(e) => canEdit && store.updateStory(story.id, { asA: e.target.value })}
                    placeholder="e.g., B2B procurement buyer"
                    className="flex-1 px-3 py-1.5 text-xs text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600 focus:bg-white"
                  />
                </div>
                <div className="flex items-center gap-3">
                  <label className="w-16 text-xs font-medium text-slate-500 shrink-0">I want</label>
                  <input
                    type="text"
                    readOnly={!canEdit}
                    value={story.iWant}
                    onChange={(e) =>
                      canEdit && store.updateStory(story.id, { iWant: e.target.value })
                    }
                    placeholder="e.g., to preview itemized regional tax before paying"
                    className="flex-1 px-3 py-1.5 text-xs text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600 focus:bg-white"
                  />
                </div>
                <div className="flex items-center gap-3">
                  <label className="w-16 text-xs font-medium text-slate-500 shrink-0">So that</label>
                  <input
                    type="text"
                    readOnly={!canEdit}
                    value={story.soThat}
                    onChange={(e) =>
                      canEdit && store.updateStory(story.id, { soThat: e.target.value })
                    }
                    placeholder="e.g., invoice totals match internal purchase approvals"
                    className="flex-1 px-3 py-1.5 text-xs text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600 focus:bg-white"
                  />
                </div>
              </div>
            )}

            <div className="pt-2">
              <label className="block text-xs font-medium text-slate-500 mb-1">
                Specification Notes
              </label>
              <textarea
                rows={3}
                readOnly={!canEdit}
                value={story.description}
                onChange={(e) =>
                  canEdit && store.updateStory(story.id, { description: e.target.value })
                }
                placeholder="Capture edge cases, dependencies, API contracts, or rollout constraints..."
                className="w-full px-3 py-2 text-xs text-slate-800 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600 focus:bg-white leading-relaxed"
              />
            </div>
          </div>

          {/* Linked Dependencies & Blockers */}
          <div className="space-y-3 pb-6 border-b border-slate-200">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-sm font-semibold text-slate-900 flex items-center gap-1.5">
                  <Link2 className="w-4 h-4 text-slate-500" />
                  Linked Dependencies
                  {blockingDeps.length > 0 && (
                    <span className="text-xs font-medium text-red-700">
                      · {blockingDeps.length} blocking / at risk
                    </span>
                  )}
                </h3>
                <p className="text-xs text-slate-500">
                  Track external or internal prerequisites that can block delivery of {story.code}
                </p>
              </div>
              {onOpenDependencies && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenDependencies(story.releaseId ?? 'all');
                  }}
                  className="text-xs font-medium text-brand-600 hover:text-brand-700 whitespace-nowrap shrink-0"
                >
                  Open Dependencies
                </button>
              )}
            </div>

            {blockingDeps.length > 0 && (
              <div className="px-3.5 py-2.5 bg-red-50/70 border border-red-200 border-l-4 border-l-red-600 rounded-lg flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                <div className="text-xs text-red-900 leading-relaxed">
                  <span className="font-semibold">
                    {blockingDeps.filter((d) => d.status === 'blocked').length > 0
                      ? 'Story has active blocker(s).'
                      : 'Story has at-risk dependency.'}
                  </span>{' '}
                  {blockingDeps.map((d) => `${d.code} (${d.ownerTeam})`).join(', ')}
                </div>
              </div>
            )}

            {linkedDependencies.length === 0 ? (
              <p className="text-xs text-slate-400">
                No dependencies linked to this story yet.
              </p>
            ) : (
              <div className="space-y-2">
                {linkedDependencies.map((dep) => {
                  const depStatus = DEPENDENCY_STATUS_META[dep.status];
                  const isBlocker = dep.status === 'blocked';
                  const isRisk = dep.status === 'at_risk';
                  return (
                    <div
                      key={dep.id}
                      className={`p-2.5 rounded-lg border flex flex-wrap items-center justify-between gap-2 ${
                        isBlocker
                          ? 'bg-red-50/40 border-red-200'
                          : isRisk
                          ? 'bg-amber-50/40 border-amber-200'
                          : 'bg-slate-50/70 border-slate-200'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 text-xs">
                          <span className="font-mono font-semibold text-slate-700 shrink-0">
                            {dep.code}
                          </span>
                          <span className="font-medium text-slate-900 truncate">{dep.title}</span>
                        </div>
                        <div className="mt-0.5 text-[11px] text-slate-500 flex flex-wrap items-center gap-x-2">
                          <span>{dep.ownerTeam}</span>
                          {dep.dueDate && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono tabular-nums">Due {dep.dueDate}</span>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <select
                          aria-label={`Status for dependency ${dep.code}`}
                          value={dep.status}
                          disabled={!canEdit}
                          onChange={(e) =>
                            store.updateDependency(dep.id, {
                              status: e.target.value as DependencyStatus,
                            })
                          }
                          className={`text-xs font-medium bg-white border border-slate-200 rounded-md px-2 py-1 focus:outline-none focus:ring-2 focus:ring-brand-600 disabled:opacity-80 ${depStatus.textClass}`}
                        >
                          {(Object.keys(DEPENDENCY_STATUS_META) as DependencyStatus[]).map((k) => (
                            <option key={k} value={k} className="text-slate-900">
                              {DEPENDENCY_STATUS_META[k].label}
                            </option>
                          ))}
                        </select>
                        {canEdit && (
                          <button
                            type="button"
                            onClick={() => store.toggleStoryDependencyLink(story.id, dep.id)}
                            className="p-1 text-slate-400 hover:text-red-600 rounded"
                            title={`Unlink ${dep.code}`}
                            aria-label={`Unlink ${dep.code}`}
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {canEdit && unlinkedDependencies.length > 0 && (
              <div className="flex items-center gap-2">
                <select
                  aria-label="Link an existing dependency to this story"
                  value=""
                  onChange={(e) => {
                    if (e.target.value) {
                      store.toggleStoryDependencyLink(story.id, e.target.value);
                    }
                  }}
                  className="flex-1 px-3 py-1.5 text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600 focus:bg-white"
                >
                  <option value="">+ Link existing project dependency...</option>
                  {unlinkedDependencies.map((dep) => (
                    <option key={dep.id} value={dep.id}>
                      {dep.code} · {dep.title} ({DEPENDENCY_STATUS_META[dep.status].label})
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* Acceptance Criteria (Drag-and-Drop Sortable) */}
          <div className="space-y-3 pb-6 border-b border-slate-200">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-display text-sm font-semibold text-slate-900">
                  Acceptance Criteria
                </h3>
                <p className="text-xs text-slate-500">
                  {canEdit
                    ? 'Drag to prioritize verification order · Click text to edit inline'
                    : 'Verification checklist for this requirement'}
                </p>
              </div>
              <span className="text-xs font-mono tabular-nums text-slate-600">
                {verifiedAc}/{story.acceptanceCriteria.length} verified
              </span>
            </div>

            {story.acceptanceCriteria.length > 0 && (
              <DndContext
                sensors={sensors}
                collisionDetection={closestCenter}
                onDragEnd={handleCriteriaDragEnd}
              >
                <SortableContext
                  items={story.acceptanceCriteria.map((c) => c.id)}
                  strategy={verticalListSortingStrategy}
                >
                  <div className="space-y-2">
                    {story.acceptanceCriteria.map((criterion) => (
                      <SortableCriterionItem
                        key={criterion.id}
                        criterion={criterion}
                        canEdit={canEdit}
                        onToggle={() =>
                          store.updateAcceptanceCriterion(story.id, criterion.id, {
                            verified: !criterion.verified,
                          })
                        }
                        onEdit={(text) =>
                          store.updateAcceptanceCriterion(story.id, criterion.id, { text })
                        }
                        onDelete={() => store.deleteAcceptanceCriterion(story.id, criterion.id)}
                      />
                    ))}
                  </div>
                </SortableContext>
              </DndContext>
            )}

            {canEdit && (
              <form onSubmit={handleAddCriterion} className="flex gap-2">
                <input
                  type="text"
                  value={newCriterion}
                  onChange={(e) => setNewCriterion(e.target.value)}
                  placeholder="Given ..., when ..., then ..."
                  className="flex-1 px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600 focus:bg-white"
                />
                <button
                  type="submit"
                  disabled={!newCriterion.trim()}
                  className="px-3.5 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-40 rounded-lg whitespace-nowrap shrink-0"
                >
                  Add Criterion
                </button>
              </form>
            )}
          </div>

          {/* Tasks & Subtasks (Nested Drag-and-Drop Sortable) */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-display text-sm font-semibold text-slate-900">
                  Tasks &amp; Subtasks
                </h3>
                <p className="text-xs text-slate-500">
                  {canEdit
                    ? 'Drag tasks or subtasks to sequence execution order'
                    : 'Implementation breakdown for this requirement'}
                </p>
              </div>
              <span className="text-xs font-mono tabular-nums text-slate-600">
                {doneTasks}/{story.tasks.length} tasks done
              </span>
            </div>

            {story.tasks.length > 0 && (
              <DndContext
                sensors={sensors}
                collisionDetection={closestCenter}
                onDragEnd={handleTasksDragEnd}
              >
                <SortableContext
                  items={story.tasks.map((t) => t.id)}
                  strategy={verticalListSortingStrategy}
                >
                  <div className="space-y-2.5">
                    {story.tasks.map((task) => (
                      <SortableTaskBlock
                        key={task.id}
                        storyId={story.id}
                        task={task}
                        members={store.db.teamMembers}
                        store={store}
                        canEdit={canEdit}
                      />
                    ))}
                  </div>
                </SortableContext>
              </DndContext>
            )}

            {canEdit && (
              <form onSubmit={handleAddTask} className="flex flex-wrap sm:flex-nowrap gap-2 pt-1">
                <input
                  type="text"
                  value={newTaskTitle}
                  onChange={(e) => setNewTaskTitle(e.target.value)}
                  placeholder="Add implementation task..."
                  className="flex-1 px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600 focus:bg-white"
                />
                <div className="flex items-center gap-2 shrink-0">
                  <input
                    type="number"
                    min={0.5}
                    max={80}
                    step={0.5}
                    value={newTaskHours}
                    onChange={(e) => setNewTaskHours(e.target.value)}
                    aria-label="Task estimate hours"
                    className="w-16 px-2 py-2 text-xs font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600"
                  />
                  <button
                    type="submit"
                    disabled={!newTaskTitle.trim()}
                    className="px-3.5 py-2 text-xs font-medium text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-40 rounded-lg whitespace-nowrap shrink-0"
                  >
                    Add Task
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
