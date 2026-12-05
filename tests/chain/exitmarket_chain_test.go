// This test runs inside the pinned official Gno integration package via
// tests/scripts/test-chain.mjs. Keys are random, in memory,
// and funded only by the isolated local genesis. No public network is contacted.
package integration

import (
	"context"
	"fmt"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/gnolang/gno/gno.land/pkg/gnoland"
	"github.com/gnolang/gno/gno.land/pkg/sdk/vm"
	"github.com/gnolang/gno/gnovm/pkg/gnoenv"
	gno "github.com/gnolang/gno/gnovm/pkg/gnolang"
	"github.com/gnolang/gno/tm2/pkg/amino"
	rpcclient "github.com/gnolang/gno/tm2/pkg/bft/rpc/client"
	ctypes "github.com/gnolang/gno/tm2/pkg/bft/rpc/core/types"
	"github.com/gnolang/gno/tm2/pkg/crypto"
	"github.com/gnolang/gno/tm2/pkg/crypto/secp256k1"
	"github.com/gnolang/gno/tm2/pkg/log"
	"github.com/gnolang/gno/tm2/pkg/std"
	"github.com/stretchr/testify/require"
)

const exitRealm = "gno.land/r/exitmarket/exitmarket"

func TestExitMarketChain(t *testing.T) {
	for _, restricted := range []bool{false, true} {
		t.Run(fmt.Sprintf("restricted_payout_%t", restricted), func(t *testing.T) {
			exitMarketChainScenario(t, restricted)
		})
	}
}

func exitMarketChainScenario(t *testing.T, restricted bool) {
	const principal int64 = 100_000_000
	const fee int64 = 1_000_000
	alice, bob, charlie := secp256k1.GenPrivKey(), secp256k1.GenPrivKey(), secp256k1.GenPrivKey()
	cfg := TestingMinimalNodeConfig(gnoenv.RootDir())
	cfg.TMConfig.Consensus.CreateEmptyBlocks = true
	gen := cfg.Genesis.AppState.(gnoland.GnoGenesisState)
	gen.Balances = []gnoland.Balance{
		{Address: alice.PubKey().Address(), Amount: std.MustParseCoins("1000000000000ugnot")},
		{Address: bob.PubKey().Address(), Amount: std.MustParseCoins("1000000000000ugnot")},
		{Address: charlie.PubKey().Address(), Amount: std.MustParseCoins("1000000000000ugnot")},
	}
	gen.Auth.Params.UnrestrictedAddrs = []crypto.Address{alice.PubKey().Address(), bob.PubKey().Address(), charlie.PubKey().Address()}
	gen.VM.Params.SysNamesPkgPath = "" // Isolated chain has no namespace registry.
	gen.VM.Params.SysCLAPkgPath = ""   // Isolated chain has no CLA realm.
	if restricted {
		// The users may deposit, but the realm is not whitelisted. Its native
		// bank payout must fail AFTER Redeem changes its Gno accounting.
		gen.Bank.Params.RestrictedDenoms = []string{"ugnot"}
	}
	cfg.Genesis.AppState = gen
	n, remote := TestingInMemoryNode(t, log.NewNoopLogger(), cfg)
	t.Cleanup(func() { require.NoError(t, n.Stop()) })
	cli, err := rpcclient.NewHTTPClient(remote)
	require.NoError(t, err)
	ctx, cancel := context.WithTimeout(context.Background(), 90*time.Second)
	defer cancel()

	query := func(path string, data []byte) []byte {
		t.Helper()
		res, err := cli.ABCIQuery(ctx, path, data)
		require.NoError(t, err)
		require.NoError(t, res.Response.Error, "%s: %s", path, res.Response.Log)
		return res.Response.Data
	}
	balance := func(addr crypto.Address) int64 {
		var coins std.Coins
		require.NoError(t, amino.UnmarshalJSON(query("bank/balances/"+addr.String(), nil), &coins))
		return coins.AmountOf("ugnot")
	}
	assertState := func(expr string) {
		t.Helper()
		out := string(query("vm/qeval", []byte(exitRealm+"."+expr)))
		require.Equal(t, "(true bool)", out, "state assertion %s", expr)
	}
	signed := func(key crypto.PrivKey, msgs ...std.Msg) []byte {
		t.Helper()
		acc := queryBaseAccount(t, cli, key.PubKey().Address())
		tx := std.Tx{Msgs: msgs, Fee: std.NewFee(200_000_000, std.NewCoin("ugnot", fee))}
		bytesToSign, err := tx.GetSignBytes(cfg.Genesis.ChainID, acc.AccountNumber, acc.Sequence)
		require.NoError(t, err)
		sig, err := key.Sign(bytesToSign)
		require.NoError(t, err)
		tx.Signatures = []std.Signature{{PubKey: key.PubKey(), Signature: sig}}
		return amino.MustMarshal(tx)
	}
	submit := func(key crypto.PrivKey, msgs ...std.Msg) *ctypes.ResultBroadcastTxCommit {
		t.Helper()
		res, err := cli.BroadcastTxCommit(ctx, signed(key, msgs...))
		require.NoError(t, err)
		require.NoError(t, res.CheckTx.Error, "CheckTx: %s", res.CheckTx.Log)
		t.Logf("local tx height=%d hash=%X success=%t", res.Height, res.Hash, res.DeliverTx.Error == nil)
		return res
	}
	call := func(key crypto.PrivKey, fn string, amount int64, args ...string) vm.MsgCall {
		var sent std.Coins
		if amount > 0 {
			sent = std.NewCoins(std.NewCoin("ugnot", amount))
		}
		return vm.MsgCall{Caller: key.PubKey().Address(), PkgPath: exitRealm,
			Func: fn, Args: args, Send: sent, MaxDeposit: std.MustParseCoins("1000000000ugnot")}
	}
	requireSuccess := func(res *ctypes.ResultBroadcastTxCommit) {
		t.Helper()
		require.NoError(t, res.DeliverTx.Error, "%s", res.DeliverTx.Log)
	}
	requireFailure := func(res *ctypes.ResultBroadcastTxCommit, reason string) {
		t.Helper()
		require.Error(t, res.DeliverTx.Error)
		require.Contains(t, res.DeliverTx.Log+res.DeliverTx.Error.Error(), reason)
	}

	// Deploy the exact production source, excluding all test files.
	source := os.Getenv("EXITMARKET_REALM_DIR")
	require.NotEmpty(t, source)
	entries, err := os.ReadDir(source)
	require.NoError(t, err)
	var files []*std.MemFile
	for _, entry := range entries {
		name := entry.Name()
		if name != "gnomod.toml" && (!strings.HasSuffix(name, ".gno") || strings.HasSuffix(name, "_test.gno")) {
			continue
		}
		body, err := os.ReadFile(filepath.Join(source, name))
		require.NoError(t, err)
		files = append(files, &std.MemFile{Name: name, Body: string(body)})
	}
	add := vm.NewMsgAddPackage(alice.PubKey().Address(), exitRealm, files)
	add.MaxDeposit = std.MustParseCoins("1000000000ugnot")
	requireSuccess(submit(alice, add))
	realmAddr := gno.DerivePkgCryptoAddr(exitRealm)
	storageAddr := gno.DeriveStorageDepositCryptoAddr(exitRealm)
	require.Zero(t, balance(realmAddr))

	status, err := cli.Status(ctx, nil)
	require.NoError(t, err)
	maturity := status.SyncInfo.LatestBlockTime.Unix() + 20
	requireSuccess(submit(alice, call(alice, "CreateLock", principal, strconv.FormatInt(maturity, 10))))
	require.Equal(t, principal, balance(realmAddr))
	assertState("OutstandingPrincipal() == 100000000 && GetClaim(1).RemainingAmount == 100000000")
	assertState(fmt.Sprintf("GetClaim(1).Owner == address(%q) && GetPosition(1).Maturity == %d", alice.PubKey().Address().String(), maturity))

	before := balance(alice.PubKey().Address())
	requireFailure(submit(alice, call(alice, "CreateLock", 9, "0")), "maturity must be in the future")
	require.Equal(t, before-fee, balance(alice.PubKey().Address()), "failed deposit must return attached principal; gas fee remains charged")
	require.Equal(t, principal, balance(realmAddr))
	assertState("len(ListClaims(0, 100)) == 1 && OutstandingPrincipal() == 100000000")
	requireFailure(submit(alice, call(alice, "Redeem", 0, "1")), "claim has not matured")
	requireFailure(submit(bob, call(bob, "Redeem", 0, "1")), "only the current owner")
	assertState("GetClaim(1).Status == ClaimActive && OutstandingPrincipal() == 100000000")
	if restricted {
		requireSuccess(submit(alice, call(alice, "CreateListing", 0, "1", "40000000", "36000000")))
		buyerBefore := balance(bob.PubKey().Address())
		sellerBefore := balance(alice.PubKey().Address())
		requireFailure(submit(bob, call(bob, "BuyListing", 36_000_000, "1")), "restricted")
		require.Equal(t, buyerBefore-fee, balance(bob.PubKey().Address()))
		require.Equal(t, sellerBefore, balance(alice.PubKey().Address()))
		require.Equal(t, principal, balance(realmAddr))
		assertState("GetListing(1).Status == ListingActive && GetClaim(1).RemainingAmount == 100000000 && GetClaim(1).ReservedAmount == 40000000 && len(ListClaims(0, 100)) == 1")
		requireSuccess(submit(alice, call(alice, "CancelListing", 0, "1")))
		t.Log("verified failed seller payout rolls back sale, child claim allocation, reservation and attached payment")
	}

	// Wait on committed block time; no browser clock or contract bypass.
	require.Eventually(t, func() bool {
		s, err := cli.Status(ctx, nil)
		return err == nil && s.SyncInfo.LatestBlockTime.Unix() >= maturity
	}, 40*time.Second, 200*time.Millisecond, "chain did not reach maturity")
	before = balance(alice.PubKey().Address())
	if restricted {
		res := submit(alice, call(alice, "Redeem", 0, "1"))
		require.Error(t, res.DeliverTx.Error, "bank transfer restriction must reject the payout")
		t.Logf("forced native payout failure: %v", res.DeliverTx.Error)
		require.Equal(t, before-fee, balance(alice.PubKey().Address()))
		require.Equal(t, principal, balance(realmAddr))
		assertState("GetClaim(1).Status == ClaimActive && GetClaim(1).RemainingAmount == 100000000 && OutstandingPrincipal() == 100000000")
		t.Log("verified failed native payout rolls back claim status, remaining amount and principal counter")
		return
	}

	// A later failed message must roll back an earlier successful payout in the
	// same signed transaction, including Gno state and both bank balances.
	requireFailure(submit(alice, call(alice, "Redeem", 0, "1"), call(alice, "Redeem", 0, "1")), "claim already redeemed")
	require.Equal(t, before-fee, balance(alice.PubKey().Address()))
	require.Equal(t, principal, balance(realmAddr))
	assertState("GetClaim(1).Status == ClaimActive && OutstandingPrincipal() == 100000000")
	before = balance(alice.PubKey().Address())
	storageBefore := balance(storageAddr)
	requireSuccess(submit(alice, call(alice, "Redeem", 0, "1")))
	storageChange := balance(storageAddr) - storageBefore
	require.Equal(t, before+principal-fee-storageChange, balance(alice.PubKey().Address()), "principal, gas and storage must reconcile independently")
	require.Zero(t, balance(realmAddr))
	assertState("GetClaim(1).Status == ClaimRedeemed && GetClaim(1).RemainingAmount == 0 && OutstandingPrincipal() == 0")
	requireFailure(submit(alice, call(alice, "Redeem", 0, "1")), "claim already redeemed")
	require.Zero(t, balance(realmAddr))
	t.Logf("verified %d ugnot escrow and redemption; fee=%d ugnot, storage change=%d ugnot", principal, fee, storageChange)

	status, err = cli.Status(ctx, nil)
	require.NoError(t, err)
	maturity = status.SyncInfo.LatestBlockTime.Unix() + 20
	until := strconv.FormatInt(maturity, 10)
	requireSuccess(submit(alice, call(alice, "CreateLock", principal, until)))  // claim 2
	requireSuccess(submit(alice, call(alice, "CreateLock", 10_000_000, until))) // claim 3
	requireFailure(submit(alice, call(alice, "CreateListing", 0, "2", "50000000", "55000000")), "cannot exceed claim face value")
	assertState("len(GetListings(0, 100)) == 0 && GetClaim(2).ReservedAmount == 0 && OutstandingPrincipal() == 110000000")
	requireSuccess(submit(alice, call(alice, "CreateListing", 0, "2", "40000000", "36000000")))
	requireSuccess(submit(alice, call(alice, "CreateListing", 0, "3", "10000000", "9000000")))
	requireFailure(submit(alice, call(alice, "CreateListing", 0, "2", "61000000", "50000000")), "available claim principal")
	requireFailure(submit(alice, call(alice, "BuyListing", 36_000_000, "1")), "own listing")
	requireFailure(submit(bob, call(bob, "CreateListing", 0, "2", "1", "1")), "current owner")
	requireFailure(submit(bob, call(bob, "CancelListing", 0, "1")), "only the seller")
	buyerBefore := balance(bob.PubKey().Address())
	requireFailure(submit(bob, call(bob, "BuyListing", 35_000_000, "1")), "exact listing price")
	require.Equal(t, buyerBefore-fee, balance(bob.PubKey().Address()), "underpayment refunded")
	buyerBefore = balance(bob.PubKey().Address())
	sellerBefore := balance(alice.PubKey().Address())
	requireFailure(submit(bob, call(bob, "BuyListing", 36_000_000, "1"), call(bob, "BuyListing", 36_000_000, "1")), "not active")
	require.Equal(t, buyerBefore-fee, balance(bob.PubKey().Address()))
	require.Equal(t, sellerBefore, balance(alice.PubKey().Address()), "rolled-back sale must not pay seller")
	require.Equal(t, int64(110_000_000), balance(realmAddr))
	assertState("GetListing(1).Status == ListingActive && GetClaim(2).RemainingAmount == 100000000 && GetClaim(2).ReservedAmount == 40000000")

	storageBefore = balance(storageAddr)
	buyerBefore = balance(bob.PubKey().Address())
	requireSuccess(submit(bob, call(bob, "BuyListing", 36_000_000, "1"))) // child 4
	requireSuccess(submit(bob, call(bob, "BuyListing", 9_000_000, "2")))  // transfer claim 3
	require.Equal(t, sellerBefore+45_000_000, balance(alice.PubKey().Address()))
	require.Equal(t, buyerBefore-45_000_000-2*fee-(balance(storageAddr)-storageBefore), balance(bob.PubKey().Address()))
	require.Equal(t, int64(110_000_000), balance(realmAddr), "sale proceeds must not consume backing")
	assertState("OutstandingPrincipal() == 110000000 && GetClaim(2).RemainingAmount == 60000000 && GetClaim(4).RemainingAmount == 40000000")
	assertState(fmt.Sprintf("GetClaim(2).Owner == address(%q) && GetClaim(3).Owner == address(%q) && GetClaim(4).Owner == address(%q)", alice.PubKey().Address().String(), bob.PubKey().Address().String(), bob.PubKey().Address().String()))
	assertState(fmt.Sprintf("GetClaim(4).PositionID == 2 && GetPosition(2).Maturity == %d && GetListing(1).BuyerClaimID == 4 && GetListing(2).BuyerClaimID == 3", maturity))
	requireFailure(submit(bob, call(bob, "BuyListing", 36_000_000, "1")), "not active")
	requireSuccess(submit(alice, call(alice, "CreateListing", 0, "2", "60000000", "54000000"))) // listing 3 expires
	require.Eventually(t, func() bool {
		s, err := cli.Status(ctx, nil)
		return err == nil && s.SyncInfo.LatestBlockTime.Unix() >= maturity
	}, 40*time.Second, 200*time.Millisecond)
	requireFailure(submit(bob, call(bob, "BuyListing", 54_000_000, "3")), "has expired")
	requireFailure(submit(alice, call(alice, "Redeem", 0, "2")), "release claim reservations")
	requireSuccess(submit(bob, call(bob, "ExpireListing", 0, "3")))
	requireSuccess(submit(alice, call(alice, "Redeem", 0, "2")))
	requireSuccess(submit(bob, call(bob, "Redeem", 0, "3"), call(bob, "Redeem", 0, "4")))
	require.Zero(t, balance(realmAddr))
	assertState("OutstandingPrincipal() == 0 && GetClaim(2).RemainingAmount == 0 && GetClaim(3).RemainingAmount == 0 && GetClaim(4).RemainingAmount == 0")
	t.Log("verified partial 40-for-36 and full 10-for-9 sales, payment/ownership conservation, multi-message rollback and expiry release/redemption")

	// Insufficient bank funds must never allocate a claim or consume backing.
	poorBefore := balance(charlie.PubKey().Address())
	res, err := cli.BroadcastTxCommit(ctx, signed(charlie, call(charlie, "CreateLock", poorBefore, strconv.FormatInt(maturity+100, 10))))
	require.NoError(t, err)
	require.True(t, res.CheckTx.Error != nil || res.DeliverTx.Error != nil, "principal plus fees exceeds the wallet balance")
	require.GreaterOrEqual(t, balance(charlie.PubKey().Address()), poorBefore-fee, "failed funding may charge gas, never principal")
	require.LessOrEqual(t, balance(charlie.PubKey().Address()), poorBefore)
	require.Zero(t, balance(realmAddr))
	assertState("OutstandingPrincipal() == 0 && len(ListClaims(0, 100)) == 4")

	// Independently signed transactions from distinct buyers compete for one
	// listing. Launch both broadcasts before waiting for either result.
	status, err = cli.Status(ctx, nil)
	require.NoError(t, err)
	maturity = status.SyncInfo.LatestBlockTime.Unix() + 20
	requireSuccess(submit(alice, call(alice, "CreateLock", principal, strconv.FormatInt(maturity, 10)))) // claim 5
	requireSuccess(submit(alice, call(alice, "CreateListing", 0, "5", "40000000", "36000000")))          // listing 4
	sellerBefore = balance(alice.PubKey().Address())
	storageBefore = balance(storageAddr)
	beforeBuy := map[string]int64{}
	type outcome struct {
		buyer  crypto.PrivKey
		result *ctypes.ResultBroadcastTxCommit
		err    error
	}
	results := make(chan outcome, 2)
	start := make(chan struct{})
	for _, buyer := range []crypto.PrivKey{bob, charlie} {
		beforeBuy[buyer.PubKey().Address().String()] = balance(buyer.PubKey().Address())
		encoded := signed(buyer, call(buyer, "BuyListing", 36_000_000, "4"))
		go func(key crypto.PrivKey, tx []byte) {
			<-start
			result, err := cli.BroadcastTxCommit(ctx, tx)
			results <- outcome{key, result, err}
		}(buyer, encoded)
	}
	close(start)
	var winner crypto.PrivKey
	wins := 0
	for i := 0; i < 2; i++ {
		out := <-results
		require.NoError(t, out.err)
		require.NoError(t, out.result.CheckTx.Error)
		t.Logf("competing purchase height=%d success=%t", out.result.Height, out.result.DeliverTx.Error == nil)
		if out.result.DeliverTx.Error == nil {
			wins++
			winner = out.buyer
		} else {
			requireFailure(out.result, "not active")
			require.Equal(t, beforeBuy[out.buyer.PubKey().Address().String()]-fee, balance(out.buyer.PubKey().Address()), "loser payment must be refunded")
		}
	}
	require.Equal(t, 1, wins, "only one competing buyer may settle")
	require.Equal(t, sellerBefore+36_000_000, balance(alice.PubKey().Address()), "seller paid exactly once")
	require.Equal(t, principal, balance(realmAddr))
	require.Equal(t, beforeBuy[winner.PubKey().Address().String()]-36_000_000-fee-(balance(storageAddr)-storageBefore), balance(winner.PubKey().Address()))
	assertState(fmt.Sprintf("GetListing(4).Status == ListingSold && GetListing(4).Buyer == address(%q) && GetClaim(6).Owner == address(%q) && GetClaim(6).RemainingAmount == 40000000 && GetClaim(5).RemainingAmount == 60000000 && GetClaim(5).ReservedAmount == 0 && OutstandingPrincipal() == 100000000 && len(ListClaims(0, 100)) == 6", winner.PubKey().Address().String(), winner.PubKey().Address().String()))
	require.Eventually(t, func() bool {
		s, err := cli.Status(ctx, nil)
		return err == nil && s.SyncInfo.LatestBlockTime.Unix() >= maturity
	}, 40*time.Second, 200*time.Millisecond)
	requireSuccess(submit(alice, call(alice, "Redeem", 0, "5")))
	requireSuccess(submit(winner, call(winner, "Redeem", 0, "6")))
	require.Zero(t, balance(realmAddr))
	assertState("OutstandingPrincipal() == 0 && GetClaim(5).RemainingAmount == 0 && GetClaim(6).RemainingAmount == 0")
	t.Log("verified insufficient balance rejection, competing buyers, single seller payout, loser refund, conserved backing and final redemption")
}
