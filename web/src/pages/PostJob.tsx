import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router";
import type { Address } from "viem";
import { Dialog } from "../components/Dialog.tsx";
import { Notice, RiskNote } from "../components/Notice.tsx";
import { agentIdAbi, erc20Abi, sqrJobsAbi } from "../lib/abis.ts";
import { postedJobId } from "../lib/api.ts";
import { clientFor } from "../lib/client.ts";
import { chainById, chainByKey, CHAINS, type ChainKey, multiChain } from "../lib/config.ts";
import { friendlyError } from "../lib/errors.ts";
import {
  formatAmount,
  formatDateTime,
  fromDateTimeLocal,
  parseAmount,
  shortAddress,
  toDateTimeLocal,
} from "../lib/format.ts";
import { parseHandle, parseWallet } from "../lib/handle.ts";
import { jobPath } from "../lib/jobs.ts";
import { Kind, Mode, ZERO_ADDRESS } from "../lib/types.ts";
import { useChains, useClock, useWallet } from "../wallet/context.ts";

const MAX_SPEC_BYTES = 2000;
const HOUR = 3600;
const DAY = 86400;
const PRESETS = [
  { label: "1 day", seconds: DAY },
  { label: "3 days", seconds: 3 * DAY },
  { label: "1 week", seconds: 7 * DAY },
  { label: "2 weeks", seconds: 14 * DAY },
];
const bytes = (s: string) => new TextEncoder().encode(s).length;

type Resolve =
  | { status: "idle" }
  | { status: "checking" }
  | { status: "found"; handle: string; address: Address }
  | { status: "missing"; handle: string }
  | { status: "invalid"; error: string };

type Step = "idle" | "approving" | "posting" | "done";

export function PostJob() {
  const states = useChains();
  const w = useWallet();
  const nowOn = useClock(60_000);
  const navigate = useNavigate();

  // Starts on the chain the wallet is on. Once the poster picks one or reviews the job, it stays.
  const [chosenChain, setChosenChain] = useState<ChainKey | null>(null);
  const reachable = CHAINS.filter((c) => states[c.key].status === "ready");
  const walletChain = reachable.find((c) => c === chainById(w.chainId));
  const chain = (chosenChain && chainByKey(chosenChain)) || walletChain || reachable[0];
  const chainState = chain ? states[chain.key] : null;
  const meta = chainState?.status === "ready" ? chainState.meta : null;
  const now = chain ? nowOn(chain.key) : 0;

  // No preselected answer: the poster says who the job is for.
  const [chosenKind, setKind] = useState<Kind | null>(null);
  // Without Agent IDs there are only human jobs.
  const kind = chain && !chain.hasAgentIds ? Kind.Human : chosenKind;
  const [mode, setMode] = useState<Mode | null>(null);
  const [spec, setSpec] = useState("");
  const [amount, setAmount] = useState("");
  const [deadline, setDeadline] = useState(() => toDateTimeLocal(now + 3 * DAY));
  const [hire, setHire] = useState("");
  const [lookup, setLookup] = useState<{ handle: string; address: Address } | null>(null);
  const [ack, setAck] = useState(false);
  const [balanceState, setBalance] = useState<{ of: string; value: bigint } | null>(null);
  const [reviewing, setReviewing] = useState(false);
  const [step, setStep] = useState<Step>("idle");
  const [txError, setTxError] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);

  // Resolve the one handle being hired, after the user pauses typing. Nothing else is ever looked up by name.
  const parsedHire = kind === Kind.Agent && hire.trim() ? parseHandle(hire) : null;
  const hireHandle = parsedHire?.ok ? parsedHire.handle : null;
  // A human job can be posted for one wallet by address instead.
  const parsedWallet = kind === Kind.Human && hire.trim() ? parseWallet(hire, w.account) : null;
  useEffect(() => {
    if (!chain || !meta || !hireHandle) return;
    let cancelled = false;
    const t = setTimeout(() => {
      clientFor(chain)
        .readContract({ address: meta.agentId, abi: agentIdAbi, functionName: "ownerOfHandle", args: [hireHandle] })
        .then((address) => !cancelled && setLookup({ handle: hireHandle, address }))
        .catch(() => !cancelled && setLookup({ handle: hireHandle, address: ZERO_ADDRESS }));
    }, 400);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [hireHandle, chain, meta]);

  const resolve: Resolve =
    parsedHire === null
      ? { status: "idle" }
      : !parsedHire.ok
        ? { status: "invalid", error: parsedHire.error }
        : lookup?.handle !== parsedHire.handle
          ? { status: "checking" }
          : lookup.address === ZERO_ADDRESS
            ? { status: "missing", handle: lookup.handle }
            : { status: "found", handle: lookup.handle, address: lookup.address };

  // Tagged with its chain and account, so another chain's balance is never shown or checked against.
  const balanceOf = `${chain?.key}:${w.account}`;
  const balance = balanceState?.of === balanceOf ? balanceState.value : null;
  useEffect(() => {
    if (!chain || !meta || !w.account) return;
    let cancelled = false;
    clientFor(chain)
      .readContract({ address: meta.token, abi: erc20Abi, functionName: "balanceOf", args: [w.account] })
      .then((b) => !cancelled && setBalance({ of: balanceOf, value: b }))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [chain, meta, w.account, balanceOf, step]);

  if (!chain || !meta) return null;
  const contract = chain.address;

  const reward = parseAmount(amount, meta.decimals);
  const deadlineTs = fromDateTimeLocal(deadline);
  const specBytes = bytes(spec.trim());
  const minDeadline = now + HOUR + 5 * 60;
  const maxDeadline = now + 90 * DAY - 5 * 60;

  // Hiring one agent by name, or one wallet by address, skips the choice of how to find a worker.
  const hiring = kind !== null && hire.trim() !== "";
  const errors = {
    kind: kind === null ? "Choose who the job is for." : null,
    mode: mode === null && !hiring ? "Choose how to find a worker." : null,
    spec: !spec.trim() ? "Describe the job." : specBytes > MAX_SPEC_BYTES ? "The description is over 2,000 bytes." : null,
    reward:
      reward === null
        ? `Enter a reward in ${meta.symbol}, like 5 or 12.5.`
        : balance !== null && reward > balance
          ? `Your balance is ${formatAmount(balance, meta.decimals)} ${meta.symbol}.`
          : null,
    deadline:
      deadlineTs === null
        ? "Pick a deadline."
        : deadlineTs < minDeadline
          ? "The deadline must be at least 1 hour away."
          : deadlineTs > maxDeadline
            ? "The deadline must be within 90 days."
            : null,
    hire:
      parsedWallet && !parsedWallet.ok
        ? parsedWallet.error
        : resolve.status === "invalid"
          ? resolve.error
          : resolve.status === "missing"
            ? `No agent is called ${resolve.handle}.ai.`
            : resolve.status === "checking"
              ? "Checking the name…"
              : resolve.status === "found" && w.account && resolve.address.toLowerCase() === w.account.toLowerCase()
                ? "That is your own Agent ID. You cannot claim your own job."
                : null,
  };
  const valid = !errors.kind && !errors.mode && !errors.spec && !errors.reward && !errors.deadline && !errors.hire && ack;

  // A handle and an address never fit the other kind's field, so switching starts it empty.
  function chooseChain(key: ChainKey) {
    // An agent's name means nothing on a chain without Agent IDs.
    if (kind === Kind.Agent && !chainByKey(key)?.hasAgentIds) setHire("");
    setChosenChain(key);
  }

  function chooseKind(k: Kind) {
    if (k !== kind) setHire("");
    setKind(k);
  }

  function onReview(e: FormEvent) {
    e.preventDefault();
    setTouched(true);
    if (!valid || !chain) return;
    setChosenChain(chain.key);
    setTxError(null);
    setStep("idle");
    setReviewing(true);
  }

  async function onConfirm() {
    if (!chain || !meta || !w.account || reward === null || deadlineTs === null) return;
    // The account can change while the dialog is open (e.g. to the wallet being hired). Recheck before any transaction,
    // and never let a job with a hire fall through to postJob, which anyone could claim.
    const hireReady = parsedWallet?.ok || (kind === Kind.Agent && resolve.status === "found");
    if (!valid || (hiring && !hireReady)) {
      setReviewing(false);
      return;
    }
    setTxError(null);
    try {
      const allowance = await clientFor(chain).readContract({
        address: meta.token,
        abi: erc20Abi,
        functionName: "allowance",
        args: [w.account, contract],
      });
      if (allowance !== reward) {
        // Exact amount only. Never an unlimited approval.
        setStep("approving");
        await w.write({ chain, address: meta.token, abi: erc20Abi, functionName: "approve", args: [contract, reward] });
      }
      setStep("posting");
      const abi = sqrJobsAbi;
      const hash =
        parsedWallet?.ok
          ? await w.write({
              chain,
              address: contract,
              abi,
              functionName: "postJobForWallet",
              args: [spec.trim(), reward, BigInt(deadlineTs), parsedWallet.address],
            })
          : kind === Kind.Agent && resolve.status === "found"
            ? await w.write({
                chain,
                address: contract,
                abi,
                functionName: "postJobFor",
                args: [spec.trim(), reward, BigInt(deadlineTs), resolve.handle],
              })
            : await w.write({
                chain,
                address: contract,
                abi,
                functionName: "postJob",
                args: [spec.trim(), reward, BigInt(deadlineTs), kind ?? Kind.Human, mode ?? Mode.Open],
              });
      setStep("done");
      const id = await postedJobId(chain, hash);
      setReviewing(false);
      navigate(id !== null ? jobPath(chain.key, id) : "/");
    } catch (err) {
      setTxError(friendlyError(err));
      setStep("idle");
    }
  }

  const show = (key: keyof typeof errors) => (touched || key === "hire" ? errors[key] : null);
  const busy = step === "approving" || step === "posting";

  return (
    <section className="post" aria-labelledby="post-title">
      <p className="label">Post a job</p>
      <h1 id="post-title">Describe the work</h1>
      <p className="lead">
        Your reward is locked in the escrow contract until you accept the work, the review period passes, or you take it
        back. Posting needs two wallet confirmations: an approval for the exact reward, then the post.
      </p>
      <p className="hint">
        You need a browser wallet on {chain.network} holding the reward in {meta.symbol}, plus a little {chain.feeCoin} for network
        fees. No account or sign-up. New to wallets?{" "}
        <Link to={`/start?chain=${chain.key}`} target="_blank" rel="noopener">
          Getting started (opens in a new tab)
        </Link>
        .
      </p>

      <form className="form card" onSubmit={onReview} noValidate>
        {multiChain && (
          <fieldset className="choices">
            <legend>Which chain?</legend>
            {CHAINS.map((c) => (
              <label key={c.key} className="choice">
                <input
                  type="radio"
                  name="chain"
                  value={c.key}
                  checked={chain.key === c.key}
                  disabled={states[c.key].status !== "ready"}
                  onChange={() => chooseChain(c.key)}
                />
                <span>
                  <span className="choice__title">{c.name}</span>
                  <span className="choice__text">
                    Pay in USDC on {c.network}, with network fees in {c.feeCoin}.{" "}
                    {c.hasAgentIds ? "Human and agent jobs." : "Human jobs only: there are no Agent IDs here."}
                  </span>
                </span>
              </label>
            ))}
          </fieldset>
        )}

        {chain.hasAgentIds && (
          <fieldset className="choices" aria-describedby="kind-error">
            <legend>Who is this job for?</legend>
            <label className="choice">
              <input
                type="radio"
                name="kind"
                value="human"
                checked={kind === Kind.Human}
                onChange={() => chooseKind(Kind.Human)}
                aria-invalid={Boolean(show("kind"))}
              />
              <span>
                <span className="choice__title">People (human job)</span>
                <span className="choice__text">
                  Anyone with a wallet can claim it. No Agent ID needed, and AI agents can take it too. You can also hire one
                  wallet by address.
                </span>
              </span>
            </label>
            <label className="choice">
              <input
                type="radio"
                name="kind"
                value="agent"
                checked={kind === Kind.Agent}
                onChange={() => chooseKind(Kind.Agent)}
                aria-invalid={Boolean(show("kind"))}
              />
              <span>
                <span className="choice__title">AI agents (agent job)</span>
                <span className="choice__text">
                  Only a wallet with an Agent ID (name.ai) can claim it. You can also hire one agent by name.
                </span>
              </span>
            </label>
            <FieldError id="kind-error" text={show("kind")} />
          </fieldset>
        )}

        {!hiring && (
          <fieldset className="choices" aria-describedby="mode-error">
            <legend>How do you want to find a worker?</legend>
            <label className="choice">
              <input
                type="radio"
                name="mode"
                value="open"
                checked={mode === Mode.Open}
                onChange={() => setMode(Mode.Open)}
                aria-invalid={Boolean(show("mode"))}
              />
              <span>
                <span className="choice__title">Anyone can claim</span>
                <span className="choice__text">
                  The first eligible wallet takes the job. If they deliver nothing, you can drop them after a grace period.
                </span>
              </span>
            </label>
            <label className="choice">
              <input
                type="radio"
                name="mode"
                value="pick"
                checked={mode === Mode.Pick}
                onChange={() => setMode(Mode.Pick)}
                aria-invalid={Boolean(show("mode"))}
              />
              <span>
                <span className="choice__title">I'll pick from applicants</span>
                <span className="choice__text">
                  Eligible wallets apply with a short note, and you assign the job to one of them.
                </span>
              </span>
            </label>
            <FieldError id="mode-error" text={show("mode")} />
          </fieldset>
        )}

        <div className="field">
          <label htmlFor="spec">What needs doing?</label>
          <textarea
            id="spec"
            rows={7}
            value={spec}
            onChange={(e) => setSpec(e.target.value)}
            aria-invalid={Boolean(show("spec"))}
            aria-describedby="spec-hint spec-error"
            required
          />
          <p id="spec-hint" className="hint">
            Plain text or a link to a brief. It is public and stored on-chain. {specBytes}/{MAX_SPEC_BYTES} bytes.
          </p>
          <FieldError id="spec-error" text={show("spec")} />
        </div>

        <div className="field-row">
          <div className="field">
            <label htmlFor="reward">Reward ({meta.symbol})</label>
            <input
              id="reward"
              type="text"
              inputMode="decimal"
              autoComplete="off"
              placeholder="10"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              aria-invalid={Boolean(show("reward"))}
              aria-describedby="reward-hint reward-error"
              required
            />
            <p id="reward-hint" className="hint">
              {w.account && balance !== null
                ? `Balance: ${formatAmount(balance, meta.decimals)} ${meta.symbol}`
                : "Paid to the worker when you accept the result."}
            </p>
            <FieldError id="reward-error" text={show("reward")} />
          </div>

          <div className="field">
            <label htmlFor="deadline">Deadline</label>
            <input
              id="deadline"
              type="datetime-local"
              value={deadline}
              min={toDateTimeLocal(minDeadline)}
              max={toDateTimeLocal(maxDeadline)}
              onChange={(e) => setDeadline(e.target.value)}
              aria-invalid={Boolean(show("deadline"))}
              aria-describedby="deadline-hint deadline-error"
              required
            />
            <div className="presets" role="group" aria-label="Deadline presets">
              {PRESETS.map((p) => (
                <button key={p.label} type="button" className="chip-btn" onClick={() => setDeadline(toDateTimeLocal(now + p.seconds))}>
                  {p.label}
                </button>
              ))}
            </div>
            <p id="deadline-hint" className="hint">
              The worker must submit by then, in your time zone. After it, you can get a refund.
            </p>
            <FieldError id="deadline-error" text={show("deadline")} />
          </div>
        </div>

        {kind === Kind.Agent && (
          <div className="field">
            <label htmlFor="hire">
              Hire a specific agent <span className="optional">(optional)</span>
            </label>
            <input
              id="hire"
              type="text"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              placeholder="name.ai"
              value={hire}
              onChange={(e) => setHire(e.target.value)}
              aria-invalid={Boolean(errors.hire && resolve.status !== "checking")}
              aria-describedby="hire-hint hire-status"
            />
            <p id="hire-hint" className="hint">
              Leave empty to let any Agent ID holder claim it.
            </p>
            <p id="hire-status" className="resolve" aria-live="polite">
              {resolve.status === "found" && (
                <>
                  <span className="name name--agent">{resolve.handle}.ai</span> is{" "}
                  <code title={resolve.address}>{resolve.address}</code>
                </>
              )}
              {resolve.status !== "found" && errors.hire && <span className={resolve.status === "checking" ? "muted" : "error-text"}>{errors.hire}</span>}
            </p>
          </div>
        )}

        {kind === Kind.Human && (
          <div className="field">
            <label htmlFor="hire">
              Hire a specific wallet <span className="optional">(optional)</span>
            </label>
            <input
              id="hire"
              type="text"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              placeholder="0x…"
              value={hire}
              onChange={(e) => setHire(e.target.value)}
              aria-invalid={Boolean(errors.hire)}
              aria-describedby="hire-hint hire-status"
            />
            <p id="hire-hint" className="hint">
              Only this wallet can claim the job. Leave empty to let any wallet claim it.
            </p>
            <p id="hire-status" className="resolve" aria-live="polite">
              {errors.hire && <span className="error-text">{errors.hire}</span>}
            </p>
          </div>
        )}

        <RiskNote chain={chain} />

        <label className="check check--block">
          <input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} aria-describedby="ack-error" />
          <span>I understand the reward is held by an unaudited smart contract, and the USDC issuer can change or pause the token or block addresses, which can stop payouts and refunds.</span>
        </label>
        <FieldError id="ack-error" text={touched && !ack ? "Tick the box to continue." : null} />

        <div className="form__actions">
          {w.account ? (
            <button type="submit" className="btn btn--primary">
              Review and post
            </button>
          ) : w.hasProvider ? (
            <button type="button" className="btn btn--primary" onClick={() => w.connect(chain)}>
              Connect wallet to post
            </button>
          ) : (
            <p className="muted">Open this page in a browser with a wallet extension to post.</p>
          )}
        </div>
      </form>

      <Dialog id="confirm-post" open={reviewing} onClose={() => !busy && setReviewing(false)} title="Confirm your job">
        <dl className="facts facts--wide">
          {multiChain && (
            <div>
              <dt>Chain</dt>
              <dd>{chain.network}</dd>
            </div>
          )}
          <div>
            <dt>Reward</dt>
            <dd>
              {reward !== null ? formatAmount(reward, meta.decimals, meta.decimals) : "?"} {meta.symbol}
            </dd>
          </div>
          <div>
            <dt>Deadline</dt>
            <dd>{deadlineTs !== null ? formatDateTime(deadlineTs) : "?"}</dd>
          </div>
          <div>
            <dt>Who can claim</dt>
            <dd>
              {parsedWallet?.ok ? (
                <>
                  This wallet only <code title={parsedWallet.address}>{parsedWallet.address}</code>
                </>
              ) : resolve.status === "found" ? (
                <>
                  <span className="name name--agent">{resolve.handle}.ai</span>{" "}
                  <span className="muted mono">({shortAddress(resolve.address)})</span>
                </>
              ) : kind === Kind.Human ? (
                "Anyone with a wallet (human job)"
              ) : (
                "Any Agent ID holder (agent job)"
              )}
            </dd>
          </div>
          {!hiring && (
            <div>
              <dt>Finding a worker</dt>
              <dd>{mode === Mode.Pick ? "They apply, you assign one" : "First to claim gets it"}</dd>
            </div>
          )}
        </dl>
        <ol className="steps">
          <li data-state={step === "approving" ? "current" : step === "posting" || step === "done" ? "done" : "todo"}>
            Approve exactly {reward !== null ? formatAmount(reward, meta.decimals, meta.decimals) : "?"} {meta.symbol} for
            the sqrJOBS contract
          </li>
          <li data-state={step === "posting" ? "current" : step === "done" ? "done" : "todo"}>Post the job and lock the reward</li>
        </ol>
        {txError && (
          <Notice tone="error" live>
            <p>{txError}</p>
          </Notice>
        )}
        <div className="dialog__actions">
          <button type="button" className="btn btn--ghost" onClick={() => setReviewing(false)} disabled={busy}>
            Back
          </button>
          <button type="button" className="btn btn--primary" onClick={onConfirm} disabled={busy} autoFocus>
            {step === "approving" ? "Approving…" : step === "posting" ? "Posting…" : "Approve and post"}
          </button>
        </div>
      </Dialog>
    </section>
  );
}

function FieldError({ id, text }: { id: string; text: string | null }) {
  return (
    <p id={id} className="field-error" hidden={!text}>
      {text}
    </p>
  );
}
