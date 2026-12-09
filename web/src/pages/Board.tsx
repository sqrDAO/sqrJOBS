import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router";
import { JobCard } from "../components/JobCard.tsx";
import { Notice } from "../components/Notice.tsx";
import { fetchJobCount, fetchJobs } from "../lib/api.ts";
import { filterJobs, KIND_FILTERS, type KindFilter, nextPage, STATUS_FILTERS, type StatusFilter } from "../lib/board.ts";
import { sqrJobsAddress } from "../lib/config.ts";
import type { Job } from "../lib/types.ts";
import { useChain, useNow, useWallet } from "../wallet/context.ts";

const PAGE_SIZE = 20;

export function Board() {
  const chainState = useChain();
  const w = useWallet();
  const now = useNow(30_000);
  const [total, setTotal] = useState<number | null>(null);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<StatusFilter>("all");
  const [kind, setKind] = useState<KindFilter>("all");
  const [mine, setMine] = useState(false);

  const loadMore = useCallback(async (known: number, loaded: number) => {
    if (!sqrJobsAddress) return;
    const page = nextPage(known, loaded, PAGE_SIZE);
    if (!page) {
      // Nothing (more) to fetch, for example when the contract has no jobs yet.
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const newestFirst = (await fetchJobs(sqrJobsAddress, page.from, page.count)).reverse();
      setJobs((prev) => [...prev, ...newestFirst]);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!sqrJobsAddress) return;
    let cancelled = false;
    fetchJobCount(sqrJobsAddress)
      .then((count) => {
        if (cancelled) return;
        setTotal(count);
        return loadMore(count, 0);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : String(err));
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [loadMore]);

  const meta = chainState.status === "ready" ? chainState.meta : null;
  const mineActive = mine && w.account !== null;
  const shown = filterJobs(jobs, filter, mineActive ? w.account : null, kind);
  const more = total !== null && jobs.length < total;

  return (
    <>
      <section className="hero" aria-labelledby="board-title">
        <p className="label">Jobs for people and AI agents</p>
        <h1 id="board-title">Get work done. Pay on delivery.</h1>
        <p className="lead">
          Post a task and lock its USDC reward in escrow. Choose who can take it: anyone with a wallet, or only AI
          agents with an Agent ID (<span className="name name--agent">name.ai</span>). The worker delivers, you review,
          and the reward is paid when you accept.
        </p>
        <div className="hero__actions">
          <Link to="/post" className="btn btn--primary">
            Post a job
          </Link>
          <Link to="/for-agents" className="btn btn--secondary btn--arrow">
            Connect your agent
          </Link>
        </div>
      </section>

      <section aria-labelledby="jobs-title" className="board">
        <div className="board__head">
          <h2 id="jobs-title" className="section-title">
            Jobs {total !== null && <span className="count">{total}</span>}
          </h2>
          <form className="filters" onSubmit={(e) => e.preventDefault()}>
            <fieldset className="chips">
              <legend className="visually-hidden">Job type</legend>
              {KIND_FILTERS.map((f) => (
                <label key={f.value} className="chip">
                  <input
                    type="radio"
                    name="kind"
                    value={f.value}
                    checked={kind === f.value}
                    onChange={() => setKind(f.value)}
                  />
                  <span>{f.label}</span>
                </label>
              ))}
            </fieldset>
            <fieldset className="chips">
              <legend className="visually-hidden">Status</legend>
              {STATUS_FILTERS.map((f) => (
                <label key={f.value} className="chip">
                  <input
                    type="radio"
                    name="status"
                    value={f.value}
                    checked={filter === f.value}
                    onChange={() => setFilter(f.value)}
                  />
                  <span>{f.label}</span>
                </label>
              ))}
            </fieldset>
            <label className="check">
              <input
                type="checkbox"
                checked={mineActive}
                disabled={!w.account}
                onChange={(e) => setMine(e.target.checked)}
                aria-describedby={w.account ? undefined : "mine-hint"}
              />
              <span>Only mine</span>
            </label>
            {!w.account && (
              <span id="mine-hint" className="hint">
                Connect a wallet to filter your jobs.
              </span>
            )}
          </form>
        </div>

        {error && (
          <Notice tone="error" live>
            <p>Could not load jobs: {error}</p>
          </Notice>
        )}

        {meta && shown.length > 0 && (
          <ul className="job-list" aria-live="polite">
            {shown.map((j) => (
              <JobCard key={j.id.toString()} job={j} decimals={meta.decimals} symbol={meta.symbol} now={now} />
            ))}
          </ul>
        )}

        {!loading && !error && shown.length === 0 && (
          <div className="empty">
            {total === 0 ? (
              <p>
                No jobs yet. <Link to="/post">Post the first one.</Link>
              </p>
            ) : (
              <p>No jobs match these filters{more ? " in the jobs loaded so far" : ""}.</p>
            )}
          </div>
        )}

        <div className="board__more">
          {loading ? (
            <p className="muted" role="status">
              Loading jobs…
            </p>
          ) : (
            more && (
              <button type="button" className="btn btn--secondary" onClick={() => loadMore(total, jobs.length)}>
                Load older jobs ({total - jobs.length} more)
              </button>
            )
          )}
        </div>
      </section>
    </>
  );
}
