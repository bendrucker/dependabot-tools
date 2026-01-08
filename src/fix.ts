import { query } from "@anthropic-ai/claude-code";
import type { DependabotPR, ProcessResult } from "./types.ts";

const FIX_PROMPT = `# Fixing Dependabot PR Build Failures

## Common failure patterns and fixes

### GitHub Actions (TypeScript)
**Symptom**: \`Build checks\` fails with \`git diff --exit-code\`
**Cause**: The \`dist/\` directory contains compiled output that changes when deps update
**Fix**:
\`\`\`bash
npm ci
npm run build
git add dist/
git commit -m "build: regenerate dist"
git push
\`\`\`

### Go modules
**Symptom**: Build fails after dependency bump
**Cause**: Generated files (mocks, protobuf, etc.) need regeneration
**Fix**:
\`\`\`bash
go generate ./...
git add .
git commit -m "build: regenerate generated files"
git push
\`\`\`

### Lock file mismatches
**Symptom**: Install step fails
**Cause**: Lock file inconsistency
**Fix**:
\`\`\`bash
rm package-lock.json  # or equivalent
npm install
git add package-lock.json
git commit -m "build: regenerate lock file"
git push
\`\`\`

## Key Principles

- Always run \`npm ci\` (not \`npm install\`) for reproducible builds
- Commit only the necessary generated files
- Use clear commit messages prefixed with \`build:\`
- Don't modify source code - only regenerate outputs
`;

export async function fixPR(
  pr: DependabotPR,
  onProgress?: (message: string) => void
): Promise<ProcessResult> {
  const cloneDir = `/tmp/claude/dependabot-fix/${pr.repo.replace("/", "-")}-${pr.number}`;

  const prompt = `${FIX_PROMPT}

---

# Task

Fix the failing Dependabot PR and monitor until CI passes.

Repository: ${pr.repo}
PR Number: ${pr.number}
Branch: ${pr.headRef}
Notification Thread ID: ${pr.threadId}
Clone to: ${cloneDir}

Failing checks: ${pr.checks.failed.join(", ")}

## Workflow

1. Clone the repo and checkout the Dependabot branch:
   \`\`\`bash
   gh repo clone ${pr.repo} ${cloneDir}
   cd ${cloneDir}
   git checkout ${pr.headRef}
   \`\`\`

2. Investigate the failing CI check(s) by reading the workflow files in \`.github/workflows/\`

3. Apply the appropriate fix based on the patterns above

4. Commit and push the fix

5. **Monitor CI**: After pushing, poll the check status until all checks complete.
   Poll every 30 seconds until all checks are completed.

6. **If checks fail again**: Investigate the new failure, apply another fix, and repeat.

7. **When all checks pass**: Output "RESULT:success"

8. **If unable to fix**: Output "RESULT:failed" with explanation

Start now.`;

  try {
    let lastMessage = "";

    for await (const message of query({
      prompt,
      options: {
        allowedTools: ["Read", "Glob", "Grep", "Bash"],
        permissionMode: "bypassPermissions",
      },
    })) {
      // Extract progress from assistant messages
      if (message.type === "assistant" && message.message?.content) {
        for (const block of message.message.content) {
          if ("text" in block && block.text) {
            // Look for status updates
            const text = block.text;
            if (text.includes("Cloning")) {
              onProgress?.("Cloning repository...");
            } else if (text.includes("npm ci") || text.includes("npm install")) {
              onProgress?.("Installing dependencies...");
            } else if (text.includes("npm run build")) {
              onProgress?.("Running build...");
            } else if (text.includes("git push")) {
              onProgress?.("Pushing fix...");
            } else if (text.includes("Waiting") || text.includes("polling")) {
              onProgress?.("Waiting for CI...");
            }

            // Check for result
            if (text.includes("RESULT:success")) {
              return { pr, success: true, action: "fixed" };
            } else if (text.includes("RESULT:failed")) {
              return {
                pr,
                success: false,
                action: "failed",
                error: "Unable to fix",
              };
            }

            lastMessage = text;
          }
        }
      }

      if (message.type === "result") {
        // Check last message for success
        if (lastMessage.includes("RESULT:success")) {
          return { pr, success: true, action: "fixed" };
        }
      }
    }

    // If we get here without a result, assume failure
    return {
      pr,
      success: false,
      action: "failed",
      error: "Agent completed without clear result",
    };
  } catch (error) {
    return {
      pr,
      success: false,
      action: "failed",
      error: String(error),
    };
  }
}
