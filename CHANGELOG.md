# Changelog

All notable changes to this project are documented here. Versions match the
`version` field in `extension/manifest.json`, and each release is built from the
tag of the same name.

## Unreleased

### Fixed

- **A comment now costs one arrow press from its heading to its text.** Two
  things were in the way. The toggle and the profile link each became their own
  line in browse mode, because flex children are laid out as blocks; and
  Reddit's byline was never actually hidden, because the `slot="commentMeta"`
  names it was matched by are not what Reddit renders.
- **The toggle and the profile link moved out of the heading**, into a controls
  row placed immediately before it. Heading navigation skips that row entirely,
  so `H` lands on the heading, one press of down-arrow reaches the comment, and
  one press of up-arrow reaches the toggle. Collapsing a thread is a deliberate
  act and no longer sits in the path between a heading and the text it labels.
- **The heading now holds text and nothing else** - no focusable children, so
  nothing can split it across lines again.
- **Reddit's byline is found by position rather than by name.** Everything the
  comment renders before its body is byline furniture, so that is what gets
  hidden. This survives Reddit renaming its slots and classes, which is exactly
  what broke the previous attempt. A second strategy grows outwards from the
  timestamp for layouts that wrap byline and body together. Both stop before
  anything that contains the comment text or its action buttons.

- **The byline was only partly hidden.** Reported as audible but not
  interactive: `tabindex="-1"` had applied while `aria-hidden` had not, which
  meant a smaller element than the byline was being hidden. Three causes, all
  addressed - the body was not being located, so detection fell back to a
  narrow strategy that caught only the timestamp wrapper; `aria-hidden` was set
  once and did not survive Reddit re-rendering; and the byline can be wrapped in
  Reddit's own collapse button, which has to be hidden as a whole.
- The comment body is now also matched by its `-comment-rtjson-content` id, and
  failing every selector, by shape: of a comment's own branches, the body is the
  one carrying the most text. Guessing wrong there hides less than intended,
  never the comment.
- `aria-hidden` is re-asserted on every scan and watched by its own observer, so
  a re-render cannot leave the byline readable.

- **The byline is a `<summary>` inside the same `<details>` as the body.** This
  is why every earlier attempt missed it. New Reddit builds a comment as
  `<details role="article"><summary>byline</summary><div>body…</div></details>`,
  so walking up from the body to the comment's top-level branch lands on
  `<details>` and finds no earlier siblings at all. The search now takes earlier
  siblings at *every* level between the body and the comment, which reaches the
  `<summary>` and the threadline decorations with it.
- `<summary>` is focusable without carrying a `tabindex`, so the hidden row is
  now taken out of the tab order itself, not only its descendants.

### Added

- `Alt+Shift+D` on a comment page copies the structure of the first comment to
  the clipboard: tag names, attributes, and text lengths, never comment text,
  and nothing leaves the machine. Reddit's markup cannot be inspected without a
  logged-in session, so this turns a mismatch into one paste rather than a
  guess.

### Changed

- The toggle reads as `alice's thread` rather than repeating the heading text.
- Byline suppression applies to new Reddit only. The detection is safe on old
  Reddit - it isolates `p.tagline` rather than `div.entry` - but that tagline
  also carries the comment score, which has nowhere else to go. Old Reddit keeps
  its readable byline, and gains no duplicate timestamp or profile link.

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
