export type ReleaseStatus = 'planned' | 'active' | 'at_risk' | 'shipped';

export type StoryStatus = 'backlog' | 'ready' | 'in_progress' | 'in_review' | 'done';

export type RequirementItemType = 'story' | 'requirement';

export type PriorityLevel = 'critical' | 'high' | 'medium' | 'low';

export type TaskStatus = 'todo' | 'in_progress' | 'blocked' | 'done';

export type DependencyStatus = 'open' | 'at_risk' | 'blocked' | 'resolved';

export type DependencyType =
  | 'external_team'
  | 'customer'
  | 'vendor_api'
  | 'infrastructure'
  | 'legal_compliance'
  | 'internal';

export type WorkspaceView =
  | 'dashboard'
  | 'portfolio'
  | 'requirements'
  | 'kanban'
  | 'dependencies'
  | 'releases'
  | 'calendar'
  | 'timeline'
  | 'team';

export type AuditEntityType =
  | 'project'
  | 'story'
  | 'release'
  | 'dependency'
  | 'team'
  | 'workspace';

export type AuditActionType =
  | 'create'
  | 'update'
  | 'delete'
  | 'reorder'
  | 'import'
  | 'reset'
  | 'undo'
  | 'redo';

export interface AuditEntry {
  id: string;
  timestamp: string;
  actorId: string;
  actorName: string;
  projectId: string | null;
  projectName: string | null;
  entityType: AuditEntityType;
  entityCode?: string;
  action: AuditActionType;
  summary: string;
}

export type UserAccessRole =
  | 'administrator'
  | 'project_owner'
  | 'developer'
  | 'read_only';

export const USER_ACCESS_ROLE_META: Record<
  UserAccessRole,
  { label: string; shortLabel: string; description: string; textClass: string }
> = {
  administrator: {
    label: 'Administrator',
    shortLabel: 'Admin',
    description: 'Full access to make any change to any project and manage user accounts.',
    textClass: 'text-brand-700',
  },
  project_owner: {
    label: 'Project Owner',
    shortLabel: 'Owner',
    description: 'Can view and make any change to assigned projects, including deleting them.',
    textClass: 'text-slate-900',
  },
  developer: {
    label: 'Developer',
    shortLabel: 'Dev',
    description: 'Can view and edit assigned projects, but cannot delete projects.',
    textClass: 'text-blue-700',
  },
  read_only: {
    label: 'Read Only',
    shortLabel: 'Read Only',
    description: 'Can view assigned projects and export reports without making changes.',
    textClass: 'text-slate-500',
  },
};

export interface AuthUser {
  id: string;
  memberId: string;
  email: string;
  name: string;
  jobTitle: string;
  accessRole: UserAccessRole;
  assignedProjectIds: string[];
  createdAt: string;
  updatedAt: string;
}

export interface Project {
  id: string;
  name: string;
  key: string;
  description: string;
  ownerId: string | null;
  alternateOwnerId: string | null;
  domainOrder?: string[];
  createdAt: string;
}

export interface TeamMember {
  id: string;
  name: string;
  role: string;
  email: string;
  avatarUrl: string;
  initials: string;
  accessRole?: UserAccessRole;
}

export interface Release {
  id: string;
  projectId: string;
  version: string;
  name: string;
  goal: string;
  startDate?: string;
  targetDate: string;
  status: ReleaseStatus;
  createdAt: string;
}

export interface AcceptanceCriterion {
  id: string;
  text: string;
  verified: boolean;
  order: number;
}

export interface Subtask {
  id: string;
  title: string;
  completed: boolean;
  assigneeId: string | null;
  order: number;
}

export interface Task {
  id: string;
  title: string;
  description: string;
  status: TaskStatus;
  assigneeId: string | null;
  estimateHours: number;
  subtasks: Subtask[];
  order: number;
}

export interface UserStory {
  id: string;
  projectId: string;
  code: string;
  itemType?: RequirementItemType;
  title: string;
  asA: string;
  iWant: string;
  soThat: string;
  givenPreconditions?: string;
  whenTrigger?: string;
  thenOutcome?: string;
  description: string;
  status: StoryStatus;
  priority: PriorityLevel;
  rank: number;
  points: number;
  releaseId: string | null;
  assigneeId: string | null;
  domain: string;
  acceptanceCriteria: AcceptanceCriterion[];
  tasks: Task[];
  createdAt: string;
  updatedAt: string;
}

export interface DependencyItem {
  id: string;
  projectId: string;
  code: string;
  title: string;
  description: string;
  type: DependencyType;
  status: DependencyStatus;
  priority: PriorityLevel;
  ownerTeam: string;
  assigneeId: string | null;
  dueDate: string;
  releaseId: string | null;
  linkedStoryIds: string[];
  rank: number;
  createdAt: string;
  updatedAt: string;
}

export interface WorkspaceDB {
  schemaVersion: number;
  activeProjectId: string | null;
  activeMemberId: string;
  lastSavedAt: string;
  projects: Project[];
  teamMembers: TeamMember[];
  releases: Release[];
  stories: UserStory[];
  dependencies: DependencyItem[];
  nextSequenceByProject: Record<string, number>;
  nextDependencySeqByProject?: Record<string, number>;
  auditLog?: AuditEntry[];
}

export const STORY_STATUS_META: Record<
  StoryStatus,
  { label: string; textClass: string; barColor: string }
> = {
  backlog: { label: 'Backlog', textClass: 'text-slate-600', barColor: '#94A3B8' },
  ready: { label: 'Ready', textClass: 'text-slate-800', barColor: '#64748B' },
  in_progress: { label: 'In Progress', textClass: 'text-blue-700', barColor: '#2563EB' },
  in_review: { label: 'In Review', textClass: 'text-amber-700', barColor: '#D97706' },
  done: { label: 'Done', textClass: 'text-emerald-700', barColor: '#16A34A' },
};

export const REQUIREMENT_ITEM_TYPE_META: Record<
  RequirementItemType,
  { label: string; fullLabel: string; textClass: string }
> = {
  story: { label: 'Story', fullLabel: 'User Story', textClass: 'text-slate-600' },
  requirement: { label: 'Requirement', fullLabel: 'Requirement', textClass: 'text-brand-700' },
};

export function getRequirementItemType(
  story: Pick<UserStory, 'itemType'>
): RequirementItemType {
  return story.itemType === 'requirement' ? 'requirement' : 'story';
}

export const PRIORITY_META: Record<
  PriorityLevel,
  { label: string; shortLabel: string; textClass: string; barColor: string }
> = {
  critical: { label: 'Critical', shortLabel: 'P0', textClass: 'text-red-700', barColor: '#DC2626' },
  high: { label: 'High', shortLabel: 'P1', textClass: 'text-amber-700', barColor: '#D97706' },
  medium: { label: 'Medium', shortLabel: 'P2', textClass: 'text-blue-700', barColor: '#2563EB' },
  low: { label: 'Low', shortLabel: 'P3', textClass: 'text-slate-500', barColor: '#94A3B8' },
};

export const RELEASE_STATUS_META: Record<
  ReleaseStatus,
  { label: string; textClass: string }
> = {
  planned: { label: 'Planned', textClass: 'text-slate-600' },
  active: { label: 'Active', textClass: 'text-blue-700' },
  at_risk: { label: 'At Risk', textClass: 'text-amber-700' },
  shipped: { label: 'Shipped', textClass: 'text-emerald-700' },
};

export const TASK_STATUS_META: Record<
  TaskStatus,
  { label: string; textClass: string }
> = {
  todo: { label: 'To Do', textClass: 'text-slate-600' },
  in_progress: { label: 'In Progress', textClass: 'text-blue-700' },
  blocked: { label: 'Blocked', textClass: 'text-red-700' },
  done: { label: 'Done', textClass: 'text-emerald-700' },
};

export const DEPENDENCY_STATUS_META: Record<
  DependencyStatus,
  { label: string; textClass: string }
> = {
  open: { label: 'Open', textClass: 'text-slate-700' },
  at_risk: { label: 'At Risk', textClass: 'text-amber-700' },
  blocked: { label: 'Blocked', textClass: 'text-red-700' },
  resolved: { label: 'Resolved', textClass: 'text-emerald-700' },
};

export const DEPENDENCY_TYPE_META: Record<DependencyType, { label: string }> = {
  external_team: { label: 'External Team' },
  customer: { label: 'Customer' },
  vendor_api: { label: 'Vendor / API' },
  infrastructure: { label: 'Infrastructure' },
  legal_compliance: { label: 'Legal & Compliance' },
  internal: { label: 'Internal' },
};
