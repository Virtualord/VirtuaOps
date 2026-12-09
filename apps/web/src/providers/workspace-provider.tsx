'use client';

import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { organizationPath, api } from '@/lib/api';
import type { OrganizationDetail } from '@/lib/types';
import { useAuth } from './auth-provider';

interface WorkspaceContextValue {
  organizationId: string;
  organization: OrganizationDetail | null;
  permissions: string[];
  role: string;
  can: (permission: string) => boolean;
  isLoading: boolean;
  refetch: () => void;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const { selectedOrganization } = useAuth();
  const organizationId = selectedOrganization?.id ?? '';
  const query = useQuery({
    queryKey: ['organization', organizationId],
    queryFn: () => api.getData<OrganizationDetail>(organizationPath(organizationId)),
    enabled: Boolean(organizationId),
  });

  const permissions = useMemo(() => query.data?.permissions ?? [], [query.data]);
  const role = query.data?.role ?? selectedOrganization?.role ?? 'VIEWER';

  const value = useMemo<WorkspaceContextValue>(
    () => ({
      organizationId,
      organization: query.data ?? null,
      permissions,
      role,
      can: (permission: string) =>
        permissions.includes(permission) || role === 'OWNER' || role === 'ADMIN',
      isLoading: query.isLoading,
      refetch: () => {
        void query.refetch();
      },
    }),
    [organizationId, query, permissions, role],
  );

  if (!organizationId) {
    return (
      <div className="grid min-h-[60vh] place-items-center">
        <p className="text-ink-secondary">No workspace is available for this account.</p>
      </div>
    );
  }

  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
}

export function useWorkspace(): WorkspaceContextValue {
  const context = useContext(WorkspaceContext);
  if (!context) throw new Error('useWorkspace must be used inside WorkspaceProvider');
  return context;
}
