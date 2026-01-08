import React, { useState, useEffect } from "react";
import { render } from "ink";
import { App, Phase, AgentStatus } from "./ui/App.tsx";
import {
  fetchDependabotPRs,
  approvePR,
  mergePR,
  markNotificationDone,
} from "./github.ts";
import { fixPR } from "./fix.ts";
import type { DependabotPR, ProcessResult, RunOptions } from "./types.ts";

interface State {
  phase: Phase;
  prs: DependabotPR[];
  results: ProcessResult[];
  agents: AgentStatus[];
}

function RunApp({
  options,
  onDone,
}: {
  options: RunOptions;
  onDone: () => void;
}) {
  const [state, setState] = useState<State>({
    phase: "fetching",
    prs: [],
    results: [],
    agents: [],
  });

  useEffect(() => {
    runWorkflow();
  }, []);

  async function runWorkflow() {
    // Fetch PRs
    const allPRs = await fetchDependabotPRs();
    const prs = allPRs.filter(
      (pr) => !options.exclude.includes(pr.html_url)
    );

    setState((s) => ({ ...s, phase: "confirming", prs }));

    if (prs.length === 0) {
      setState((s) => ({ ...s, phase: "done" }));
      setTimeout(onDone, 100);
      return;
    }

    // TODO: Add confirmation prompt when not --yes
    // For now, proceed automatically

    const ready = prs.filter((p) => p.status === "ready");
    const failing = prs.filter((p) => p.status === "failing");
    const results: ProcessResult[] = [];

    // Merge passing PRs
    if (!options.fixOnly && ready.length > 0) {
      setState((s) => ({ ...s, phase: "merging" }));

      for (const pr of ready) {
        try {
          await approvePR(pr);
          await mergePR(pr);
          await markNotificationDone(pr.threadId);
          results.push({ pr, success: true, action: "merged" });
        } catch (error) {
          results.push({
            pr,
            success: false,
            action: "failed",
            error: String(error),
          });
        }
      }

      setState((s) => ({ ...s, results: [...results] }));
    }

    // Fix failing PRs
    if (!options.mergeOnly && failing.length > 0) {
      const agents: AgentStatus[] = failing.map((pr) => ({
        pr,
        status: "pending" as const,
      }));

      setState((s) => ({ ...s, phase: "fixing", agents }));

      // Process in parallel with max concurrency
      const queue = [...failing];
      const running: Promise<void>[] = [];

      const processNext = async () => {
        const pr = queue.shift();
        if (!pr) return;

        const agentIndex = agents.findIndex((a) => a.pr === pr);

        setState((s) => {
          const newAgents = [...s.agents];
          newAgents[agentIndex] = { ...newAgents[agentIndex], status: "running" };
          return { ...s, agents: newAgents };
        });

        try {
          const result = await fixPR(pr, (message) => {
            setState((s) => {
              const newAgents = [...s.agents];
              newAgents[agentIndex] = { ...newAgents[agentIndex], message };
              return { ...s, agents: newAgents };
            });
          });

          if (result.success) {
            await markNotificationDone(pr.threadId);
          }

          results.push(result);

          setState((s) => {
            const newAgents = [...s.agents];
            newAgents[agentIndex] = {
              ...newAgents[agentIndex],
              status: result.success ? "success" : "failed",
              message: result.success ? "Fixed!" : result.error,
            };
            return { ...s, agents: newAgents, results: [...results] };
          });
        } catch (error) {
          results.push({
            pr,
            success: false,
            action: "failed",
            error: String(error),
          });

          setState((s) => {
            const newAgents = [...s.agents];
            newAgents[agentIndex] = {
              ...newAgents[agentIndex],
              status: "failed",
              message: String(error),
            };
            return { ...s, agents: newAgents, results: [...results] };
          });
        }

        // Process next in queue
        if (queue.length > 0) {
          running.push(processNext());
        }
      };

      // Start initial batch
      const initialBatch = Math.min(options.maxParallel, queue.length);
      for (let i = 0; i < initialBatch; i++) {
        running.push(processNext());
      }

      await Promise.all(running);
    }

    setState((s) => ({ ...s, phase: "done", results }));
    setTimeout(onDone, 500);
  }

  return (
    <App
      phase={state.phase}
      prs={state.prs}
      results={state.results}
      agents={state.agents}
    />
  );
}

export async function run(options: RunOptions): Promise<void> {
  return new Promise((resolve) => {
    const { unmount } = render(<RunApp options={options} onDone={() => {
      unmount();
      resolve();
    }} />);
  });
}
