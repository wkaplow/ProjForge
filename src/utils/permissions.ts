import { AuthUser, Project, UserAccessRole } from '../types/requirements';

export function isProjectAssignedToUser(
  user: Pick<AuthUser, 'memberId' | 'accessRole' | 'assignedProjectIds'> | null | undefined,
  project: Pick<Project, 'id' | 'ownerId' | 'alternateOwnerId'> | null | undefined
): boolean {
  if (!user || !project) return false;
  if (user.accessRole === 'administrator') return true;
  if (user.assignedProjectIds.includes(project.id)) return true;
  if (project.ownerId && project.ownerId === user.memberId) return true;
  if (project.alternateOwnerId && project.alternateOwnerId === user.memberId) return true;
  return false;
}

export function canViewProject(
  user: AuthUser | null | undefined,
  project: Pick<Project, 'id' | 'ownerId' | 'alternateOwnerId'> | null | undefined
): boolean {
  return isProjectAssignedToUser(user, project);
}

export function canEditProjectContent(
  user: AuthUser | null | undefined,
  project: Pick<Project, 'id' | 'ownerId' | 'alternateOwnerId'> | null | undefined
): boolean {
  if (!user || !project) return false;
  if (user.accessRole === 'read_only') return false;
  if (user.accessRole === 'administrator') return true;
  return isProjectAssignedToUser(user, project);
}

export function canEditProjectSettings(
  user: AuthUser | null | undefined,
  project: Pick<Project, 'id' | 'ownerId' | 'alternateOwnerId'> | null | undefined
): boolean {
  if (!user || !project) return false;
  if (user.accessRole === 'read_only') return false;
  if (user.accessRole === 'administrator') return true;
  return isProjectAssignedToUser(user, project);
}

export function canDeleteProject(
  user: AuthUser | null | undefined,
  project: Pick<Project, 'id' | 'ownerId' | 'alternateOwnerId'> | null | undefined
): boolean {
  if (!user || !project) return false;
  if (user.accessRole === 'administrator') return true;
  if (user.accessRole === 'project_owner') {
    return isProjectAssignedToUser(user, project);
  }
  return false;
}

export function canCreateProject(user: AuthUser | null | undefined): boolean {
  if (!user) return false;
  return user.accessRole === 'administrator' || user.accessRole === 'project_owner';
}

export function canDeleteAllProjects(user: AuthUser | null | undefined): boolean {
  if (!user) return false;
  return user.accessRole === 'administrator';
}

export function canManageUsers(user: AuthUser | null | undefined): boolean {
  if (!user) return false;
  return user.accessRole === 'administrator';
}

export function canImportFullWorkspace(user: AuthUser | null | undefined): boolean {
  if (!user) return false;
  return user.accessRole === 'administrator';
}

export function canResetWorkspace(user: AuthUser | null | undefined): boolean {
  if (!user) return false;
  return user.accessRole === 'administrator';
}

export function isReadOnlyRole(role: UserAccessRole | null | undefined): boolean {
  return role === 'read_only';
}

export interface WorkspacePermissions {
  role: UserAccessRole | null;
  isAdmin: boolean;
  isProjectOwner: boolean;
  isDeveloper: boolean;
  isReadOnly: boolean;
  canMutateWorkspace: boolean;
  canCreateProject: boolean;
  canEditActiveProject: boolean;
  canEditActiveProjectSettings: boolean;
  canDeleteActiveProject: boolean;
  canDeleteAllProjects: boolean;
  canManageUsers: boolean;
  canImportFullWorkspace: boolean;
  canResetWorkspace: boolean;
}

export function computeWorkspacePermissions(
  user: AuthUser | null | undefined,
  activeProject: Project | null | undefined
): WorkspacePermissions {
  const role = user?.accessRole ?? null;
  const isAdmin = role === 'administrator';
  const isProjectOwner = role === 'project_owner';
  const isDeveloper = role === 'developer';
  const isReadOnly = role === 'read_only';
  return {
    role,
    isAdmin,
    isProjectOwner,
    isDeveloper,
    isReadOnly,
    canMutateWorkspace: Boolean(user && !isReadOnly),
    canCreateProject: canCreateProject(user),
    canEditActiveProject: canEditProjectContent(user, activeProject),
    canEditActiveProjectSettings: canEditProjectSettings(user, activeProject),
    canDeleteActiveProject: canDeleteProject(user, activeProject),
    canDeleteAllProjects: canDeleteAllProjects(user),
    canManageUsers: canManageUsers(user),
    canImportFullWorkspace: canImportFullWorkspace(user),
    canResetWorkspace: canResetWorkspace(user),
  };
}
