import "server-only";
import { snapshot, transaction } from "./rpc.ts";
import { history } from "./history.ts";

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
    if (params.get("history") === "1") {
      if (!account)
        return Response.json(
          { error: "A wallet address is required." },
          { status: 400 },
        );
      const cursor = params.get("before");
      const parts = cursor?.split(":").map(Number);
      if (
        cursor &&
        (!/^\d{1,10}:\d{1,10}$/.test(cursor) ||
          !parts ||
          parts[0] < 1 ||
          parts.some((part) => part > 2147483647))
      )
        return Response.json(
          { error: "Invalid history cursor." },
          { status: 400 },
        );
      return Response.json(await history(account, cursor));
    }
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
