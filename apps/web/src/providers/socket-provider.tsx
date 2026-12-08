'use client';

import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { io, type Socket } from 'socket.io-client';
import { resolveServiceUrl } from '@/lib/service-url';
import { useWorkspace } from './workspace-provider';

const SOCKET_URL = resolveServiceUrl(process.env.NEXT_PUBLIC_SOCKET_URL ?? 'http://localhost:4000');

export function SocketProvider({ children }: { children: React.ReactNode }) {
  const { organizationId } = useWorkspace();
  const queryClient = useQueryClient();
  const router = useRouter();

  useEffect(() => {
    if (!organizationId) return;

    const socket: Socket = io(SOCKET_URL, {
      withCredentials: true,
      transports: ['websocket', 'polling'],
      reconnectionDelayMax: 8_000,
    });

    const subscribe = () => {
      socket.emit('organization:subscribe', organizationId, (ack?: { ok?: boolean }) => {
        if (!ack?.ok) {
          // The session may have rotated; a refresh on the next query will retry.
          socket.disconnect();
        }
      });
    };

    const invalidateTicketSurfaces = () => {
      void queryClient.invalidateQueries({ queryKey: ['tickets'] });
      void queryClient.invalidateQueries({ queryKey: ['ticket'] });
      void queryClient.invalidateQueries({ queryKey: ['analytics'] });
      void queryClient.invalidateQueries({ queryKey: ['ai-runs'] });
    };

    socket.on('connect', subscribe);

    socket.on('ticket.created', invalidateTicketSurfaces);
    socket.on('ticket.updated', invalidateTicketSurfaces);
    socket.on('ticket.assigned', invalidateTicketSurfaces);
    socket.on('message.created', () => {
      void queryClient.invalidateQueries({ queryKey: ['ticket'] });
      void queryClient.invalidateQueries({ queryKey: ['tickets'] });
    });
    socket.on('order.updated', () => {
      void queryClient.invalidateQueries({ queryKey: ['orders'] });
      void queryClient.invalidateQueries({ queryKey: ['order'] });
    });
    socket.on('customer.updated', () => {
      void queryClient.invalidateQueries({ queryKey: ['customers'] });
      void queryClient.invalidateQueries({ queryKey: ['customer'] });
    });
    socket.on('ai.run.started', invalidateTicketSurfaces);
    socket.on('ai.run.progress', invalidateTicketSurfaces);
    socket.on('ai.run.completed', () => {
      invalidateTicketSurfaces();
      void queryClient.invalidateQueries({ queryKey: ['approvals'] });
      toast.success('AI investigation completed', {
        description: 'The recommendation and evidence are ready for review.',
      });
    });
    socket.on('ai.run.failed', () => {
      invalidateTicketSurfaces();
      toast.error('AI investigation failed', {
        description: 'Open the ticket to review the error and retry.',
      });
    });
    socket.on('approval.pending', (payload: { title?: string }) => {
      invalidateTicketSurfaces();
      void queryClient.invalidateQueries({ queryKey: ['approvals'] });
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
      toast('Approval needed', {
        description: payload?.title ?? 'A consequential action is waiting for a human decision.',
        action: { label: 'Review', onClick: () => router.push('/approvals') },
      });
    });
    socket.on('approval.approved', () => {
      void queryClient.invalidateQueries({ queryKey: ['approvals'] });
      void queryClient.invalidateQueries({ queryKey: ['approval'] });
    });
    socket.on('approval.rejected', () => {
      void queryClient.invalidateQueries({ queryKey: ['approvals'] });
      void queryClient.invalidateQueries({ queryKey: ['approval'] });
    });
    socket.on('notification.created', () => {
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
    });
    socket.on('knowledge.updated', () => {
      void queryClient.invalidateQueries({ queryKey: ['knowledge'] });
    });
    socket.on('connect_error', () => {
      // Realtime is an enhancement; polling queries remain functional.
    });

    return () => {
      socket.disconnect();
    };
  }, [organizationId, queryClient, router]);

  return children;
}
