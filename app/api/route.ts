import { handleChainRequest } from "@/backend/handler";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// A snapshot makes three sequential RPC rounds, each with a 12-second timeout.
export const maxDuration = 60;

export async function GET(request: Request) {
  return handleChainRequest(new URL(request.url).searchParams);
}
