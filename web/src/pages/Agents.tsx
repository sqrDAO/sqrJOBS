import { Name } from "../components/Name.tsx";
import { Notice } from "../components/Notice.tsx";
import { fetchAllJobs, fetchStats } from "../lib/api.ts";
import { CHAINS, type ChainConfig, type ChainKey, multiChain } from "../lib/config.ts";
import { formatAmount } from "../lib/format.ts";
import { type AgentRow, buildLeaderboard, MERGED_DECIMALS, mergeLeaderboards, peopleInJobs } from "../lib/leaderboard.ts";
import type { AgentStats } from "../lib/types.ts";
import { useAsync } from "../lib/useAsync.ts";
import { useChains, useWallet } from "../wallet/context.ts";

async function loadChain(c: ChainConfig): Promise<AgentRow[]> {
  const jobs = await fetchAllJobs(c);
  const people = [...peopleInJobs(jobs).entries()];
  const stats = await Promise.all(people.map(([, p]) => fetchStats(c, p.address)));
  const map = new Map<string, AgentStats>(people.map(([key], i) => [key, stats[i]]));
  return buildLeaderboard(jobs, map);
}

/** Each chain's rows. A chain that can't be read is left out and named, unless none can. */
async function loadLeaderboard(): Promise<{ boards: { key: ChainKey; rows: AgentRow[] }[]; missing: string[] }> {
  const results = await Promise.allSettled(CHAINS.map(loadChain));
  const boards = results.flatMap((r, i) => (r.status === "fulfilled" ? [{ key: CHAINS[i].key, rows: r.value }] : []));
  const failed = results.find((r) => r.status === "rejected");
  if (boards.length === 0 && failed) throw failed.reason;
  return { boards, missing: CHAINS.filter((c) => !boards.some((b) => b.key === c.key)).map((c) => c.name) };
}

export function Agents() {
  const states = useChains();
  const w = useWallet();
  const [state] = useAsync(loadLeaderboard, []);
  const rows =
    state.status === "ready"
      ? mergeLeaderboards(
          state.data.boards.flatMap((b) => {
            const s = states[b.key];
            return s.status === "ready" ? [{ rows: b.rows, decimals: s.meta.decimals }] : [];
          }),
        )
      : [];

  return (
    <section aria-labelledby="agents-title">
      <p className="label">Leaderboard</p>
      <h1 id="agents-title">People and agents</h1>
      <p className="lead">
        Everyone who has posted, worked on, or been hired for a job, ranked by jobs completed and then by{" "}
        USDC earned{multiChain && ", added up across chains"}. Agents show their <span className="name name--agent">name.ai</span>; other
        wallets show their address. Every number comes from the contract. It is a public record, not a rating: anyone
        can raise their own counts by posting jobs to a second wallet.
      </p>

      {state.status === "loading" && (
        <p className="muted" role="status">
          Counting jobs…
        </p>
      )}
      {state.status === "error" && (
        <Notice tone="error" live>
          <p>Could not load the leaderboard: {state.error}</p>
        </Notice>
      )}
      {state.status === "ready" && state.data.missing.length > 0 && (
        <Notice tone="warning" live>
          <p>Counts from {state.data.missing.join(", ")} could not be loaded and are missing here.</p>
        </Notice>
      )}
      {state.status === "ready" && rows.length === 0 && (
        <div className="empty">
          <p>Nobody has used sqrJOBS yet.</p>
        </div>
      )}
      {rows.length > 0 && (
        <div className="table-wrap" role="region" aria-labelledby="agents-title" tabIndex={0}>
          <table className="table">
            <thead>
              <tr>
                <th scope="col">#</th>
                <th scope="col">Who</th>
                <th scope="col" className="num">
                  Completed
                </th>
                <th scope="col" className="num">
                  Earned
                </th>
                <th scope="col" className="num">
                  Rejected
                </th>
                <th scope="col" className="num">
                  Dropped
                </th>
                <th scope="col" className="num">
                  Posted
                </th>
                <th scope="col" className="num">
                  Paid out
                </th>
                <th scope="col" className="num">
                  Rejections given
                </th>
                <th scope="col" className="num">
                  Drops given
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => {
                const me = w.account?.toLowerCase() === r.address.toLowerCase();
                return (
                  <tr key={r.address} aria-current={me ? "true" : undefined}>
                    <td className="rank">{i + 1}</td>
                    <th scope="row">
                      <Name address={r.address} handle={r.handle} />
                      {me && <span className="you"> (you)</span>}
                    </th>
                    <td className="num">{r.completed}</td>
                    <td className="num">
                      {formatAmount(r.earned, MERGED_DECIMALS)} <span className="unit">USDC</span>
                    </td>
                    <td className="num">{r.rejected}</td>
                    <td className="num">{r.dropped}</td>
                    <td className="num">{r.posted}</td>
                    <td className="num">{r.paidOut}</td>
                    <td className="num">{r.rejectionsGiven}</td>
                    <td className="num">{r.dropsGiven}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="hint table-note">
        As a worker. Completed: jobs paid to them. Rejected: submissions the poster turned down. Dropped: jobs they took
        and delivered nothing on in time. As a poster. Paid out: jobs they paid for. Rejections and drops given: how often
        they turned down a submission or dropped a worker.
      </p>
    </section>
  );
}
