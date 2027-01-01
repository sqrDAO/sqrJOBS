import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router";
import { JobCard } from "../components/JobCard.tsx";
import { Notice } from "../components/Notice.tsx";
import { fetchJobCount, fetchJobs } from "../lib/api.ts";
import {
  type ChainList,
  filterJobs,
  KIND_FILTERS,
  type KindFilter,
  mergeChains,
  nextPage,
  STATUS_FILTERS,
  type StatusFilter,
} from "../lib/board.ts";
import { CHAINS, type ChainConfig, type ChainKey, multiChain } from "../lib/config.ts";
import { useChains, useClock, useWallet } from "../wallet/context.ts";

const PAGE_SIZE = 20;

interface Loaded extends ChainList {
  /** Whether the chain's job count is known. */
  counted: boolean;
  loading: boolean;
  error: string | null;
}
const START: Loaded = { jobs: [], total: 0, counted: false, loading: true, error: null };

const CHAIN_FILTERS: { value: "all" | ChainKey; label: string }[] = [
  { value: "all", label: "All chains" },
  ...CHAINS.map((c) => ({ value: c.key, label: c.name })),
];

export function Board() {
  const states = useChains();
  const w = useWallet();
  const nowOn = useClock(30_000);
  const [lists, setLists] = useState<Record<ChainKey, Loaded>>({ bsc: START, base: START });
  const [filter, setFilter] = useState<StatusFilter>("all");
  const [kind, setKind] = useState<KindFilter>("all");
  const [chainFilter, setChainFilter] = useState<"all" | ChainKey>("all");
  const [mine, setMine] = useState(false);

  /** Load a chain's next page of older jobs. */
  const loadPage = useCallback(async (c: ChainConfig, total: number, loaded: number) => {
    const update = (patch: (l: Loaded) => Partial<Loaded>) =>
      setLists((prev) => ({ ...prev, [c.key]: { ...prev[c.key], ...patch(prev[c.key]) } }));
    const page = nextPage(total, loaded, PAGE_SIZE);
    update(() => ({ total, counted: true, loading: page !== null, error: null }));
    if (!page) return;
    try {
      const newestFirst = (await fetchJobs(c, page.from, page.count)).reverse();
      // Skip a page that is already in the list (the same page requested twice).
      update((l) => ({ loading: false, jobs: l.jobs.length === loaded ? [...l.jobs, ...newestFirst] : l.jobs }));
    } catch (err) {
      update(() => ({ loading: false, error: err instanceof Error ? err.message : String(err) }));
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    for (const c of CHAINS) {
      fetchJobCount(c)
        .then((count) => (cancelled ? undefined : loadPage(c, count, 0)))
        .catch((err: unknown) => {
          if (cancelled) return;
          const error = err instanceof Error ? err.message : String(err);
          setLists((prev) => ({ ...prev, [c.key]: { ...prev[c.key], loading: false, error } }));
        });
    }
    return () => {
      cancelled = true;
    };
  }, [loadPage]);

  // Rewards can only be shown once a chain's token is known, so a chain counts from then on.
  const selected = CHAINS.filter((c) => chainFilter === "all" || c.key === chainFilter);
  const ready = selected.filter((c) => states[c.key].status === "ready");
  const failed = ready.filter((c) => lists[c.key].error);
  const loading = selected.some((c) => states[c.key].status === "loading" || (states[c.key].status === "ready" && lists[c.key].loading));
  const counted = ready.filter((c) => lists[c.key].counted);
  const total = counted.length > 0 ? counted.reduce((n, c) => n + lists[c.key].total, 0) : null;
  // A chain that failed to load more must not hold back the other chains' older jobs.
  const jobs = mergeChains(
    ready.map((c) => {
      const l = lists[c.key];
      return l.error ? { jobs: l.jobs, total: l.jobs.length } : l;
    }),
  );
  const mineActive = mine && w.account !== null;
  const shown = filterJobs(jobs, filter, mineActive ? w.account : null, kind);
  const more = total !== null && jobs.length < total;
  const loadMore = () => {
    for (const c of counted) {
      const l = lists[c.key];
      if (l.jobs.length < l.total) void loadPage(c, l.total, l.jobs.length);
    }
  };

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
            {multiChain && (
              <fieldset className="chips">
                <legend className="visually-hidden">Chain</legend>
                {CHAIN_FILTERS.map((f) => (
                  <label key={f.value} className="chip">
                    <input
                      type="radio"
                      name="chain"
                      value={f.value}
                      checked={chainFilter === f.value}
                      onChange={() => setChainFilter(f.value)}
                    />
                    <span>{f.label}</span>
                  </label>
                ))}
              </fieldset>
            )}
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

        {failed.map((c) => (
          <Notice key={c.key} tone="error" live>
            <p>
              Could not load jobs{multiChain && ` on ${c.name}`}: {lists[c.key].error}
            </p>
          </Notice>
        ))}

        {shown.length > 0 && (
          <ul className="job-list" aria-live="polite">
            {shown.map((j) => {
              const state = states[j.chain];
              if (state.status !== "ready") return null;
              const { decimals, symbol } = state.meta;
              return (
                <JobCard key={`${j.chain}-${j.id}`} job={j} decimals={decimals} symbol={symbol} now={nowOn(j.chain)} />
              );
            })}
          </ul>
        )}

        {!loading && failed.length === 0 && shown.length === 0 && (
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
              <button type="button" className="btn btn--secondary" onClick={loadMore}>
                Load older jobs ({total - jobs.length} more)
              </button>
            )
          )}
        </div>
      </section>
    </>
  );
}
