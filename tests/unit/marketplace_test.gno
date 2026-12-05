package exitmarket

import (
	"chain"
	"chain/banker"
	"testing"
	"time"
)

func checkConservation(t *testing.T) {
	var sum int64
	for _, c := range ListClaims(0, 100) {
		if c.ReservedAmount < 0 || c.ReservedAmount > c.RemainingAmount {
			t.Fatal("invalid reservation")
		}
		sum += c.RemainingAmount
	}
	if sum != OutstandingPrincipal() || EscrowBalance() < sum {
		t.Fatal("principal conservation failed")
	}
}

func TestPartialAndFullSale(cur realm, t *testing.T) {
	resetState()
	testing.SetRealm(testing.NewUserRealm(alice))
	base := EscrowBalance()
	attachDeposit(100)
	maturity := time.Now().Unix() + 100
	CreateLock(cross(cur), maturity)
	testing.SetOriginSend(nil)
	listing := CreateListing(cross(cur), 1, 40, 36)
	if GetClaim(1).ReservedAmount != 40 {
		t.Fatal("listing did not reserve principal")
	}
	sellerBefore := banker.NewReadonlyBanker().GetCoin(alice, Denom)
	testing.SetRealm(testing.NewUserRealm(bob))
	attachDeposit(36)
	child := BuyListing(cross(cur), listing)
	if child != 2 || GetClaim(child).Owner != bob || GetClaim(child).RemainingAmount != 40 ||
		GetClaim(1).RemainingAmount != 60 || GetClaim(1).ReservedAmount != 0 ||
		GetPosition(GetClaim(child).PositionID).Maturity != maturity {
		t.Fatal("partial sale split is incorrect")
	}
	if banker.NewReadonlyBanker().GetCoin(alice, Denom)-sellerBefore != 36 || EscrowBalance()-base != 100 {
		t.Fatal("sale proceeds reduced principal or missed seller")
	}
	if GetListing(listing).Status != ListingSold || GetListing(listing).BuyerClaimID != child {
		t.Fatal("sale not recorded")
	}
	testing.SetOriginSend(nil)
	testing.SetRealm(testing.NewUserRealm(alice))
	listing = CreateListing(cross(cur), 1, 60, 55)
	testing.SetRealm(testing.NewUserRealm(bob))
	attachDeposit(55)
	if BuyListing(cross(cur), listing) != 1 || GetClaim(1).Owner != bob || lastClaimID != 2 {
		t.Fatal("full sale must transfer existing claim")
	}
	checkConservation(t)
	testing.SetOriginSend(nil)
	ctx := testing.GetContext()
	ctx.Time = time.Unix(maturity, 0)
	testing.SetContext(ctx)
	if Redeem(cross(cur), 1)+Redeem(cross(cur), 2) != 100 || EscrowBalance() != base {
		t.Fatal("buyer cannot redeem exact purchased principal")
	}
	checkConservation(t)
}

func TestListingGuardsAndReservations(cur realm, t *testing.T) {
	resetState()
	testing.SetRealm(testing.NewUserRealm(alice))
	attachDeposit(100)
	CreateLock(cross(cur), time.Now().Unix()+100)
	testing.SetOriginSend(nil)
	for _, amount := range []int64{-1, 0, 101} {
		expectPanic(t, "available claim principal", func() { CreateListing(cross(cur), 1, amount, 1) })
	}
	expectPanic(t, "price must be positive", func() { CreateListing(cross(cur), 1, 1, 0) })
	first := CreateListing(cross(cur), 1, 40, 36)
	second := CreateListing(cross(cur), 1, 60, 50)
	expectPanic(t, "available claim principal", func() { CreateListing(cross(cur), 1, 1, 1) })
	testing.SetRealm(testing.NewUserRealm(bob))
	expectPanic(t, "current owner", func() { CreateListing(cross(cur), 1, 1, 1) })
	expectPanic(t, "only the seller", func() { CancelListing(cross(cur), first) })
	expectPanic(t, "has not expired", func() { ExpireListing(cross(cur), first) })
	testing.SetRealm(testing.NewUserRealm(alice))
	expectPanic(t, "own listing", func() { BuyListing(cross(cur), first) })
	CancelListing(cross(cur), first)
	if GetClaim(1).ReservedAmount != 60 {
		t.Fatal("cancel released another listing's reservation")
	}
	expectPanic(t, "not active", func() { CancelListing(cross(cur), first) })
	CancelListing(cross(cur), second)
	if GetClaim(1).ReservedAmount != 0 {
		t.Fatal("reservations not released")
	}
	checkConservation(t)
}

func TestListingPriceBounds(cur realm, t *testing.T) {
	resetState()
	testing.SetRealm(testing.NewUserRealm(alice))
	attachDeposit(100)
	CreateLock(cross(cur), time.Now().Unix()+100)
	testing.SetOriginSend(nil)
	expectPanic(t, "cannot exceed claim face value", func() { CreateListing(cross(cur), 1, 50, 55) })
	if lastListingID != 0 || GetClaim(1).ReservedAmount != 0 {
		t.Fatal("premium listing changed reservations or allocated an ID")
	}
	CreateListing(cross(cur), 1, 50, 50) // A zero-percent discount is allowed.
	expectPanic(t, "cannot exceed claim face value", func() { CreateListing(cross(cur), 1, 1, 2) })
	if lastListingID != 1 || GetClaim(1).ReservedAmount != 50 || GetListing(1).Price != 50 {
		t.Fatal("rejected premium listing changed an existing listing")
	}
	CancelListing(cross(cur), 1)
	checkConservation(t)
}

func TestPurchasePaymentsAndDuplicate(cur realm, t *testing.T) {
	resetState()
	testing.SetRealm(testing.NewUserRealm(alice))
	attachDeposit(100)
	CreateLock(cross(cur), time.Now().Unix()+100)
	testing.SetOriginSend(nil)
	CreateListing(cross(cur), 1, 100, 90)
	testing.SetRealm(testing.NewUserRealm(bob))
	for _, amount := range []int64{89, 91} {
		testing.SetOriginSend(chain.Coins{{Denom, amount}})
		expectPanic(t, "exact listing price", func() { BuyListing(cross(cur), 1) })
	}
	for _, sent := range []chain.Coins{nil, {{"other", 90}}, {{"other", 1}, {Denom, 90}}} {
		testing.SetOriginSend(sent)
		expectPanic(t, "positive ugnot", func() { BuyListing(cross(cur), 1) })
	}
	attachDeposit(90)
	BuyListing(cross(cur), 1)
	expectPanic(t, "not active", func() { BuyListing(cross(cur), 1) })
	checkConservation(t)
}

func TestMaturityExpiryAndCancellation(cur realm, t *testing.T) {
	resetState()
	testing.SetRealm(testing.NewUserRealm(alice))
	attachDeposit(100)
	maturity := time.Now().Unix() + 10
	CreateLock(cross(cur), maturity)
	testing.SetOriginSend(nil)
	CreateListing(cross(cur), 1, 40, 36)
	CreateListing(cross(cur), 1, 60, 54)
	ctx := testing.GetContext()
	ctx.Time = time.Unix(maturity, 0)
	testing.SetContext(ctx)
	if GetListing(1).Status != ListingExpired {
		t.Fatal("query did not expose expiry")
	}
	expectPanic(t, "eligible for sale", func() { CreateListing(cross(cur), 1, 1, 1) })
	expectPanic(t, "release claim reservations", func() { Redeem(cross(cur), 1) })
	CancelListing(cross(cur), 1) // Cancellation remains available after maturity.
	testing.SetRealm(testing.NewUserRealm(bob))
	attachDeposit(54)
	expectPanic(t, "has expired", func() { BuyListing(cross(cur), 2) })
	testing.SetOriginSend(nil)
	ExpireListing(cross(cur), 2) // Anyone can clear expired reservations.
	expectPanic(t, "not active", func() { ExpireListing(cross(cur), 2) })
	testing.SetRealm(testing.NewUserRealm(alice))
	if Redeem(cross(cur), 1) != 100 {
		t.Fatal("expired listing stranded principal")
	}
	checkConservation(t)
}

func TestListingQueriesAndLimits(cur realm, t *testing.T) {
	resetState()
	testing.SetRealm(testing.NewUserRealm(alice))
	attachDeposit(10)
	CreateLock(cross(cur), time.Now().Unix()+100)
	testing.SetOriginSend(nil)
	CreateListing(cross(cur), 1, 2, 1)
	CreateListing(cross(cur), 1, 3, 2)
	page := GetListings(0, 1)
	if len(page) != 1 || page[0].ID != 1 || len(GetListings(1, 100)) != 1 || len(GetListings(maxInt64, 1)) != 0 {
		t.Fatal("bad listing pagination")
	}
	page[0].Price = 999
	if GetListing(1).Price != 1 {
		t.Fatal("query exposed stored listing")
	}
	expectQueryPanic(t, "listing not found", func() { GetListing(99) })
	expectQueryPanic(t, "nonnegative", func() { GetListings(-1, 1) })
	expectQueryPanic(t, "between 1 and 100", func() { GetListings(0, 101) })
	lastListingID = maxInt64
	expectPanic(t, "listing ID space", func() { CreateListing(cross(cur), 1, 1, 1) })
	lastListingID = 2
	testing.SetOriginSend(chain.Coins{{Denom, 1}})
	expectPanic(t, "does not accept payment", func() { CreateListing(cross(cur), 1, 1, 1) })
	testing.SetRealm(testing.NewUserRealm(bob))
	attachDeposit(1)
	lastClaimID = maxInt64
	expectPanic(t, "ID space exhausted", func() { BuyListing(cross(cur), 1) })
	lastClaimID = 1
	if GetListing(1).Status != ListingActive || GetClaim(1).ReservedAmount != 5 {
		t.Fatal("failed child allocation changed listing or reservations")
	}
	checkConservation(t)
}
