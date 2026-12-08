/**
 * Pure helpers shared by release-prepare.js and release-tag.js.
 *
 * Nothing in this file touches git, the network or the file system, so every
 * rule (version format, consistency, versionCode increase, tag eligibility)
 * is unit-tested in tests/release-flow.test.js.
 */

const SEMVER_RE = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const TAG_RE = /^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const RELEASE_BRANCH_PREFIX = 'release/v';
const PROTECTED_BRANCHES = new Set(['master', 'main']);

const VERSION_FILES = {
  appJson: 'app.json',
  packageJson: 'package.json',
  packageLock: 'package-lock.json',
  buildGradle: 'android/app/build.gradle',
};

function parseVersion(text) {
  const m = String(text).match(SEMVER_RE);
  if (!m) throw new Error(`Invalid version "${text}". Use x.y.z without a "v" or leading zeros, e.g. 3.1.4.`);
  return { major: Number(m[1]), minor: Number(m[2]), patch: Number(m[3]), text: m[0] };
}

function compareVersions(a, b) {
  const x = parseVersion(a);
  const y = parseVersion(b);
  return Math.sign(x.major - y.major) || Math.sign(x.minor - y.minor) || Math.sign(x.patch - y.patch);
}

function bumpVersion(current, kind) {
  const v = parseVersion(current);
  if (kind === 'major') return `${v.major + 1}.0.0`;
  if (kind === 'minor') return `${v.major}.${v.minor + 1}.0`;
  if (kind === 'patch') return `${v.major}.${v.minor}.${v.patch + 1}`;
  return parseVersion(kind).text;
}

/** "v3.1.4" -> "3.1.4". Throws for anything that is not exactly v<semver>. */
function versionFromTag(tag) {
  if (!TAG_RE.test(String(tag))) {
    throw new Error(`Invalid release tag "${tag}". Release tags must look like v3.1.4.`);
  }
  return String(tag).slice(1);
}

function isReleaseTag(tag) {
  return TAG_RE.test(String(tag));
}

function tagForVersion(version) {
  return `v${parseVersion(version).text}`;
}

function releaseBranchFor(version) {
  return `${RELEASE_BRANCH_PREFIX}${parseVersion(version).text}`;
}

/** Highest v<semver> tag in a list, or null. Legacy tags such as 1.0.54 are ignored. */
function latestReleaseTag(tags) {
  let best = null;
  for (const t of tags) {
    if (!isReleaseTag(t)) continue;
    if (!best || compareVersions(versionFromTag(t), versionFromTag(best)) > 0) best = t;
  }
  return best;
}

function gradleMatches(gradle) {
  return {
    codes: [...gradle.matchAll(/^\s*versionCode\s+(\d+)\s*$/gm)].map((m) => m[1]),
    names: [...gradle.matchAll(/^\s*versionName\s+"([^"]*)"\s*$/gm)].map((m) => m[1]),
  };
}

/**
 * Read every version field from raw file contents.
 * @param {{appJson:string, packageJson:string, packageLock?:string|null, buildGradle:string}} files
 */
function readVersions(files) {
  const app = JSON.parse(files.appJson);
  const pkg = JSON.parse(files.packageJson);
  const lock = files.packageLock ? JSON.parse(files.packageLock) : null;
  const gradle = gradleMatches(files.buildGradle);
  return {
    appVersion: app?.expo?.version,
    appVersionCode: app?.expo?.android?.versionCode,
    packageVersion: pkg?.version,
    lockVersion: lock ? lock.version : undefined,
    lockRootVersion: lock ? lock.packages?.['']?.version : undefined,
    gradleVersionNames: gradle.names,
    gradleVersionCodes: gradle.codes.map(Number),
  };
}

/** Returns a list of problems; an empty list means every file agrees. */
function checkConsistency(v) {
  const errors = [];
  try {
    parseVersion(v.appVersion);
  } catch (e) {
    errors.push(`app.json expo.version: ${e.message}`);
  }
  if (!Number.isSafeInteger(v.appVersionCode) || v.appVersionCode < 1) {
    errors.push(`app.json expo.android.versionCode must be a positive integer (found ${JSON.stringify(v.appVersionCode)}).`);
  }
  if (v.packageVersion !== v.appVersion) {
    errors.push(`package.json version ${v.packageVersion} != app.json ${v.appVersion}.`);
  }
  if (v.lockVersion !== undefined && v.lockVersion !== v.appVersion) {
    errors.push(`package-lock.json version ${v.lockVersion} != app.json ${v.appVersion}.`);
  }
  if (v.lockRootVersion !== undefined && v.lockRootVersion !== v.appVersion) {
    errors.push(`package-lock.json packages[""].version ${v.lockRootVersion} != app.json ${v.appVersion}.`);
  }
  if (v.gradleVersionNames.length !== 1) {
    errors.push(`android/app/build.gradle must contain exactly one versionName (found ${v.gradleVersionNames.length}).`);
  } else if (v.gradleVersionNames[0] !== v.appVersion) {
    errors.push(`build.gradle versionName ${v.gradleVersionNames[0]} != app.json ${v.appVersion}.`);
  }
  if (v.gradleVersionCodes.length !== 1) {
    errors.push(`android/app/build.gradle must contain exactly one versionCode (found ${v.gradleVersionCodes.length}).`);
  } else if (v.gradleVersionCodes[0] !== v.appVersionCode) {
    errors.push(`build.gradle versionCode ${v.gradleVersionCodes[0]} != app.json ${v.appVersionCode}.`);
  }
  return errors;
}

function checkVersionIncrease(previous, next) {
  const errors = [];
  if (compareVersions(next.version, previous.version) <= 0) {
    errors.push(`Version ${next.version} must be greater than ${previous.version}.`);
  }
  if (!(Number.isSafeInteger(next.versionCode) && next.versionCode > previous.versionCode)) {
    errors.push(`versionCode ${next.versionCode} must be greater than ${previous.versionCode}; Android refuses to install an update with a lower or equal versionCode.`);
  }
  return errors;
}

/**
 * Rewrite the four version files. Returns new contents; throws if any edit
 * would not land exactly once (so a partial bump can never be committed).
 */
function applyBump(files, nextVersion, nextCode) {
  parseVersion(nextVersion);
  if (!Number.isSafeInteger(nextCode) || nextCode < 1) throw new Error(`Invalid versionCode ${nextCode}.`);

  const app = JSON.parse(files.appJson);
  if (!app.expo) throw new Error('app.json has no "expo" section.');
  app.expo.version = nextVersion;
  app.expo.android = app.expo.android || {};
  app.expo.android.versionCode = nextCode;

  const pkg = JSON.parse(files.packageJson);
  pkg.version = nextVersion;

  let lockOut = files.packageLock ?? null;
  if (lockOut) {
    const lock = JSON.parse(lockOut);
    lock.version = nextVersion;
    if (lock.packages?.['']) lock.packages[''].version = nextVersion;
    lockOut = `${JSON.stringify(lock, null, 2)}\n`;
  }

  const { codes, names } = gradleMatches(files.buildGradle);
  if (codes.length !== 1 || names.length !== 1) {
    throw new Error('android/app/build.gradle must contain exactly one versionCode and one versionName.');
  }
  const gradle = files.buildGradle
    .replace(/^(\s*versionCode\s+)\d+(\s*)$/m, `$1${nextCode}$2`)
    .replace(/^(\s*versionName\s+")[^"]*("\s*)$/m, `$1${nextVersion}$2`);

  const out = {
    appJson: `${JSON.stringify(app, null, 2)}\n`,
    packageJson: `${JSON.stringify(pkg, null, 2)}\n`,
    packageLock: lockOut,
    buildGradle: gradle,
  };
  const after = readVersions(out);
  const problems = checkConsistency(after);
  if (problems.length || after.appVersion !== nextVersion || after.appVersionCode !== nextCode) {
    throw new Error(`Version bump did not apply cleanly: ${problems.join(' ')}`);
  }
  return out;
}

/**
 * Decide whether a commit may be tagged as a release. Every input is a plain
 * fact gathered by the caller; returns a list of reasons to refuse.
 *
 * @param {object} f
 * @param {string} f.tag                    requested tag, e.g. "v3.1.4"
 * @param {object} f.versions               readVersions() of the target commit
 * @param {boolean} f.onMaster              target is an ancestor of (or equal to) origin/master
 * @param {boolean} f.tagExistsLocal
 * @param {boolean} f.tagExistsRemote
 * @param {boolean} [f.releaseExists]       a GitHub Release with this tag already exists
 * @param {{tag:string, version:string, versionCode:number}|null} f.previous   latest existing v-tag
 * @param {boolean} [f.containsPrevious]    target descends from the previous release commit
 */
function evaluateEligibility(f) {
  const errors = [];
  let tagVersion = null;
  try {
    tagVersion = versionFromTag(f.tag);
  } catch (e) {
    errors.push(e.message);
  }
  if (f.tagExistsLocal) errors.push(`Tag ${f.tag} already exists locally. Existing tags are never moved, replaced or deleted; release a new version instead.`);
  if (f.tagExistsRemote) errors.push(`Tag ${f.tag} already exists on the remote. Existing tags are never moved, replaced or deleted; release a new version instead.`);
  if (f.releaseExists) errors.push(`A GitHub Release named ${f.tag} already exists. Published releases are never overwritten.`);
  if (!f.onMaster) errors.push('The target commit is not on origin/master. Only commits already merged into master through an approved pull request can be released.');

  const consistency = checkConsistency(f.versions);
  errors.push(...consistency);
  if (tagVersion && !consistency.length && f.versions.appVersion !== tagVersion) {
    errors.push(`The target commit is version ${f.versions.appVersion}, not ${tagVersion}. Merge the release/v${tagVersion} pull request first.`);
  }

  if (f.previous) {
    if (tagVersion) {
      errors.push(...checkVersionIncrease(f.previous, { version: tagVersion, versionCode: f.versions.appVersionCode }));
    }
    if (f.containsPrevious === false) {
      errors.push(`The target commit does not contain the previous release ${f.previous.tag}.`);
    }
  }
  return errors;
}

function assertSafeBranch(branch) {
  if (PROTECTED_BRANCHES.has(branch) || !branch.startsWith(RELEASE_BRANCH_PREFIX)) {
    throw new Error(`Refusing to push branch "${branch}": the release scripts only push release/v<version> branches.`);
  }
  parseVersion(branch.slice(RELEASE_BRANCH_PREFIX.length));
}

module.exports = {
  SEMVER_RE,
  TAG_RE,
  VERSION_FILES,
  parseVersion,
  compareVersions,
  bumpVersion,
  versionFromTag,
  isReleaseTag,
  tagForVersion,
  releaseBranchFor,
  latestReleaseTag,
  readVersions,
  checkConsistency,
  checkVersionIncrease,
  applyBump,
  evaluateEligibility,
  assertSafeBranch,
};
