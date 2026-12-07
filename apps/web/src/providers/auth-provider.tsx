'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { api, attemptRefresh, setUnauthorizedHandler } from '@/lib/api';
import type { OrganizationSummary, Session } from '@/lib/types';

type AuthStatus = 'loading' | 'authenticated' | 'anonymous';

interface AuthContextValue {
  status: AuthStatus;
  session: Session | null;
  selectedOrganization: OrganizationSummary | null;
  selectOrganization: (organizationId: string) => void;
  login: (input: { email: string; password: string }) => Promise<void>;
  register: (input: {
    name: string;
    email: string;
    password: string;
    organizationName: string;
    organizationSlug?: string;
  }) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);
const ORGANIZATION_STORAGE_KEY = 'virtuaops.selectedOrganization';

function readStoredOrganization(): string | null {
  if (typeof window === 'undefined') return null;
  return window.localStorage.getItem(ORGANIZATION_STORAGE_KEY);
}

function storeOrganization(organizationId: string | null): void {
  if (typeof window === 'undefined') return;
  if (organizationId) window.localStorage.setItem(ORGANIZATION_STORAGE_KEY, organizationId);
  else window.localStorage.removeItem(ORGANIZATION_STORAGE_KEY);
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [status, setStatus] = useState<AuthStatus>('loading');
  const [organizationId, setOrganizationId] = useState<string | null>(null);
  const router = useRouter();
  const queryClient = useQueryClient();

  const applySession = useCallback((next: Session | null) => {
    setSession(next);
    setStatus(next ? 'authenticated' : 'anonymous');
    if (!next) {
      setOrganizationId(null);
      storeOrganization(null);
      return;
    }

    setOrganizationId((current) => {
      const stored = current ?? readStoredOrganization();
      const valid = next.organizations.some((organization) => organization.id === stored);
      const chosen = valid ? stored : (next.organizations[0]?.id ?? null);
      storeOrganization(chosen);
      return chosen;
    });
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function bootstrap() {
      try {
        const current = await api.session();
        if (!cancelled) applySession(current);
      } catch {
        const refreshed = await attemptRefresh();
        if (refreshed) {
          try {
            const current = await api.session();
            if (!cancelled) applySession(current);
            return;
          } catch {
            // Fall through to the anonymous state.
          }
        }
        if (!cancelled) applySession(null);
      }
    }

    void bootstrap();
    return () => {
      cancelled = true;
    };
  }, [applySession]);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      applySession(null);
      queryClient.clear();
      router.replace('/login');
    });
    return () => setUnauthorizedHandler(null);
  }, [applySession, queryClient, router]);

  const selectOrganization = useCallback(
    (nextOrganizationId: string) => {
      setOrganizationId(nextOrganizationId);
      storeOrganization(nextOrganizationId);
      void queryClient.invalidateQueries();
    },
    [queryClient],
  );

  const login = useCallback(
    async (input: { email: string; password: string }) => {
      const next = await api.login(input);
      applySession(next);
      router.replace('/');
    },
    [applySession, router],
  );

  const register = useCallback(
    async (input: {
      name: string;
      email: string;
      password: string;
      organizationName: string;
      organizationSlug?: string;
    }) => {
      const next = await api.register(input);
      applySession(next);
      router.replace('/');
    },
    [applySession, router],
  );

  const logout = useCallback(async () => {
    try {
      await api.logout();
    } finally {
      applySession(null);
      queryClient.clear();
      router.replace('/login');
    }
  }, [applySession, queryClient, router]);

  const selectedOrganization = useMemo(
    () =>
      session?.organizations.find((organization) => organization.id === organizationId) ??
      session?.organizations[0] ??
      null,
    [session, organizationId],
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      session,
      selectedOrganization,
      selectOrganization,
      login,
      register,
      logout,
    }),
    [status, session, selectedOrganization, selectOrganization, login, register, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider');
  return context;
}
