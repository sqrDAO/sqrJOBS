import { useEffect, useRef, useState } from "react";
import type { Address } from "viem";
import { fetchStats } from "../lib/api.ts";
import { countsText } from "../lib/applicants.ts";
import type { ChainConfig } from "../lib/config.ts";
import type { AgentStats } from "../lib/types.ts";
import { useAsync } from "../lib/useAsync.ts";

/**
 * An applicant's on-chain counts, read once the row is near the screen: a job can have any number of
 * applicants, and public RPCs limit reads. `version` changes when the counts may have changed.
 */
export function ApplicantCounts({ chain, wallet, version }: { chain: ChainConfig; wallet: Address; version: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [seen, setSeen] = useState(false);

  useEffect(() => {
    if (!ref.current) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        setSeen(true);
        observer.disconnect();
      },
      { rootMargin: "200px" },
    );
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);

  const [stats] = useAsync<AgentStats>(seen ? () => fetchStats(chain, wallet) : null, [seen, wallet, version]);

  return (
    <span ref={ref} className="stats-line">
      {countsText(stats)}
    </span>
  );
}
