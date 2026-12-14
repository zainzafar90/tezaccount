export type ActorRole = 'owner' | 'manager' | 'clerk' | 'viewer';

export interface AuthenticatedContext {
  organizationId: string;
  actorId: string;
  actorRole: ActorRole;
  canOverrideWarranty: boolean;
  isOrgAdmin?: boolean;
  hideCostAndMargin?: boolean;
  permissions?: Record<string, string[]>;
  permissionAuthorized?: boolean;
}

export interface ApiEnv {
  Variables: AuthenticatedContext & {
    requestId?: string;
    reviewAsOf?: string;
    isolatedDemo?: boolean;
  };
}
