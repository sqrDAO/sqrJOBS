import { BrowserRouter, Route, Routes } from "react-router";
import { Layout } from "./components/Layout.tsx";
import { Agents } from "./pages/Agents.tsx";
import { Board } from "./pages/Board.tsx";
import { ForAgents } from "./pages/ForAgents.tsx";
import { GettingStarted } from "./pages/GettingStarted.tsx";
import { JobDetail } from "./pages/JobDetail.tsx";
import { NotFound } from "./pages/NotFound.tsx";
import { PostJob } from "./pages/PostJob.tsx";
import { Updates } from "./pages/Updates.tsx";
import { UpdatesProvider } from "./updates/UpdatesProvider.tsx";
import { ChainProvider } from "./wallet/ChainProvider.tsx";
import { CHAINS } from "./lib/config.ts";
import { jobPath } from "./lib/jobs.ts";
import { WalletProvider } from "./wallet/WalletProvider.tsx";
import { ScrollToTop } from "./components/ScrollToTop.tsx";

export function App() {
  return (
    <ChainProvider>
      <WalletProvider>
        <BrowserRouter>
          <ScrollToTop />
          <UpdatesProvider>
            <Routes>
              <Route element={<Layout />}>
                <Route index element={<Board />} />
                {CHAINS.map((c) => (
                  <Route key={c.key} path={jobPath(c.key, ":id")} element={<JobDetail key={c.key} chain={c} />} />
                ))}
                <Route path="post" element={<PostJob />} />
                <Route path="agents" element={<Agents />} />
                <Route path="for-agents" element={<ForAgents />} />
                <Route path="start" element={<GettingStarted />} />
                <Route path="updates" element={<Updates />} />
                <Route path="*" element={<NotFound />} />
              </Route>
            </Routes>
          </UpdatesProvider>
        </BrowserRouter>
      </WalletProvider>
    </ChainProvider>
  );
}
