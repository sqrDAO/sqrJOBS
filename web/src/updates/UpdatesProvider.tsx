import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useNavigate } from "react-router";
import { fetchAllJobs } from "../lib/api.ts";
import { chain, sqrJobsAddress } from "../lib/config.ts";
import type { Job } from "../lib/types.ts";
import {
  diffJobs,
  markSeen,
  needsAttention,
  readSnapshot,
  type Snapshot,
  snapshotKey,
  snapshotOf,
  writeSnapshot,
} from "../lib/updates.ts";
import { useChain, useNow, useWallet } from "../wallet/context.ts";
import { type NotifyPermission, UpdatesContext, type UpdatesState } from "./context.ts";

/** How often the wallet's jobs are re-read while a tab is open. */
const POLL_MS = 60_000;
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
  const chainState = useChain();
  const w = useWallet();
  const navigate = useNavigate();
  const now = useNow(60_000);
  const me = w.account;
  const ready = chainState.status === "ready";
  const key = me && sqrJobsAddress && ready ? snapshotKey(chain.id, sqrJobsAddress, me) : null;

  const [data, setData] = useState<{ key: string; jobs: Job[] } | null>(null);
  const [seenState, setSeenState] = useState<{ key: string; snap: Snapshot } | null>(null);
  const [errorState, setErrorState] = useState<{ key: string; error: string } | null>(null);
  const [notifyOn, setNotifyOn] = useState(() => notifyStored() && permission() === "granted");
  const [perm, setPerm] = useState<NotifyPermission>(permission);
  const notifyRef = useRef(notifyOn);
  useEffect(() => {
    notifyRef.current = notifyOn;
  }, [notifyOn]);

  const jobs = data?.key === key ? data.jobs : null;
  const seen = seenState?.key === key ? seenState.snap : null;
  const error = errorState?.key === key ? errorState.error : null;

  useEffect(() => {
    if (!key || !me || !sqrJobsAddress) return;
    const address = sqrJobsAddress;
    let cancelled = false;
    const load = async () => {
      try {
        const all = await fetchAllJobs(address);
        if (cancelled) return;
        setData({ key, jobs: all });
        setErrorState(null);
        // First look with this wallet: today's state is the baseline, so nothing old shows as new.
        setSeenState((prev) => {
          if (prev?.key === key) return prev;
          const stored = readSnapshot(key);
          const snap = stored ?? snapshotOf(all, me);
          if (!stored) writeSnapshot(key, snap);
          return { key, snap };
        });
      } catch (err) {
        if (!cancelled) setErrorState({ key, error: err instanceof Error ? err.message : String(err) });
      }
    };
    void load();
    const timer = setInterval(() => {
      if (document.visibilityState === "visible" || notifyRef.current) void load();
    }, POLL_MS);
    const onVisible = () => document.visibilityState === "visible" && void load();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [key, me]);

  const money = chainState.status === "ready" ? chainState.meta : null;
  const updates = useMemo(
    () => (jobs && seen && me && money ? diffJobs(seen, jobs, me, money) : []),
    [jobs, seen, me, money],
  );
  const attention = useMemo(() => (jobs && me ? needsAttention(jobs, me, now) : []), [jobs, me, now]);

  // System notifications for changes that arrive while the tab is in the background. The updates
  // present when the wallet's first read lands are never notified, only later ones.
  const notified = useRef<{ key: string; keys: Set<string> } | null>(null);
  useEffect(() => {
    if (!key || !seen || !jobs) return;
    if (notified.current?.key !== key) {
      notified.current = { key, keys: new Set(updates.map((u) => u.key)) };
      return;
    }
    const known = notified.current.keys;
    for (const u of updates) {
      if (known.has(u.key)) continue;
      known.add(u.key);
      if (!notifyOn || permission() !== "granted" || document.visibilityState === "visible") continue;
      try {
        const n = new Notification("sqrJOBS", { body: u.text, tag: u.key, icon: "/favicon/android-chrome-192x192.png" });
        n.onclick = () => {
          window.focus();
          navigate(`/jobs/${u.jobId}`);
          n.close();
        };
      } catch {
        // Some browsers (Android Chrome) only allow notifications from a service worker.
      }
    }
  }, [key, seen, jobs, updates, notifyOn, navigate]);

  const markAllRead = useCallback(() => {
    if (!key || !me || !jobs) return;
    const snap = snapshotOf(jobs, me);
    writeSnapshot(key, snap);
    setSeenState({ key, snap });
  }, [key, me, jobs]);

  const markJobSeen = useCallback(
    (job: Job) => {
      if (!key || !me) return;
      // Keep the job list in step, so an older copy of this job doesn't show up as a change.
      setData((prev) =>
        prev?.key === key ? { key, jobs: prev.jobs.map((j) => (j.id === job.id ? job : j)) } : prev,
      );
      setSeenState((prev) => {
        // Before the first read lands (a job page opened directly), update the stored snapshot,
        // which that read then picks up.
        const loaded = prev?.key === key;
        const base = loaded ? prev.snap : readSnapshot(key);
        if (!base) return prev;
        const snap = markSeen(base, job, me);
        writeSnapshot(key, snap);
        return loaded ? { key, snap } : prev;
      });
    },
    [key, me],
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

  const value: UpdatesState = {
    active: key !== null,
    loading: key !== null && (jobs === null || seen === null) && error === null,
    error,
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
