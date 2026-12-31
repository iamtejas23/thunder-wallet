#!/usr/bin/env node
// Checks an unzipped Google Play bundle (.aab) before it is offered for upload.
//   node scripts/check-play-bundle.js <folder>
//
//   1. The GitHub updater and the donation link are not in the app's JavaScript.
//   2. Every 64-bit native library supports 16 KB memory pages.
const fs = require('fs');
const path = require('path');

// Text that only exists in the code the Play edition leaves out.
const FORBIDDEN = ['api.github.com', 'browser_download_url', 'Download the new APK', 'buymeacoffee.com', 'Buy Me a Coffee'];
// Text both editions contain. If it is missing, the search above proves nothing.
const MUST_CONTAIN = 'Back up your wallet';
const PAGE_16K = 16384;
const PT_LOAD = 1;

/** Smallest LOAD segment alignment of a 64-bit little-endian ELF file. */
function elfLoadAlignment(buf) {
  if (buf.length < 64 || buf.readUInt32BE(0) !== 0x7f454c46) throw new Error('not an ELF file');
  if (buf[4] !== 2 || buf[5] !== 1) throw new Error('not a 64-bit little-endian ELF file');
  const start = Number(buf.readBigUInt64LE(32));
  const size = buf.readUInt16LE(54);
  const count = buf.readUInt16LE(56);
  const aligns = [];
  for (let i = 0; i < count; i += 1) {
    const at = start + i * size;
    if (buf.readUInt32LE(at) === PT_LOAD) aligns.push(Number(buf.readBigUInt64LE(at + 48)));
  }
  if (!aligns.length) throw new Error('no LOAD segments');
  return Math.min(...aligns);
}

/** Returns a list of problems; empty means the bundle passed. */
function checkBundle(dir) {
  const problems = [];

  const jsFile = path.join(dir, 'base/assets/index.android.bundle');
  if (!fs.existsSync(jsFile)) {
    problems.push('base/assets/index.android.bundle is missing');
  } else {
    // Hermes keeps text as single bytes, or as UTF-16 when it has other characters.
    const js = fs.readFileSync(jsFile);
    const has = (text) => js.includes(Buffer.from(text, 'latin1')) || js.includes(Buffer.from(text, 'utf16le'));
    if (!has(MUST_CONTAIN)) problems.push(`"${MUST_CONTAIN}" was not found, so the JavaScript could not be checked`);
    for (const text of FORBIDDEN) if (has(text)) problems.push(`the JavaScript still contains "${text}"`);
  }

  const libDir = path.join(dir, 'base/lib');
  const abis = fs.existsSync(libDir) ? fs.readdirSync(libDir) : [];
  if (!abis.includes('arm64-v8a')) problems.push('no arm64-v8a native libraries');
  for (const abi of abis.filter((a) => a === 'arm64-v8a' || a === 'x86_64')) {
    for (const name of fs.readdirSync(path.join(libDir, abi))) {
      try {
        const align = elfLoadAlignment(fs.readFileSync(path.join(libDir, abi, name)));
        if (align < PAGE_16K) problems.push(`${abi}/${name} is aligned to ${align} bytes, not ${PAGE_16K}`);
      } catch (e) {
        problems.push(`${abi}/${name}: ${e.message}`);
      }
    }
  }
  return problems;
}

if (require.main === module) {
  const dir = process.argv[2];
  if (!dir) {
    console.error('Usage: node scripts/check-play-bundle.js <unzipped .aab folder>');
    process.exit(2);
  }
  const problems = checkBundle(dir);
  for (const p of problems) console.error(`::error::${p}`);
  if (problems.length) process.exit(1);
  console.log('Play bundle check passed: no updater or donation code, and all 64-bit libraries support 16 KB pages.');
}

module.exports = { FORBIDDEN, MUST_CONTAIN, checkBundle, elfLoadAlignment };
