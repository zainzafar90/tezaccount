import { inferRoleFromPermissions } from '@tezaccount/shared';
import type { ActorRole } from './tenant-types.js';

const MANAGER_ROLE_NAMES = new Set([
  'manager', 'branch manager', 'store / inventory manager', 'inventory manager',
  'accountant', 'admin', 'owner', 'organization owner',
]);
const CLERK_ROLE_NAMES = new Set([
  'clerk', 'cashier', 'counter cashier', 'pos cashier', 'salesperson', 'data entry', 'staff',
]);

export function mapRoleCapabilities(
  roleName: string | undefined,
  permissions?: Record<string, string[]>,
  isSystemTemplate?: boolean
): {
  actorRole: ActorRole;
  canOverrideWarranty: boolean;
} {
  const normalized = (roleName ?? '').trim().toLowerCase();
  const hasPerms = permissions !== undefined;
  const permWarranty = Boolean(permissions?.warranty_override?.includes('approve'));

  /* Only system roles map by built-in name */
  if (isSystemTemplate !== false) {
    if (MANAGER_ROLE_NAMES.has(normalized)) {
      return { actorRole: 'manager', canOverrideWarranty: hasPerms ? permWarranty : true };
    }

    if (CLERK_ROLE_NAMES.has(normalized)) {
      return { actorRole: 'clerk', canOverrideWarranty: permWarranty };
    }
  }

  if (hasPerms && permissions) {
    return inferRoleFromPermissions(permissions);
  }

  return { actorRole: 'viewer', canOverrideWarranty: false };
}
