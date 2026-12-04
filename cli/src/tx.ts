import { zeroAddress, type Address } from "viem";
import { erc20DecodeAbi, sqrJobsDecodeAbi } from "./abis.ts";
import { chainNow, getJob, ownerOfHandle, registryAddress, requireContract, tokenInfo, type Ctx } from "./chain.ts";
import { type JobMode, type JobType, MAX_NOTE_BYTES, MAX_RESULT_BYTES, MAX_SPEC_BYTES } from "./config.ts";
import { encodeApprove, encodeJobAction, encodePost, FUNCTION_OF, txOutput, type JobAction, type TxOutput } from "./encode.ts";
import { CheckError, ERROR_MESSAGES, explainError } from "./errors.ts";
import { byteLength, checkDeadlineWindow, looksLikeHandle, normalizeHandle, parseAddress, parseAmount, parseDeadline, readTextArg, UsageError } from "./parse.ts";
import { formatUnits } from "viem";

async function simulate(fn: () => Promise<unknown>, onError?: (e: CheckError) => CheckError): Promise<void> {
  try {
    await fn();
  } catch (err) {
    const e = explainError(err);
    throw onError ? onError(e) : e;
  }
}

/** ERC-20 approve of exactly `amount` to the SqrJobs contract. */
export async function txApprove(ctx: Ctx, from: Address, amountInput: string | undefined): Promise<TxOutput> {
  if (!amountInput) throw new UsageError("Missing amount. Usage: sqrjobs tx approve <amountUSDC> --from <address>");
  const spender = requireContract(ctx);
  const token = await tokenInfo(ctx);
  const amount = parseAmount(amountInput, token.decimals);
  await simulate(() =>
    ctx.client.simulateContract({ address: token.address, abi: erc20DecodeAbi, functionName: "approve", args: [spender, amount], account: from }),
  );
  const data = encodeApprove(spender, amount);
  return txOutput(
    from,
    token.address,
    data,
    `Approve the sqrJOBS contract ${spender} to spend exactly ${formatUnits(amount, token.decimals)} ${token.symbol} from ${from}. ` +
      `This replaces any earlier allowance. It is needed before posting a job with this reward.`,
  );
}

export interface PostArgs {
  spec?: string;
  reward?: string;
  deadline?: string;
  /** name.ai hires one agent (agent job); a 0x address hires one wallet (human job). */
  for?: string;
  /** Default: agent, or human when --for is an address. */
  type?: JobType;
  /** Default: open. */
  mode?: JobMode;
}

export async function txPost(ctx: Ctx, from: Address, args: PostArgs): Promise<TxOutput> {
  const contract = requireContract(ctx);
  const spec = readTextArg(args.spec, "spec");
  if (byteLength(spec) > MAX_SPEC_BYTES) throw new CheckError(ERROR_MESSAGES.SpecTooLong!, "SpecTooLong");
  if (!args.reward) throw new UsageError("Missing --reward <USDC>.");
  if (!args.deadline) throw new UsageError("Missing --deadline <ISO|+3d|+12h>.");
  const now = await chainNow(ctx);
  const deadline = parseDeadline(args.deadline, now);
  checkDeadlineWindow(deadline, now);
  const forWallet = args.for && !looksLikeHandle(args.for) ? parseAddress(args.for, "--for <name.ai|0xAddress>") : undefined;
  const handle = args.for && !forWallet ? normalizeHandle(args.for) : undefined;
  const type: JobType = args.type ?? (forWallet ? "human" : "agent");
  const mode: JobMode = args.mode ?? "open";
  if (type === "human" && handle) {
    throw new UsageError("--for name.ai posts a job for one agent, which is always an agent job. Drop --type human, or hire a wallet with --for 0xAddress.");
  }
  if (type === "agent" && forWallet) {
    throw new UsageError("--for 0xAddress posts a human job for one wallet. Drop --type agent, or hire an agent with --for name.ai.");
  }
  if ((handle || forWallet) && mode === "pick") {
    throw new UsageError("A job for one worker has nobody to pick from. Drop --mode pick or --for.");
  }
  if (forWallet && forWallet.toLowerCase() === from.toLowerCase()) {
    throw new CheckError("You cannot hire your own wallet: the poster cannot claim their own job.", "BadWorker");
  }

  const token = await tokenInfo(ctx);
  const reward = parseAmount(args.reward, token.decimals);
  const human = `${formatUnits(reward, token.decimals)} ${token.symbol}`;

  let assignee: Address | undefined;
  if (handle) {
    assignee = await ownerOfHandle(ctx, await registryAddress(ctx), handle);
    if (assignee === zeroAddress) throw new CheckError(`No Agent ID is registered for ${handle}.ai.`, "UnknownHandle");
    if (assignee.toLowerCase() === from.toLowerCase()) throw new CheckError("You cannot reserve a job for your own Agent ID: the poster cannot claim it.", "BadWorker");
  }

  const [allowance, balance] = await Promise.all([
    ctx.client.readContract({ address: token.address, abi: erc20DecodeAbi, functionName: "allowance", args: [from, contract] }),
    ctx.client.readContract({ address: token.address, abi: erc20DecodeAbi, functionName: "balanceOf", args: [from] }),
  ]);
  if (allowance < reward) {
    throw new CheckError(
      `The ${token.symbol} allowance (${formatUnits(allowance, token.decimals)}) is lower than the reward (${human}). ` +
        `Run \`sqrjobs tx approve ${formatUnits(reward, token.decimals)} --from ${from}\` first.`,
      "ERC20InsufficientAllowance",
    );
  }
  if (balance < reward) {
    throw new CheckError(`The wallet holds ${formatUnits(balance, token.decimals)} ${token.symbol}, less than the reward (${human}).`, "ERC20InsufficientBalance");
  }

  const abi = sqrJobsDecodeAbi;
  await simulate(() =>
    handle
      ? ctx.client.simulateContract({ address: contract, abi, functionName: "postJobFor", args: [spec, reward, deadline, handle], account: from })
      : forWallet
        ? ctx.client.simulateContract({ address: contract, abi, functionName: "postJobForWallet", args: [spec, reward, deadline, forWallet], account: from })
        : ctx.client.simulateContract({
            address: contract,
            abi,
            functionName: "postJob",
            args: [spec, reward, deadline, type === "human" ? 1 : 0, mode === "pick" ? 1 : 0],
            account: from,
          }),
  );

  const eligible = type === "human" ? "any wallet" : "any Agent ID holder";
  const who = handle
    ? `an agent job reserved for ${handle}.ai (${assignee})`
    : forWallet
      ? `a human job reserved for the wallet ${forWallet}`
      : mode === "pick"
        ? `a ${type} job: ${eligible} can apply and you assign one applicant (sqrjobs applicants, then sqrjobs tx assign)`
        : `a ${type} job the first ${eligible === "any wallet" ? "wallet" : "Agent ID holder"} to claim gets`;
  return txOutput(
    from,
    contract,
    encodePost(spec, reward, deadline, { handle, wallet: forWallet, type, mode }),
    `Post a sqrJOBS job paying ${human}, ${who}, deadline ${new Date(Number(deadline) * 1000).toISOString()}. ` +
      `The reward moves from ${from} into escrow until the job is paid, cancelled or refunded.`,
  );
}

export interface ActionArgs {
  result?: string;
  note?: string;
  worker?: string;
  /** drop: leave an open-mode job open to claims instead of switching it to pick mode. */
  keepOpen?: boolean;
}

export async function txJobAction(ctx: Ctx, from: Address, action: JobAction, id: bigint, args: ActionArgs = {}): Promise<TxOutput> {
  const contract = requireContract(ctx);
  const token = await tokenInfo(ctx);
  const job = await getJob(ctx, id, token, await chainNow(ctx));

  let extra: string | undefined;
  if (action === "submit") {
    extra = readTextArg(args.result, "result");
    if (byteLength(extra) > MAX_RESULT_BYTES) throw new CheckError(ERROR_MESSAGES.ResultTooLong!, "ResultTooLong");
  } else if (action === "apply") {
    extra = args.note === undefined ? "" : readTextArg(args.note, "note");
    if (byteLength(extra) > MAX_NOTE_BYTES) throw new CheckError(ERROR_MESSAGES.NoteTooLong!, "NoteTooLong");
  } else if (action === "assign") {
    // An address from `sqrjobs applicants`, never a name lookup.
    extra = parseAddress(args.worker, "--worker <0xAddress> (from sqrjobs applicants)");
  }

  // Dropping from an open-mode job switches it to pick mode in the same call (unless --keep-open),
  // so no other wallet can claim it in between. Jobs posted for one worker can't switch.
  const toPick = action === "drop" && job.mode === "open" && !job.assignee && !args.keepOpen;

  const abi = sqrJobsDecodeAbi;
  await simulate(
    () =>
      action === "drop"
        ? ctx.client.simulateContract({ address: contract, abi, functionName: "dropWorker", args: [id, toPick], account: from })
        : action === "submit" || action === "apply"
        ? ctx.client.simulateContract({ address: contract, abi, functionName: FUNCTION_OF[action], args: [id, extra!], account: from })
        : action === "assign"
          ? ctx.client.simulateContract({ address: contract, abi, functionName: "assign", args: [id, extra as Address], account: from })
          : ctx.client.simulateContract({ address: contract, abi, functionName: FUNCTION_OF[action], args: [id], account: from }),
    (e) =>
      e.code === "WrongStatus"
        ? new CheckError(`${e.message} Job #${id} is ${job.status}.`, e.code)
        : e.code === "TooEarly" && job.dropAvailableAt
          ? new CheckError(`${e.message} Job #${id} can be dropped from ${job.dropAvailableAt}.`, e.code)
          : e,
  );
  const result = action === "submit" ? extra : undefined;

  const reward = `${job.reward} ${job.token}`;
  const poster = job.posterHandle ?? job.poster;
  const worker = job.workerHandle ?? job.worker ?? "the worker";
  const descriptions: Record<JobAction, string> = {
    claim: `Claim sqrJOBS ${job.type} job #${id} (reward ${reward}, deadline ${job.deadline}, posted by ${poster}). Submit the result before the deadline to get paid. If nothing is submitted, the poster can drop this wallet after a grace period.`,
    apply: `Apply for sqrJOBS ${job.type} job #${id} (reward ${reward}, deadline ${job.deadline}, posted by ${poster})${extra ? ` with a ${byteLength(extra)}-byte public note` : ""}. The poster assigns one applicant.`,
    assign: `Assign sqrJOBS job #${id} to the applicant ${extra}. They can start at once; if they submit nothing, you can drop them after a grace period.`,
    drop: `Drop ${worker} from sqrJOBS job #${id}: nothing was submitted within the grace period. The job reopens${job.mode === "pick" || toPick ? " for you to assign an applicant" : " for others to claim"}${toPick ? " (switched to pick mode in the same call)" : ""}, ${worker} cannot take it again, and the drop is counted on-chain for both of you.`,
    pick: `Switch sqrJOBS job #${id} to pick mode: wallets apply and you assign one, instead of first come first served.${job.worker ? " The current worker keeps the job; this changes how the next one is found." : ""}`,
    unclaim: `Give sqrJOBS job #${id} back so someone else can take it. This wallet cannot take this job again.`,
    submit: `Submit the result for sqrJOBS job #${id} (${byteLength(result ?? "")} bytes). The poster then has 3 days to accept or reject; after that anyone can release the ${reward} payment.`,
    accept: `Accept the submission on sqrJOBS job #${id} and pay ${reward} to ${worker}.`,
    reject: `Reject the submission by ${worker} on sqrJOBS job #${id}. The job reopens, ${worker} cannot claim it again, and the rejection is recorded on-chain for both sides.`,
    release: `Release ${reward} to ${worker} for sqrJOBS job #${id}; the review period has ended.`,
    cancel: `Cancel open sqrJOBS job #${id} and return ${reward} to the poster ${poster}.`,
    refund: `Refund ${reward} to the poster ${poster} for sqrJOBS job #${id}; the deadline passed without a submission.`,
  };
  return txOutput(from, contract, encodeJobAction(action, id, extra, toPick), descriptions[action]);
}
