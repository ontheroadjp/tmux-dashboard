// @vitest-environment node
import { NextRequest, NextResponse } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  AUTH_COOKIE_NAME,
  BACKEND_API_BASE,
  backendErrorResponse,
  backendUrl,
  clearAuthCookie,
  getAuthToken,
  proxyToBackend,
  readJsonBody,
  setAuthCookie,
  withAuthHeader,
} from "./_shared";

const originalNodeEnv = process.env.NODE_ENV;

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  (process.env as Record<string, string | undefined>).NODE_ENV = originalNodeEnv;
});

describe("basic helpers", () => {
  it("builds backend URLs from BACKEND_API_BASE", () => {
    expect(backendUrl("/api/snapshot")).toBe(`${BACKEND_API_BASE}/api/snapshot`);
  });

  it("reads auth token cookie from NextRequest", () => {
    const withCookie = new NextRequest("http://localhost/api/snapshot", {
      headers: { cookie: `${AUTH_COOKIE_NAME}=tok-123` },
    });
    const withoutCookie = new NextRequest("http://localhost/api/snapshot");

    expect(getAuthToken(withCookie)).toBe("tok-123");
    expect(getAuthToken(withoutCookie)).toBe("");
  });

  it("adds Bearer header only when token is present", () => {
    expect(withAuthHeader("", { "Content-Type": "application/json" })).toEqual({
      "Content-Type": "application/json",
    });
    expect(withAuthHeader("abc", { "X-Test": "1" })).toEqual({
      "X-Test": "1",
      Authorization: "Bearer abc",
    });
  });
});

describe("auth cookie helpers", () => {
  it("sets HttpOnly, SameSite=lax, Path=/, Secure (prod only), and minimum Max-Age", () => {
    (process.env as Record<string, string | undefined>).NODE_ENV = "production";
    const prodRes = NextResponse.json({ ok: true });
    setAuthCookie(prodRes, "secret-token", 10);

    const prodHeader = prodRes.headers.get("set-cookie") ?? "";
    expect(prodHeader).toContain(`${AUTH_COOKIE_NAME}=secret-token`);
    expect(prodHeader).toContain("HttpOnly");
    expect(prodHeader).toContain("SameSite=lax");
    expect(prodHeader).toContain("Path=/");
    expect(prodHeader).toContain("Max-Age=60");
    expect(prodHeader).toContain("Secure");

    (process.env as Record<string, string | undefined>).NODE_ENV = "development";
    const devRes = NextResponse.json({ ok: true });
    setAuthCookie(devRes, "secret-token", 3600);

    const devHeader = devRes.headers.get("set-cookie") ?? "";
    expect(devHeader).toContain("Max-Age=3600");
    expect(devHeader).not.toContain("Secure");
  });

  it("clears auth cookie with Max-Age=0 and preserved security attributes", () => {
    (process.env as Record<string, string | undefined>).NODE_ENV = "production";
    const res = NextResponse.json({ ok: true });
    clearAuthCookie(res);

    const header = res.headers.get("set-cookie") ?? "";
    expect(header).toContain(`${AUTH_COOKIE_NAME}=;`);
    expect(header).toContain("Max-Age=0");
    expect(header).toContain("HttpOnly");
    expect(header).toContain("SameSite=lax");
    expect(header).toContain("Path=/");
    expect(header).toContain("Secure");
  });
});

describe("backendErrorResponse and readJsonBody", () => {
  it("returns 502 with error message and optional extra fields", async () => {
    const res = backendErrorResponse(new Error("socket hang up"), { authenticated: false });
    expect(res.status).toBe(502);
    await expect(res.json()).resolves.toEqual({
      ok: false,
      authenticated: false,
      error: "backend request failed: socket hang up",
    });

    const nonErrorRes = backendErrorResponse("boom");
    expect(nonErrorRes.status).toBe(502);
    await expect(nonErrorRes.json()).resolves.toEqual({
      ok: false,
      error: "backend request failed: network error",
    });
  });

  it("parses JSON body and falls back to empty object on malformed input", async () => {
    const validReq = new NextRequest("http://localhost/api/actions/run", {
      method: "POST",
      body: JSON.stringify({ pane_id: "%1" }),
      headers: { "Content-Type": "application/json" },
    });
    await expect(readJsonBody(validReq)).resolves.toEqual({ pane_id: "%1" });

    const invalidReq = new NextRequest("http://localhost/api/actions/run", {
      method: "POST",
      body: "{bad-json",
      headers: { "Content-Type": "application/json" },
    });
    await expect(readJsonBody(invalidReq)).resolves.toEqual({});
  });
});

describe("proxyToBackend", () => {
  it("proxies GET requests with Bearer token and forwards status and content-type", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response('{"ok":true}', {
        status: 200,
        headers: { "content-type": "application/json; charset=utf-8" },
      })
    );
    vi.stubGlobal("fetch", fetchMock);

    const req = new NextRequest("http://localhost/api/snapshot", {
      headers: { cookie: `${AUTH_COOKIE_NAME}=tok-abc` },
    });
    const res = await proxyToBackend(req, "/api/snapshot");

    expect(fetchMock).toHaveBeenCalledWith(`${BACKEND_API_BASE}/api/snapshot`, {
      cache: "no-store",
      headers: { Authorization: "Bearer tok-abc" },
    });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/json; charset=utf-8");
    await expect(res.text()).resolves.toBe('{"ok":true}');
  });

  it("forwards If-None-Match and passes a 304 through with its ETag and no body", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response(null, { status: 304, headers: { ETag: 'W/"abc"' } }));
    vi.stubGlobal("fetch", fetchMock);

    const req = new NextRequest("http://localhost/api/snapshot", {
      headers: { cookie: `${AUTH_COOKIE_NAME}=tok-abc`, "If-None-Match": 'W/"abc"' },
    });
    const res = await proxyToBackend(req, "/api/snapshot");

    expect(fetchMock).toHaveBeenCalledWith(`${BACKEND_API_BASE}/api/snapshot`, {
      cache: "no-store",
      headers: { Authorization: "Bearer tok-abc", "If-None-Match": 'W/"abc"' },
    });
    expect(res.status).toBe(304);
    expect(res.headers.get("etag")).toBe('W/"abc"');
    expect(res.body).toBeNull();
  });

  it("propagates the backend ETag on 200 responses", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response("{}", { status: 200, headers: { ETag: 'W/"abc"' } }))
    );

    const res = await proxyToBackend(new NextRequest("http://localhost/api/snapshot"), "/api/snapshot");

    expect(res.status).toBe(200);
    expect(res.headers.get("etag")).toBe('W/"abc"');
  });

  it("proxies POST requests with JSON body and defaults missing content-type", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('{"returncode":0}', { status: 201 }));
    vi.stubGlobal("fetch", fetchMock);

    const req = new NextRequest("http://localhost/api/actions/run", {
      method: "POST",
      headers: { cookie: `${AUTH_COOKIE_NAME}=tok-post` },
    });
    const res = await proxyToBackend(req, "/api/actions/run", {
      method: "POST",
      body: { pane_id: "%2" },
    });

    expect(fetchMock).toHaveBeenCalledWith(`${BACKEND_API_BASE}/api/actions/run`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer tok-post",
      },
      body: JSON.stringify({ pane_id: "%2" }),
      cache: "no-store",
    });
    expect(res.status).toBe(201);
    expect(res.headers.get("content-type")).toBe("text/plain;charset=UTF-8");
  });

  it("returns 502 JSON error when backend fetch throws", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("connect ECONNREFUSED")));

    const req = new NextRequest("http://localhost/api/snapshot");
    const res = await proxyToBackend(req, "/api/snapshot");

    expect(res.status).toBe(502);
    await expect(res.json()).resolves.toEqual({
      ok: false,
      error: "backend request failed: connect ECONNREFUSED",
    });
  });
});
