# Privacy Policy — Reddit Accessibility Enhancer

_Last updated: 28 December 2026_

Reddit Accessibility Enhancer does not collect, store, transmit, or sell any user data.

## What the extension does

The extension runs a single content script on Reddit comment pages. That script reads the comment markup already present in the page — author names and nesting depth — in order to insert headings and collapse controls beside each comment. All of this happens locally in the browser, in the page you are already viewing.

## The diagnostic shortcut

Pressing `Alt+Shift+D` on a comment page writes a description of the first comment's structure to your clipboard, so you can paste it into a bug report. It contains tag names, attribute values, and the number of characters each node holds — never the text of anyone's comment. It is written to your clipboard and nowhere else; the extension has no way to send it anywhere.

## What it does not do

- It makes no network requests of any kind. In Firefox, the browser itself checks this project's GitHub releases for new versions of the extension.
- It does not use cookies, `localStorage`, or any other form of persistent storage.
- It has no background service worker, no analytics, and no remote code.
- It declares no `permissions` in its manifest, and no host permissions beyond the Reddit hosts its content script matches.
- It does not read or modify pages on any site other than Reddit.

## Contact

Questions about this policy can be raised as an issue on the project's repository.
