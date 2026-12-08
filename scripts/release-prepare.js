#!/usr/bin/env node
/**
 * Step 1 of a Thunder Wallet release: open a version-bump pull request.
 *
 *   npm run release:prepare                 # patch bump, e.g. 3.1.3 -> 3.1.4
 *   npm run release:prepare -- minor        # 3.1.3 -> 3.2.0
 *   npm run release:prepare -- major        # 3.1.3 -> 4.0.0
 *   npm run release:prepare -- 3.2.0        # explicit version
 *   npm run release:prepare -- --dry-run    # print the plan, change nothing
 *   npm run release:prepare -- --no-push    # commit the branch locally only
 *   npm run release:prepare -- --no-pr      # push the branch, open no PR
 *   npm run release:prepare -- --no-gh      # skip GitHub Release check and PR (non-GitHub remotes)
 *
 * What it does:
 *   1. fetches origin/master (no tags are fetched or changed);
 *   2. checks that every version file on origin/master agrees;
 *   3. refuses if the next tag, GitHub Release or release branch already exists;
 *   4. creates release/vX.Y.Z from origin/master and commits the bump of
 *      app.json, package.json, package-lock.json and android/app/build.gradle;
 *   5. pushes only that branch and opens a pull request into master.
 *
 * It never pushes to master and never creates a tag. After the pull request
 * is reviewed and merged, run `npm run release:tag -- X.Y.Z`.
 */

const fs = require('fs');
const path = require('path');
const lib = require('./release-lib');
const { makeGit, githubRepo, ghAvailable, ghReleaseExists } = require('./release-git');
const { spawnSync } = require('child_process');

function parseArgs(argv) {
  const opts = { kind: 'patch', dryRun: false, push: true, pr: true, gh: true, remote: 'origin' };
  const positional = [];
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--dry-run') opts.dryRun = true;
    else if (a === '--no-push') opts.push = false;
    else if (a === '--no-pr') opts.pr = false;
    else if (a === '--no-gh') opts.gh = false;
    else if (a === '--remote') opts.remote = argv[++i];
    else if (a.startsWith('-')) throw new Error(`Unknown option ${a}`);
    else positional.push(a);
  }
  if (positional.length > 1) throw new Error('Give at most one of: patch, minor, major or an x.y.z version.');
  if (positional.length) opts.kind = positional[0];
  if (!/^[A-Za-z0-9._-]+$/.test(opts.remote || '')) throw new Error('Invalid --remote name.');
  return opts;
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  const git = makeGit(process.cwd());
  const root = git.root();
  const R = opts.remote;
  const base = `refs/remotes/${R}/master`;

  if (!git.isClean()) throw new Error('Working tree is not clean. Commit or stash your changes first.');

  git.fetchMaster(R);
  const baseSha = git.resolveCommit(base);

  const current = git.versionsAt(baseSha);
  const consistency = lib.checkConsistency(current);
  if (consistency.length) {
    throw new Error(`Version files on ${R}/master disagree; fix them in a normal PR first:\n  - ${consistency.join('\n  - ')}`);
  }

  const nextVersion = lib.bumpVersion(current.appVersion, opts.kind);
  const nextCode = current.appVersionCode + 1;
  const tag = lib.tagForVersion(nextVersion);
  const branch = lib.releaseBranchFor(nextVersion);
  lib.assertSafeBranch(branch);

  const remoteTags = git.remoteTags(R);
  const previousTag = lib.latestReleaseTag([...remoteTags.keys()]);
  const errors = [...lib.checkVersionIncrease({ version: current.appVersion, versionCode: current.appVersionCode }, { version: nextVersion, versionCode: nextCode })];
  if (previousTag && lib.compareVersions(nextVersion, lib.versionFromTag(previousTag)) <= 0) {
    errors.push(`Version ${nextVersion} must be greater than the latest release tag ${previousTag}.`);
  }
  if (git.localTagExists(tag)) errors.push(`Tag ${tag} already exists locally.`);
  if (remoteTags.has(tag)) errors.push(`Tag ${tag} already exists on ${R}.`);
  if (git.localBranchExists(branch)) errors.push(`Branch ${branch} already exists locally.`);
  if (git.remoteBranchExists(R, branch)) errors.push(`Branch ${branch} already exists on ${R}.`);

  const repo = githubRepo(git.remoteUrl(R));
  const useGh = Boolean(opts.gh && repo);
  if (useGh && !ghAvailable()) throw new Error('GitHub CLI (gh) is required to check existing releases and open the PR. Use --no-gh to skip both.');
  if (useGh && ghReleaseExists(repo, tag)) errors.push(`GitHub Release ${tag} already exists.`);
  if (errors.length) throw new Error(`Refusing to prepare ${tag}:\n  - ${errors.join('\n  - ')}`);

  const changes = previousTag && git.hasObject(remoteTags.get(previousTag))
    ? git.subjects(remoteTags.get(previousTag), baseSha)
    : [];
  const message = `chore: bump version ${current.appVersion} → ${nextVersion}, versionCode ${current.appVersionCode} → ${nextCode}`;

  console.log('\nThunder Wallet release: prepare');
  console.log(`  base:        ${R}/master @ ${baseSha.slice(0, 12)}`);
  console.log(`  version:     ${current.appVersion} → ${nextVersion}`);
  console.log(`  versionCode: ${current.appVersionCode} → ${nextCode}`);
  console.log(`  branch:      ${branch}`);
  console.log(`  tag later:   ${tag} (created only by release:tag after the PR is merged)`);
  if (opts.dryRun) {
    console.log('\nDry run: nothing was changed.');
    return;
  }

  git.run(['switch', '--no-track', '-c', branch, baseSha], { inherit: true });

  const files = {};
  for (const [key, file] of Object.entries(lib.VERSION_FILES)) {
    const p = path.join(root, file);
    files[key] = fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : null;
  }
  const bumped = lib.applyBump(files, nextVersion, nextCode);
  const touched = [];
  for (const [key, file] of Object.entries(lib.VERSION_FILES)) {
    if (bumped[key] == null) continue;
    fs.writeFileSync(path.join(root, file), bumped[key]);
    touched.push(file);
  }
  git.run(['add', '--', ...touched]);
  git.run(['commit', '-m', message, '--', ...touched], { inherit: true });
  const commit = git.resolveCommit('HEAD');
  console.log(`\nCommitted ${commit.slice(0, 12)} on ${branch}.`);

  if (!opts.push) {
    console.log(`Not pushed (--no-push). When ready:\n  git push ${R} refs/heads/${branch}:refs/heads/${branch}`);
    return;
  }

  // Explicit refspec: only the release branch can ever be pushed from here.
  lib.assertSafeBranch(branch);
  git.run(['push', R, `refs/heads/${branch}:refs/heads/${branch}`], { inherit: true });

  const body = [
    `Bumps Thunder Wallet to **${nextVersion}** (versionCode ${current.appVersionCode} → ${nextCode}).`,
    '',
    'Files: app.json, package.json, package-lock.json, android/app/build.gradle.',
    '',
    changes.length ? `Changes since ${previousTag}:\n${changes.map((s) => `- ${s}`).join('\n')}` : '',
    '',
    `After this PR is merged, tag the merged commit with \`npm run release:tag -- ${nextVersion}\`. ` +
      'The tag triggers the Android release workflow, which builds, verifies and publishes the APK.',
  ].join('\n');

  if (opts.pr && useGh) {
    const r = spawnSync('gh', ['pr', 'create', '--repo', repo, '--base', 'master', '--head', branch,
      '--title', `Release ${tag}`, '--body', body], { stdio: 'inherit' });
    if (r.status !== 0) throw new Error(`Branch pushed, but "gh pr create" failed. Open a PR from ${branch} into master manually.`);
  } else {
    console.log(`\nBranch pushed. Open a pull request from ${branch} into master.`);
  }
  console.log(`\nNext: review and merge the PR, then run  npm run release:tag -- ${nextVersion}`);
}

if (require.main === module) {
  try {
    main();
  } catch (err) {
    console.error(`\n${err.message || err}`);
    process.exit(1);
  }
}

module.exports = { parseArgs };
