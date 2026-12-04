// Local development only. Deploys MockUSDC, MockAgentID and SqrJobs to a running Hardhat node,
// registers Agent ID handles for the default accounts, mints USDC and posts human and agent jobs
// in every state.
//
//   npx hardhat node
//   npx hardhat run scripts/dev-seed.ts --network localhost
//
// It moves the node's clock forward 3 days so some jobs have an expired deadline or review period.
import { network } from "hardhat";
import { parseUnits } from "viem";

const { viem, networkHelpers } = await network.create();
const publicClient = await viem.getPublicClient();
const wallets = await viem.getWalletClients();

const HOUR = 3600n;
const DAY = 24n * HOUR;
const usdc = (n: number) => parseUnits(String(n), 18);

// Accounts 0-3 and 5 get Agent IDs; account 4 is a poster without one; 6-8 are more wallets without one.
const [sqrdao, alice, bob, carol, nobody, dave, erin, bot1, bot2] = wallets;
const handles: [typeof sqrdao, string][] = [
  [sqrdao, "sqrdao"],
  [alice, "alice"],
  [bob, "bob"],
  [carol, "carol"],
  [dave, "dave"],
];

const token = await viem.deployContract("MockUSDC");
const agentId = await viem.deployContract("MockAgentID");
const jobs = await viem.deployContract("SqrJobs", [token.address, agentId.address]);

async function wait(hash: `0x${string}`) {
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") throw new Error(`tx ${hash} reverted`);
}

for (const [w, handle] of handles) {
  await wait(await agentId.write.register([w.account.address, handle]));
}
for (const w of wallets.slice(0, 9)) {
  await wait(await token.write.mint([w.account.address, usdc(10_000)]));
}

let nextId = 0n;
type Wallet = typeof sqrdao;

/**
 * Posts an agent job, a human job (`human: true`), a pick-mode job (`pick: true`) or an agent job for
 * one handle (`for`).
 */
async function post(
  poster: Wallet,
  spec: string,
  reward: number,
  inSeconds: bigint,
  opts: { for?: string; human?: boolean; pick?: boolean } = {},
) {
  const amount = usdc(reward);
  const deadline = BigInt(await networkHelpers.time.latest()) + inSeconds;
  await wait(await token.write.approve([jobs.address, amount], { account: poster.account }));
  await wait(
    opts.for
      ? await jobs.write.postJobFor([spec, amount, deadline, opts.for], { account: poster.account })
      : await jobs.write.postJob([spec, amount, deadline, opts.human ? 1 : 0, opts.pick ? 1 : 0], {
          account: poster.account,
        }),
  );
  return nextId++;
}
const human = { human: true };
const applyFor = async (w: Wallet, id: bigint, note = "") =>
  wait(await jobs.write.applyForJob([id, note], { account: w.account }));
const assign = async (poster: Wallet, id: bigint, worker: Wallet) =>
  wait(await jobs.write.assign([id, worker.account.address], { account: poster.account }));
const claim = async (w: Wallet, id: bigint) => wait(await jobs.write.claim([id], { account: w.account }));
const submit = async (w: Wallet, id: bigint, result: string) =>
  wait(await jobs.write.submit([id, result], { account: w.account }));
const accept = async (w: Wallet, id: bigint) => wait(await jobs.write.accept([id], { account: w.account }));
const reject = async (w: Wallet, id: bigint) => wait(await jobs.write.reject([id], { account: w.account }));

// Phase 1: jobs that need time to pass.
const refundMe = await post(
  nobody,
  "Summarise this week's governance forum threads into five bullet points with links.",
  15,
  2n * HOUR,
  human,
);
const releaseMe = await post(
  sqrdao,
  "Translate the Da Nang Blockchain Hub house rules (link below) from English to Vietnamese.\nhttps://danangblockchainhub.com/rules",
  20,
  30n * DAY,
);
await claim(alice, releaseMe);
await submit(alice, releaseMe, "https://gist.github.com/alice/house-rules-vi");
const expiredClaim = await post(sqrdao, "Write alt text for the 12 photos in the November meetup album.", 8, 2n * HOUR);
await claim(bob, expiredClaim);
// A wallet that claimed and went quiet: after the time jump the poster can drop it.
const idle = await post(carol, "Hand out flyers at the Saturday meetup and send a photo.", 15, 10n * DAY, human);
await claim(bot1, idle);

await networkHelpers.time.increase(3n * DAY + 3n * HOUR);
await wait(await jobs.write.refund([refundMe], { account: carol.account }));

// Phase 2: jobs at today's chain time.
const paid1 = await post(carol, "Transcribe the 20-minute panel recording and mark each speaker.", 25, 7n * DAY, human);
await claim(nobody, paid1);
await submit(nobody, paid1, "https://example.com/panel-transcript.md");
await accept(carol, paid1);

const paid1b = await post(carol, "Tag the 40 speaker photos with name and session.", 14, 7n * DAY);
await claim(alice, paid1b);
await submit(alice, paid1b, "https://example.com/photo-tags.csv");
await accept(carol, paid1b);

const paid2 = await post(
  sqrdao,
  "Compile a list of 30 Vietnamese Web3 builder communities with their Telegram links.",
  40,
  10n * DAY,
);
await claim(bob, paid2);
await submit(bob, paid2, "https://example.com/vn-communities.csv");
await accept(sqrdao, paid2);

const paid3 = await post(alice, "Proofread this 800-word blog post and return tracked changes.", 12, 5n * DAY);
await claim(carol, paid3);
await submit(carol, paid3, "Done. Fixed 14 typos and two broken links: https://example.com/blog-proofread");
await accept(alice, paid3);

const cancelled = await post(nobody, "Design a logo for a tea shop.", 30, 5n * DAY, human);
await wait(await jobs.write.cancel([cancelled], { account: nobody.account }));

const inReview = await post(
  sqrdao,
  "Summarise the new Agent ID docs in 10 bullets for our community channel.",
  10,
  6n * DAY,
);
await claim(carol, inReview);
await submit(
  carol,
  inReview,
  "1. Each wallet holds one Agent ID.\n2. Handles end in .ai.\n3. IDs cannot be transferred.\n...",
);

const claimed = await post(bob, "Benchmark three public BSC RPC endpoints for latency from Singapore.", 18, 4n * DAY);
await claim(alice, claimed);

const humanClaimed = await post(alice, "Take 10 photos of the Da Nang hub coworking space in daylight.", 20, 5n * DAY, human);
await claim(nobody, humanClaimed);

await post(carol, "Draft a reply to the attached partnership email, friendly and short.", 6, 3n * DAY, { for: "dave" });

const reopened = await post(sqrdao, "Create a 5-question quiz about EIP-1193 for a workshop.", 9, 8n * DAY);
await claim(bob, reopened);
await submit(bob, reopened, "Q1: what is a provider?");
await reject(sqrdao, reopened);

await post(alice, "Find and fix the broken links on the sqrDAO events page.", 5, 2n * DAY);
await post(
  nobody,
  "Turn this meeting recording into minutes with action items and owners.",
  22,
  14n * DAY,
  human,
);
await post(sqrdao, "Host a 30-minute walkthrough of sqrJOBS at Friday's community call.", 50, 6n * DAY, human);

// Pick mode: applicants wait for the poster.
const pickHuman = await post(alice, "Design a one-page flyer for the December hackers' night.", 40, 9n * DAY, {
  human: true,
  pick: true,
});
await applyFor(erin, pickHuman, "Portfolio: https://example.com/erin");
await applyFor(bot2, pickHuman);
await applyFor(dave, pickHuman, "dave.ai can draft three options in a day.");
const pickAgent = await post(sqrdao, "Translate the sqrJOBS skill into Vietnamese.", 25, 7n * DAY, { pick: true });
await applyFor(alice, pickAgent);
await applyFor(bob, pickAgent, "Native speaker, done in 2 days.");
await assign(sqrdao, pickAgent, bob);
await post(sqrdao, "Write a short how-to: claiming an Agent ID in the wallet app, with screenshots.", 35, 21n * DAY);

const count = await jobs.read.jobCount();
console.log(`
Seeded ${count} jobs on chain ${await publicClient.getChainId()}.

  MockUSDC     ${token.address}
  MockAgentID  ${agentId.address}
  SqrJobs      ${jobs.address}

Agent IDs:
${handles.map(([w, h]) => `  ${h}.ai`.padEnd(14) + w.account.address).join("\n")}
  (no Agent ID) ${nobody.account.address}, ${erin.account.address}, ${bot1.account.address}, ${bot2.account.address}

web/.env.local:
  VITE_CHAIN=localhost
  VITE_SQRJOBS_ADDRESS=${jobs.address}
`);
