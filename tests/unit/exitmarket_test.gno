package exitmarket

import (
	"chain"
	"chain/banker"
	"chain/runtime"
	"fmt"
	"strings"
	"testing"
	"time"
)

var (
	alice = address("g125em6arxsnj49vx35f0n0z34putv5ty3376fg5")
	bob   = address("g1juz2yxmdsa6audkp6ep9vfv80c8p5u76e03vvh")
)

func resetState() {
	listings = make(map[int64]Listing)
	lastListingID = 0
	positions = make(map[int64]Position)
	claims = make(map[int64]Claim)
	lastPositionID = 0
	lastClaimID = 0
	outstandingPrincipal = 0
	testing.SetOriginSend(nil)
	testing.SetOriginSpend(nil)
}

// Unit tests explicitly simulate the bank keeper crediting a MsgCall's send.
// This is NOT a substitute for real MsgCall/rollback integration tests.
func attachDeposit(amount int64) {
	testing.SetOriginSpend(nil) // Each simulated deposit/purchase is a new message.
	coins := chain.Coins{{Denom, amount}}
	testing.IssueCoins(chain.PackageAddress(RealmPath), coins)
	testing.SetOriginSend(coins)
}

func expectPanic(t *testing.T, want string, action func()) {
	rec := revive(action)
	if rec == nil {
		t.Fatalf("expected panic containing %q", want)
	}
	if !strings.Contains(fmt.Sprint(rec), want) {
		t.Fatalf("expected panic containing %q, got %v", want, rec)
	}
}

// revive catches crossing-call panics; ordinary same-realm query panics use
// recover. Keep both paths so the tests exercise the VM's actual semantics.
func expectQueryPanic(t *testing.T, want string, action func()) {
	defer func() {
		rec := recover()
		if rec == nil || !strings.Contains(fmt.Sprint(rec), want) {
			t.Fatalf("expected query panic containing %q, got %v", want, rec)
		}
	}()
	action()
}

func TestDepositAndRedemptionAtMaturity(cur realm, t *testing.T) {
	resetState()
	testing.SetRealm(testing.NewUserRealm(alice))
	before := EscrowBalance()
	attachDeposit(100000000)
	maturity := time.Now().Unix() + 10
	id := CreateLock(cross(cur), maturity)
	c := GetClaim(id)
	p := GetPosition(c.PositionID)
	if id != 1 || c.Owner != alice || c.Status != ClaimActive || c.RemainingAmount != 100000000 ||
		p.OriginalAmount != 100000000 || p.Creator != alice || p.Maturity != maturity {
		t.Fatal("deposit records do not match received funds and caller")
	}
	if OutstandingPrincipal() != 100000000 || EscrowBalance()-before != 100000000 {
		t.Fatal("deposit is not escrowed")
	}
	testing.SetOriginSend(nil)
	expectPanic(t, "has not matured", func() { Redeem(cross(cur), id) })
	if GetClaim(id).RemainingAmount != 100000000 || OutstandingPrincipal() != 100000000 {
		t.Fatal("early redemption changed accounting")
	}
	ctx := testing.GetContext()
	ctx.Time = time.Unix(maturity, 0)
	testing.SetContext(ctx)
	ownerBefore := banker.NewReadonlyBanker().GetCoin(alice, Denom)
	if Redeem(cross(cur), id) != 100000000 {
		t.Fatal("incorrect redemption amount")
	}
	if banker.NewReadonlyBanker().GetCoin(alice, Denom)-ownerBefore != 100000000 || EscrowBalance() != before {
		t.Fatal("redemption payout does not reconcile")
	}
	if OutstandingPrincipal() != 0 || GetClaim(id).RemainingAmount != 0 || GetClaim(id).Status != ClaimRedeemed {
		t.Fatal("claim not closed")
	}
	expectPanic(t, "already redeemed", func() { Redeem(cross(cur), id) })
}

func TestRejectInvalidPaymentsAndMaturity(cur realm, t *testing.T) {
	resetState()
	testing.SetRealm(testing.NewUserRealm(alice))
	for _, coins := range []chain.Coins{
		nil, {{Denom, 0}}, {{Denom, -1}}, {{"other", 1}}, {{"other", 1}, {Denom, 1}},
	} {
		testing.SetOriginSend(coins)
		expectPanic(t, "positive ugnot", func() { CreateLock(cross(cur), time.Now().Unix()+10) })
	}
	attachDeposit(1)
	for _, maturity := range []int64{-1, 0, time.Now().Unix() - 1, time.Now().Unix()} {
		expectPanic(t, "future", func() { CreateLock(cross(cur), maturity) })
	}
	if lastClaimID != 0 || lastPositionID != 0 || OutstandingPrincipal() != 0 {
		t.Fatal("invalid deposits created records")
	}
}

func TestUnauthorizedAndPaidRedemption(cur realm, t *testing.T) {
	resetState()
	testing.SetRealm(testing.NewUserRealm(alice))
	attachDeposit(7)
	id := CreateLock(cross(cur), time.Now().Unix()+1)
	ctx := testing.GetContext()
	ctx.Time = ctx.Time.Add(time.Second)
	testing.SetContext(ctx)
	testing.SetOriginSend(nil)
	testing.SetRealm(testing.NewUserRealm(bob))
	expectPanic(t, "current owner", func() { Redeem(cross(cur), id) })
	testing.SetRealm(testing.NewUserRealm(alice))
	testing.SetOriginSend(chain.Coins{{Denom, 1}})
	expectPanic(t, "does not accept payment", func() { Redeem(cross(cur), id) })
	if GetClaim(id).RemainingAmount != 7 || OutstandingPrincipal() != 7 {
		t.Fatal("rejected redemption changed accounting")
	}
}

func TestRejectIntermediaryAndMsgRun(cur realm, t *testing.T) {
	resetState()
	attachDeposit(5)
	testing.SetRealm(testing.NewCodeRealm("gno.land/r/attacker/proxy"))
	expectPanic(t, "directly by a wallet", func() { CreateLock(cross(cur), time.Now().Unix()+10) })
	// NewCodeRealm intentionally only accepts /r/ paths; SetRealm also accepts
	// a runtime descriptor for the ephemeral MsgRun caller shape.
	testing.SetRealm(runtime.NewRealm(alice, "gno.land/e/"+alice.String()+"/run"))
	expectPanic(t, "directly by a wallet", func() { CreateLock(cross(cur), time.Now().Unix()+10) })
	if OutstandingPrincipal() != 0 || lastClaimID != 0 {
		t.Fatal("intermediary created an unbacked claim")
	}
}

func TestMultipleOwnersAndBoundedQueries(cur realm, t *testing.T) {
	resetState()
	testing.SetRealm(testing.NewUserRealm(alice))
	for i := 0; i < 3; i++ {
		if i == 1 {
			testing.SetRealm(testing.NewUserRealm(bob))
		}
		attachDeposit(int64(i + 1))
		CreateLock(cross(cur), time.Now().Unix()+10)
	}
	page := ListClaims(0, 2)
	if len(page) != 2 || page[0].ID != 1 || page[1].ID != 2 || page[1].Owner != bob {
		t.Fatal("incorrect first page")
	}
	next := ListClaims(page[1].ID, 2)
	if len(next) != 1 || next[0].ID != 3 || len(ListClaims(3, 2)) != 0 || len(ListClaims(maxInt64, 1)) != 0 {
		t.Fatal("incorrect cursor pagination")
	}
	page[0].RemainingAmount = 999
	p := GetPosition(1)
	p.OriginalAmount = 999
	if GetClaim(1).RemainingAmount != 1 || GetPosition(1).OriginalAmount != 1 {
		t.Fatal("query exposed state")
	}
	expectQueryPanic(t, "nonnegative", func() { ListClaims(-1, 1) })
	expectQueryPanic(t, "between 1 and 100", func() { ListClaims(0, 0) })
	expectQueryPanic(t, "between 1 and 100", func() { ListClaims(0, 101) })
	expectQueryPanic(t, "claim not found", func() { GetClaim(99) })
	expectQueryPanic(t, "position not found", func() { GetPosition(99) })
	if OutstandingPrincipal() != 6 {
		t.Fatal("multiple deposits do not conserve principal")
	}
	if !strings.Contains(Render(""), "6 ugnot") || !strings.Contains(Render("unknown"), "Unknown path") {
		t.Fatal("realm rendering is incorrect")
	}
}

func TestOverflowAndReservations(cur realm, t *testing.T) {
	resetState()
	testing.SetRealm(testing.NewUserRealm(alice))
	testing.SetOriginSend(chain.Coins{{Denom, 1}})
	outstandingPrincipal = maxInt64
	expectPanic(t, "principal overflow", func() { CreateLock(cross(cur), time.Now().Unix()+10) })
	outstandingPrincipal = 0
	lastClaimID = maxInt64
	expectPanic(t, "ID space exhausted", func() { CreateLock(cross(cur), time.Now().Unix()+10) })
	lastClaimID = 0
	lastPositionID = maxInt64
	expectPanic(t, "ID space exhausted", func() { CreateLock(cross(cur), time.Now().Unix()+10) })
	lastPositionID = 0
	attachDeposit(4)
	id := CreateLock(cross(cur), time.Now().Unix()+1)
	c := claims[id]
	c.ReservedAmount = 1
	claims[id] = c
	ctx := testing.GetContext()
	ctx.Time = ctx.Time.Add(time.Second)
	testing.SetContext(ctx)
	testing.SetOriginSend(nil)
	expectPanic(t, "release claim reservations", func() { Redeem(cross(cur), id) })
	if OutstandingPrincipal() != 4 {
		t.Fatal("reserved claim was redeemed")
	}
}

func TestUnbackedDepositRejected(cur realm, t *testing.T) {
	resetState()
	testing.SetRealm(testing.NewUserRealm(alice))
	testing.SetOriginSend(chain.Coins{{Denom, EscrowBalance() + 1}})
	expectPanic(t, "not backed by escrow", func() { CreateLock(cross(cur), time.Now().Unix()+10) })
	if OutstandingPrincipal() != 0 || lastClaimID != 0 {
		t.Fatal("unbacked deposit created a claim")
	}
}
