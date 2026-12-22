// @vitest-environment node
import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AUTH_COOKIE_NAME, BACKEND_API_BASE } from "../_shared";
import { GET } from "./route";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("GET /api/directories route handler", () => {
  it("forwards path, include_hidden, and auth cookie as Bearer token", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          ok: true,
          path: "/workspace/my dir",
          parent: "/workspace",
          directories: [],
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      )
    );
    vi.stubGlobal("fetch", fetchMock);

    const req = new NextRequest(
      "http://localhost/api/directories?path=%2Fworkspace%2Fmy+dir&include_hidden=1&ignored=foo",
      {
        headers: { cookie: `${AUTH_COOKIE_NAME}=tok-abc` },
      }
    );

    const res = await GET(req);

    expect(res.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledWith(
      `${BACKEND_API_BASE}/api/directories?path=%2Fworkspace%2Fmy+dir&include_hidden=1`,
      {
        cache: "no-store",
        headers: { Authorization: "Bearer tok-abc" },
      }
    );
    await expect(res.json()).resolves.toEqual({
      ok: true,
      path: "/workspace/my dir",
      parent: "/workspace",
      directories: [],
    });
  });

  it("omits query string when no recognized query params are given", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ ok: false, error: "unauthorized" }), {
        status: 401,
        headers: { "content-type": "application/json" },
      })
    );
    vi.stubGlobal("fetch", fetchMock);

    const req = new NextRequest("http://localhost/api/directories");
    const res = await GET(req);

    expect(res.status).toBe(401);
    expect(fetchMock).toHaveBeenCalledWith(`${BACKEND_API_BASE}/api/directories`, {
      cache: "no-store",
      headers: {},
    });
  });
});
