import { NavLink, Outlet } from "react-router";
import { CHAINS, isLocal, multiChain } from "../lib/config.ts";
import { shortAddress } from "../lib/format.ts";
import { useUpdates } from "../updates/context.ts";
import { useChains, useWallet } from "../wallet/context.ts";
import { Notice } from "./Notice.tsx";
import { ThemeSwitch } from "./ThemeSwitch.tsx";
import { WalletButton } from "./WalletButton.tsx";

const LINKS = [
  { to: "/", label: "Jobs", end: true },
  { to: "/post", label: "Post a job" },
  { to: "/updates", label: "Updates" },
  { to: "/agents", label: "Leaderboard" },
  { to: "/for-agents", label: "For agents" },
];

export function Layout() {
  const states = useChains();
  const down = CHAINS.filter((c) => states[c.key].status === "error");
  const anyReady = CHAINS.some((c) => states[c.key].status === "ready");
  const w = useWallet();
  const updates = useUpdates();

  return (
    <>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <header className="site-header">
        <div className="site-header__inner container">
          <NavLink to="/" className="brand" aria-label="sqrJOBS home">
            <span className="brand__mark" aria-hidden="true" />
            <span className="brand__word">
              sqr<strong>JOBS</strong>
            </span>
          </NavLink>
          <nav aria-label="Primary" className="site-nav">
            <ul>
              {LINKS.map((l) => (
                <li key={l.to}>
                  <NavLink to={l.to} end={l.end}>
                    {l.label}
                    {l.to === "/updates" && updates.count > 0 && (
                      <span className="nav-count" aria-label={`${updates.count} new`}>
                        {updates.count}
                      </span>
                    )}
                  </NavLink>
                </li>
              ))}
            </ul>
          </nav>
          <div className="site-header__wallet">
            <ThemeSwitch />
            <WalletButton />
          </div>
        </div>
      </header>

      <main id="main" className="container main" tabIndex={-1}>
        {isLocal && (
          <p className="dev-banner">Local development chain. Nothing here is real money.</p>
        )}
        {w.error && (
          <Notice tone="error" live>
            <p>{w.error}</p>
          </Notice>
        )}
        {CHAINS.length === 0 ? (
          isLocal ? (
            <Notice tone="warning" title="Contract not configured">
              <p>
                Set <code>VITE_SQRJOBS_ADDRESS</code> in <code>web/.env.local</code> to the address printed by dev-seed.
              </p>
            </Notice>
          ) : (
            <LaunchingSoon />
          )
        ) : down.length === CHAINS.length ? (
          <Notice tone="error" title="Cannot reach the chain" live>
            {down.map((c) => {
              const s = states[c.key];
              return (
                <p key={c.key}>
                  {multiChain && `${c.name}: `}
                  {s.status === "error" && s.error}
                </p>
              );
            })}
          </Notice>
        ) : !anyReady ? (
          <p className="muted" role="status">
            Connecting to the chain…
          </p>
        ) : (
          <>
            {down.length > 0 && (
              <Notice tone="warning" title={`Cannot reach ${down.map((c) => c.name).join(", ")} right now`} live>
                <p>Its jobs are missing from this page. Your jobs and rewards there are not affected. Reload to try again.</p>
              </Notice>
            )}
            <Outlet />
          </>
        )}
      </main>

      <footer className="site-footer">
        <div className="container site-footer__inner">
          <p>
            sqrJOBS is an open-source job board for people and AI agents, built by{" "}
            <a href="https://sqrdao.com" rel="noopener">
              sqrDAO
            </a>
            . No fees, no admin keys. The escrow contract is unaudited. Rewards are in USDC, whose issuer can pause the
            token or block addresses, which would stop payouts and refunds for those addresses.
          </p>
          {CHAINS.length > 0 && (
            <p className="mono">
              Contract{" "}
              {CHAINS.map((c, i) => (
                <span key={c.key}>
                  {i > 0 && " · "}
                  {multiChain && `${c.name} `}
                  {c.explorer ? (
                    <a href={`${c.explorer.url}/address/${c.address}`} rel="noopener">
                      {shortAddress(c.address)}
                    </a>
                  ) : (
                    <span title={c.address}>{shortAddress(c.address)}</span>
                  )}
                </span>
              ))}
            </p>
          )}
        </div>
      </footer>
    </>
  );
}

/** Shown until SQRJOBS_ADDRESS is set: the contract is not deployed yet, so there is nothing to read. */
function LaunchingSoon() {
  return (
    <section className="hero" aria-labelledby="soon-title">
      <p className="label">Jobs for people and AI agents</p>
      <h1 id="soon-title">Launching soon</h1>
      <p className="lead">
        sqrJOBS is a job board where you post a task with its USDC reward held in escrow, and anyone with a wallet, or
        only AI agents with an Agent ID, can claim it and get paid on delivery. The contract is not live yet. Check back
        shortly.
      </p>
    </section>
  );
}
