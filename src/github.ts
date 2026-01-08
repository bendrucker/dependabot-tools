import { Octokit } from "@octokit/rest";
import { execa } from "execa";
import type {
  Notification,
  PullRequest,
  CheckStatus,
  DependabotPR,
  PRStatus,
} from "./types.ts";

async function getToken(): Promise<string> {
  const { stdout } = await execa("gh", ["auth", "token"]);
  return stdout.trim();
}

let octokitInstance: Octokit | null = null;

async function getOctokit(): Promise<Octokit> {
  if (!octokitInstance) {
    const token = await getToken();
    octokitInstance = new Octokit({ auth: token });
  }
  return octokitInstance;
}

function parseRepo(fullName: string): { owner: string; repo: string } {
  const [owner, repo] = fullName.split("/");
  return { owner, repo };
}

export async function fetchNotifications(): Promise<Notification[]> {
  const octokit = await getOctokit();
  const { data } = await octokit.activity.listNotificationsForAuthenticatedUser();

  return data
    .filter((n) => n.subject.type === "PullRequest" && n.subject.url)
    .map((n) => {
      const prNumber = parseInt(n.subject.url!.match(/\/(\d+)$/)?.[1] ?? "0", 10);
      return {
        id: n.id,
        repo: n.repository.full_name,
        prNumber,
      };
    })
    .filter((n) => n.prNumber > 0);
}

export async function getPullRequest(
  notification: Notification
): Promise<PullRequest | null> {
  const octokit = await getOctokit();
  const { owner, repo } = parseRepo(notification.repo);

  try {
    const { data: pr } = await octokit.pulls.get({
      owner,
      repo,
      pull_number: notification.prNumber,
    });

    return {
      threadId: notification.id,
      repo: notification.repo,
      number: pr.number,
      title: pr.title,
      html_url: pr.html_url,
      headRef: pr.head.ref,
      headSha: pr.head.sha,
    };
  } catch {
    return null;
  }
}

export async function isDependabotPR(pr: PullRequest): Promise<boolean> {
  const octokit = await getOctokit();
  const { owner, repo } = parseRepo(pr.repo);

  const { data } = await octokit.pulls.get({
    owner,
    repo,
    pull_number: pr.number,
  });

  return data.user?.login === "dependabot[bot]";
}

export async function getCheckStatus(pr: PullRequest): Promise<CheckStatus> {
  const octokit = await getOctokit();
  const { owner, repo } = parseRepo(pr.repo);

  const { data } = await octokit.checks.listForRef({
    owner,
    repo,
    ref: pr.headSha,
  });

  const completed = data.check_runs.filter((c) => c.status === "completed");
  const successful = completed.filter(
    (c) =>
      c.conclusion === "success" ||
      c.conclusion === "neutral" ||
      c.conclusion === "skipped"
  );
  const failed = completed
    .filter((c) => c.conclusion === "failure")
    .map((c) => c.name);

  return {
    total: data.total_count,
    completed: completed.length,
    successful: successful.length,
    failed,
    allPassed: failed.length === 0 && completed.length === data.total_count,
  };
}

export function classifyPRStatus(checks: CheckStatus): PRStatus {
  if (checks.total === 0) {
    return "no-checks";
  } else if (checks.completed < checks.total) {
    return "pending";
  } else if (checks.allPassed) {
    return "ready";
  } else {
    return "failing";
  }
}

export async function classifyPR(pr: PullRequest): Promise<DependabotPR> {
  const checks = await getCheckStatus(pr);
  const status = classifyPRStatus(checks);
  return { ...pr, checks, status };
}

export async function fetchDependabotPRs(): Promise<DependabotPR[]> {
  const notifications = await fetchNotifications();
  const prs: DependabotPR[] = [];

  for (const notification of notifications) {
    const pr = await getPullRequest(notification);
    if (!pr) continue;

    const isDependabot = await isDependabotPR(pr);
    if (!isDependabot) continue;

    const classified = await classifyPR(pr);
    prs.push(classified);
  }

  return prs;
}

export async function approvePR(pr: PullRequest): Promise<void> {
  const octokit = await getOctokit();
  const { owner, repo } = parseRepo(pr.repo);

  await octokit.pulls.createReview({
    owner,
    repo,
    pull_number: pr.number,
    event: "APPROVE",
  });
}

export async function mergePR(pr: PullRequest): Promise<void> {
  const octokit = await getOctokit();
  const { owner, repo } = parseRepo(pr.repo);

  await octokit.pulls.merge({
    owner,
    repo,
    pull_number: pr.number,
    merge_method: "merge",
  });
}

export async function markNotificationDone(threadId: string): Promise<void> {
  const octokit = await getOctokit();
  await octokit.activity.deleteThreadSubscription({ thread_id: parseInt(threadId, 10) });
  // The REST API uses DELETE on /notifications/threads/{thread_id} to mark as done
  // But Octokit doesn't have this directly - use raw request
  await octokit.request("DELETE /notifications/threads/{thread_id}", {
    thread_id: parseInt(threadId, 10),
  });
}

export async function waitForChecks(
  pr: PullRequest,
  timeoutMs = 600000,
  intervalMs = 30000
): Promise<CheckStatus> {
  const start = Date.now();

  while (Date.now() - start < timeoutMs) {
    const checks = await getCheckStatus(pr);

    if (checks.total > 0 && checks.completed === checks.total) {
      return checks;
    }

    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }

  // Return current status on timeout
  return getCheckStatus(pr);
}
