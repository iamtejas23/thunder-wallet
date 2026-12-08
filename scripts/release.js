#!/usr/bin/env node
/**
 * Retired. The old command committed, tagged and pushed straight to master.
 * Releases now go through a reviewed pull request:
 *
 *   npm run release:prepare [-- patch|minor|major|x.y.z]   # opens a version-bump PR
 *   npm run release:tag -- x.y.z [--yes]                   # tags the merged commit
 */
console.error([
  '`npm run release` no longer pushes to master or creates tags.',
  '',
  '  1. npm run release:prepare            open a version-bump pull request',
  '  2. review and merge it on GitHub',
  '  3. npm run release:tag -- x.y.z       check, then add --yes to tag the merged commit',
].join('\n'));
process.exit(1);
