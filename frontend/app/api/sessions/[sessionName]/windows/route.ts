import { NextRequest } from "next/server";
import { proxyToBackend } from "../../../_shared";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ sessionName: string }> }
) {
  const { sessionName } = await params;
  return proxyToBackend(req, `/api/sessions/${encodeURIComponent(sessionName)}/windows`);
}
