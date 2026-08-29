# Reddit Accessibility Enhancer

A lightweight browser extension that improves Reddit comment navigation for screen reader users.

Reddit conveys comment nesting visually, with indentation and threadlines, which a screen reader cannot expose. This extension turns that nesting into a real heading structure, so a thread can be navigated with heading keys (`H`, `1`–`6`) instead of arrowing through every line.

## What it adds

- **One heading per comment**, with its level set by nesting depth: `h2` for a root comment, `h3` for a reply, and so on, capped at `h6`.
- **A label with context** — `alice, 3 hr. ago` for a root comment, `bob replying to alice, 30 min. ago` for a reply.
- **A collapse/expand control** for each comment, which hides or shows the comment and everything nested under it.
- **A profile link** for the commenter, on the same line as the control.

Everything a comment needs is on that one line, so arrowing through the page in browse mode goes heading, comment body, heading, comment body. On new Reddit this means hiding Reddit's own byline row, which otherwise sits between the heading and the comment text and costs several arrow presses to get past. It is removed from the accessibility tree and from the tab order, but stays visible on screen — which is why the author and timestamp are carried up into the heading, and the profile link with them.

Old Reddit is left alone here. Its author link's top-level ancestor is `div.entry`, which wraps the comment body as well, so hiding it would hide the comment. Old Reddit keeps its normal byline, and the timestamp is not duplicated into the heading.

State is carried on `aria-expanded`, so the screen reader announces "expanded" and "collapsed" itself. A polite live region is used only for what it would not otherwise say — the number of replies hidden by a collapse.

## Files

- `extension/manifest.json` — Manifest V3 extension configuration.
- `extension/content.js` — Content script that scans Reddit comment pages and adds accessible headings.
- `extension/styles.css` — Styles for generated headings, controls, and the screen-reader-only live region.
- `extension/icons/` — Extension icons (16, 32, 48, 128 px).
- `scripts/verify.js` — Pre-release checks: manifest validity, version agreement, asset presence, listing field limits.
- `scripts/package.js` — Builds the Web Store upload archive.
- `scripts/release-notes.js` — Extracts a version's changelog section for the release body.

## Install locally

1. Open your Chromium-based browser's extensions page:
   - Chrome: `chrome://extensions`
   - Edge: `edge://extensions`
   - Brave: `brave://extensions`
2. Enable developer mode.
3. Choose **Load unpacked**.
4. Select the `extension` folder from this repository.

## Use

The extension runs on these hosts and activates on any page whose path contains `/comments/`:

- `https://www.reddit.com/*`
- `https://reddit.com/*`
- `https://new.reddit.com/*`
- `https://old.reddit.com/*`

It supports old Reddit, the React-based redesign, and the current shreddit layout. It also follows Reddit's in-page navigation, so opening a thread by keyboard or click does not require a refresh, and leaving a thread removes everything it injected.

Threads start expanded. Activate a heading's button with `Enter` or `Space` to collapse the comment and its replies; activate it again to bring them back.

## Releasing

Releases are tag-driven and run in GitHub Actions. There is no build step and no dependency tree — the scripts use only Node's standard library.

1. Update `version` in `extension/manifest.json` and `package.json` to the same value, and add a matching `## <version>` section to [CHANGELOG.md](CHANGELOG.md).
2. Check it locally:

```bash
npm run verify
```

3. Commit, then tag with the bare version number and push the tag:

```bash
git tag -a 1.2.0 -m "Reddit Accessibility Enhancer 1.2.0" && git push origin main --follow-tags
```

The `Release` workflow then re-runs the checks, refuses the release if the tag and manifest version disagree, builds the archive, and publishes a GitHub release using that version's changelog section as the notes. Tags with a suffix such as `1.3.0-rc1` are published as prereleases; bare version tags are marked as the latest stable release.

`npm run package` builds the same archive locally, writing `reddit-accessibility-enhancer-<version>.zip` to the repository root.

## Publishing to the Chrome Web Store

Upload the archive from the GitHub release (or from `npm run package`) in the Web Store developer dashboard. It contains the contents of `extension/` at the archive root, with `manifest.json` at the top level.

Notes for the store listing:

- **Permissions justification** — the extension declares no `permissions` at all. It only registers a content script on the four Reddit hosts listed above, which is the narrowest scope that covers Reddit's layouts.
- **Data use** — nothing is collected, stored, or transmitted. See [PRIVACY.md](PRIVACY.md); declare "does not collect user data" in the privacy tab.
- **Single purpose** — making Reddit comment threads navigable by screen reader.

`*.zip`, `*.crx`, and `*.pem` are gitignored. Never commit the `.pem` signing key.

## Development

No build step is required. Edit files inside `extension`, then reload the unpacked extension from the browser extensions page.
