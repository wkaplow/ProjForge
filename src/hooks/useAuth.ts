import { useCallback, useEffect, useState } from 'react';
import { AuthUser } from '../types/requirements';

interface AuthStatusResponse {
  setupRequired: boolean;
  userCount: number;
}

interface AuthSessionResponse {
  token: string;
  user: AuthUser;
}

export interface SetupAdminInput {
  name: string;
  email: string;
  password: string;
  jobTitle?: string;
}

export function useAuth() {
  // Bearer token is stored strictly in React memory (never localStorage/sessionStorage)
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [setupRequired, setSetupRequired] = useState(false);
  const [loading, setLoading] = useState(true);
  const [connectionError, setConnectionError] = useState<string | null>(null);

  const refreshStatus = useCallback(async () => {
    setLoading(true);
    setConnectionError(null);
    try {
      const res = await fetch('/api/auth/status', { cache: 'no-store' });
      if (!res.ok) {
        throw new Error('Unable to reach authentication service.');
      }
      const data = (await res.json()) as AuthStatusResponse;
      setSetupRequired(Boolean(data.setupRequired));
    } catch {
      setConnectionError(
        'Unable to connect to the ProjForge authentication server. Please ensure the server is running.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshStatus();
  }, [refreshStatus]);

  const setupAdmin = useCallback(
    async (input: SetupAdminInput): Promise<{ ok: boolean; error?: string }> => {
      try {
        const res = await fetch('/api/auth/setup', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(input),
        });
        const data = (await res.json()) as Partial<AuthSessionResponse> & { error?: string };
        if (!res.ok || !data.token || !data.user) {
          return { ok: false, error: data.error || 'Failed to initialize administrator account.' };
        }
        setToken(data.token);
        setUser(data.user);
        setSetupRequired(false);
        return { ok: true };
      } catch {
        return { ok: false, error: 'Network error while creating administrator account.' };
      }
    },
    []
  );

  const login = useCallback(
    async (email: string, password: string): Promise<{ ok: boolean; error?: string }> => {
      try {
        const res = await fetch('/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, password }),
        });
        const data = (await res.json()) as Partial<AuthSessionResponse> & { error?: string };
        if (!res.ok || !data.token || !data.user) {
          return { ok: false, error: data.error || 'Invalid email or password.' };
        }
        setToken(data.token);
        setUser(data.user);
        setSetupRequired(false);
        return { ok: true };
      } catch {
        return { ok: false, error: 'Network error while signing in.' };
      }
    },
    []
  );

  const logout = useCallback(async () => {
    const activeToken = token;
    setToken(null);
    setUser(null);
    if (activeToken) {
      try {
        await fetch('/api/auth/logout', {
          method: 'POST',
          headers: { Authorization: `Bearer ${activeToken}` },
        });
      } catch {
        // Ignore network errors on sign out
      }
    }
    void refreshStatus();
  }, [token, refreshStatus]);

  const changePassword = useCallback(
    async (
      currentPassword: string,
      newPassword: string
    ): Promise<{ ok: boolean; error?: string }> => {
      if (!token) return { ok: false, error: 'Not signed in.' };
      try {
        const res = await fetch('/api/auth/password', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ currentPassword, newPassword }),
        });
        const data = (await res.json()) as { ok?: boolean; error?: string };
        if (!res.ok) {
          return { ok: false, error: data.error || 'Failed to update password.' };
        }
        return { ok: true };
      } catch {
        return { ok: false, error: 'Network error while updating password.' };
      }
    },
    [token]
  );

  const refreshMe = useCallback(async () => {
    if (!token) return;
    try {
      const res = await fetch('/api/auth/me', {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      });
      if (res.status === 401) {
        setToken(null);
        setUser(null);
        return;
      }
      if (!res.ok) return;
      const data = (await res.json()) as { user?: AuthUser };
      if (data.user) {
        setUser(data.user);
      }
    } catch {
      // Ignore transient refresh failure
    }
  }, [token]);

  const updateCurrentUser = useCallback((nextUser: AuthUser) => {
    setUser((prev) => {
      if (
        prev &&
        prev.id === nextUser.id &&
        prev.memberId === nextUser.memberId &&
        prev.email === nextUser.email &&
        prev.name === nextUser.name &&
        prev.jobTitle === nextUser.jobTitle &&
        prev.accessRole === nextUser.accessRole &&
        prev.assignedProjectIds.length === nextUser.assignedProjectIds.length &&
        prev.assignedProjectIds.every((id, idx) => id === nextUser.assignedProjectIds[idx])
      ) {
        return prev;
      }
      return nextUser;
    });
  }, []);

  return {
    token,
    user,
    isAuthenticated: Boolean(token && user),
    setupRequired,
    loading,
    connectionError,
    setupAdmin,
    login,
    logout,
    changePassword,
    refreshMe,
    refreshStatus,
    updateCurrentUser,
  };
}

export type AuthController = ReturnType<typeof useAuth>;
