// Local development only. Deploys SqrJobs as on Base (6-decimal MockUSDC6, NoAgentId) to a second
// Hardhat node and posts a few human jobs, so the website can be tried with two chains.
//
//   npx hardhat node --port 8546 --chain-id 31338
//   npx hardhat run scripts/dev-seed-base.ts --network localbase
import { network } from "hardhat";
import { parseUnits } from "viem";

const { viem } = await network.create();
const publicClient = await viem.getPublicClient();
const wallets = await viem.getWalletClients();
const [sqrdao, alice, bob, , nobody] = wallets;

const DAY = 86400n;
const usdc = (n: string) => parseUnits(n, 6);

const token = await viem.deployContract("MockUSDC6");
const noAgentId = await viem.deployContract("NoAgentId");
const jobs = await viem.deployContract("SqrJobs", [token.address, noAgentId.address]);

async function wait(hash: `0x${string}`) {
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") throw new Error(`tx ${hash} reverted`);
}

for (const w of wallets.slice(0, 9)) await wait(await token.write.mint([w.account.address, usdc("10000")]));

let nextId = 0n;
async function post(poster: typeof sqrdao, spec: string, reward: string, days: bigint, pick = false) {
  const { timestamp } = await publicClient.getBlock();
  await wait(await token.write.approve([jobs.address, usdc(reward)], { account: poster.account }));
  await wait(
    await jobs.write.postJob([spec, usdc(reward), timestamp + days * DAY, 1, pick ? 1 : 0], { account: poster.account }),
  );
  return nextId++;
}

const paid = await post(alice, "Translate the event poster into Vietnamese.", "12.5", 5n);
await wait(await jobs.write.claim([paid], { account: nobody.account }));
await wait(await jobs.write.submit([paid, "https://example.com/poster-vi"], { account: nobody.account }));
await wait(await jobs.write.accept([paid], { account: alice.account }));
const claimed = await post(sqrdao, "Test the sign-up flow on an old Android phone and list what breaks.", "18", 4n);
await wait(await jobs.write.claim([claimed], { account: bob.account }));
const pick = await post(bob, "Edit a 2-minute recap video of the Base meetup.", "60", 9n, true);
await wait(await jobs.write.applyForJob([pick, "Reel: https://example.com/reel"], { account: alice.account }));
await post(sqrdao, "Write three short posts about paying freelancers in USDC.", "7.25", 6n);

console.log(`
Seeded ${await jobs.read.jobCount()} jobs on chain ${await publicClient.getChainId()}.

web/.env.local (next to the lines printed by dev-seed):
  VITE_BASE_SQRJOBS_ADDRESS=${jobs.address}
`);
