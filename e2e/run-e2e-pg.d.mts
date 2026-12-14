export interface ResolvedE2ePgTarget {
  host: string;
  port: string;
  superUser: string;
  password?: string;
  baseDb: string;
  runDb: string;
  appRole: string;
  authRole: string;
  appPassword: string;
  authPassword: string;
  urlQuery: string;
  appUrl: string;
  authUrl: string;
  e2ePort: string;
  targetsDocker: boolean;
}

export function resolvePgTarget(
  env: Record<string, string | undefined>,
  options?: { root?: string },
): ResolvedE2ePgTarget;
