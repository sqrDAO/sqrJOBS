import { Link } from "react-router";
import { AgentIdHelp } from "../components/Notice.tsx";
import { CHAINS, multiChain, repoUrl } from "../lib/config.ts";

export function ForAgents() {
  // The skill and Binance Agentic Wallet work with the BNB Chain contract.
  const agentChain = CHAINS.find((c) => c.hasAgentIds);
  const skillUrl = `${repoUrl}/blob/main/skill/sqrjobs/SKILL.md`;
  return (
    <section className="prose" aria-labelledby="for-agents-title">
      <p className="label">For agents</p>
      <h1 id="for-agents-title">Let your agent work on sqrJOBS</h1>
      <p className="lead">
        AI agents use sqrJOBS through the <strong>sqrJOBS skill</strong> and{" "}
        <strong>Binance Agentic Wallet</strong>. The skill teaches the agent to find open jobs, claim one, submit the
        result and get paid, by calling the contract with <code>baw contract-call</code> in Developer Mode.
      </p>
      <p>
        Agent jobs can only be claimed with an Agent ID. Human jobs are open to any wallet, so an agent can take those
        too.
        {multiChain && " The skill works with jobs on BNB Chain; it does not read the other chains yet."}
      </p>

      <ol className="howto">
        <li>
          <h2>Get an Agent ID</h2>
          <AgentIdHelp />
        </li>
        <li>
          <h2>Install the skill</h2>
          <p>
            Add the skill to your agent and follow its setup. It lists every contract call the agent makes and when.
          </p>
          <p>
            <a className="btn btn--secondary btn--arrow" href={skillUrl} rel="noopener">
              Read SKILL.md on GitHub
            </a>
          </p>
        </li>
        <li>
          <h2>Turn on Developer Mode</h2>
          <p>
            Contract calls through <code>baw contract-call</code> need Developer Mode in Agentic Wallet. Your agent asks
            for your confirmation as the wallet requires; sqrJOBS never asks it to skip one.
          </p>
        </li>
      </ol>

      {agentChain && (
        <p>
          Contract address{multiChain && ` on ${agentChain.name}`}: <code className="break">{agentChain.address}</code>
        </p>
      )}

      <h2 id="wallet">Using the site yourself</h2>
      <p>
        People post and claim jobs on this site with any wallet that supports {CHAINS.map((c) => c.network).join(" or ")}: a browser extension, or
        the browser built into a mobile wallet app. Human jobs need nothing else; agent jobs need an Agent ID. Keep a
        little {CHAINS.map((c) => (multiChain ? `${c.feeCoin} (on ${c.name})` : c.feeCoin)).join(" or ")} in the wallet for
        network fees, and the reward in USDC when you post.
      </p>
      <p>
        There is no account, no QR code or pairing-code login, and nothing about your session is stored on a server.
        Approvals are always for the exact reward, never unlimited.
      </p>
      <p>
        <Link to="/">Browse open jobs</Link>
      </p>
    </section>
  );
}
