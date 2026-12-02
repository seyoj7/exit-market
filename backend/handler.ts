import "server-only";
import { snapshot, transaction } from "./rpc.ts";

export async function handleChainRequest(params: URLSearchParams) {
  try {
    const hash = params.get("hash");
    if (hash) return Response.json(await transaction(hash));
    const account = params.get("account");
    if (account && !/^g1[023456789acdefghjklmnpqrstuvwxyz]{38}$/.test(account))
      return Response.json(
        { error: "Invalid account address." },
        { status: 400 },
      );
    return Response.json(
      await snapshot(
        account,
        params.get("claims") ?? "0",
        params.get("listings") ?? "0",
      ),
    );
  } catch (error) {
    return Response.json(
      {
        error:
          error instanceof Error ? error.message : "Unable to query testnet.",
      },
      { status: 502 },
    );
  }
}
