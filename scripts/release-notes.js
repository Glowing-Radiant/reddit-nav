#!/usr/bin/env node
/**
 * Prints the CHANGELOG section for a version, used as the GitHub release body.
 *
 * Usage: node scripts/release-notes.js [version]
 * Defaults to the version in extension/manifest.json.
 */
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const version =
  process.argv[2] ||
  JSON.parse(fs.readFileSync(path.join(ROOT, 'extension', 'manifest.json'), 'utf8')).version;

const lines = fs.readFileSync(path.join(ROOT, 'CHANGELOG.md'), 'utf8').split(/\r?\n/);
const start = lines.findIndex((line) => line.trim() === `## ${version}`);

if (start === -1) {
  console.error(`No "## ${version}" section found in CHANGELOG.md`);
  process.exit(1);
}

const rest = lines.slice(start + 1);
const nextHeading = rest.findIndex((line) => /^## /.test(line));
const body = (nextHeading === -1 ? rest : rest.slice(0, nextHeading)).join('\n').trim();

process.stdout.write(`${body}\n`);
