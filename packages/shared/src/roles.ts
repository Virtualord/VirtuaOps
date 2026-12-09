export const ROLES = ['OWNER', 'ADMIN', 'MANAGER', 'AGENT', 'VIEWER'] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABELS: Record<Role, string> = {
  OWNER: 'Owner',
  ADMIN: 'Admin',
  MANAGER: 'Manager',
  AGENT: 'Agent',
  VIEWER: 'Viewer',
};

export const ROLE_DESCRIPTIONS: Record<Role, string> = {
  OWNER: 'Full control, including billing and organization ownership.',
  ADMIN: 'Manage the team, operations and organization settings.',
  MANAGER: 'Assign work, decide approvals and manage knowledge.',
  AGENT: 'Work tickets, customers and AI investigations.',
  VIEWER: 'Read-only access to operational data.',
};

export const PERMISSIONS = [
  'organization:read',
  'organization:manage',
  'team:read',
  'team:manage',
  'customers:read',
  'customers:write',
  'orders:read',
  'orders:write',
  'shipments:read',
  'tickets:read',
  'tickets:write',
  'tickets:assign',
  'messages:write',
  'knowledge:read',
  'knowledge:write',
  'approvals:read',
  'approvals:decide',
  'ai:read',
  'ai:run',
  'analytics:read',
  'audit:read',
  'integrations:read',
  'integrations:manage',
  'notifications:read',
] as const;

export type Permission = (typeof PERMISSIONS)[number];

const VIEWER_PERMISSIONS = [
  'organization:read',
  'team:read',
  'customers:read',
  'orders:read',
  'shipments:read',
  'tickets:read',
  'knowledge:read',
  'approvals:read',
  'ai:read',
  'analytics:read',
  'integrations:read',
  'notifications:read',
] as const satisfies readonly Permission[];

const AGENT_PERMISSIONS = [
  ...VIEWER_PERMISSIONS,
  'customers:write',
  'orders:write',
  'tickets:write',
  'messages:write',
  'ai:run',
] as const satisfies readonly Permission[];

const MANAGER_PERMISSIONS = [
  ...AGENT_PERMISSIONS,
  'tickets:assign',
  'knowledge:write',
  'approvals:decide',
  'audit:read',
] as const satisfies readonly Permission[];

const ADMIN_PERMISSIONS = [
  ...MANAGER_PERMISSIONS,
  'organization:manage',
  'team:manage',
  'integrations:manage',
] as const satisfies readonly Permission[];

const OWNER_PERMISSIONS = [...ADMIN_PERMISSIONS] as const satisfies readonly Permission[];

const ROLE_PERMISSION_MAP: Record<Role, ReadonlySet<Permission>> = {
  OWNER: new Set(OWNER_PERMISSIONS),
  ADMIN: new Set(ADMIN_PERMISSIONS),
  MANAGER: new Set(MANAGER_PERMISSIONS),
  AGENT: new Set(AGENT_PERMISSIONS),
  VIEWER: new Set(VIEWER_PERMISSIONS),
};

export function permissionsForRole(role: Role): Permission[] {
  return [...ROLE_PERMISSION_MAP[role]];
}

export function hasPermission(role: Role, permission: Permission): boolean {
  return ROLE_PERMISSION_MAP[role].has(permission);
}

export function canManageRole(actorRole: Role, targetRole: Role): boolean {
  if (actorRole === 'OWNER') return targetRole !== 'OWNER';
  if (actorRole === 'ADMIN') return targetRole !== 'OWNER' && targetRole !== 'ADMIN';
  return false;
}
