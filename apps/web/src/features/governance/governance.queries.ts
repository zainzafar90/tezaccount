import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTenantQuery } from '../../app/use-tenant-query';
import { queryKeys } from '../../app/query-keys';
import { fetchAuditLogs, fetchGovernanceOverview, fetchTasksWorkspace, sendGovernance, type AuditLogFilters } from './governance.api';

type Permissions = Array<{ permissionGroup: string; resourceKey: string; actions: string[] }>;
type Payload = Record<string, unknown>;

export function useGovernanceOverview() {
  return useTenantQuery({ queryKey: queryKeys.governanceOverview, queryFn: ({ signal }) => fetchGovernanceOverview(signal), branchScoped: false });
}

export function useTasksWorkspace() {
  return useTenantQuery({ queryKey: [...queryKeys.governanceOverview, 'tasks'], queryFn: ({ signal }) => fetchTasksWorkspace(signal) });
}

export function useAuditLogs(filters: AuditLogFilters) {
  return useTenantQuery({
    queryKey: [...queryKeys.governanceOverview, 'audit', filters],
    queryFn: () => fetchAuditLogs(filters),
    enabled: !filters.fromDate || !filters.toDate || filters.fromDate <= filters.toDate,
  });
}

export function useGovernanceMutations() {
  const qc = useQueryClient();
  const onSuccess = () => {
    void qc.invalidateQueries({ queryKey: queryKeys.governanceOverview });
  };

  return {
    createRole: useMutation({ mutationFn: (p: { name: string; description?: string }) => sendGovernance('POST', 'roles', p), onSuccess }),
    updateRole: useMutation({
      mutationFn: (v: { roleId: string; name: string; description?: string | null }) =>
        sendGovernance('PATCH', `roles/${v.roleId}`, { name: v.name, description: v.description }),
      onSuccess,
    }),
    deleteRole: useMutation({ mutationFn: (roleId: string) => sendGovernance('DELETE', `roles/${roleId}`), onSuccess }),
    saveRolePermissions: useMutation({
      mutationFn: (v: { roleId: string; permissions: Permissions }) =>
        sendGovernance<{ ok: boolean; updatedScopes: number }>('PUT', `roles/${v.roleId}/permissions`, { permissions: v.permissions }),
      onSuccess,
    }),
    addMember: useMutation({
      mutationFn: (p: Payload) => sendGovernance<{ ok: boolean; member?: { temporaryPassword?: string | null } }>('POST', 'members', p),
      onSuccess,
    }),
    updatePolicy: useMutation({
      mutationFn: (v: { userId: string; payload: Payload }) => sendGovernance('PATCH', `members/${v.userId}/policy`, v.payload),
      onSuccess,
    }),
    decideApproval: useMutation({
      mutationFn: (v: { approvalId: string; decision: 'approved' | 'rejected'; notes?: string }) =>
        sendGovernance('POST', `approvals/${v.approvalId}/decide`, { decision: v.decision, notes: v.notes || undefined }),
      onSuccess,
    }),
    createTask: useMutation({
      mutationFn: (p: { title: string; description?: string; assigneeId?: string; dueDate?: string }) => sendGovernance('POST', 'tasks', p),
      onSuccess,
    }),
    updateTask: useMutation({
      mutationFn: (v: { taskId: string; payload: Payload }) => sendGovernance('PATCH', `tasks/${v.taskId}`, v.payload),
      onSuccess,
    }),
    deleteTask: useMutation({ mutationFn: (taskId: string) => sendGovernance('DELETE', `tasks/${taskId}`), onSuccess }),
  };
}
