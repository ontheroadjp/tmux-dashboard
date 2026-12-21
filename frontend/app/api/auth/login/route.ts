import { NextRequest, NextResponse } from "next/server";
import {
  backendErrorResponse,
  backendUrl,
  DEFAULT_AUTH_MAX_AGE_SECONDS,
  readJsonBody,
  setAuthCookie,
} from "../../_shared";

export async function POST(req: NextRequest) {
  const url = backendUrl("/api/auth/login");
  const forwardedFor = req.headers.get("x-forwarded-for");
  const realIp = req.headers.get("x-real-ip");
  const payload = await readJsonBody(req);

  try {
    const resp = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(forwardedFor ? { "X-Forwarded-For": forwardedFor } : {}),
        ...(realIp ? { "X-Real-IP": realIp } : {}),
      },
      body: JSON.stringify(payload),
      cache: "no-store",
    });

    const json = (await resp.json().catch(() => ({}))) as {
      ok?: boolean;
      token?: string;
      user?: string;
      expires_in?: number;
      error?: string;
    };

    if (!resp.ok || !json.token) {
      return NextResponse.json(
        { ok: false, error: json.error ?? "login failed" },
        { status: resp.status || 401 }
      );
    }

    const expiresIn = json.expires_in ?? DEFAULT_AUTH_MAX_AGE_SECONDS;
    const response = NextResponse.json({
      ok: true,
      user: json.user ?? "",
      expires_in: expiresIn,
    });

    setAuthCookie(response, json.token, expiresIn);

    return response;
  } catch (error) {
    return backendErrorResponse(error);
  }
}
