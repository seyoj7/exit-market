import { handleChainRequest } from "@/backend/handler";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return handleChainRequest(new URL(request.url).searchParams);
}
