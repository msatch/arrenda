export const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/+$/, '');

export const AUTH_TOKEN_STORAGE_KEY = 'arrenda_access_token';
export const ACTIVE_WORKSPACE_STORAGE_KEY = 'arrenda_active_workspace_id';
export const AUTH_EXPIRED_EVENT = 'arrenda:auth-expired';

/**
 * Checks whether a 3-segment JWT carries a numeric `exp` claim that has already passed.
 * Non-JWT opaque tokens (such as test fixtures) return `false`.
 */
export function isJwtExpired(token: string): boolean {
  const segments = token.split('.');
  const payloadSegment = segments[1];
  if (segments.length !== 3 || !payloadSegment) {
    return false;
  }
  try {
    const base64 = payloadSegment.replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, '=');
    const json = window.atob(padded);
    const payload = JSON.parse(json) as { exp?: unknown };
    if (typeof payload.exp === 'number') {
      return payload.exp * 1000 <= Date.now();
    }
    return false;
  } catch {
    return false;
  }
}

export function getStoredAuthToken(): string | null {
  try {
    const raw = window.localStorage.getItem(AUTH_TOKEN_STORAGE_KEY);
    if (!raw) {
      return null;
    }
    if (isJwtExpired(raw)) {
      window.localStorage.removeItem(AUTH_TOKEN_STORAGE_KEY);
      return null;
    }
    return raw;
  } catch {
    return null;
  }
}

export function setStoredAuthToken(token: string): void {
  try {
    window.localStorage.setItem(AUTH_TOKEN_STORAGE_KEY, token);
  } catch {
    // Ignore storage quota or SSR errors
  }
}

export function clearStoredAuthToken(): void {
  try {
    window.localStorage.removeItem(AUTH_TOKEN_STORAGE_KEY);
    window.localStorage.removeItem(ACTIVE_WORKSPACE_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function getStoredWorkspaceId(): string | null {
  try {
    const raw = window.localStorage.getItem(ACTIVE_WORKSPACE_STORAGE_KEY);
    return raw && raw.trim().length > 0 ? raw.trim() : null;
  } catch {
    return null;
  }
}

export function setStoredWorkspaceId(workspaceId: string): void {
  try {
    window.localStorage.setItem(ACTIVE_WORKSPACE_STORAGE_KEY, workspaceId);
  } catch {
    // Ignore storage errors
  }
}

export function clearStoredWorkspaceId(): void {
  try {
    window.localStorage.removeItem(ACTIVE_WORKSPACE_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

export interface ApiErrorEnvelope {
  error?: {
    code?: string;
    message?: string;
    details?: Record<string, unknown>;
  };
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: Record<string, unknown> | undefined;
  readonly body: unknown;

  constructor(
    message: string,
    status: number,
    body: unknown,
    code = 'API_ERROR',
    details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
    this.body = body;
  }
}

export interface RequestOptions extends Omit<RequestInit, 'body'> {
  body?: unknown;
  skipAuth?: boolean;
}

export async function apiRequest<T>(
  path: string,
  options: RequestOptions = {},
): Promise<T> {
  const { body, headers, skipAuth = false, ...rest } = options;
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const url = `${API_BASE_URL}${normalizedPath}`;

  const token = skipAuth ? null : getStoredAuthToken();
  const workspaceId = skipAuth ? null : getStoredWorkspaceId();
  const mergedHeaders: Record<string, string> = {
    Accept: 'application/json',
    ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(token && workspaceId ? { 'X-Workspace-Id': workspaceId } : {}),
  };

  if (headers) {
    const incoming = new Headers(headers);
    incoming.forEach((value, key) => {
      mergedHeaders[key] = value;
    });
  }

  const response = await fetch(url, {
    ...rest,
    headers: mergedHeaders,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  const contentType = response.headers.get('content-type') ?? '';
  const isJson = contentType.includes('application/json');
  const payload: unknown = isJson
    ? await response.json().catch(() => null)
    : await response.text();

  if (!response.ok) {
    if (!skipAuth && response.status === 401) {
      clearStoredAuthToken();
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent(AUTH_EXPIRED_EVENT));
      }
    }

    const envelope = (payload && typeof payload === 'object'
      ? payload
      : null) as ApiErrorEnvelope | null;

    const code = envelope?.error?.code ?? 'API_ERROR';
    const message =
      envelope?.error?.message ??
      `Error en la solicitud (${response.status} ${response.statusText})`;
    const details = envelope?.error?.details;

    throw new ApiError(message, response.status, payload, code, details);
  }

  return payload as T;
}

/**
 * Backward-compatible alias used by public flows (`frontend-public`).
 */
export const apiFetch = apiRequest;
