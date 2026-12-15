import { createContext, useContext, type ReactNode } from 'react';
import type { Organization } from './session.types';

export interface Workspace {
  organization: Organization;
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
