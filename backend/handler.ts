import "server-only";
import { snapshot, transaction } from "./rpc.ts";
import { history } from "./history.ts";
import { accountAddress, integer, RequestError } from "./validation.ts";

export async function handleChainRequest(params: URLSearchParams) {
  try {
    const hash = params.get("hash");
    if (hash) return Response.json(await transaction(hash));
    const account = params.get("account");
    if (account && !accountAddress(account))
      throw new RequestError("Invalid account address.");
    if (params.get("history") === "1") {
      if (!account) throw new RequestError("A wallet address is required.");
      return Response.json(await history(account, params.get("before")));
    }
    for (const name of ["claims", "listings"]) {
      if (!integer(params.get(name) ?? "0"))
        throw new RequestError("Invalid page cursor.");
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
      { status: error instanceof RequestError ? 400 : 502 },
    );
  }
}
