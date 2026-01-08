# dependabot-tools

CLI for managing Dependabot PRs across GitHub repositories.

## Features

- Fetches Dependabot PRs from your GitHub notifications
- Automatically merges PRs with passing CI checks
- Uses Claude Agent SDK to fix PRs with failing checks
- Real-time terminal UI showing progress
- Parallel processing of multiple PRs

## Installation

```bash
npm install
npm run build
```

## Usage

```bash
# Process all Dependabot PRs (merge passing, fix failing)
./dist/cli.js run

# Skip confirmation
./dist/cli.js run --yes

# Only merge passing PRs
./dist/cli.js run --merge-only

# Only fix failing PRs
./dist/cli.js run --fix-only

# Exclude specific PRs
./dist/cli.js run --exclude https://github.com/owner/repo/pull/123

# Limit parallel fix sessions
./dist/cli.js run --max-parallel 2
```

## Requirements

- Node.js 20+
- `gh` CLI authenticated with GitHub
- Claude CLI authenticated (for fixing PRs)

## How it works

1. **Fetch**: Retrieves your GitHub notifications and filters for Dependabot PRs
2. **Classify**: Checks CI status for each PR (ready, failing, pending, no-checks)
3. **Merge**: Automatically approves and merges PRs with all checks passing
4. **Fix**: Uses Claude Agent SDK to:
   - Clone the repo and checkout the Dependabot branch
   - Investigate failing CI checks
   - Apply fixes (regenerate dist/, run builds, etc.)
   - Push and monitor CI until passing
5. **Cleanup**: Marks notifications as done for successfully processed PRs

## License

MIT
