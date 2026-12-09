# ExitMarket

**Sell the claim. Keep the original maturity.**

ExitMarket is a marketplace for transferable, time-locked GNOT claims on Gno.land. Lock tokens until a chosen date, sell all or part of your claim, or buy someone else's claim at a discount. The tokens stay in escrow while ownership changes, and the current claim owner can redeem them at maturity.

## Why ExitMarket

Time-locked tokens cannot be withdrawn before maturity. ExitMarket lets a holder sell their claim before that date, while the underlying deposit remains locked until maturity.

For example, Alice locks **100 GNOT** and lists a claim to **40 GNOT** for **36 GNOT**. Bob buys it, Alice receives 36 GNOT immediately, and Bob owns the claim to 40 GNOT. At maturity, Alice can redeem her remaining 60 GNOT and Bob can redeem his 40 GNOT.

The discount is agreed between buyer and seller. No new tokens or interest are created; the buyer's gross gain comes from paying less than the claim's face value.

This model could be useful for staking platforms with time-locked withdrawals: users could sell a transferable withdrawal claim to access liquidity while a buyer waits for redemption. Supporting those platforms would require integrations that preserve their custody, maturity, and redemption rules. The current implementation demonstrates the model with native GNOT locks in ExitMarket's own realm.

## How it works

1. **Connect your wallet.** Connect Adena on Onyx and obtain testnet GNOT from the faucet.
2. **Create a lock.** Choose an amount and duration. The realm receives the GNOT and creates your claim.
3. **List a claim.** Offer all or part of your unreserved claim at a fixed price no greater than its face amount.
4. **Buy a listing.** The buyer pays the exact asking price. Payment goes to the seller, and claim ownership transfers in the same transaction.
5. **Manage your claims.** Cancel unsold listings or release expired reservations before redemption.
6. **Redeem at maturity.** Each owner redeems their unreserved claim after the original maturity, enforced using chain time.

## Rules enforced on-chain

| Rule                  | Protection                                                                                       |
| --------------------- | ------------------------------------------------------------------------------------------------ |
| **Escrow backing**    | Deposits fund the claims; marketplace payments do not spend their backing principal.             |
| **Original maturity** | Buying or splitting a claim preserves its parent position's maturity.                            |
| **Ownership**         | Only the current owner can list or redeem a claim, and only the seller can cancel a listing.     |
| **Reservation**       | Listed principal is reserved so it cannot be overlisted or redeemed while offered for sale.      |
| **Price bounds**      | Listing amounts and prices must be positive; asking prices cannot exceed the listed face amount. |
| **Exact payment**     | A purchase requires the exact native GNOT payment and rejects self-purchases.                    |
| **Expiry**            | Matured claims cannot be newly listed or bought. Expired reservations can be released.           |
| **Single settlement** | Closed listings cannot be bought again, and redeemed claims cannot pay out twice.                |

Partial purchases create a buyer-owned claim and reduce the seller's remaining claim. Full purchases transfer the existing claim. Transaction failure must leave payment, ownership, and reservations unchanged; the local chain tests cover rollback scenarios.

## Inside the app

| Page              | Experience                                                                                                               |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------ |
| **Overview**      | Learn the lock, transfer, and redemption flow.                                                                           |
| **Marketplace**   | Browse listings, filter by maturity and minimum discount, compare pricing, and buy claims.                               |
| **My claims**     | View active, reserved, and redeemable principal; list claims, cancel listings, release expired reservations, and redeem. |
| **Create a lock** | Choose principal and duration, preview estimated maturity, and approve the deposit in Adena.                             |
| **Activity**      | Review wallet requests and indexed transaction history, including incoming claim sales and confirmation status.          |

The app waits for successful chain execution before reporting a transaction as confirmed. A wallet signature or transaction hash alone is not treated as success. Historical activity comes from the Onyx indexer and can lag behind recent transactions.

## Pricing you can inspect

| Metric           | Calculation                                           |
| ---------------- | ----------------------------------------------------- |
| **Face value**   | GNOT redeemable through the listed claim at maturity. |
| **Asking price** | GNOT paid to the seller to acquire that claim.        |
| **Discount**     | `(face value − asking price) / face value × 100`      |
| **Gross gain**   | `face value − asking price`                           |
| **Gross return** | `(face value − asking price) / asking price × 100`    |

All figures are before gas and storage costs. Returns are not annualized. Amounts use integer `ugnot` arithmetic, and displayed percentages truncate toward zero to two decimal places. Equal-price listings have a 0% discount. Filters apply to the loaded listing page.

## Architecture

```mermaid
flowchart LR
    User[User] --> App[Next.js application]
    App --> Wallet[Adena wallet]
    Wallet -->|Signed transactions| Realm[ExitMarket Gno realm]
    App -->|Read requests| API[Next.js Node.js API]
    API -->|Balances, claims, listings, confirmations| RPC[Onyx RPC]
    API -->|Transaction history| Indexer[Onyx indexer]
    RPC --> Realm
    Realm --> Escrow[Native GNOT escrow]
```

The browser connects to Adena for signing. The server API reads chain state and transaction history, validates upstream responses, and returns data to the UI. Snapshot reads are pinned to one block so balances, claims, listings, and escrow accounting can be compared consistently.

The realm holds deposited GNOT and enforces ownership, reservations, settlement, and maturity. There is no application database. Pending wallet requests are tracked locally in the browser; indexed history supplies transactions from previous sessions. Wallet keys and seed phrases are never required by the application server.

## Built with

| Layer             | Technology                                                         |
| ----------------- | ------------------------------------------------------------------ |
| Smart contract    | Gno realm with native GNOT escrow                                  |
| Application       | Next.js App Router, React, TypeScript                              |
| Wallet connection | Adena                                                              |
| Server API        | Next.js route handler, Node.js                                     |
| Chain reads       | Onyx JSON-RPC                                                      |
| History           | Onyx GraphQL indexer                                               |
| Hosting           | Vercel                                                             |
| Network           | Onyx testnet, chain ID `onyx-1`                                    |
| Token             | Native testnet GNOT, accounted for in `ugnot` (six decimal places) |

## Testnet deployment

| Item        | Reference                                                           |
| ----------- | ------------------------------------------------------------------- |
| Application | [exitmarket-gno.vercel.app](https://exitmarket-gno.vercel.app)      |
| Realm path  | `gno.land/r/g1y0pe2z3qpyk86yxk9hv8a6gkeu0dqcdqjp8v2a/v2/exitmarket` |
| RPC         | `https://rpc.onyx.testnets.gno.land:443`                            |
| Indexer     | `https://indexer.onyx.testnets.gno.land/graphql/query`              |

Claims and funds from the previous realm remain at `gno.land/r/g1f2wn5rtnpk9gwfq4mnchd9ma9cpufywu8x6reu/exitmarket`. They do not migrate when the app's configured realm changes.

## Current scope

ExitMarket supports native testnet GNOT locks and fixed-price full or partial claim sales within its own realm. It does not wrap external DeFi positions or provide lending, staking, interest, price feeds, or guaranteed fiat returns.
