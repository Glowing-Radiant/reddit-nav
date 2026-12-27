#!/usr/bin/env node
/**
 * Prints updates.json, the file Firefox polls (update_url in the manifest) to
 * find new versions of an extension that is not hosted on addons.mozilla.org.
 *
 * Usage: node scripts/firefox-updates.js <signed.xpi> <download-url>
 */
'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const [xpiPath, downloadUrl] = process.argv.slice(2);
if (!xpiPath || !downloadUrl?.startsWith('https://')) {
  console.error('Usage: node scripts/firefox-updates.js <signed.xpi> <https download url>');
  process.exit(1);
}

const manifest = JSON.parse(
  fs.readFileSync(path.join(__dirname, '..', 'extension', 'manifest.json'), 'utf8')
);
const { id, strict_min_version } = manifest.browser_specific_settings.gecko;
const hash = crypto.createHash('sha256').update(fs.readFileSync(xpiPath)).digest('hex');

const updates = {
  addons: {
    [id]: {
      updates: [
        {
          version: manifest.version,
          update_link: downloadUrl,
          update_hash: `sha256:${hash}`,
          applications: { gecko: { strict_min_version } }
        }
      ]
    }
  }
};

process.stdout.write(`${JSON.stringify(updates, null, 2)}\n`);
