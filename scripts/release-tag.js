#!/usr/bin/env node
/**
 * Step 2 of a Thunder Wallet release: tag an approved commit on master.
 *
 *   npm run release:tag -- 3.1.4                 # check only (default)
 *   npm run release:tag -- 3.1.4 --yes           # create and push tag v3.1.4
 *   npm run release:tag -- 3.1.4 --sha <commit>  # tag a specific merged commit
 *
 * Without --sha the target is the current tip of origin/master. The target
 * must be on origin/master, contain the previous release, have consistent
 * version files equal to 3.1.4 and a versionCode above the previous release.
 * The tag must not exist locally, on the remote, or as a GitHub Release.
 *
 * Existing tags are never deleted, moved or overwritten, and nothing is
 * force-pushed. Pushing the tag starts the Android release workflow, which
 * repeats these checks before it builds and publishes the APK.
 */

const lib = require('./release-lib');
const { makeGit, githubRepo, ghAvailable, ghReleaseExists } = require('./release-git');

function parseArgs(argv) {
  const opts = { version: null, sha: null, yes: false, gh: true, remote: 'origin' };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--yes') opts.yes = true;
    else if (a === '--no-gh') opts.gh = false;
    else if (a === '--sha') opts.sha = argv[++i];
    else if (a === '--remote') opts.remote = argv[++i];
    else if (a.startsWith('-')) throw new Error(`Unknown option ${a}`);
    else if (opts.version) throw new Error('Give exactly one version.');
    else opts.version = a;
  }
  if (!opts.version) throw new Error('Usage: npm run release:tag -- <x.y.z> [--sha <commit>] [--yes]');
  opts.version = lib.parseVersion(opts.version.replace(/^v/, '')).text;
  if (opts.sha !== null && !/^[0-9a-f]{7,40}$/i.test(opts.sha || '')) throw new Error('--sha must be a commit hash.');
  if (!/^[A-Za-z0-9._-]+$/.test(opts.remote || '')) throw new Error('Invalid --remote name.');
  return opts;
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  const git = makeGit(process.cwd());
  const R = opts.remote;
  const tag = lib.tagForVersion(opts.version);

  git.fetchMaster(R);
  const masterSha = git.resolveCommit(`refs/remotes/${R}/master`);
  let target;
  try {
    target = git.resolveCommit(opts.sha || masterSha);
  } catch (_) {
    throw new Error(`Commit ${opts.sha} is not available locally. Fetch it first.`);
  }

  const remoteTags = git.remoteTags(R);
  const previousTag = lib.latestReleaseTag([...remoteTags.keys()].filter((t) => t !== tag));
  let previous = null;
  let containsPrevious;
  if (previousTag) {
    const prevSha = remoteTags.get(previousTag);
    if (!git.hasObject(prevSha)) {
      throw new Error(`Previous release ${previousTag} (${prevSha.slice(0, 12)}) is not available locally; cannot verify the versionCode increase.`);
    }
    previous = { tag: previousTag, version: lib.versionFromTag(previousTag), versionCode: git.versionsAt(prevSha).appVersionCode };
    containsPrevious = git.isAncestor(prevSha, target);
  }

  let releaseExists = false;
  const repo = githubRepo(git.remoteUrl(R));
  if (opts.gh && repo) {
    if (!ghAvailable()) throw new Error('GitHub CLI (gh) is required to check existing releases. Use --no-gh only for non-GitHub remotes.');
    releaseExists = ghReleaseExists(repo, tag);
  }

  const versions = git.versionsAt(target);
  const errors = lib.evaluateEligibility({
    tag,
    versions,
    onMaster: git.isAncestor(target, masterSha),
    tagExistsLocal: git.localTagExists(tag),
    tagExistsRemote: remoteTags.has(tag),
    releaseExists,
    previous,
    containsPrevious,
  });

  console.log('\nThunder Wallet release: tag');
  console.log(`  tag:         ${tag}`);
  console.log(`  commit:      ${target}${target === masterSha ? ` (tip of ${R}/master)` : ` (on ${R}/master history)`}`);
  console.log(`  version:     ${versions.appVersion} (versionCode ${versions.appVersionCode})`);
  console.log(`  previous:    ${previous ? `${previous.tag} (versionCode ${previous.versionCode})` : 'none'}`);

  if (errors.length) throw new Error(`Refusing to tag ${tag}:\n  - ${errors.join('\n  - ')}`);

  if (!opts.yes) {
    console.log(`\nAll checks passed. Nothing was created. To create and push the tag, run:\n  npm run release:tag -- ${opts.version}${opts.sha ? ` --sha ${target}` : ''} --yes`);
    return;
  }

  git.run(['tag', '-a', tag, '-m', `Thunder Wallet ${tag}`, target], { inherit: true });
  try {
    // Explicit, non-forced refspec: the remote rejects it if the tag already exists.
    git.run(['push', R, `refs/tags/${tag}:refs/tags/${tag}`], { inherit: true });
  } catch (err) {
    throw new Error(`Created local tag ${tag}, but pushing it failed. The local tag was kept; inspect it before retrying with: git push ${R} refs/tags/${tag}:refs/tags/${tag}`);
  }
  console.log(`\nPushed ${tag}. The Android release workflow will verify, build and publish the APK.`);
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
