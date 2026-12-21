import { NextRequest, NextResponse } from "next/server";
import { proxyToBackend, readJsonBody } from "../../_shared";

export async function POST(req: NextRequest, { params }: { params: Promise<{ action: string }> }) {
  const { action } = await params;
  const payload = await readJsonBody(req);
  return proxyToBackend(req, `/api/actions/${action}`, { method: "POST", body: payload });
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 204 });
}
