import React, { useState, useEffect } from "react";
import { Box, Text, Static } from "ink";
import Spinner from "ink-spinner";
import type { DependabotPR, ProcessResult } from "../types.ts";

export type Phase =
  | "fetching"
  | "confirming"
  | "merging"
  | "fixing"
  | "done";

export interface AgentStatus {
  pr: DependabotPR;
  status: "pending" | "running" | "success" | "failed";
  message?: string;
}

interface AppProps {
  phase: Phase;
  prs: DependabotPR[];
  results: ProcessResult[];
  agents: AgentStatus[];
  onConfirm?: () => void;
  onCancel?: () => void;
}

function PRTable({ prs }: { prs: DependabotPR[] }) {
  const ready = prs.filter((p) => p.status === "ready");
  const failing = prs.filter((p) => p.status === "failing");
  const other = prs.filter((p) => p.status !== "ready" && p.status !== "failing");

  return (
    <Box flexDirection="column" marginY={1}>
      {ready.length > 0 && (
        <>
          <Text bold color="green">Ready to merge ({ready.length}):</Text>
          {ready.map((pr) => (
            <Text key={pr.html_url}>
              {"  "}{pr.repo}#{pr.number} - {pr.title.slice(0, 60)}
              <Text dimColor> ({pr.checks.successful} checks)</Text>
            </Text>
          ))}
        </>
      )}
      {failing.length > 0 && (
        <>
          <Text bold color="yellow">Need fixing ({failing.length}):</Text>
          {failing.map((pr) => (
            <Text key={pr.html_url}>
              {"  "}{pr.repo}#{pr.number} - {pr.title.slice(0, 60)}
              <Text dimColor> (failing: {pr.checks.failed.join(", ")})</Text>
            </Text>
          ))}
        </>
      )}
      {other.length > 0 && (
        <>
          <Text bold dimColor>Skipped ({other.length}):</Text>
          {other.map((pr) => (
            <Text key={pr.html_url} dimColor>
              {"  "}{pr.repo}#{pr.number} - {pr.status}
            </Text>
          ))}
        </>
      )}
    </Box>
  );
}

function AgentProgress({ agents }: { agents: AgentStatus[] }) {
  return (
    <Box flexDirection="column" marginY={1}>
      <Text bold>Fixing PRs:</Text>
      {agents.map((agent) => (
        <Box key={agent.pr.html_url}>
          <Text>{"  "}</Text>
          {agent.status === "running" && (
            <Text color="cyan">
              <Spinner type="dots" />
            </Text>
          )}
          {agent.status === "success" && <Text color="green">✓</Text>}
          {agent.status === "failed" && <Text color="red">✗</Text>}
          {agent.status === "pending" && <Text dimColor>○</Text>}
          <Text>
            {" "}{agent.pr.repo}#{agent.pr.number}
            {agent.message && <Text dimColor> - {agent.message}</Text>}
          </Text>
        </Box>
      ))}
    </Box>
  );
}

function Results({ results }: { results: ProcessResult[] }) {
  const merged = results.filter((r) => r.action === "merged");
  const fixed = results.filter((r) => r.action === "fixed");
  const failed = results.filter((r) => r.action === "failed");

  return (
    <Box flexDirection="column" marginY={1}>
      <Text bold>Results:</Text>
      {merged.length > 0 && (
        <Text color="green">  ✓ {merged.length} merged</Text>
      )}
      {fixed.length > 0 && (
        <Text color="green">  ✓ {fixed.length} fixed</Text>
      )}
      {failed.length > 0 && (
        <Text color="red">  ✗ {failed.length} failed</Text>
      )}
    </Box>
  );
}

export function App({ phase, prs, results, agents }: AppProps) {
  return (
    <Box flexDirection="column">
      {phase === "fetching" && (
        <Text>
          <Text color="cyan">
            <Spinner type="dots" />
          </Text>
          {" "}Fetching Dependabot PRs...
        </Text>
      )}

      {phase === "confirming" && prs.length > 0 && (
        <>
          <Text bold>Found {prs.length} Dependabot PR(s):</Text>
          <PRTable prs={prs} />
        </>
      )}

      {phase === "merging" && (
        <Text>
          <Text color="cyan">
            <Spinner type="dots" />
          </Text>
          {" "}Merging passing PRs...
        </Text>
      )}

      {phase === "fixing" && agents.length > 0 && (
        <AgentProgress agents={agents} />
      )}

      {phase === "done" && (
        <>
          <Results results={results} />
          <Text dimColor>Done.</Text>
        </>
      )}
    </Box>
  );
}
