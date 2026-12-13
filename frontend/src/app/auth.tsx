import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import {
  AUTH_EXPIRED_EVENT,
  clearStoredAuthToken,
  clearStoredWorkspaceId,
  getStoredAuthToken,
  getStoredWorkspaceId,
  setStoredAuthToken,
  setStoredWorkspaceId,
} from '../api/client';
import type { Broker } from '../shared/types/domain';

export interface AuthContextValue {
  token: string | null;
  broker: Broker | null;
  activeWorkspaceId: string | null;
  isAuthenticated: boolean;
  setSession: (token: string, broker: Broker) => void;
  setBroker: (broker: Broker) => void;
  switchWorkspace: (workspaceId: string, nextBroker?: Broker) => void;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, setToken] = useState<string | null>(() => getStoredAuthToken());
  const [broker, setBrokerState] = useState<Broker | null>(null);
  const [activeWorkspaceId, setActiveWorkspaceId] = useState<string | null>(() =>
    getStoredWorkspaceId(),
  );

  const setSession = useCallback((nextToken: string, nextBroker: Broker) => {
    setStoredAuthToken(nextToken);
    setStoredWorkspaceId(nextBroker.id);
    setToken(nextToken);
    setBrokerState(nextBroker);
    setActiveWorkspaceId(nextBroker.id);
  }, []);

  const setBroker = useCallback((nextBroker: Broker) => {
    setBrokerState(nextBroker);
    setStoredWorkspaceId(nextBroker.id);
    setActiveWorkspaceId(nextBroker.id);
  }, []);

  const switchWorkspace = useCallback((workspaceId: string, nextBroker?: Broker) => {
    setStoredWorkspaceId(workspaceId);
    setActiveWorkspaceId(workspaceId);
    if (nextBroker) {
      setBrokerState(nextBroker);
    }
  }, []);

  const logout = useCallback(() => {
    clearStoredAuthToken();
    clearStoredWorkspaceId();
    setToken(null);
    setBrokerState(null);
    setActiveWorkspaceId(null);
  }, []);

  useEffect(() => {
    const handleExpired = () => {
      logout();
    };
    window.addEventListener(AUTH_EXPIRED_EVENT, handleExpired);
    return () => {
      window.removeEventListener(AUTH_EXPIRED_EVENT, handleExpired);
    };
  }, [logout]);

  const value = useMemo<AuthContextValue>(
    () => ({
      token,
      broker,
      activeWorkspaceId,
      isAuthenticated: Boolean(token),
      setSession,
      setBroker,
      switchWorkspace,
      logout,
    }),
    [token, broker, activeWorkspaceId, setSession, setBroker, switchWorkspace, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}

export function RequireBrokerAuth() {
  const { isAuthenticated } = useAuth();
  const location = useLocation();

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  }

  return <Outlet />;
}
