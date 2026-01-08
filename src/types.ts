import type { Endpoints } from "@octokit/types";

type NotificationThread =
  Endpoints["GET /notifications"]["response"]["data"][number];
type PullRequestData =
  Endpoints["GET /repos/{owner}/{repo}/pulls/{pull_number}"]["response"]["data"];
type CheckRunsData =
  Endpoints["GET /repos/{owner}/{repo}/commits/{ref}/check-runs"]["response"]["data"];

export type Notification = Pick<NotificationThread, "id"> & {
  repo: string;
  prNumber: number;
};

export type PullRequest = Pick<
  PullRequestData,
  "number" | "title" | "html_url"
> & {
  threadId: string;
  repo: string;
  headRef: string;
  headSha: string;
};

export interface CheckStatus {
  total: number;
  completed: number;
  successful: number;
  failed: string[];
  allPassed: boolean;
}

export type PRStatus = "ready" | "failing" | "pending" | "no-checks";

export interface DependabotPR extends PullRequest {
  checks: CheckStatus;
  status: PRStatus;
}

export interface ProcessResult {
  pr: DependabotPR;
  success: boolean;
  action: "merged" | "fixed" | "skipped" | "failed";
  error?: string;
}

export interface RunOptions {
  exclude: string[];
  yes: boolean;
  mergeOnly: boolean;
  fixOnly: boolean;
  maxParallel: number;
}
