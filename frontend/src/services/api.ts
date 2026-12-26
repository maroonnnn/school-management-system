import { tr } from "../i18n";
export const API_BASE = import.meta.env.VITE_API_URL ?? "http://localhost:5000/api";

const TOKEN_KEY = "sms.token";

let onUnauthorized: (() => void) | null = null;

export function setUnauthorizedHandler(handler: (() => void) | null) {
  onUnauthorized = handler;
}

export function getToken(): string | null {
  try {
    return sessionStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setToken(token: string | null) {
  try {
    if (token) sessionStorage.setItem(TOKEN_KEY, token);
    else sessionStorage.removeItem(TOKEN_KEY);
  } catch {
    /* storage unavailable */
  }
}

export class ApiError extends Error {
  status: number;
  body: Record<string, unknown> | null;
  constructor(status: number, message: string, body: Record<string, unknown> | null = null) {
    super(message);
    this.status = status;
    this.body = body;
  }
}

/** fetch wrapper: adds JWT, parses JSON, throws ApiError with the server's Arabic message. */
export async function apiFetch<T = unknown>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getToken();
  const headers = new Headers(options.headers);
  if (token) headers.set("Authorization", `Bearer ${token}`);
  if (options.body && !(options.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, { cache: "no-store", ...options, headers });
  } catch {
    throw new ApiError(0, tr("تعذر الاتصال بالخادم"));
  }

  // Sliding session: the server re-issues the token while the user is active (idle timeout is enforced server-side)
  const refreshed = response.headers.get("X-Refreshed-Token");
  // Never take a token from a revalidated (304) answer: its headers can come from an old cached response
  if (refreshed && token && response.status !== 304) setToken(refreshed);

  const body = await response.json().catch(() => null);
  // Server messages are Arabic; show the English text when the interface is in English (exact matches only)
  if (body && typeof body.message === "string") body.message = tr(body.message);

  if (response.status === 401 && token) onUnauthorized?.();
  if (!response.ok || body?.success === false) {
    throw new ApiError(response.status, body?.message ?? tr("حدث خطأ غير متوقع"), body);
  }
  return body as T;
}
