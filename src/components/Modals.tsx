import { Plus, Trash2, X } from 'lucide-react';
import { FormEvent, useEffect, useRef, useState } from 'react';
import { CreateReleaseInput, CreateStoryInput } from '../store/useWorkspaceStore';
import {
  PRIORITY_META,
  PriorityLevel,
  RELEASE_STATUS_META,
  Release,
  ReleaseStatus,
  RequirementItemType,
  STORY_STATUS_META,
  StoryStatus,
  TeamMember,
} from '../types/requirements';

const NEW_DOMAIN_SENTINEL = '__new_domain__';

export interface DomainOption {
  name: string;
  seq: number;
}

// --- Create User Story / Requirement Modal ---
export function CreateStoryModal({
  open,
  releases,
  members,
  existingDomains = [],
  defaultAssigneeId,
  defaultReleaseId,
  defaultDomain,
  defaultItemType = 'story',
  onClose,
  onSubmit,
}: {
  open: boolean;
  releases: Release[];
  members: TeamMember[];
  existingDomains?: DomainOption[];
  defaultAssigneeId: string;
  defaultReleaseId: string | null;
  defaultDomain?: string;
  defaultItemType?: RequirementItemType;
  onClose: () => void;
  onSubmit: (input: CreateStoryInput) => void;
}) {
  const [itemType, setItemType] = useState<RequirementItemType>(defaultItemType);
  const [title, setTitle] = useState('');
  const [asA, setAsA] = useState('');
  const [iWant, setIWant] = useState('');
  const [soThat, setSoThat] = useState('');
  const [givenPreconditions, setGivenPreconditions] = useState('');
  const [whenTrigger, setWhenTrigger] = useState('');
  const [thenOutcome, setThenOutcome] = useState('');
  const [description, setDescription] = useState('');
  const [status, setStatus] = useState<StoryStatus>('backlog');
  const [priority, setPriority] = useState<PriorityLevel>('medium');
  const [points, setPoints] = useState(5);
  const [releaseId, setReleaseId] = useState<string>(defaultReleaseId ?? '');
  const [assigneeId, setAssigneeId] = useState<string>(defaultAssigneeId);
  const [domainSelection, setDomainSelection] = useState<string>(
    defaultDomain || existingDomains[0]?.name || NEW_DOMAIN_SENTINEL
  );
  const [customDomain, setCustomDomain] = useState('');
  const [criteria, setCriteria] = useState<string[]>(['']);
  const [tasks, setTasks] = useState<string[]>(['']);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (open && !wasOpenRef.current) {
      setItemType(defaultItemType);
      setTitle('');
      setAsA('');
      setIWant('');
      setSoThat('');
      setGivenPreconditions('');
      setWhenTrigger('');
      setThenOutcome('');
      setDescription('');
      setStatus('backlog');
      setPriority('medium');
      setPoints(5);
      setReleaseId(defaultReleaseId ?? '');
      setAssigneeId(defaultAssigneeId);
      const initialExisting =
        (defaultDomain &&
          existingDomains.find((d) => d.name.toLowerCase() === defaultDomain.toLowerCase())?.name) ||
        existingDomains[0]?.name ||
        null;
      if (initialExisting) {
        setDomainSelection(initialExisting);
        setCustomDomain('');
      } else {
        setDomainSelection(NEW_DOMAIN_SENTINEL);
        setCustomDomain(defaultDomain || 'Core');
      }
      setCriteria(['']);
      setTasks(['']);
    }
    wasOpenRef.current = open;
  }, [open, defaultAssigneeId, defaultReleaseId, defaultDomain, defaultItemType, existingDomains]);

  if (!open) return null;

  const isRequirement = itemType === 'requirement';
  const isCreatingNewDomain = domainSelection === NEW_DOMAIN_SENTINEL;
  const resolvedDomain = isCreatingNewDomain
    ? customDomain.trim() || 'Core'
    : domainSelection;

  const matchingExistingDomain = isCreatingNewDomain
    ? existingDomains.find(
        (d) => d.name.toLowerCase() === customDomain.trim().toLowerCase()
      )
    : undefined;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    if (isCreatingNewDomain && !customDomain.trim()) return;
    onSubmit({
      itemType,
      title,
      asA: isRequirement ? '' : asA,
      iWant: isRequirement ? '' : iWant,
      soThat: isRequirement ? '' : soThat,
      givenPreconditions: isRequirement ? givenPreconditions : '',
      whenTrigger: isRequirement ? whenTrigger : '',
      thenOutcome: isRequirement ? thenOutcome : '',
      description,
      status,
      priority,
      points,
      releaseId: releaseId || null,
      assigneeId: assigneeId || null,
      domain: resolvedDomain,
      initialCriteria: criteria.filter((c) => c.trim().length > 0),
      initialTasks: tasks.filter((t) => t.trim().length > 0),
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="fixed inset-0 bg-slate-900/40" onClick={onClose} aria-hidden="true" />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={isRequirement ? 'Create Requirement' : 'Create User Story'}
        className="relative z-10 w-full max-w-2xl max-h-[90vh] bg-white border border-slate-200 rounded-xl shadow-xl flex flex-col overflow-hidden"
      >
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <h2 className="font-display text-base font-bold text-slate-900">
            {isRequirement ? 'New Requirement' : 'New User Story'}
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

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
          {/* Capture Type Selector */}
          <div>
            <span className="block text-xs font-medium text-slate-700 mb-1.5">
              Capture Type
            </span>
            <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 border border-slate-200 rounded-lg">
              <button
                type="button"
                onClick={() => setItemType('story')}
                className={`px-3 py-2 text-left rounded-md transition-colors ${
                  !isRequirement
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <div className="text-xs font-semibold">User Story</div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  As a · I want · So that
                </div>
              </button>
              <button
                type="button"
                onClick={() => setItemType('requirement')}
                className={`px-3 py-2 text-left rounded-md transition-colors ${
                  isRequirement
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <div className="text-xs font-semibold">Requirement</div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  Given · When · Then
                </div>
              </button>
            </div>
          </div>

          <div>
            <label htmlFor="create-item-title" className="block text-xs font-medium text-slate-700 mb-1">
              {isRequirement ? 'Title' : 'Story Title'}
            </label>
            <input
              id="create-item-title"
              type="text"
              required
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={
                isRequirement
                  ? 'e.g., Enforce dual-approval threshold on wire transfers over $50,000'
                  : 'e.g., Role-based invoice approval thresholds'
              }
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600"
            />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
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
              <label className="block text-xs font-medium text-slate-700 mb-1">Status</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as StoryStatus)}
                className="w-full px-2.5 py-2 text-xs border border-slate-200 rounded-lg bg-white"
              >
                {(Object.keys(STORY_STATUS_META) as StoryStatus[]).map((k) => (
                  <option key={k} value={k}>
                    {STORY_STATUS_META[k].label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Points</label>
              <select
                value={points}
                onChange={(e) => setPoints(Number(e.target.value))}
                className="w-full px-2.5 py-2 text-xs font-mono tabular-nums border border-slate-200 rounded-lg bg-white"
              >
                {[1, 2, 3, 5, 8, 13, 21].map((pt) => (
                  <option key={pt} value={pt}>
                    {pt} pts
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Release</label>
              <select
                value={releaseId}
                onChange={(e) => setReleaseId(e.target.value)}
                className="w-full px-2.5 py-2 text-xs border border-slate-200 rounded-lg bg-white"
              >
                <option value="">Unassigned Backlog</option>
                {releases.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.version} · {r.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Owner</label>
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
              <label
                htmlFor="create-story-domain-select"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Domain Area
              </label>
              <select
                id="create-story-domain-select"
                value={domainSelection}
                onChange={(e) => {
                  const val = e.target.value;
                  setDomainSelection(val);
                  if (val === NEW_DOMAIN_SENTINEL) {
                    setCustomDomain('');
                  }
                }}
                className="w-full px-2.5 py-2 text-xs border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-brand-600"
              >
                {existingDomains.map((d) => (
                  <option key={d.name} value={d.name}>
                    {d.seq}. {d.name}
                  </option>
                ))}
                <option value={NEW_DOMAIN_SENTINEL}>+ New domain area...</option>
              </select>
            </div>

            {isCreatingNewDomain && (
              <div className="col-span-2 sm:col-span-3 bg-slate-50 border border-slate-200 rounded-lg p-3">
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label
                    htmlFor="create-story-new-domain"
                    className="text-xs font-medium text-slate-700"
                  >
                    New Domain Name
                  </label>
                  <span className="text-[11px] font-mono tabular-nums text-slate-500">
                    {matchingExistingDomain
                      ? `Matches existing Domain #${matchingExistingDomain.seq}`
                      : `Will be assigned Domain #${existingDomains.length + 1}`}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    id="create-story-new-domain"
                    type="text"
                    required
                    autoFocus
                    value={customDomain}
                    onChange={(e) => setCustomDomain(e.target.value)}
                    placeholder="e.g., Tax & Billing, Identity, Fulfillment"
                    className="flex-1 px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600"
                  />
                  {existingDomains.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setDomainSelection(existingDomains[0].name);
                        setCustomDomain('');
                      }}
                      className="px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg whitespace-nowrap"
                    >
                      Use Existing
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>

          {isRequirement ? (
            <div className="space-y-3 pt-2 border-t border-slate-100">
              <p className="text-xs font-semibold text-slate-700">Requirement Specification</p>
              <div className="space-y-2.5">
                <div>
                  <label
                    htmlFor="create-req-given"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Given (Preconditions)
                  </label>
                  <textarea
                    id="create-req-given"
                    rows={2}
                    value={givenPreconditions}
                    onChange={(e) => setGivenPreconditions(e.target.value)}
                    placeholder="Describe the initial state, user permissions, or preconditions..."
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600"
                  />
                </div>
                <div>
                  <label
                    htmlFor="create-req-when"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    When (Action / Trigger)
                  </label>
                  <textarea
                    id="create-req-when"
                    rows={2}
                    value={whenTrigger}
                    onChange={(e) => setWhenTrigger(e.target.value)}
                    placeholder="Describe the user action, system event, or API trigger..."
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600"
                  />
                </div>
                <div>
                  <label
                    htmlFor="create-req-then"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Then (Expected Outcome)
                  </label>
                  <textarea
                    id="create-req-then"
                    rows={2}
                    value={thenOutcome}
                    onChange={(e) => setThenOutcome(e.target.value)}
                    placeholder="Describe the verifiable system behavior, output, or state change..."
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600"
                  />
                </div>
              </div>
              <textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Optional technical context or constraints..."
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
              />
            </div>
          ) : (
            <div className="space-y-2.5 pt-2 border-t border-slate-100">
              <p className="text-xs font-semibold text-slate-700">User Story Format</p>
              <div className="grid grid-cols-1 gap-2">
                <input
                  type="text"
                  value={asA}
                  onChange={(e) => setAsA(e.target.value)}
                  placeholder="As a [user role]..."
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                />
                <input
                  type="text"
                  value={iWant}
                  onChange={(e) => setIWant(e.target.value)}
                  placeholder="I want [capability]..."
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                />
                <input
                  type="text"
                  value={soThat}
                  onChange={(e) => setSoThat(e.target.value)}
                  placeholder="So that [measurable outcome]..."
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                />
              </div>
              <textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Optional technical context or constraints..."
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
              />
            </div>
          )}

          {/* Initial Acceptance Criteria */}
          <div className="space-y-2 pt-2 border-t border-slate-100">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold text-slate-700">Acceptance Criteria</p>
              <button
                type="button"
                onClick={() => setCriteria((prev) => [...prev, ''])}
                className="inline-flex items-center gap-1 text-xs font-medium text-brand-600 hover:text-brand-700"
              >
                <Plus className="w-3.5 h-3.5" /> Add row
              </button>
            </div>
            {criteria.map((val, idx) => (
              <div key={idx} className="flex items-center gap-2">
                <input
                  type="text"
                  value={val}
                  onChange={(e) =>
                    setCriteria((prev) => prev.map((c, i) => (i === idx ? e.target.value : c)))
                  }
                  placeholder="Given ..., when ..., then ..."
                  className="flex-1 px-3 py-1.5 text-xs border border-slate-200 rounded-lg"
                />
                {criteria.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setCriteria((prev) => prev.filter((_, i) => i !== idx))}
                    className="p-1 text-slate-400 hover:text-red-600"
                    aria-label="Remove criterion row"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>

          {/* Initial Tasks */}
          <div className="space-y-2 pt-2 border-t border-slate-100">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold text-slate-700">Initial Tasks</p>
              <button
                type="button"
                onClick={() => setTasks((prev) => [...prev, ''])}
                className="inline-flex items-center gap-1 text-xs font-medium text-brand-600 hover:text-brand-700"
              >
                <Plus className="w-3.5 h-3.5" /> Add row
              </button>
            </div>
            {tasks.map((val, idx) => (
              <div key={idx} className="flex items-center gap-2">
                <input
                  type="text"
                  value={val}
                  onChange={(e) =>
                    setTasks((prev) => prev.map((t, i) => (i === idx ? e.target.value : t)))
                  }
                  placeholder="Task title (subtasks can be added in the story inspector)..."
                  className="flex-1 px-3 py-1.5 text-xs border border-slate-200 rounded-lg"
                />
                {tasks.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setTasks((prev) => prev.filter((_, i) => i !== idx))}
                    className="p-1 text-slate-400 hover:text-red-600"
                    aria-label="Remove task row"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>

          <div className="pt-4 border-t border-slate-200 flex items-center justify-end gap-2">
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
              {isRequirement ? 'Create Requirement' : 'Create Story'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// --- Create / Edit Release Modal ---
export function ReleaseModal({
  open,
  editingRelease,
  defaultDate,
  onClose,
  onSubmit,
  onDelete,
}: {
  open: boolean;
  editingRelease: Release | null;
  defaultDate?: string | null;
  onClose: () => void;
  onSubmit: (input: CreateReleaseInput) => void;
  onDelete?: (releaseId: string) => void;
}) {
  const [version, setVersion] = useState('');
  const [name, setName] = useState('');
  const [goal, setGoal] = useState('');
  const [startDate, setStartDate] = useState('');
  const [targetDate, setTargetDate] = useState('2027-03-15');
  const [status, setStatus] = useState<ReleaseStatus>('planned');

  useEffect(() => {
    if (open) {
      if (editingRelease) {
        setVersion(editingRelease.version);
        setName(editingRelease.name);
        setGoal(editingRelease.goal);
        setStartDate(editingRelease.startDate ?? '');
        setTargetDate(editingRelease.targetDate);
        setStatus(editingRelease.status);
      } else {
        setVersion('');
        setName('');
        setGoal('');
        setStartDate('');
        setTargetDate(defaultDate || new Date().toISOString().slice(0, 10));
        setStatus('planned');
      }
    }
  }, [open, editingRelease, defaultDate]);

  if (!open) return null;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!version.trim() || !name.trim()) return;
    onSubmit({
      version,
      name,
      goal,
      startDate: startDate || undefined,
      targetDate,
      status,
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="fixed inset-0 bg-slate-900/40" onClick={onClose} aria-hidden="true" />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={editingRelease ? 'Edit Release' : 'Create Release'}
        className="relative z-10 w-full max-w-lg bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden"
      >
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <h2 className="font-display text-base font-bold text-slate-900">
            {editingRelease ? `Edit Release ${editingRelease.version}` : 'New Release'}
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
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Version</label>
              <input
                type="text"
                required
                autoFocus
                value={version}
                onChange={(e) => setVersion(e.target.value)}
                placeholder="v2.4"
                className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600"
              />
            </div>
            <div className="col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Release Name</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Enterprise Audit & SSO"
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Start Date
              </label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Target Date</label>
              <input
                type="date"
                required
                value={targetDate}
                onChange={(e) => setTargetDate(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Status</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as ReleaseStatus)}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
              >
                {(Object.keys(RELEASE_STATUS_META) as ReleaseStatus[]).map((k) => (
                  <option key={k} value={k}>
                    {RELEASE_STATUS_META[k].label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Release Goal</label>
            <textarea
              rows={3}
              value={goal}
              onChange={(e) => setGoal(e.target.value)}
              placeholder="Summarize the key outcome this release delivers to customers..."
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600"
            />
          </div>

          <div className="pt-3 border-t border-slate-200 flex items-center justify-between gap-2">
            {editingRelease && onDelete ? (
              <button
                type="button"
                onClick={() => {
                  onDelete(editingRelease.id);
                  onClose();
                }}
                className="px-3 py-2 text-xs font-medium text-red-600 hover:bg-red-50 rounded-lg"
              >
                Delete Release
              </button>
            ) : (
              <span />
            )}
            <div className="flex items-center gap-2">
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
                {editingRelease ? 'Save Changes' : 'Create Release'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

// --- Create Project Modal ---
export function CreateProjectModal({
  open,
  members,
  defaultOwnerId,
  onClose,
  onSubmit,
}: {
  open: boolean;
  members: TeamMember[];
  defaultOwnerId: string | null;
  onClose: () => void;
  onSubmit: (
    name: string,
    key: string,
    description: string,
    ownerId: string | null,
    alternateOwnerId: string | null
  ) => void;
}) {
  const [name, setName] = useState('');
  const [key, setKey] = useState('');
  const [description, setDescription] = useState('');
  const [ownerId, setOwnerId] = useState<string>(defaultOwnerId ?? '');
  const [alternateOwnerId, setAlternateOwnerId] = useState<string>('');

  useEffect(() => {
    if (open) {
      setName('');
      setKey('');
      setDescription('');
      setOwnerId(defaultOwnerId ?? members[0]?.id ?? '');
      setAlternateOwnerId('');
    }
  }, [open, defaultOwnerId, members]);

  if (!open) return null;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const derivedKey =
      key.trim() ||
      name
        .trim()
        .split(/\s+/)
        .map((w) => w[0])
        .join('')
        .toUpperCase()
        .slice(0, 4);
    const resolvedOwner = ownerId || null;
    const resolvedAlt =
      alternateOwnerId && alternateOwnerId !== resolvedOwner ? alternateOwnerId : null;
    onSubmit(name, derivedKey, description, resolvedOwner, resolvedAlt);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="fixed inset-0 bg-slate-900/40" onClick={onClose} aria-hidden="true" />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Create Project"
        className="relative z-10 w-full max-w-md bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden"
      >
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <h2 className="font-display text-base font-bold text-slate-900">New Project</h2>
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
          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Project Name
              </label>
              <input
                type="text"
                required
                autoFocus
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Customer Analytics"
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Key Prefix</label>
              <input
                type="text"
                maxLength={5}
                value={key}
                onChange={(e) => setKey(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                placeholder="ANL"
                className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Project Owner
              </label>
              <select
                value={ownerId}
                onChange={(e) => {
                  const nextOwner = e.target.value;
                  setOwnerId(nextOwner);
                  if (alternateOwnerId === nextOwner) {
                    setAlternateOwnerId('');
                  }
                }}
                className="w-full px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600"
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
                Alternative Owner
              </label>
              <select
                value={alternateOwnerId}
                onChange={(e) => setAlternateOwnerId(e.target.value)}
                className="w-full px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600"
              >
                <option value="">None</option>
                {members
                  .filter((m) => m.id !== ownerId)
                  .map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Description</label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Brief overview of the project's scope and goals..."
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
              Create Project
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
