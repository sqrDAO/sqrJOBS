import { chainByKey, type ChainKey, multiChain } from "../lib/config.ts";

/** Which chain a job is on. Shows nothing while the site runs on one chain. */
export function ChainTag({ chain }: { chain: ChainKey }) {
  const c = chainByKey(chain);
  if (!multiChain || !c) return null;
  return (
    <span className="kind kind--chain" title={`On ${c.network}`}>
      {c.name}
    </span>
  );
}
