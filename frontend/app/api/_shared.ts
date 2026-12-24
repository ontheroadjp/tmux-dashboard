import { NextRequest, NextResponse } from "next/server";

const defaultBackendApiBase =
  process.env.NODE_ENV === "development" ? "http://127.0.0.1:5001" : "http://127.0.0.1:10323";
export const BACKEND_API_BASE = process.env.BACKEND_API_BASE ?? defaultBackendApiBase;
export const AUTH_COOKIE_NAME = "tmux_dashboard_token";
export const DEFAULT_AUTH_MAX_AGE_SECONDS = 86400;
export const MIN_AUTH_MAX_AGE_SECONDS = 60;

export function backendUrl(path: string): string {
  return `${BACKEND_API_BASE}${path}`;
}

export function getAuthToken(req: NextRequest): string {
  return req.cookies.get(AUTH_COOKIE_NAME)?.value ?? "";
}

export function withAuthHeader(token: string, base: Record<string, string> = {}): Record<string, string> {
  if (!token) {
    return base;
  }
  return { ...base, Authorization: `Bearer ${token}` };
}

function authCookieOptions(maxAge: number) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge,
  };
}

export function setAuthCookie(
  response: NextResponse,
  token: string,
  expiresIn: number = DEFAULT_AUTH_MAX_AGE_SECONDS
): void {
  response.cookies.set(
    AUTH_COOKIE_NAME,
    token,
    authCookieOptions(Math.max(expiresIn, MIN_AUTH_MAX_AGE_SECONDS))
  );
}

export function clearAuthCookie(response: NextResponse): void {
  response.cookies.set(AUTH_COOKIE_NAME, "", authCookieOptions(0));
}

export function backendErrorResponse(
  error: unknown,
  extra: Record<string, unknown> = {}
): NextResponse {
  const message = error instanceof Error ? error.message : "network error";
  return NextResponse.json(
    { ok: false, ...extra, error: `backend request failed: ${message}` },
    { status: 502 }
  );
}

export async function readJsonBody(req: NextRequest): Promise<unknown> {
  try {
    return await req.json();
  } catch {
    // Fallback to empty object when request body is empty or malformed JSON.
    return {};
  }
}

export async function proxyToBackend(
  req: NextRequest,
  path: string,
  options?: { method?: "GET" | "POST"; body?: unknown }
): Promise<NextResponse> {
  const url = backendUrl(path);
  const token = getAuthToken(req);
  const method = options?.method ?? "GET";

  try {
    const ifNoneMatch = req.headers.get("if-none-match");
    const headers =
      method === "POST"
        ? withAuthHeader(token, { "Content-Type": "application/json" })
        : withAuthHeader(token, ifNoneMatch ? { "If-None-Match": ifNoneMatch } : {});
    const init: RequestInit =
      method === "POST"
        ? {
            method: "POST",
            headers,
            body: JSON.stringify(options?.body ?? {}),
            cache: "no-store",
          }
        : {
            cache: "no-store",
            headers,
          };

    const resp = await fetch(url, init);
    const etag = resp.headers.get("etag");
    const etagHeader: Record<string, string> = etag ? { ETag: etag } : {};
    if (resp.status === 304) {
      // The Response constructor rejects any non-null body, even "", for a 304.
      return new NextResponse(null, { status: 304, headers: etagHeader });
    }
    const text = await resp.text();
    return new NextResponse(text, {
      status: resp.status,
      headers: {
        "Content-Type": resp.headers.get("content-type") ?? "application/json",
        ...etagHeader,
      },
    });
  } catch (error) {
    return backendErrorResponse(error);
  }
}
