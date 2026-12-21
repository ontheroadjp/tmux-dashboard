import { NextRequest, NextResponse } from "next/server";
import { backendUrl, clearAuthCookie, getAuthToken, withAuthHeader } from "../../_shared";

export async function POST(req: NextRequest) {
  const token = getAuthToken(req);
  const url = backendUrl("/api/auth/logout");

  try {
    if (token) {
      await fetch(url, {
        method: "POST",
        headers: withAuthHeader(token),
        cache: "no-store",
      });
    }
  } catch {
    // noop: cookie clear is the source of truth for frontend session.
  }

  const response = NextResponse.json({ ok: true });
  clearAuthCookie(response);
  return response;
}
