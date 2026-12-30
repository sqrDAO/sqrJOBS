import { buildModule } from "@nomicfoundation/hardhat-ignition/modules";

// Base mainnet: USDC issued by Circle (6 decimals). The Agent ID registry exists only on BNB Chain,
// so SqrJobs gets NoAgentId here and Base takes human jobs only.
export const BASE_USDC = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";

export default buildModule("SqrJobsBase", (m) => {
  const token = m.getParameter("token", BASE_USDC);
  const noAgentId = m.contract("NoAgentId");
  const jobs = m.contract("SqrJobs", [token, noAgentId]);
  return { jobs, noAgentId };
});
