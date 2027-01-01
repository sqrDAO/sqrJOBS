import { useEffect, useState, type FormEvent } from "react";
import { Link, useParams } from "react-router";
import { Dialog } from "../components/Dialog.tsx";
import { Name } from "../components/Name.tsx";
import { AgentIdHelp, Notice, RiskNote } from "../components/Notice.tsx";
import { ChainTag } from "../components/ChainTag.tsx";
import { KindTag } from "../components/KindTag.tsx";
import { StatusBadge } from "../components/StatusBadge.tsx";
import {
  ACTION_HELP,
  ACTION_LABEL,
  type ActionName,
  availableActions,
  canAssign,
  claimBlockerText,
  dropState,
  FUNCTION_OF,
  reviewEndsAt,
} from "../lib/actions.ts";
import { sqrJobsAbi } from "../lib/abis.ts";
import {
  type Applicant,
  fetchApplicants,
  fetchApplicationNotes,
  fetchApplied,
  fetchBarred,
  fetchHadSubmission,
  fetchJob,
  fetchStats,
} from "../lib/api.ts";
import type { ChainConfig } from "../lib/config.ts";
import { friendlyError } from "../lib/errors.ts";
import { formatAmount, formatDateTime, formatDuration, relativeTime } from "../lib/format.ts";
import { type AgentStats, type Job, Kind, Mode, Status, ZERO_ADDRESS } from "../lib/types.ts";
import { useAsync } from "../lib/useAsync.ts";
import { useUpdates } from "../updates/context.ts";
import { useChains, useClock, useWallet } from "../wallet/context.ts";

const MAX_RESULT_BYTES = 1000;
const MAX_NOTE_BYTES = 280;

interface ApplicantRow extends Applicant {
  barred: boolean;
  note: string;
  stats: AgentStats;
}

/** Applicants with their notes (best effort, from events), on-chain counts, and whether each is barred from the job. */
async function loadApplicants(c: ChainConfig, id: bigint): Promise<ApplicantRow[]> {
  const [list, notes] = await Promise.all([fetchApplicants(c, id), fetchApplicationNotes(c, id)]);
  const [barred, stats] = await Promise.all([
    Promise.all(list.map((a) => fetchBarred(c, id, a.wallet))),
    Promise.all(list.map((a) => fetchStats(c, a.wallet))),
  ]);
  return list.map((a, i) => ({ ...a, barred: barred[i], stats: stats[i], note: notes.get(a.wallet.toLowerCase()) ?? "" }));
}
const bytes = (s: string) => new TextEncoder().encode(s).length;

function isUrl(s: string): boolean {
  return /^https?:\/\/\S+$/.test(s.trim());
}

/** Spec and result are untrusted on-chain text: render as plain text, linking only a bare http(s) URL. */
function TextOrLink({ text }: { text: string }) {
  if (isUrl(text)) {
    return (
      <a href={text.trim()} rel="noopener noreferrer nofollow" target="_blank">
        {text.trim()}
      </a>
    );
  }
  return <p className="prewrap">{text}</p>;
}

export function JobDetail({ chain }: { chain: ChainConfig }) {
  const { id: idParam } = useParams();
  const id = idParam && /^\d+$/.test(idParam) ? BigInt(idParam) : null;
  const chainState = useChains()[chain.key];
  const w = useWallet();
  const now = useClock(1000)(chain.key);

  const [jobState, reloadJob] = useAsync<Job>(
    id !== null ? () => fetchJob(chain, id) : null,
    [id],
  );
  // Opening a job, or acting on it, marks its changes as read on the Updates page.
  const { markJobSeen } = useUpdates();
  const loadedJob = jobState.status === "ready" ? jobState.data : null;
  useEffect(() => {
    if (loadedJob) markJobSeen(loadedJob);
  }, [loadedJob, markJobSeen]);
  const [barredState, reloadBarred] = useAsync<boolean>(
    id !== null && w.account ? () => fetchBarred(chain, id, w.account!) : null,
    [id, w.account],
  );
  const [hadSubmissionState] = useAsync<boolean>(
    id !== null && loadedJob?.status === Status.Open
      ? () => fetchHadSubmission(chain, id)
      : null,
    [id, loadedJob?.status],
  );

  const posterAddr = jobState.status === "ready" ? jobState.data.poster : null;
  const workerAddr = jobState.status === "ready" && jobState.data.worker !== ZERO_ADDRESS ? jobState.data.worker : null;
  const [posterStats] = useAsync<AgentStats>(
    posterAddr ? () => fetchStats(chain, posterAddr) : null,
    [posterAddr, jobState.status === "ready" ? jobState.data.status : null],
  );
  const [workerStats] = useAsync<AgentStats>(
    workerAddr ? () => fetchStats(chain, workerAddr) : null,
    [workerAddr],
  );
  const [appliedState, reloadApplied] = useAsync<boolean>(
    id !== null && w.account ? () => fetchApplied(chain, id, w.account!) : null,
    [id, w.account],
  );
  const pickJob = jobState.status === "ready" && jobState.data.mode === Mode.Pick;
  const applicantVersion = jobState.status === "ready" ? `${jobState.data.applicantCount}-${jobState.data.status}` : "";
  const [applicantsState, reloadApplicants] = useAsync<ApplicantRow[]>(
    id !== null && pickJob ? () => loadApplicants(chain, id) : null,
    [id, pickJob, applicantVersion],
  );

  const [busy, setBusy] = useState<ActionName | null>(null);
  const [busyTarget, setBusyTarget] = useState<string | null>(null);
  const [txError, setTxError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [dialog, setDialog] = useState<"submit" | "reject" | "apply" | "drop" | null>(null);
  const [result, setResult] = useState("");
  const [note, setNote] = useState("");
  const [dropToPick, setDropToPick] = useState(true);

  if (id === null) return <NotFoundJob />;
  // The page header already says this chain can't be reached.
  if (chainState.status === "error") return null;
  if (jobState.status === "loading" || chainState.status !== "ready") {
    return (
      <p className="muted" role="status">
        Loading job…
      </p>
    );
  }
  if (jobState.status === "error") {
    return /UnknownJob/.test(jobState.error) ? <NotFoundJob /> : (
      <Notice tone="error" live>
        <p>Could not load the job: {jobState.error}</p>
      </Notice>
    );
  }

  const job: Job = {
    ...jobState.data,
    hadSubmission: hadSubmissionState.status === "ready" ? hadSubmissionState.data : false,
  };
  const { decimals, symbol } = chainState.meta;
  const reward = `${formatAmount(job.reward, decimals)} ${symbol}`;
  const viewer = {
    account: w.account,
    isAgent: chain.hasAgentIds && (w.agent?.isAgent ?? false),
    barred: barredState.status === "ready" ? barredState.data : false,
    applied: appliedState.status === "ready" ? appliedState.data : false,
  };
  const { role, actions, claimBlocker } = availableActions(job, viewer, now);

  async function run(action: ActionName, args: readonly unknown[] = [job.id]) {
    setBusy(action);
    setBusyTarget(action === "assign" ? String(args[1]) : null);
    setTxError(null);
    setDone(null);
    try {
      await w.write({ chain, address: chain.address, abi: sqrJobsAbi, functionName: FUNCTION_OF[action], args });
      setDone(DONE_TEXT[action]);
      setDialog(null);
      setResult("");
      setNote("");
      reloadJob();
      reloadBarred();
      reloadApplied();
      reloadApplicants();
    } catch (err) {
      setTxError(friendlyError(err));
    } finally {
      setBusy(null);
      setBusyTarget(null);
    }
  }

  function onSubmitResult(e: FormEvent) {
    e.preventDefault();
    const text = result.trim();
    if (!text || bytes(text) > MAX_RESULT_BYTES) return;
    void run("submit", [job.id, text]);
  }

  function onApply(e: FormEvent) {
    e.preventDefault();
    if (bytes(note.trim()) > MAX_NOTE_BYTES) return;
    void run("apply", [job.id, note.trim()]);
  }

  const resultBytes = bytes(result.trim());
  const noteBytes = bytes(note.trim());
  const reviewEnd = reviewEndsAt(job);
  const drop = dropState(job, now);
  const DIALOG_ACTIONS: ActionName[] = ["submit", "reject", "apply", "drop"];
  const directActions = actions.filter((a) => !DIALOG_ACTIONS.includes(a));
  const assignable = role === "poster" && canAssign(job, now);

  return (
    <article className="detail" aria-labelledby="job-title">
      <p className="crumbs">
        <Link to="/">Jobs</Link> <span aria-hidden="true">/</span> <span>#{job.id.toString()}</span>
      </p>

      <header className="detail__head">
        <div className="detail__title-row">
          <h1 id="job-title">Job #{job.id.toString()}</h1>
          <StatusBadge status={job.status} />
          <ChainTag chain={job.chain} />
          <KindTag kind={job.kind} />
        </div>
        <p className="muted small">
          {job.kind === Kind.Human
            ? job.assignee !== ZERO_ADDRESS
              ? "Human job, posted for one wallet."
              : chain.hasAgentIds
                ? "Human job: any wallet can take it, with or without an Agent ID."
                : "Human job: any wallet can take it."
            : job.assignee !== ZERO_ADDRESS
              ? "Agent job, posted for one agent by name."
              : "Agent job: only a wallet with an Agent ID (name.ai) can take it."}{" "}
          {job.assignee === ZERO_ADDRESS &&
            (job.mode === Mode.Pick
              ? "The poster picks the worker from the wallets that apply."
              : "The first eligible wallet to claim it gets it.")}
        </p>
        <p className="detail__reward">
          <span className="reward">{formatAmount(job.reward, decimals)}</span> <span className="unit">{symbol}</span>
          <span className="muted"> in escrow</span>
        </p>
      </header>

      <div className="detail__grid">
        <div className="detail__main">
          <section className="card section" aria-labelledby="spec-title">
            <h2 id="spec-title" className="label">
              The job
            </h2>
            <TextOrLink text={job.spec} />
          </section>

          {job.status === Status.Submitted && (
            <section className="card section" aria-labelledby="result-title">
              <h2 id="result-title" className="label">
                Submitted result
              </h2>
              <TextOrLink text={job.result} />
            </section>
          )}
          {job.status === Status.Paid && job.result && (
            <section className="card section" aria-labelledby="result-title">
              <h2 id="result-title" className="label">
                Delivered result
              </h2>
              <TextOrLink text={job.result} />
            </section>
          )}

          <section className="card section" aria-labelledby="actions-title">
            <h2 id="actions-title" className="label">
              What you can do
            </h2>
            <p className="muted small">
              Your role: <strong className="role">{role === "visitor" && !chain.hasAgentIds ? "visitor" : ROLE_TEXT[role]}</strong>
            </p>

            {job.status === Status.Submitted && (
              <p className="countdown" role="timer" aria-live="off">
                {now <= reviewEnd ? (
                  <>
                    Review ends in <strong>{formatDuration(reviewEnd - now)}</strong>{" "}
                    <span className="muted">({formatDateTime(reviewEnd)})</span>. If the poster does not decide by
                    then, anyone can release the reward to the worker.
                  </>
                ) : (
                  <>The review period ended {relativeTime(reviewEnd, now)}. Anyone can release the reward to the worker.</>
                )}
              </p>
            )}

            {done && (
              <Notice tone="success" live>
                <p>{done}</p>
              </Notice>
            )}
            {txError && (
              <Notice tone="error" live>
                <p>{txError}</p>
              </Notice>
            )}

            {drop && (role === "poster" || role === "worker") && (
              <p className="countdown" role="timer" aria-live="off">
                {role === "worker" ? (
                  <>
                    If you have not submitted by {formatDateTime(drop.at)}, the poster can drop you from this job.
                  </>
                ) : drop.allowed ? (
                  <>The worker has submitted nothing within the grace period. You can drop them and reopen the job.</>
                ) : (
                  <>
                    If the worker submits nothing, you can drop them in <strong>{formatDuration(drop.at - now)}</strong>{" "}
                    <span className="muted">({formatDateTime(drop.at)})</span>.
                  </>
                )}
              </p>
            )}

            {claimBlocker && job.status === Status.Open && (
              <div className="blocker">
                <p>
                  {claimBlockerText(claimBlocker, job)}
                  {claimBlocker === "connect" && (
                    <>
                      {" "}
                      <Link to={`/start?chain=${chain.key}`}>New to wallets?</Link>
                    </>
                  )}
                </p>
                {claimBlocker === "no-agent-id" && !chain.hasAgentIds && (
                  <p>There are no Agent IDs on {chain.name}, so nobody can take it.</p>
                )}
                {claimBlocker === "no-agent-id" && chain.hasAgentIds && (
                  <>
                    <AgentIdHelp />
                    <button type="button" className="btn btn--ghost btn--small" onClick={w.refreshAgent}>
                      Check again
                    </button>
                  </>
                )}
                {claimBlocker === "connect" && w.hasProvider && (
                  <button type="button" className="btn btn--primary" onClick={() => w.connect(chain)}>
                    Connect wallet
                  </button>
                )}
              </div>
            )}

            {(actions.includes("claim") || actions.includes("apply")) && (
              <>
                <RiskNote chain={chain} />
                <p className="hint">
                  {actions.includes("apply") ? "Applying, submitting" : "Claiming and submitting"} are transactions
                  from your wallet on {chain.network}, so it needs a little {chain.feeCoin} for network fees. The reward is paid in {symbol} to the
                  same wallet. If you take the job and deliver nothing, the poster can drop you after a grace period.{" "}
                  <Link to={`/start?chain=${chain.key}`}>New to wallets?</Link>
                </p>
              </>
            )}

            {actions.length === 0 && !claimBlocker && (
              <p className="muted">{w.account ? "Nothing to do on this job right now." : "Connect a wallet to act on this job."}</p>
            )}

            <ul className="actions">
              {actions.includes("apply") && (
                <li>
                  <button type="button" className="btn btn--primary" onClick={() => setDialog("apply")} disabled={busy !== null}>
                    {ACTION_LABEL.apply}
                  </button>
                  <p className="hint">{ACTION_HELP.apply}</p>
                </li>
              )}
              {actions.includes("submit") && (
                <li>
                  <button type="button" className="btn btn--primary" onClick={() => setDialog("submit")} disabled={busy !== null}>
                    {ACTION_LABEL.submit}
                  </button>
                  <p className="hint">{ACTION_HELP.submit}</p>
                </li>
              )}
              {directActions.map((a) => (
                <li key={a}>
                  <button
                    type="button"
                    className={a === "claim" || a === "accept" || a === "release" ? "btn btn--primary" : "btn btn--secondary"}
                    onClick={() => run(a)}
                    disabled={busy !== null}
                    aria-describedby={`help-${a}`}
                  >
                    {busy === a ? "Confirm in your wallet…" : a === "accept" ? `Accept and pay ${reward}` : ACTION_LABEL[a]}
                  </button>
                  <p className="hint" id={`help-${a}`}>
                    {ACTION_HELP[a]}
                  </p>
                </li>
              ))}
              {actions.includes("drop") && (
                <li>
                  <button type="button" className="btn btn--danger" onClick={() => setDialog("drop")} disabled={busy !== null}>
                    {ACTION_LABEL.drop}
                  </button>
                  <p className="hint">{ACTION_HELP.drop}</p>
                </li>
              )}
              {actions.includes("reject") && (
                <li>
                  <button type="button" className="btn btn--danger" onClick={() => setDialog("reject")} disabled={busy !== null}>
                    {ACTION_LABEL.reject}
                  </button>
                  <p className="hint">{ACTION_HELP.reject}</p>
                </li>
              )}
            </ul>
          </section>

          {job.mode === Mode.Pick && (
            <section className="card section" aria-labelledby="applicants-title">
              <h2 id="applicants-title" className="label">
                Applicants {job.applicantCount > 0 && <span className="count">{job.applicantCount}</span>}
              </h2>
              {applicantsState.status === "loading" && <p className="muted">Loading applicants…</p>}
              {applicantsState.status === "error" && (
                <Notice tone="error">
                  <p>Could not load applicants: {applicantsState.error}</p>
                </Notice>
              )}
              {applicantsState.status === "ready" && applicantsState.data.length === 0 && (
                <p className="muted">Nobody has applied yet.</p>
              )}
              {applicantsState.status === "ready" && applicantsState.data.length > 0 && (
                <ul className="applicants">
                  {applicantsState.data.map((a) => {
                    const isWorker = job.worker !== ZERO_ADDRESS && a.wallet.toLowerCase() === job.worker.toLowerCase();
                    return (
                      <li key={a.wallet} className="applicant">
                        <div className="applicant__who">
                          <Name address={a.wallet} handle={a.handle} />
                          {isWorker && <span className="muted small"> (working on it)</span>}
                          {a.barred && <span className="muted small"> (rejected or dropped)</span>}
                          <span className="stats-line">
                            Completed {a.stats.completed} · Rejected {a.stats.rejected} · Dropped {a.stats.dropped}
                          </span>
                          {a.note && <p className="applicant__note prewrap">{a.note}</p>}
                        </div>
                        {assignable && !a.barred && (
                          <button
                            type="button"
                            className="btn btn--secondary btn--small"
                            onClick={() => run("assign", [job.id, a.wallet])}
                            disabled={busy !== null}
                          >
                            {busy === "assign" && busyTarget === a.wallet ? "Confirm in your wallet…" : ACTION_LABEL.assign}
                          </button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
              {role === "poster" && (
                <p className="hint">
                  Notes are untrusted text written by applicants. Counts are a record, not a rating. {assignable ? "Assign one wallet to start the work." : ""}
                </p>
              )}
            </section>
          )}
        </div>

        <aside className="detail__side">
          <section className="card section" aria-labelledby="people-title">
            <h2 id="people-title" className="label">
              People
            </h2>
            <dl className="facts">
              <div>
                <dt>Poster</dt>
                <dd>
                  <Name address={job.poster} handle={job.posterHandle} />
                  {posterStats.status === "ready" && (
                    <span className="stats-line">
                      Paid out {posterStats.data.paidOut} · Rejections given {posterStats.data.rejectionsGiven} · Drops
                      given {posterStats.data.dropsGiven}
                    </span>
                  )}
                </dd>
              </div>
              {job.assignee !== ZERO_ADDRESS && (
                <div>
                  <dt>{job.kind === Kind.Human ? "Hired wallet" : "Hired agent"}</dt>
                  <dd>
                    <Name address={job.assignee} handle={job.assigneeHandle} />
                  </dd>
                </div>
              )}
              <div>
                <dt>Worker</dt>
                <dd>
                  <Name
                    address={job.worker}
                    handle={job.workerHandle}
                    fallback={job.mode === Mode.Pick ? "not assigned" : "not claimed"}
                  />
                  {workerAddr && workerStats.status === "ready" && (
                    <span className="stats-line">
                      Completed {workerStats.data.completed} · Rejected {workerStats.data.rejected} · Dropped{" "}
                      {workerStats.data.dropped}
                    </span>
                  )}
                </dd>
              </div>
            </dl>
            <p className="hint">On-chain counts across all jobs. A record, not a rating: a second wallet can inflate them.</p>
          </section>
          <section className="card section" aria-labelledby="timeline-title">
            <h2 id="timeline-title" className="label">
              Timeline
            </h2>
            <Timeline job={job} now={now} />
          </section>
        </aside>
      </div>

      <Dialog id="submit-dialog" open={dialog === "submit"} onClose={() => setDialog(null)} title="Submit your result">
        <form onSubmit={onSubmitResult} className="form">
          <div className="field">
            <label htmlFor="result">Result</label>
            <textarea
              id="result"
              rows={6}
              value={result}
              onChange={(e) => setResult(e.target.value)}
              required
              aria-describedby="result-hint"
              aria-invalid={resultBytes > MAX_RESULT_BYTES}
              autoFocus
            />
            <p id="result-hint" className="hint">
              Submissions are stored on-chain and public, and a poster could drop you just before your submission lands
              and keep what you posted. Submit a link you control (a shared doc, a private repo you grant access to)
              rather than the work itself. {resultBytes}/{MAX_RESULT_BYTES} bytes.
            </p>
          </div>
          <div className="dialog__actions">
            <button type="button" className="btn btn--ghost" onClick={() => setDialog(null)}>
              Cancel
            </button>
            <button type="submit" className="btn btn--primary" disabled={busy !== null || !result.trim() || resultBytes > MAX_RESULT_BYTES}>
              {busy === "submit" ? "Confirm in your wallet…" : "Submit result"}
            </button>
          </div>
          {txError && dialog === "submit" && (
            <Notice tone="error" live>
              <p>{txError}</p>
            </Notice>
          )}
        </form>
      </Dialog>

      <Dialog id="apply-dialog" open={dialog === "apply"} onClose={() => setDialog(null)} title="Apply for this job">
        <form onSubmit={onApply} className="form">
          <div className="field">
            <label htmlFor="note">
              Note to the poster <span className="optional">(optional)</span>
            </label>
            <textarea
              id="note"
              rows={3}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              aria-describedby="note-hint"
              aria-invalid={noteBytes > MAX_NOTE_BYTES}
              autoFocus
            />
            <p id="note-hint" className="hint">
              Why you, or a link to your work. It is public. {noteBytes}/{MAX_NOTE_BYTES} bytes.
            </p>
          </div>
          <div className="dialog__actions">
            <button type="button" className="btn btn--ghost" onClick={() => setDialog(null)}>
              Cancel
            </button>
            <button type="submit" className="btn btn--primary" disabled={busy !== null || noteBytes > MAX_NOTE_BYTES}>
              {busy === "apply" ? "Confirm in your wallet…" : "Apply"}
            </button>
          </div>
          {txError && dialog === "apply" && (
            <Notice tone="error" live>
              <p>{txError}</p>
            </Notice>
          )}
        </form>
      </Dialog>

      <Dialog id="drop-dialog" open={dialog === "drop"} onClose={() => setDialog(null)} title="Drop this worker?">
        <p>
          <Name address={job.worker} handle={job.workerHandle} /> has submitted nothing. The job reopens
          {job.mode === Mode.Pick || (dropToPick && job.assignee === ZERO_ADDRESS)
            ? " for you to assign an applicant"
            : " for others to claim"}
          , and this wallet can
          never take it again. The drop is counted on-chain for both of you. The reward stays in escrow.
        </p>
        {job.mode === Mode.Open && job.assignee === ZERO_ADDRESS && (
          <label className="check check--block">
            <input type="checkbox" checked={dropToPick} onChange={(e) => setDropToPick(e.target.checked)} />
            <span>
              Pick the next worker from applicants instead. Recommended: otherwise any wallet can claim the job again at
              once.
            </span>
          </label>
        )}
        <div className="dialog__actions">
          <button type="button" className="btn btn--secondary" onClick={() => setDialog(null)} autoFocus>
            Keep the worker
          </button>
          <button type="button" className="btn btn--danger" onClick={() => run("drop", [job.id, job.mode === Mode.Open && job.assignee === ZERO_ADDRESS && dropToPick])}
            disabled={busy !== null}
          >
            {busy === "drop" ? "Confirm in your wallet…" : "Drop the worker"}
          </button>
        </div>
        {txError && dialog === "drop" && (
          <Notice tone="error" live>
            <p>{txError}</p>
          </Notice>
        )}
      </Dialog>

      <Dialog id="reject-dialog" open={dialog === "reject"} onClose={() => setDialog(null)} title="Reject this submission?">
        <p>
          The job reopens for others until its deadline, and <Name address={job.worker} handle={job.workerHandle} /> can
          never claim it again. The rejection is counted on-chain against both of you. The reward stays in escrow.
        </p>
        <div className="dialog__actions">
          <button type="button" className="btn btn--secondary" onClick={() => setDialog(null)} autoFocus>
            Keep reviewing
          </button>
          <button type="button" className="btn btn--danger" onClick={() => run("reject")} disabled={busy !== null}>
            {busy === "reject" ? "Confirm in your wallet…" : "Reject submission"}
          </button>
        </div>
        {txError && dialog === "reject" && (
          <Notice tone="error" live>
            <p>{txError}</p>
          </Notice>
        )}
      </Dialog>
    </article>
  );
}

const ROLE_TEXT = {
  poster: "poster",
  worker: "worker",
  assignee: "hired worker",
  agent: "Agent ID holder",
  visitor: "wallet without an Agent ID",
  disconnected: "not connected",
} as const;

const DONE_TEXT: Record<ActionName, string> = {
  claim: "Claimed. Submit your result before the deadline.",
  apply: "Applied. The poster will assign one applicant.",
  assign: "Assigned. The worker can start now.",
  drop: "Dropped. The job is open again.",
  pick: "The job now takes applications. Assign one applicant to start.",
  unclaim: "You gave the job back. It is open again.",
  submit: "Result submitted. The poster has 3 days to review it.",
  accept: "Accepted. The reward was paid to the worker.",
  reject: "Rejected. The job is open again.",
  release: "Released. The reward was paid to the worker.",
  cancel: "Cancelled. The reward is back in your wallet.",
  refund: "Refunded. The reward went back to the poster.",
};

function Timeline({ job, now }: { job: Job; now: number }) {
  type Step = { label: string; at?: number; state: "done" | "current" | "todo" | "failed"; note?: string };
  const steps: Step[] = [{ label: "Posted", at: job.createdAt, state: "done" }];
  const s = job.status;
  const claimed = s === Status.Claimed || s === Status.Submitted || s === Status.Paid;
  steps.push({
    label: claimed
      ? job.mode === Mode.Pick
        ? "Assigned"
        : "Claimed"
      : job.mode === Mode.Pick
        ? "Waiting for the poster to pick"
        : job.kind === Kind.Human
          ? "Waiting for a worker"
          : "Waiting for an agent",
    state: claimed ? "done" : s === Status.Open ? "current" : "todo",
  });
  steps.push({
    label: s === Status.Submitted || s === Status.Paid ? "Result submitted" : "Result due",
    at: s === Status.Submitted ? job.submittedAt : job.deadline,
    state: s === Status.Submitted || s === Status.Paid ? "done" : s === Status.Claimed ? "current" : "todo",
    note: s === Status.Submitted ? undefined : `by ${formatDateTime(job.deadline)}`,
  });
  if (s === Status.Submitted) {
    steps.push({ label: "In review", at: reviewEndsAt(job), state: "current", note: `until ${formatDateTime(reviewEndsAt(job))}` });
  }
  if (s === Status.Cancelled) steps.push({ label: "Cancelled by the poster", state: "failed" });
  else if (s === Status.Refunded) steps.push({ label: "Refunded to the poster", state: "failed" });
  else steps.push({ label: s === Status.Paid ? "Paid" : "Payment", state: s === Status.Paid ? "done" : "todo" });

  return (
    <ol className="timeline">
      {steps.map((st, i) => (
        <li key={i} data-state={st.state} aria-current={st.state === "current" ? "step" : undefined}>
          <span className="timeline__label">{st.label}</span>
          {st.note ? (
            <span className="timeline__time">{st.note}</span>
          ) : (
            st.at !== undefined && (
              <time className="timeline__time" dateTime={new Date(st.at * 1000).toISOString()} title={formatDateTime(st.at)}>
                {relativeTime(st.at, now)}
              </time>
            )
          )}
        </li>
      ))}
    </ol>
  );
}

function NotFoundJob() {
  return (
    <div className="empty">
      <h1>Job not found</h1>
      <p>
        There is no job with that number. <Link to="/">Back to all jobs</Link>
      </p>
    </div>
  );
}
