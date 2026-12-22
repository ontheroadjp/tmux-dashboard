import { NextRequest } from "next/server";
import { proxyToBackend } from "../_shared";

export async function GET(req: NextRequest) {
  const params = new URLSearchParams();
  const path = req.nextUrl.searchParams.get("path");
  const includeHidden = req.nextUrl.searchParams.get("include_hidden");

  if (path !== null) {
    params.set("path", path);
  }
  if (includeHidden !== null) {
    params.set("include_hidden", includeHidden);
  }

  const query = params.toString();
  const targetPath = query ? `/api/directories?${query}` : "/api/directories";
  return proxyToBackend(req, targetPath);
}
