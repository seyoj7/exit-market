import Link from "next/link";
import "./page.css";

export default function Home() {
  return (
    <div className="exit-overview">
      <section className="overview-hero" aria-labelledby="overview-heading">
        <div className="overview-hero-copy">
          <div className="overview-kicker">
            <span /> THE CLAIM MARKET ON ONYX
          </div>
          <h1 id="overview-heading">
            Sell the claim.
            <br />
            <span>Keep the maturity.</span>
          </h1>
          <p>
            Your tokens have a maturity date. Your plans don&apos;t have to.
            Sell part or all of your claim and let a new owner take it to
            maturity.
          </p>
          <div className="overview-actions">
            <Link
              className="overview-button overview-button-primary"
              href="/marketplace"
            >
              Find a claim <span aria-hidden="true">&#8599;</span>
            </Link>
            <Link className="overview-button" href="/create">
              Create a lock <span aria-hidden="true">&#8594;</span>
            </Link>
          </div>
          <div className="overview-hero-footnote">
            Native GNOT. Transferable claims. Original maturity.
          </div>
        </div>
        <figure
          className="claim-diagram"
          aria-labelledby="claim-diagram-caption"
        >
          <div className="diagram-topline">
            <span>THE ANATOMY OF AN EXIT</span>
            <span className="diagram-label">ILLUSTRATION</span>
          </div>
          <div className="diagram-ticket">
            <div className="ticket-heading">
              <span className="ticket-icon" aria-hidden="true">
                <svg
                  width="22"
                  height="22"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.5"
                >
                  <rect x="5" y="10" width="14" height="11" rx="3" />
                  <path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3" />
                </svg>
              </span>
              <div>
                <small>THE UNDERLYING ASSET</small>
                <strong>GNOT in escrow</strong>
              </div>
              <span className="ticket-tag">LOCKED</span>
            </div>
            <div className="ticket-divider" />
            <div className="ticket-detail">
              <span>What changes hands?</span>
              <strong>
                The right to redeem <span aria-hidden="true">&#8599;</span>
              </strong>
            </div>
          </div>
          <div className="diagram-branches" aria-hidden="true">
            <span />
            <span />
          </div>
          <div className="diagram-owners">
            <div className="diagram-owner diagram-owner-retained">
              <span className="owner-marker" aria-hidden="true">
                A
              </span>
              <small>RETAINED CLAIM</small>
              <strong>You keep a portion.</strong>
            </div>
            <div className="diagram-owner diagram-owner-buyer">
              <span className="owner-marker" aria-hidden="true">
                B
              </span>
              <small>TRANSFERRED CLAIM</small>
              <strong>A buyer takes the rest.</strong>
            </div>
          </div>
          <figcaption id="claim-diagram-caption">
            <span className="diagram-endpoint" aria-hidden="true" />
            <div>
              <strong>Same escrow. Same maturity.</strong>
              <span>Ownership can split. The lock stays intact.</span>
            </div>
          </figcaption>
        </figure>
      </section>

      <div className="overview-principles" aria-label="Protocol principles">
        <span>Built on Onyx testnet</span>
        <span>Full or partial transfers</span>
        <span>Fixed-price listings</span>
        <span>No interest created</span>
      </div>

      <section className="overview-process" aria-labelledby="process-heading">
        <div className="overview-process-intro">
          <div className="overview-kicker">FROM DEPOSIT TO REDEMPTION</div>
          <h2 id="process-heading">
            One lock.
            <br />
            More than one path.
          </h2>
          <p>
            Keep your claim until maturity, or offer it to someone ready to
            wait.
          </p>
          <Link href="/claims">
            Manage your claims <span aria-hidden="true">&#8594;</span>
          </Link>
        </div>
        <div className="overview-process-list">
          <article>
            <span className="process-number">01</span>
            <div>
              <h3>Set your timeline</h3>
              <p>
                Deposit native GNOT and choose a duration. The contract holds
                your tokens and creates a claim for your wallet.
              </p>
            </div>
            <span className="process-tag">LOCK</span>
          </article>
          <article>
            <span className="process-number">02</span>
            <div>
              <h3>Choose your exit</h3>
              <p>
                List an unreserved portion at your asking price. When it sells,
                the buyer pays you and receives that portion of the claim.
              </p>
            </div>
            <span className="process-tag">TRADE</span>
          </article>
          <article>
            <span className="process-number">03</span>
            <div>
              <h3>Meet at maturity</h3>
              <p>
                Each current owner redeems their unreserved claim after the
                original maturity. Trading never restarts the clock.
              </p>
            </div>
            <span className="process-tag">REDEEM</span>
          </article>
        </div>
      </section>

      <section className="overview-start" aria-labelledby="start-heading">
        <div className="overview-start-copy">
          <span className="overview-kicker">WHAT'S YOUR NEXT MOVE?</span>
          <h2 id="start-heading">Take the other side of time.</h2>
          <p>
            Browse claims from sellers who want liquidity today, or create a
            lock of your own.
          </p>
        </div>
        <Link
          className="overview-button overview-button-primary"
          href="/marketplace"
        >
          Explore marketplace <span aria-hidden="true">&#8599;</span>
        </Link>
      </section>
      <p className="overview-testnet">
        Onyx testnet / Test GNOT only. No interest is created. Transactions may
        require gas and storage deposits.
      </p>
    </div>
  );
}
