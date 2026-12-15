import { z } from 'zod';

export const sessionSchema = z.object({
  authenticated: z.boolean(),
  hasOrganization: z.boolean(),
  user: z.object({ id: z.string(), email: z.string(), name: z.string() }),
  organization: z.object({
    id: z.string().uuid(),
    name: z.string(),
    baseCurrency: z.string(),
    reviewAsOf: z.string().optional(),
    isolatedDemo: z.boolean().optional(),
  }).nullable(),
  actorRole: z.enum(['owner', 'manager', 'clerk', 'viewer']).nullable(),
  isOrgAdmin: z.boolean().default(false),
  canViewCost: z.boolean().default(false),
  permissions: z.record(z.string(), z.array(z.string())).default({}),
});

export type Session = z.infer<typeof sessionSchema>;
export type Organization = NonNullable<Session['organization']>;

export type SessionState =
  | { status: 'signed_out' }
  | { status: 'needs_org'; session: Session }
  | { status: 'ready'; session: Session; organization: Organization; offline: boolean };

export function toSessionState(session: Session, offline: boolean): SessionState {
  if (!session.authenticated) {
    return { status: 'signed_out' };
  }

  if (!session.organization) {
    return { status: 'needs_org', session };
  }

  return { status: 'ready', session, organization: session.organization, offline };
}
