import { NextRequest } from "next/server";
import { proxyToBackend } from "../_shared";

export async function GET(req: NextRequest) {
  return proxyToBackend(req, "/api/snapshot");
}
