import { NextRequest, NextResponse } from "next/server";
import {
  backendErrorResponse,
  backendUrl,
  clearAuthCookie,
  getAuthToken,
  withAuthHeader,
} from "../../_shared";

export async function GET(req: NextRequest) {
  const token = getAuthToken(req);
  if (!token) {
    return NextResponse.json({ ok: false, authenticated: false, error: "unauthorized" }, { status: 401 });
  }

  const url = backendUrl("/api/auth/session");
  try {
    const resp = await fetch(url, {
      headers: withAuthHeader(token),
      cache: "no-store",
    });
    const json = (await resp.json().catch(() => ({}))) as {
      ok?: boolean;
      authenticated?: boolean;
      user?: string;
      error?: string;
    };

    if (!resp.ok) {
      const response = NextResponse.json(
        { ok: false, authenticated: false, error: json.error ?? "unauthorized" },
        { status: resp.status || 401 }
      );
      clearAuthCookie(response);
      return response;
    }

    return NextResponse.json({
      ok: true,
      authenticated: Boolean(json.authenticated),
      user: json.user ?? "",
    });
  } catch (error) {
    return backendErrorResponse(error, { authenticated: false });
  }
}
