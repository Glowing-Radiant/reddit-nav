# Changelog

All notable changes to this project are documented here. Versions match the
`version` field in `extension/manifest.json`, and each release is built from the
tag of the same name.

## 1.3.1

Comments that Reddit has already collapsed can be opened again.

### Fixed

- **Comments Reddit ships closed can be opened from the keyboard.** Hiding
  Reddit's byline also hid the control that reopens such a comment, while the
  extension's own toggle claimed it was expanded. The toggle now reports the
  real state and opens the comment.
- Headings no longer outlive their comment. When Reddit removes a comment, its
  heading and controls go too, and when Reddit reuses an element for a different
  comment, the heading is rebuilt.
- The profile link is readable on light pages. It had no background of its own,
  leaving amber text on white at 1.8:1; it is now 9.5:1, and no longer turns
  white on white with increased contrast enabled.
- The focus outline of the toggle and the profile link shows on light pages.

### Added

- A collapsed comment's heading ends in "collapsed", so a comment with no text
  after its heading explains itself.
- Groundwork for Firefox 142 or later. This release has no Firefox download yet,
  because Firefox only installs packages signed by Mozilla.
- Release notes begin with install instructions.
- An MIT license file, matching what `package.json` already declared.

## 1.3.0

Navigating a thread by heading now costs one arrow press to reach each comment.

### Fixed

- **One arrow press from a heading to the comment it labels.** Previously three,
  because the toggle, the profile link, and Reddit's own byline each took a line
  of their own in browse mode.
- **The heading holds text and nothing else.** Focusable elements inside a
  heading are laid out as blocks, so each became its own line. The toggle and
  the profile link now sit in a controls row placed immediately *before* the
  heading. Heading navigation skips that row entirely, so `H` reaches the
  heading, down-arrow reaches the comment, and up-arrow reaches the toggle.
  Collapsing a thread is a deliberate act and no longer sits in the path between
  a heading and its text.
- **Reddit's byline no longer sits between the heading and the comment.** New
  Reddit builds a comment as `<details role="article"><summary>byline</summary>
  <div>body…</div></details>`, so the byline is a `<summary>` sharing a parent
  with the body. It is removed from the accessibility tree and from the tab
  order, `<summary>` included, since it is focusable without carrying a
  `tabindex`. It remains visible on screen.
- The byline is located by position rather than by Reddit's class or slot names,
  which change: it is what a comment renders before its body, taken at every
  level between the two. The search stops before anything holding the comment
  text or its action buttons, so `<details>` keeps its article role and label,
  and Reply, Share, and the permalink stay reachable.
- `aria-hidden` is re-asserted on every scan and watched by its own observer.
  Reddit re-renders comments and manages `aria-hidden` on parts of them itself,
  so setting it once left the byline audible while its links were already
  unreachable.

### Added

- The heading carries the comment's timestamp: `alice, 3 hr. ago`, or
  `bob replying to alice, 30 min. ago`.
- A profile link for the commenter, in the controls row, so hiding the byline
  does not make anyone unreachable.
- `Alt+Shift+D` on a comment page copies the structure of the first comment to
  the clipboard, for reporting a problem. See "Reporting a problem" in the
  README.

### Notes

- Old Reddit is unchanged. Its byline is one line to begin with and also carries
  the comment score, which has nowhere else to go, so it stays readable and no
  timestamp or profile link is duplicated into the heading.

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
