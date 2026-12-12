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
  getStoredAuthToken,
  setStoredAuthToken,
} from '../api/client';
import type { Broker } from '../shared/types/domain';

export interface AuthContextValue {
  token: string | null;
  broker: Broker | null;
  isAuthenticated: boolean;
  setSession: (token: string, broker: Broker) => void;
  setBroker: (broker: Broker) => void;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, setToken] = useState<string | null>(() => getStoredAuthToken());
  const [broker, setBrokerState] = useState<Broker | null>(null);

  const setSession = useCallback((nextToken: string, nextBroker: Broker) => {
    setStoredAuthToken(nextToken);
    setToken(nextToken);
    setBrokerState(nextBroker);
  }, []);

  const setBroker = useCallback((nextBroker: Broker) => {
    setBrokerState(nextBroker);
  }, []);

  const logout = useCallback(() => {
    clearStoredAuthToken();
    setToken(null);
    setBrokerState(null);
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
      isAuthenticated: Boolean(token),
      setSession,
      setBroker,
      logout,
    }),
    [token, broker, setSession, setBroker, logout],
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
