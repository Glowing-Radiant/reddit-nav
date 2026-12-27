#!/usr/bin/env node
/**
 * Pre-release checks for the extension source.
 *
 * Run standalone (`npm run verify`) or with `--tag=<tag>` in the release
 * workflow, which additionally asserts the pushed tag matches the manifest
 * version so a release can never ship a version it does not claim.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const SOURCE_DIR = path.join(ROOT, 'extension');

const failures = [];

function check(description, fn) {
  try {
    fn();
    console.log(`  ok    ${description}`);
  } catch (error) {
    failures.push(`${description}: ${error.message}`);
    console.log(`  FAIL  ${description} - ${error.message}`);
  }
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

const manifest = readJson(path.join(SOURCE_DIR, 'manifest.json'));
const pkg = readJson(path.join(ROOT, 'package.json'));
const tagArg = process.argv.find((arg) => arg.startsWith('--tag='));

console.log(`Verifying ${manifest.name} ${manifest.version}`);

check('manifest version matches package.json', () => {
  assert(
    manifest.version === pkg.version,
    `manifest.json has ${manifest.version}, package.json has ${pkg.version}`
  );
});

check('manifest version is a valid Chrome version string', () => {
  const parts = manifest.version.split('.');
  assert(parts.length >= 1 && parts.length <= 4, 'must have between 1 and 4 parts');
  for (const part of parts) {
    assert(/^\d+$/.test(part), `"${part}" is not an integer`);
    assert(Number(part) <= 65535, `"${part}" exceeds 65535`);
  }
});

check('manifest is V3 and declares no permissions', () => {
  assert(manifest.manifest_version === 3, 'manifest_version must be 3');
  assert(!manifest.permissions, 'unexpected "permissions" key');
  assert(!manifest.host_permissions, 'unexpected "host_permissions" key');
});

check('Firefox settings are complete', () => {
  const gecko = manifest.browser_specific_settings?.gecko;
  assert(gecko, 'browser_specific_settings.gecko missing');
  // Firefox identifies the extension by this ID. Changing it would strand
  // everyone who already installed it, with no update path.
  assert(
    gecko.id === '@reddit-accessibility-enhancer.glowing-radiant',
    `add-on ID changed to ${gecko.id}`
  );
  assert(gecko.strict_min_version, 'strict_min_version missing');
  assert(/^https:\/\/.+\/updates\.json$/.test(gecko.update_url || ''), 'update_url must be an https updates.json');
  assert(
    JSON.stringify(gecko.data_collection_permissions?.required) === '["none"]',
    'data_collection_permissions must declare "none"'
  );
});

check('store listing fields are present and within limits', () => {
  assert(manifest.name && manifest.name.length <= 75, 'name missing or over 75 characters');
  assert(manifest.description, 'description missing');
  assert(
    manifest.description.length <= 132,
    `description is ${manifest.description.length} characters, limit is 132`
  );
});

check('all icon sizes are present on disk', () => {
  for (const size of ['16', '32', '48', '128']) {
    const rel = manifest.icons?.[size];
    assert(rel, `no icon declared for ${size}px`);
    assert(fs.existsSync(path.join(SOURCE_DIR, rel)), `${rel} is missing`);
  }
});

check('every content script asset exists', () => {
  for (const script of manifest.content_scripts || []) {
    for (const rel of [...(script.js || []), ...(script.css || [])]) {
      assert(fs.existsSync(path.join(SOURCE_DIR, rel)), `${rel} is missing`);
    }
  }
});

check('content scripts parse', () => {
  for (const script of manifest.content_scripts || []) {
    for (const rel of script.js || []) {
      execFileSync(process.execPath, ['--check', path.join(SOURCE_DIR, rel)], { stdio: 'pipe' });
    }
  }
});

check('CHANGELOG documents this version', () => {
  const changelog = fs.readFileSync(path.join(ROOT, 'CHANGELOG.md'), 'utf8');
  assert(
    changelog.includes(`## ${manifest.version}`),
    `no "## ${manifest.version}" section in CHANGELOG.md`
  );
});

if (tagArg) {
  const tag = tagArg.slice('--tag='.length);
  // A prerelease tag such as 1.2.0-rc1 keeps the manifest version 1.2.0, so
  // compare only the part before the first hyphen.
  const taggedVersion = tag.split('-')[0];
  check(`tag ${tag} matches the manifest version`, () => {
    assert(
      taggedVersion === manifest.version,
      `tag declares ${taggedVersion}, manifest declares ${manifest.version}`
    );
  });
}

if (failures.length > 0) {
  console.error(`\n${failures.length} check(s) failed.`);
  process.exit(1);
}

console.log('\nAll checks passed.');
