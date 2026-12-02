export type Claim = {
  id: string;
  position: string;
  owner: string;
  amount: string;
  reserved: string;
  maturity: string;
  status: string;
};
export type Listing = {
  id: string;
  claim: string;
  seller: string;
  amount: string;
  price: string;
  maturity: string;
  status: string;
};
export type Snapshot = {
  height: string;
  time: string;
  balance: string | null;
  principal: string;
  escrow: string;
  claims: Claim[];
  listings: Listing[];
  claimsCursor: string;
  listingsCursor: string;
};
