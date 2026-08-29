# Changelog

All notable changes to this project are documented here. Versions match the
`version` field in `extension/manifest.json`, and each release is built from the
tag of the same name.

## 1.2.0

First release prepared for the Chrome Web Store.

### Fixed — screen reader navigation

- **A comment is now a single stop in browse mode.** The heading previously
  carried its own `tabindex`, `aria-expanded`, and a long `aria-label`, *and*
  wrapped a separately labelled button, so arrowing through a thread with NVDA
  produced three lines per comment. Each comment is now the standard disclosure
  pattern: one heading containing one button.
- Removed the redundant `"Comment level N"` prefix and the `"Press Enter to
  collapse this thread"` hint. Heading level already conveys depth and
  `aria-expanded` already conveys state.
- The live region no longer echoes `expanded`/`collapsed`, which the screen
  reader announces on its own. It now reports only the hidden reply count.
- Clicking the toggle no longer calls `preventDefault` on `mousedown`, which had
  suppressed focus and so suppressed the state announcement.
- Removed custom `Enter`/`Space` key handlers that double-toggled a thread
  alongside the native button activation.
- `aria-expanded` is no longer set on the comment element, where it is not a
  valid attribute; it lives only on the control.

### Fixed — behaviour

- Leaving and re-entering a thread no longer strips headings permanently. The
  processed-comment cache is gone; a comment is considered processed when its
  heading is still its previous sibling, which also recovers from Reddit
  re-rendering the tree.
- The `MutationObserver` no longer reacts to the extension's own insertions,
  which had rescheduled a scan every 250 ms indefinitely.
- Comment depth on old Reddit is calculated by counting ancestor comments, so
  replies get `h3`–`h6` instead of every comment rendering as `h2`.

### Fixed — presentation

- Toggle contrast raised from 3.7:1 (failing WCAG AA) to 6.9:1 and 12.7:1, with
  a `prefers-contrast: more` variant and a `:focus-visible` outline.
- Removed the `" (Comment and replies hidden. Scale: +)"` generated content,
  whose text was both meaningless and read aloud. The `[-]`/`[+]` marker is now
  a real element hidden from assistive technology.
- Removed `text-transform: lowercase`, which was mangling usernames, and a
  duplicate `display` declaration.

### Added

- Extension icons at 16, 32, 48, and 128 px.
- `npm run package` builds the Web Store upload archive; `npm run verify` checks
  manifest validity, version agreement, asset presence, and listing field limits.
- Automated releases: pushing a version tag builds and publishes the archive.
- `PRIVACY.md` for the store's data-use declaration.
- `*.crx`, `*.pem`, and `*.zip` are gitignored so the signing key cannot be
  committed by accident.

### Changed

- Manifest version is `1.2.0`, matching `package.json` and the release tag.
- Content script declares `run_at: document_idle` and `all_frames: false`.

## 1.1

- Fixed comments only being converted to headings after a page refresh.

## 1.0

- Initial release: comment hierarchy converted to headings, with collapsible
  threads.
