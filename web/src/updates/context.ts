import { createContext, useContext } from "react";
import type { Job } from "../lib/types.ts";
import type { Attention, Update } from "../lib/updates.ts";

export type NotifyPermission = "unsupported" | "default" | "granted" | "denied";

export interface UpdatesState {
  /** False without a connected wallet: there is nothing to watch. */
  active: boolean;
  /** True until the first read of the wallet's jobs. */
  loading: boolean;
  error: string | null;
  /** Changes since the wallet last looked. Empty on the first visit. */
  updates: Update[];
  /** What the wallet should act on now. */
  attention: Attention[];
  /** Updates plus urgent attention items: the number shown in the nav. */
  count: number;
  markAllRead: () => void;
  /** Mark one job as seen, for example when its page is opened or after an action on it. */
  markJobSeen: (job: Job) => void;
  /** Browser notifications while a sqrJOBS tab is open. */
  notify: { on: boolean; permission: NotifyPermission };
  setNotify: (on: boolean) => Promise<void>;
}

export const UpdatesContext = createContext<UpdatesState | null>(null);

export function useUpdates(): UpdatesState {
  const ctx = useContext(UpdatesContext);
  if (!ctx) throw new Error("useUpdates outside UpdatesProvider");
  return ctx;
}
