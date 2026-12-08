/**
 * Thin git / gh wrappers for the release scripts. Commands run without a
 * shell (argument arrays only), so version strings can never be interpreted.
 *
 * Deliberately absent: tag deletion, force pushes, pushes to master, and any
 * `gh release` command that writes.
 */

const { execFileSync, spawnSync } = require('child_process');
const { VERSION_FILES, readVersions } = require('./release-lib');

function makeGit(cwd) {
  const run = (args, opts = {}) =>
    execFileSync('git', args, {
      cwd,
      encoding: 'utf8',
      stdio: opts.inherit ? 'inherit' : ['ignore', 'pipe', 'pipe'],
    });
  const ok = (args) => spawnSync('git', args, { cwd, stdio: 'ignore' }).status === 0;
  const out = (args) => run(args).trim();

  return {
    run,
    ok,
    out,
    root: () => out(['rev-parse', '--show-toplevel']),
    isClean: () => out(['status', '--porcelain']) === '',
    remoteUrl: (remote) => out(['remote', 'get-url', remote]),
    /** Update only the remote-tracking ref for master. Never fetches or rewrites tags. */
    fetchMaster: (remote) =>
      run(['fetch', '--no-tags', remote, `refs/heads/master:refs/remotes/${remote}/master`], { inherit: true }),
    resolveCommit: (rev) => out(['rev-parse', '--verify', '--quiet', `${rev}^{commit}`]),
    hasObject: (sha) => ok(['cat-file', '-e', `${sha}^{commit}`]),
    isAncestor: (a, b) => ok(['merge-base', '--is-ancestor', a, b]),
    localTagExists: (tag) => ok(['rev-parse', '--verify', '--quiet', `refs/tags/${tag}`]),
    localBranchExists: (branch) => ok(['rev-parse', '--verify', '--quiet', `refs/heads/${branch}`]),
    /** Map of tag name -> commit SHA on the remote (peeled for annotated tags). */
    remoteTags: (remote) => {
      const map = new Map();
      for (const line of out(['ls-remote', '--tags', remote]).split('\n').filter(Boolean)) {
        const [sha, ref] = line.split('\t');
        const peeled = ref.endsWith('^{}');
        const name = ref.replace(/^refs\/tags\//, '').replace(/\^\{\}$/, '');
        if (peeled || !map.has(name)) map.set(name, sha);
      }
      return map;
    },
    remoteBranchExists: (remote, branch) => out(['ls-remote', '--heads', remote, `refs/heads/${branch}`]) !== '',
    showFile: (rev, file) => {
      const r = spawnSync('git', ['show', `${rev}:${file}`], { cwd, encoding: 'utf8' });
      return r.status === 0 ? r.stdout : null;
    },
    versionsAt(rev) {
      const files = {};
      for (const [key, file] of Object.entries(VERSION_FILES)) files[key] = this.showFile(rev, file);
      for (const key of ['appJson', 'packageJson', 'buildGradle']) {
        if (files[key] == null) throw new Error(`${VERSION_FILES[key]} is missing at ${rev}.`);
      }
      return readVersions(files);
    },
    subjects: (from, to) =>
      out(['log', '--no-merges', '--format=%s', from ? `${from}..${to}` : to, '-n', '200']).split('\n').filter(Boolean),
  };
}

/** owner/repo when the remote is GitHub, else null (local test remotes). */
function githubRepo(url) {
  const m = String(url).match(/github\.com[:/]([^/\s]+)\/([^/\s]+?)(?:\.git)?\/?$/);
  return m ? `${m[1]}/${m[2]}` : null;
}

function ghAvailable() {
  return spawnSync('gh', ['--version'], { stdio: 'ignore' }).status === 0;
}

/** true / false, or throws when gh fails for another reason (auth, network). */
function ghReleaseExists(repo, tag) {
  const r = spawnSync('gh', ['release', 'view', tag, '--repo', repo, '--json', 'tagName'], { encoding: 'utf8' });
  if (r.status === 0) return true;
  if (/release not found/i.test(`${r.stderr}${r.stdout}`)) return false;
  throw new Error(`Could not check GitHub Releases for ${tag}: ${(r.stderr || r.stdout || '').trim()}`);
}

module.exports = { makeGit, githubRepo, ghAvailable, ghReleaseExists };
