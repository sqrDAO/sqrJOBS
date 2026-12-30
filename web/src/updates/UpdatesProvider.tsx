import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useNavigate } from "react-router";
import { fetchAllJobs } from "../lib/api.ts";
import { CHAINS, type ChainConfig } from "../lib/config.ts";
import { jobPath } from "../lib/jobs.ts";
import type { Job } from "../lib/types.ts";
import {
  diffJobs,
  markSeen,
  needsAttention,
  readSnapshot,
  type Snapshot,
  snapshotKey,
  snapshotOf,
  sortAttention,
  writeSnapshot,
} from "../lib/updates.ts";
import { useChains, useClock, useWallet } from "../wallet/context.ts";
import { type NotifyPermission, UpdatesContext, type UpdatesState } from "./context.ts";

/** How often the wallet's jobs are re-read while a tab is open. */
const POLL_MS = 60_000;
/** One chain's jobs for one wallet. The key names the chain, the contract and the wallet. */
interface Watch {
  chain: ChainConfig;
  key: string;
}
const NOTIFY_KEY = "sqrjobs:notify";

function permission(): NotifyPermission {
  return typeof Notification === "undefined" ? "unsupported" : Notification.permission;
}

function notifyStored(): boolean {
  try {
    return localStorage.getItem(NOTIFY_KEY) === "1";
  } catch {
    return false;
  }
}

/**
 * Watches the connected wallet's jobs from the browser: no server and nothing stored outside this
 * browser. Re-reads every job every minute while the tab is visible (or hidden, with notifications on).
 */
export function UpdatesProvider({ children }: { children: ReactNode }) {
  const states = useChains();
  const w = useWallet();
  const navigate = useNavigate();
  const nowOn = useClock(60_000);
  const me = w.account;
  const watched = useMemo<Watch[]>(
    () =>
      me
        ? CHAINS.filter((c) => states[c.key].status === "ready").map((c) => ({
            chain: c,
            key: snapshotKey(c.chain.id, c.address, me),
          }))
        : [],
    [me, states],
  );

  // All by watch key, so one wallet's or chain's data never shows for another.
  const [data, setData] = useState<Record<string, Job[]>>({});
  const [seenState, setSeenState] = useState<Record<string, Snapshot>>({});
  const [errors, setErrors] = useState<Record<string, string | null>>({});
  const [notifyOn, setNotifyOn] = useState(() => notifyStored() && permission() === "granted");
  const [perm, setPerm] = useState<NotifyPermission>(permission);
  const notifyRef = useRef(notifyOn);
  useEffect(() => {
    notifyRef.current = notifyOn;
  }, [notifyOn]);

  useEffect(() => {
    if (!me || watched.length === 0) return;
    let cancelled = false;
    const loadOne = async ({ chain, key }: Watch) => {
      try {
        const all = await fetchAllJobs(chain);
        if (cancelled) return;
        setData((prev) => ({ ...prev, [key]: all }));
        setErrors((prev) => ({ ...prev, [key]: null }));
        // First look with this wallet: today's state is the baseline, so nothing old shows as new.
        setSeenState((prev) => {
          if (prev[key]) return prev;
          const stored = readSnapshot(key);
          const snap = stored ?? snapshotOf(all, me);
          if (!stored) writeSnapshot(key, snap);
          return { ...prev, [key]: snap };
        });
      } catch (err) {
        const error = err instanceof Error ? err.message : String(err);
        if (!cancelled) setErrors((prev) => ({ ...prev, [key]: error }));
      }
    };
    const load = () => watched.forEach((x) => void loadOne(x));
    load();
    const timer = setInterval(() => {
      if (document.visibilityState === "visible" || notifyRef.current) load();
    }, POLL_MS);
    const onVisible = () => document.visibilityState === "visible" && load();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [watched, me]);

  const updatesByKey = useMemo(
    () =>
      watched.flatMap(({ chain, key }) => {
        const state = states[chain.key];
        const jobs = data[key];
        const seen = seenState[key];
        if (!me || !jobs || !seen || state.status !== "ready") return [];
        return [{ key, updates: diffJobs(seen, jobs, me, state.meta) }];
      }),
    [watched, states, data, seenState, me],
  );
  const updates = useMemo(() => updatesByKey.flatMap((x) => x.updates), [updatesByKey]);
  const attention = me
    ? sortAttention(watched.flatMap(({ chain, key }) => needsAttention(data[key] ?? [], me, nowOn(chain.key))))
    : [];

  // System notifications for changes that arrive while the tab is in the background. The updates
  // present when the wallet's first read lands are never notified, only later ones.
  const notified = useRef(new Map<string, Set<string>>());
  useEffect(() => {
    // Forget chains and wallets no longer watched, so coming back to one starts from a fresh first read.
    for (const key of notified.current.keys()) {
      if (!watched.some((x) => x.key === key)) notified.current.delete(key);
    }
    for (const { key, updates: list } of updatesByKey) {
      const known = notified.current.get(key);
      if (!known) {
        notified.current.set(key, new Set(list.map((u) => u.key)));
        continue;
      }
      for (const u of list) {
        if (known.has(u.key)) continue;
        known.add(u.key);
        if (!notifyOn || permission() !== "granted" || document.visibilityState === "visible") continue;
        try {
          const n = new Notification("sqrJOBS", { body: u.text, tag: u.key, icon: "/favicon/android-chrome-192x192.png" });
          n.onclick = () => {
            window.focus();
            navigate(jobPath(u.chain, u.jobId));
            n.close();
          };
        } catch {
          // Some browsers (Android Chrome) only allow notifications from a service worker.
        }
      }
    }
  }, [watched, updatesByKey, notifyOn, navigate]);

  const markAllRead = useCallback(() => {
    if (!me) return;
    for (const { key } of watched) {
      const jobs = data[key];
      if (!jobs) continue;
      const snap = snapshotOf(jobs, me);
      writeSnapshot(key, snap);
      setSeenState((prev) => ({ ...prev, [key]: snap }));
    }
  }, [watched, me, data]);

  const markJobSeen = useCallback(
    (job: Job) => {
      const key = watched.find((x) => x.chain.key === job.chain)?.key;
      if (!key || !me) return;
      // Keep the job list in step, so an older copy of this job doesn't show up as a change.
      setData((prev) => (prev[key] ? { ...prev, [key]: prev[key].map((j) => (j.id === job.id ? job : j)) } : prev));
      setSeenState((prev) => {
        // Before the first read lands (a job page opened directly), update the stored snapshot,
        // which that read then picks up.
        const base = prev[key] ?? readSnapshot(key);
        if (!base) return prev;
        const snap = markSeen(base, job, me);
        writeSnapshot(key, snap);
        return prev[key] ? { ...prev, [key]: snap } : prev;
      });
    },
    [watched, me],
  );

  const setNotify = useCallback(async (on: boolean) => {
    if (on && typeof Notification !== "undefined" && Notification.permission === "default") {
      await Notification.requestPermission();
    }
    const granted = permission() === "granted";
    setPerm(permission());
    const value = on && granted;
    setNotifyOn(value);
    try {
      if (value) localStorage.setItem(NOTIFY_KEY, "1");
      else localStorage.removeItem(NOTIFY_KEY);
    } catch {
      // Storage blocked: the setting lasts until the tab closes.
    }
  }, []);

  const failed = watched.filter((x) => errors[x.key]);
  const value: UpdatesState = {
    active: watched.length > 0,
    loading: watched.some((x) => (!data[x.key] || !seenState[x.key]) && !errors[x.key]),
    error:
      failed.length > 0
        ? failed.map((x) => (CHAINS.length > 1 ? `${x.chain.name}: ${errors[x.key]}` : errors[x.key])).join(" ")
        : null,
    updates,
    attention,
    count: updates.length + attention.filter((a) => a.urgent).length,
    markAllRead,
    markJobSeen,
    notify: { on: notifyOn, permission: perm },
    setNotify,
  };

  return <UpdatesContext.Provider value={value}>{children}</UpdatesContext.Provider>;
}
