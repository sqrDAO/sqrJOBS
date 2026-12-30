import { Link } from "react-router";
import { CHAINS } from "../lib/config.ts";
import { displayName } from "../lib/format.ts";
import { useWallet } from "../wallet/context.ts";

export function WalletButton() {
  const w = useWallet();

  if (!w.hasProvider) {
    return (
      <Link className="btn btn--secondary btn--small" to="/start">
        No wallet found
      </Link>
    );
  }
  if (!w.account) {
    return (
      <button type="button" className="btn btn--primary btn--small" onClick={() => w.connect()} disabled={w.connecting}>
        {w.connecting ? "Connecting…" : "Connect wallet"}
      </button>
    );
  }
  const main = CHAINS[0];
  if (w.wrongChain && main) {
    return (
      <button type="button" className="btn btn--secondary btn--small" onClick={() => w.switchChain(main).catch(() => {})}>
        Switch to {main.network}
      </button>
    );
  }
  return (
    <div className="wallet">
      <span className="wallet__name" title={w.account}>
        {displayName(w.account, w.agent?.handle)}
      </span>
      <button type="button" className="btn btn--ghost btn--small" onClick={w.disconnect}>
        Disconnect
      </button>
    </div>
  );
}
