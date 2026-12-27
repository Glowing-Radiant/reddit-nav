#!/usr/bin/env node
/**
 * Prints the GitHub release body: how to install, then the CHANGELOG section.
 *
 * Usage: node scripts/release-notes.js [version] [--tag=<tag>] [--firefox]
 * Version defaults to extension/manifest.json, and the tag to the version.
 * Pass --firefox only when the signed .xpi is attached to the release.
 */
'use strict';

const fs = require('fs');
const path = require('path');

// Set this once the Chrome Web Store listing is live. The notes then lead with
// it, since it is the only way Chrome offers a normal install.
const CHROME_STORE_URL = '';

const REPO_URL = 'https://github.com/Glowing-Radiant/reddit-nav';
const ROOT = path.join(__dirname, '..');

const args = process.argv.slice(2);
const version =
  args.find((arg) => !arg.startsWith('--')) ||
  JSON.parse(fs.readFileSync(path.join(ROOT, 'extension', 'manifest.json'), 'utf8')).version;
const tag = args.find((arg) => arg.startsWith('--tag='))?.slice('--tag='.length) || version;
const hasFirefox = args.includes('--firefox');

const lines = fs.readFileSync(path.join(ROOT, 'CHANGELOG.md'), 'utf8').split(/\r?\n/);
const start = lines.findIndex((line) => line.trim() === `## ${version}`);

if (start === -1) {
  console.error(`No "## ${version}" section found in CHANGELOG.md`);
  process.exit(1);
}

const rest = lines.slice(start + 1);
const nextHeading = rest.findIndex((line) => /^## /.test(line));
const changes = (nextHeading === -1 ? rest : rest.slice(0, nextHeading)).join('\n').trim();

const download = (file) => `${REPO_URL}/releases/download/${tag}/${file}`;
const install = ['## Install'];

if (hasFirefox) {
  install.push(
    `### Firefox 142 or later

1. In Firefox, open [reddit-accessibility-enhancer.xpi](${download('reddit-accessibility-enhancer.xpi')}).
2. Firefox asks whether to install the extension. Allow it, then choose **Add**.`
  );
}

if (CHROME_STORE_URL) {
  install.push(
    `### Chrome, Edge, or Brave

Open [the Chrome Web Store listing](${CHROME_STORE_URL}) and choose **Add**.`
  );
} else {
  install.push(
    `### Chrome, Edge, or Brave

These browsers only offer one-step installs from a store, so this takes a few steps:

1. Download [reddit-accessibility-enhancer.zip](${download('reddit-accessibility-enhancer.zip')}) and extract it to a folder you will keep. The browser runs the extension from there.
2. Open \`chrome://extensions\` (\`edge://extensions\` in Edge, \`brave://extensions\` in Brave).
3. Turn on **Developer mode**.
4. Choose **Load unpacked** and select the extracted folder, the one containing \`manifest.json\`.`
  );
}

install.push('The "Source code" files below are added by GitHub and are not needed to install.');

process.stdout.write(`${install.join('\n\n')}\n\n## Changes\n\n${changes}\n`);
