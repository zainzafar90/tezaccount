import { requestJson } from '../../app/http-client';

export interface GovernanceRoleDto {
  id: string;
  name: string;
  description: string | null;
  isSystemTemplate: boolean;
  permissions: Array<{ permissionGroup: string; resourceKey: string; actions: string[] }>;
}

export interface GovernanceMemberDto {
  policyId: string;
  userId: string;
  name: string;
  email: string;
  twoFactorEnabled: boolean;
  roleId: string;
  roleName: string;
  isOrgAdmin: boolean;
  lockMode: 'none' | 'fixed_date' | 'rolling_days';
  fixedLockDate: string | null;
  rollingUnlockDays: number;
  fixedSaleRate: boolean;
  fixedDiscount: boolean;
  restrictAboveCreditLimit: boolean;
  hideCostAndMargin: boolean;
  status: 'active' | 'inactive';
}

export interface GovernanceTaskDto {
  id: string;
  title: string;
  description: string | null;
  assigneeId: string | null;
  assigneeName: string;
  dueDate: string | null;
  status: 'open' | 'in_progress' | 'done';
}

export interface GovernanceApprovalDto {
  id: string;
  entityType: string;
  entityId: string;
  status: string;
  notes: string | null;
  requestedByName: string;
  decidedByName: string | null;
  createdAt: string;
}

export interface AuditLogRowDto {
  id: string;
  eventType: string;
  entityType: string;
  entityId: string;
  actorName: string;
  diffJson: Record<string, unknown> | null;
  createdAt: string;
}

export interface GovernanceOverviewDto {
  today: string;
  permissionCatalog: Array<{ group: string; resourceKey: string; label: string; actions: string[] }>;
  roles: GovernanceRoleDto[];
  members: GovernanceMemberDto[];
}

export interface AuditLogFilters {
  entityType?: string;
  eventType?: string;
  auditUserId?: string;
  fromDate?: string;
  toDate?: string;
  limit?: number;
  offset?: number;
}

export interface TasksWorkspaceDto {
  today: string;
  members: Array<{ userId: string; name: string; roleName: string }>;
  tasks: GovernanceTaskDto[];
  approvals: GovernanceApprovalDto[];
}

export function fetchGovernanceOverview(signal?: AbortSignal): Promise<GovernanceOverviewDto> {
  return requestJson<GovernanceOverviewDto>('/api/governance/overview', { signal });
}

export function fetchTasksWorkspace(signal?: AbortSignal): Promise<TasksWorkspaceDto> {
  return requestJson<TasksWorkspaceDto>('/api/governance/tasks', { signal });
}

export function fetchAuditLogs(filters: AuditLogFilters): Promise<{ total: number; rows: AuditLogRowDto[] }> {
  const qs = new URLSearchParams();
  const { limit, offset, ...text } = filters;

  if (limit !== undefined) {
    qs.set('limit', String(limit));
    qs.set('offset', String(offset ?? 0));
  }

  for (const [key, value] of Object.entries(text)) {
    if (value) {
      qs.set(key, value);
    }
  }

  const suffix = qs.toString() ? `?${qs.toString()}` : '';

  return requestJson(`/api/governance/audit-logs${suffix}`);
}

export function sendGovernance<T = { ok: boolean }>(method: 'POST' | 'PATCH' | 'PUT' | 'DELETE', path: string, body?: unknown): Promise<T> {
  return requestJson<T>(`/api/governance/${path}`, { method, body: body === undefined ? undefined : JSON.stringify(body) });
}
