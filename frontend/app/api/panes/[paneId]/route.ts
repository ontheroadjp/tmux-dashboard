import { NextRequest } from "next/server";
import { proxyToBackend } from "../../_shared";

export async function GET(req: NextRequest, { params }: { params: Promise<{ paneId: string }> }) {
  const { paneId } = await params;
  return proxyToBackend(req, `/api/panes/${encodeURIComponent(paneId)}`);
}
