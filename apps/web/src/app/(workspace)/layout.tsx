import type { ReactNode } from 'react';
import { AuthGate } from '@/components/layout/auth-gate';
import { AppShell } from '@/components/layout/app-shell';
import { WorkspaceProvider } from '@/providers/workspace-provider';
import { SocketProvider } from '@/providers/socket-provider';

export default function WorkspaceLayout({ children }: { children: ReactNode }) {
  return (
    <AuthGate>
      <WorkspaceProvider>
        <SocketProvider>
          <AppShell>{children}</AppShell>
        </SocketProvider>
      </WorkspaceProvider>
    </AuthGate>
  );
}
