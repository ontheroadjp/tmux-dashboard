// @vitest-environment node
import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AUTH_COOKIE_NAME, BACKEND_API_BASE } from "../_shared";
import { GET } from "./route";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("GET /api/agents route handler", () => {
  it("forwards auth cookie as Bearer token and ETag headers", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          ok: true,
          tmux: { available: true, running: true, error: "" },
          history: { status: "available", max_messages_per_pane: 10 },
          panes: [],
        }),
        { status: 200, headers: { "content-type": "application/json", ETag: 'W/"abc"' } }
      )
    );
    vi.stubGlobal("fetch", fetchMock);

    const req = new NextRequest("http://localhost/api/agents", {
      headers: {
        cookie: `${AUTH_COOKIE_NAME}=tok-agents`,
        "if-none-match": 'W/"prev"',
      },
    });

    const res = await GET(req);

    expect(res.status).toBe(200);
    expect(res.headers.get("etag")).toBe('W/"abc"');
    expect(fetchMock).toHaveBeenCalledWith(`${BACKEND_API_BASE}/api/agents`, {
      cache: "no-store",
      headers: {
        Authorization: "Bearer tok-agents",
        "If-None-Match": 'W/"prev"',
      },
    });
  });

  it("passes through 304 Not Modified and 401 unauthorized responses", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 304, headers: { ETag: 'W/"same"' } }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ ok: false, error: "unauthorized" }), {
          status: 401,
          headers: { "content-type": "application/json" },
        })
      );
    vi.stubGlobal("fetch", fetchMock);

    const cachedRes = await GET(
      new NextRequest("http://localhost/api/agents", {
        headers: { cookie: `${AUTH_COOKIE_NAME}=tok`, "if-none-match": 'W/"same"' },
      })
    );
    expect(cachedRes.status).toBe(304);
    expect(cachedRes.headers.get("etag")).toBe('W/"same"');

    const unauthRes = await GET(new NextRequest("http://localhost/api/agents"));
    expect(unauthRes.status).toBe(401);
    await expect(unauthRes.json()).resolves.toEqual({ ok: false, error: "unauthorized" });
  });
});
