#!/usr/bin/env node
import { program } from "commander";
import { run } from "./run.tsx";

program
  .name("dependabot")
  .description("CLI tools for managing Dependabot PRs")
  .version("0.1.0");

program
  .command("run")
  .description("Process Dependabot PRs: merge passing, fix failing")
  .option("--exclude <urls...>", "Exclude PRs by URL")
  .option("--yes", "Skip confirmation prompt")
  .option("--merge-only", "Only merge passing PRs, skip fixing")
  .option("--fix-only", "Only fix failing PRs, skip merging")
  .option("--max-parallel <n>", "Maximum parallel fix sessions", "3")
  .action(async (options) => {
    await run({
      exclude: options.exclude ?? [],
      yes: options.yes ?? false,
      mergeOnly: options.mergeOnly ?? false,
      fixOnly: options.fixOnly ?? false,
      maxParallel: parseInt(options.maxParallel, 10),
    });
  });

program.parse();
