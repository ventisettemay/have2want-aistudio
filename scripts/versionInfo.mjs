// Sorgente unica dell'identità di build: commit, ramo, ora, albero sporco.
// Usata da vite.config.ts (per version.json e per le costanti nel bundle)
// e da scripts/check-live.mjs (per confrontare online e locale).

import { execSync } from 'node:child_process';

const SHORT_LENGTH = 7;

function git(command) {
  try {
    return execSync(`git ${command}`, {
      cwd: process.cwd(),
      stdio: ['ignore', 'pipe', 'ignore'],
    })
      .toString()
      .trim();
  } catch {
    return '';
  }
}

function firstNonEmpty(...values) {
  for (const value of values) {
    const trimmed = String(value || '').trim();
    if (trimmed) return trimmed;
  }
  return '';
}

export function resolveBuildInfo(env = process.env, now = new Date()) {
  const commit = firstNonEmpty(
    env.WORKERS_CI_COMMIT_SHA,
    env.CF_PAGES_COMMIT_SHA,
    env.GIT_COMMIT,
    env.GITHUB_SHA,
    git('rev-parse HEAD'),
    'unknown'
  );
  const branch = firstNonEmpty(
    env.WORKERS_CI_BRANCH,
    env.CF_PAGES_BRANCH,
    env.GIT_BRANCH,
    env.GITHUB_REF_NAME,
    git('rev-parse --abbrev-ref HEAD'),
    'unknown'
  );
  const dirty =
    typeof env.H2W_BUILD_DIRTY === 'string' && env.H2W_BUILD_DIRTY
      ? env.H2W_BUILD_DIRTY === 'true'
      : Boolean(git('status --porcelain'));

  return {
    commit,
    shortCommit: commit.slice(0, SHORT_LENGTH),
    branch,
    builtAt: now.toISOString(),
    dirty,
  };
}

if (process.argv[1] && process.argv[1].endsWith('versionInfo.mjs')) {
  process.stdout.write(`${JSON.stringify(resolveBuildInfo(), null, 2)}\n`);
}
