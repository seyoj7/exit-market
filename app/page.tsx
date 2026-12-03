import Link from "next/link";
import "./page.css";

export default function Home() {
  return (
    <div className="exit-overview">
      <section className="exit-hero" aria-labelledby="overview-heading">
        <div className="exit-hero-kicker">
          <span /> LIQUIDITY FOR TIME-LOCKED GNOT
        </div>
        <h1 id="overview-heading">
          Trade the claim.
          <br />
          <em>Keep the maturity.</em>
        </h1>
        <p>
          Plans change. Your options should too. ExitMarket lets you sell part
          or all of a locked GNOT claim while the underlying tokens stay in
          escrow until maturity.
        </p>
        <div className="exit-hero-actions">
          <Link className="exit-button exit-primary" href="/marketplace">
            Explore marketplace <span aria-hidden="true">&#8599;</span>
          </Link>
          <Link className="exit-button" href="/create">
            Create a lock <span aria-hidden="true">&#8594;</span>
          </Link>
        </div>
        <div className="exit-proof">
          <span>
            <b aria-hidden="true">&#10003;</b> Native GNOT escrow
          </span>
          <i />
          <span>
            <b aria-hidden="true">&#10003;</b> Partial claim transfers
          </span>
          <i />
          <span>
            <b aria-hidden="true">&#10003;</b> Onyx testnet
          </span>
        </div>
      </section>
      <section className="exit-workflow" aria-labelledby="workflow-heading">
        <div className="exit-intro">
          <div className="exit-eyebrow">WORKFLOW &amp; LIFECYCLE</div>
          <h2 id="workflow-heading">How it works</h2>
          <p>
            Lock GNOT, choose when to access liquidity, and redeem your claim
            when it matures.
          </p>
        </div>
        <div className="exit-steps">
          <article className="exit-step">
            <div className="exit-step-header">
              <span className="exit-number">01</span>
              <span className="exit-tag">LOCK</span>
            </div>
            <h3>Create your claim</h3>
            <p>
              Choose an amount and duration. Your GNOT goes into contract
              escrow, and you receive a claim to redeem it at maturity.
            </p>
            <div className="exit-step-footer">
              <span>Wallet signed</span>
              <b>Onyx testnet</b>
            </div>
          </article>
          <article className="exit-step">
            <div className="exit-step-header">
              <span className="exit-number">02</span>
              <span className="exit-tag">TRADE</span>
            </div>
            <h3>Keep your options open</h3>
            <p>
              List part or all of your claim at an asking price you choose. A
              buyer pays you GNOT and receives the listed claim amount.
            </p>
            <div className="exit-step-footer">
              <span>Partial or full</span>
              <b>Fixed-price listings</b>
            </div>
          </article>
          <article className="exit-step">
            <div className="exit-step-header">
              <span className="exit-number">03</span>
              <span className="exit-tag">REDEEM</span>
            </div>
            <h3>Redeem at maturity</h3>
            <p>
              The current claim owner redeems the escrowed GNOT when the lock
              expires. Trading a claim never changes its maturity.
            </p>
            <div className="exit-step-footer">
              <span>Chain-time maturity</span>
              <b>Owner-only redemption</b>
            </div>
          </article>
        </div>
      </section>
      <section className="exit-settlement" aria-labelledby="settlement-heading">
        <div className="exit-settlement-copy">
          <div className="exit-eyebrow">OWNERSHIP CHANGES. MATURITY STAYS.</div>
          <h2 id="settlement-heading">A clear path from lock to liquidity.</h2>
          <p>
            A sale transfers the right to redeem a claim. The buyer pays the
            seller, while the tokens backing the claim remain in escrow until
            the original maturity.
          </p>
        </div>
        <div className="exit-outcomes">
          <article>
            <div className="exit-outcome-top">
              <span>01 / BEFORE MATURITY</span>
              <b>TRADE</b>
            </div>
            <h3>Access liquidity</h3>
            <p>Sell an eligible claim to a buyer at your listed price.</p>
            <div className="exit-outcome-bottom">
              Claim transferred <span>GNOT TO SELLER</span>
            </div>
          </article>
          <article>
            <div className="exit-outcome-top">
              <span>02 / AT MATURITY</span>
              <b>REDEEM</b>
            </div>
            <h3>Collect the principal</h3>
            <p>The current owner redeems their unreserved claim amount.</p>
            <div className="exit-outcome-bottom">
              Escrow released <span>GNOT TO OWNER</span>
            </div>
          </article>
        </div>
      </section>
      <section className="exit-bottom">
        <div>
          <div className="exit-eyebrow">YOUR CLAIM. YOUR NEXT MOVE.</div>
          <h2>Ready to put your GNOT to work?</h2>
          <p>Connect Adena to create a lock or manage your existing claims.</p>
        </div>
        <Link className="exit-button exit-primary" href="/claims">
          Go to my claims <span aria-hidden="true">&#8599;</span>
        </Link>
      </section>
      <p className="exit-testnet-note">
        ExitMarket runs on Onyx testnet. Use test GNOT only. No interest is
        created; transactions may require gas and storage deposits.
      </p>
    </div>
  );
}
