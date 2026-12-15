import { createContext, useContext, type ReactNode } from 'react';
import type { Organization, Session } from './session.types';

export interface Workspace {
  organization: Organization;
  session: Session;
  scope: string;
  online: boolean;
  userName: string;
  offline: boolean;
}

const WorkspaceContext = createContext<Workspace | null>(null);

export function WorkspaceProvider({ value, children }: { value: Workspace; children: ReactNode }) {
  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
}

export function useWorkspace(): Workspace {
  const workspace = useContext(WorkspaceContext);

  if (!workspace) {
    throw new Error('useWorkspace must be used inside a signed-in workspace');
  }

  return workspace;
}
