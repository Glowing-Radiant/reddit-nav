/**
 * Reddit Accessibility Enhancer - Content Script
 *
 * Converts Reddit's visual comment nesting into a real heading structure so
 * screen reader users can navigate threads with heading keys, and adds one
 * collapse/expand control per comment.
 *
 * Accessibility contract:
 * - Each comment is preceded by a heading whose level reflects nesting depth.
 * - The heading holds text and nothing else. Focusable elements inside it each
 *   became their own line in browse mode, so the controls live in a row placed
 *   immediately before the heading instead. Jumping by heading skips that row,
 *   which leaves one arrow press from a heading to the comment it labels, and
 *   one press of up-arrow from the heading back to the toggle.
 * - Reddit's own byline is removed from the accessibility tree, since it sits
 *   between the heading and the body. Its author, timestamp, and profile link
 *   are reproduced above, so nothing is lost.
 * - The button carries aria-expanded, so state is announced natively. The live
 *   region only adds information the screen reader does not already give.
 * - That state is the comment's real state. A comment Reddit ships closed is
 *   reported as collapsed, and the button opens it, since the byline hidden
 *   above is also Reddit's own control for doing so.
 */

(function () {
  'use strict';

  const HEADING_CLASS = 'reddit-acc-heading';
  const LIVE_LOG_ID = 'reddit-acc-live-log';
  const SCAN_DEBOUNCE_MS = 250;
  const MIN_HEADING_LEVEL = 2;
  const MAX_HEADING_LEVEL = 6;

  const COMMENT_SELECTORS = [
    'shreddit-comment',
    'div[data-testid="comment"]',
    'div.thing.comment',
    'div.comment[id^="thing_t1_"]',
    'div.comment[data-fullname^="t1_"]'
  ].join(', ');

  const CONTROLS_CLASS = 'reddit-acc-controls';

  // Where the comment text itself lives, per layout. New Reddit gives the body
  // an id ending in -comment-rtjson-content, which has outlived several rounds
  // of slot renaming, so it is worth matching on its own.
  const BODY_SELECTORS = [
    '[slot="comment"]',
    '[id*="-comment-rtjson-content"]',
    '[data-testid="comment-content"]',
    '.usertext-body'
  ].join(', ');

  // Things that must never be hidden, used to stop the byline search from
  // growing past the byline and swallowing the comment or its action buttons.
  const PROTECTED_SELECTORS = [
    BODY_SELECTORS,
    '[slot="actionRow"]',
    '.md',
    '.flat-list.buttons'
  ].join(', ');

  // summary and details are included because new Reddit builds each comment as
  // <details><summary>byline</summary>...</details>, so the hidden row is itself
  // natively focusable.
  const FOCUSABLE_SELECTORS =
    'a[href], button, input, select, textarea, summary, details, [tabindex]';

  let currentUrl = location.href;
  let scanTimer = null;
  let generatedId = 0;

  // Comment element -> what was injected for it. The page is still checked on
  // every scan, because Reddit moves, removes, and reuses comment elements.
  const injected = new Map();

  function isCommentPage() {
    return /\/comments\/[a-z0-9]+/i.test(location.pathname);
  }

  function getLiveLog() {
    let log = document.getElementById(LIVE_LOG_ID);
    if (log) return log;

    log = document.createElement('div');
    log.id = LIVE_LOG_ID;
    log.className = 'reddit-acc-sr-only';
    log.setAttribute('role', 'status');
    log.setAttribute('aria-live', 'polite');
    document.body.appendChild(log);
    return log;
  }

  function announce(message) {
    const log = getLiveLog();
    // Reassigning identical text would not retrigger the announcement.
    log.textContent = '';
    log.textContent = message;
  }

  function cleanUsername(value) {
    if (!value) return null;

    const profileLabelMatch = value.match(/^(.+?)'s profile/i);
    const candidate = (profileLabelMatch ? profileLabelMatch[1] : value)
      .replace(/^u\//i, '')
      .replace(/^@/, '')
      .trim();

    if (!candidate || /\s/.test(candidate)) return null;
    return candidate;
  }

  function getUsernameFromProfileLink(linkEl) {
    if (!linkEl) return null;

    const href = linkEl.getAttribute('href') || '';
    const hrefMatch = href.match(/\/(?:user|u)\/([^/?#]+)/i);
    if (hrefMatch) return cleanUsername(decodeURIComponent(hrefMatch[1]));

    return cleanUsername(
      linkEl.getAttribute('aria-label') ||
      linkEl.getAttribute('title') ||
      linkEl.textContent
    );
  }

  function getCommentAuthor(commentEl) {
    // New Reddit (shreddit web components)
    const shredditAuthor = cleanUsername(commentEl.getAttribute('author'));
    if (shredditAuthor) return shredditAuthor;

    // Older React-based Reddit
    const authorLink = commentEl.querySelector(
      'a[data-testid="comment_author_link"], a[href*="/user/"], a[href*="/u/"]'
    );
    const linkedAuthor = getUsernameFromProfileLink(authorLink);
    if (linkedAuthor) return linkedAuthor;

    // Old Reddit
    const oldAuthorName = cleanUsername(commentEl.querySelector('.author')?.textContent);
    if (oldAuthorName) return oldAuthorName;

    return 'Unknown author';
  }

  function isActualComment(commentEl) {
    if (!(commentEl instanceof Element)) return false;

    if (commentEl.tagName === 'SHREDDIT-COMMENT') {
      return Boolean(
        commentEl.getAttribute('author') ||
        commentEl.getAttribute('thingid') ||
        commentEl.getAttribute('permalink') ||
        commentEl.getAttribute('depth')
      );
    }

    if (commentEl.matches('div[data-testid="comment"]')) {
      return Boolean(
        commentEl.querySelector('a[data-testid="comment_author_link"], a[href*="/user/"]') ||
        commentEl.id.startsWith('t1_') ||
        commentEl.getAttribute('data-fullname')?.startsWith('t1_')
      );
    }

    if (!commentEl.matches('div.thing.comment, div.comment')) return false;

    const fullname = commentEl.getAttribute('data-fullname') || commentEl.id.replace(/^thing_/, '');
    return fullname.startsWith('t1_') || Boolean(commentEl.querySelector('.entry .tagline .author'));
  }

  // True when el sits inside commentEl without another comment in between, so a
  // parent comment never reads a reply's byline or timestamp as its own.
  function belongsToComment(commentEl, el) {
    let node = el.parentElement;
    while (node && node !== commentEl) {
      if (isActualComment(node)) return false;
      node = node.parentElement;
    }
    return node === commentEl;
  }

  function queryOwn(commentEl, selector) {
    for (const el of commentEl.querySelectorAll(selector)) {
      if (belongsToComment(commentEl, el)) return el;
    }
    return null;
  }

  function queryAllOwn(commentEl, selector) {
    return Array.from(commentEl.querySelectorAll(selector))
      .filter((el) => belongsToComment(commentEl, el));
  }

  function formatRelativeTime(isoValue) {
    const then = Date.parse(isoValue);
    if (Number.isNaN(then)) return null;

    const seconds = Math.max(0, Math.round((Date.now() - then) / 1000));
    const units = [
      ['year', 31536000],
      ['month', 2592000],
      ['day', 86400],
      ['hour', 3600],
      ['minute', 60]
    ];

    for (const [unit, size] of units) {
      const value = Math.floor(seconds / size);
      if (value >= 1) return `${value} ${unit}${value === 1 ? '' : 's'} ago`;
    }
    return 'just now';
  }

  function getCommentTimestamp(commentEl) {
    const timeEl = queryOwn(commentEl, 'time[datetime]');
    if (!timeEl) return null;

    // Prefer whatever Reddit renders, so the heading agrees with the page. The
    // element can still be empty before hydration, hence the computed fallback.
    const rendered = timeEl.textContent.trim();
    if (rendered) return rendered;

    return formatRelativeTime(timeEl.getAttribute('datetime'));
  }

  function getProfileHref(commentEl, author) {
    const link = queryOwn(commentEl, 'a[href*="/user/"], a[href*="/u/"]');
    const href = link?.getAttribute('href');
    if (href) return href;

    // Only synthesise a URL for something shaped like a real username, so
    // "[deleted]" and the unknown-author fallback do not become broken links.
    return /^[A-Za-z0-9_-]{3,20}$/.test(author) ? `/user/${author}/` : null;
  }

  function getParentComment(commentEl) {
    let parent = commentEl.parentElement;
    while (parent) {
      if (isActualComment(parent)) return parent;
      parent = parent.parentElement;
    }
    return null;
  }

  function getCommentDepth(commentEl) {
    // New Reddit exposes depth directly.
    const depthAttr = commentEl.getAttribute('depth');
    if (depthAttr !== null) {
      const depth = parseInt(depthAttr, 10);
      if (!Number.isNaN(depth)) return Math.max(depth, 0);
    }

    // Every other layout nests replies inside their parent comment, so counting
    // ancestor comments gives the same answer without layout-specific guesses.
    let depth = 0;
    let parent = getParentComment(commentEl);
    while (parent) {
      depth += 1;
      parent = getParentComment(parent);
    }
    return depth;
  }

  function countReplies(commentEl) {
    return Array.from(commentEl.querySelectorAll(COMMENT_SELECTORS)).filter(isActualComment).length;
  }

  function buildLabel(commentEl, author, bylineHidden) {
    const parentComment = getParentComment(commentEl);
    const who = parentComment
      ? `${author} replying to ${getCommentAuthor(parentComment)}`
      : author;

    // Only carry the timestamp up when Reddit's own byline has been hidden.
    // Where the byline still reads normally, repeating it here would just be
    // one more thing to listen to.
    if (!bylineHidden) return who;

    const timestamp = getCommentTimestamp(commentEl);
    return timestamp ? `${who}, ${timestamp}` : who;
  }

  function isSafeToHide(el) {
    return !el.matches(PROTECTED_SELECTORS) && !el.querySelector(PROTECTED_SELECTORS);
  }

  // Text belonging to this comment, ignoring anything inside a nested reply.
  function ownTextLength(el) {
    let total = 0;
    const walk = (node) => {
      for (const child of node.childNodes) {
        if (child.nodeType === Node.TEXT_NODE) total += child.textContent.trim().length;
        else if (child.nodeType === Node.ELEMENT_NODE && !isActualComment(child)) walk(child);
      }
    };
    walk(el);
    return total;
  }

  // Returns the element holding the comment text itself.
  function findBodyElement(commentEl) {
    const known = queryOwn(commentEl, BODY_SELECTORS);
    if (known) return known;

    // No selector matched, so fall back to shape: of the comment's own
    // branches, the body is the one carrying the most text. Guessing wrong here
    // only means hiding less than intended, never hiding the comment, because
    // whatever is chosen is itself never hidden.
    let best = null;
    let bestLength = 0;
    for (const child of commentEl.children) {
      if (isInjectedNode(child) || isActualComment(child)) continue;

      const length = ownTextLength(child);
      if (length > bestLength) {
        bestLength = length;
        best = child;
      }
    }
    return bestLength >= 20 ? best : null;
  }

  // Everything the comment renders before its body is byline furniture: avatar,
  // author, flair, timestamp, threadlines. Selecting by position rather than by
  // Reddit's class or slot names means this keeps working when those names
  // change, which is exactly what went wrong before.
  //
  // The walk climbs from the body to the comment, taking earlier siblings at
  // every level rather than only the top one. New Reddit puts both the byline
  // and the body inside a single <details>, as <summary> and a sibling grid, so
  // a top-level-only check finds nothing to hide and misses the byline entirely.
  function rowsBeforeBody(commentEl) {
    const body = findBodyElement(commentEl);
    if (!body) return [];

    const rows = [];
    let node = body;
    while (node && node !== commentEl) {
      for (let el = node.previousElementSibling; el; el = el.previousElementSibling) {
        if (isInjectedNode(el) || isActualComment(el)) continue;
        if (isSafeToHide(el)) rows.push(el);
      }
      node = node.parentElement;
    }
    return rows;
  }

  // Fallback for layouts that wrap the byline and the body in one container, so
  // there is nothing before the body to select. Grow outwards from the
  // timestamp for as long as the container stays byline-sized.
  function rowAroundTimestamp(commentEl) {
    const timeEl = queryOwn(commentEl, 'time[datetime]');
    if (!timeEl) return [];

    let best = null;
    let node = timeEl.parentElement;
    while (node && node !== commentEl) {
      if (!isSafeToHide(node)) break;
      if (node.textContent.trim().length > 200) break;
      best = node;
      node = node.parentElement;
    }
    return best ? [best] : [];
  }

  // New Reddit wraps a comment in <details>, and ships some comments already
  // closed. Returns that wrapper, never one belonging to a parent comment.
  function findDisclosure(commentEl) {
    const body = findBodyElement(commentEl);
    const around = body?.closest('details');
    if (around && belongsToComment(commentEl, around)) return around;

    // The body may not be rendered at all while the comment is closed.
    return body ? null : queryOwn(commentEl, 'details');
  }

  function findMetaRows(commentEl) {
    // New Reddit only. The detection below is safe on old Reddit - it correctly
    // isolates p.tagline rather than div.entry - but that tagline also carries
    // the comment score, which has nowhere else to go, and old Reddit's byline
    // is a single line to begin with. Left readable there instead.
    if (commentEl.tagName !== 'SHREDDIT-COMMENT') return [];

    const rows = rowsBeforeBody(commentEl);
    return rows.length > 0 ? rows : rowAroundTimestamp(commentEl);
  }

  // Reddit re-renders comments and manages aria-hidden on parts of them itself,
  // so a value set once does not stay set. Put it back the moment it changes.
  const metaGuard = new MutationObserver((mutations) => {
    for (const mutation of mutations) {
      const row = mutation.target;
      if (row.dataset.redditAccSuppressed === 'true' && row.getAttribute('aria-hidden') !== 'true') {
        row.setAttribute('aria-hidden', 'true');
      }
    }
  });

  function suppressMetaRows(commentEl) {
    const rows = findMetaRows(commentEl);
    for (const row of rows) {
      if (row.dataset.redditAccSuppressed !== 'true') {
        row.dataset.redditAccSuppressed = 'true';
        metaGuard.observe(row, { attributes: true, attributeFilter: ['aria-hidden'] });
      }

      // Re-asserted rather than set once, so a re-render cannot leave the row
      // readable. This is what made the byline audible but not interactive: the
      // tabindex below survived while aria-hidden did not.
      if (row.getAttribute('aria-hidden') !== 'true') {
        row.setAttribute('aria-hidden', 'true');
      }

      // A focusable element inside aria-hidden content is still reachable by Tab
      // but announces nothing, so take these out of the tab order as well. The
      // row itself counts: <summary> is focusable without any tabindex.
      const focusable = row.querySelectorAll(FOCUSABLE_SELECTORS);
      for (const el of row.matches(FOCUSABLE_SELECTORS) ? [row, ...focusable] : focusable) {
        if (el.dataset.redditAccTabindex === undefined) {
          el.dataset.redditAccTabindex = el.getAttribute('tabindex') ?? '';
        }
        if (el.getAttribute('tabindex') !== '-1') el.setAttribute('tabindex', '-1');
      }
    }
    return rows;
  }

  function restoreMetaRows() {
    metaGuard.disconnect();

    document.querySelectorAll('[data-reddit-acc-suppressed]').forEach((row) => {
      row.removeAttribute('aria-hidden');
      delete row.dataset.redditAccSuppressed;
    });

    document.querySelectorAll('[data-reddit-acc-tabindex]').forEach((el) => {
      const original = el.dataset.redditAccTabindex;
      if (original) el.setAttribute('tabindex', original);
      else el.removeAttribute('tabindex');
      delete el.dataset.redditAccTabindex;
    });
  }

  function ensureCommentId(commentEl) {
    if (!commentEl.id) {
      generatedId += 1;
      commentEl.id = 'reddit-acc-comment-' + generatedId;
    }
    return commentEl.id;
  }

  // Collapsed by our toggle, or closed by Reddit. The second case matters as
  // much as the first: Reddit's own control for reopening the comment is the
  // <summary> that suppressMetaRows takes away, so ours has to stand in for it.
  function isCollapsed(commentEl) {
    return commentEl.classList.contains('reddit-acc-collapsed') ||
      findDisclosure(commentEl)?.open === false;
  }

  function setCollapsed(commentEl, collapse) {
    commentEl.classList.toggle('reddit-acc-collapsed', collapse);
    commentEl.hidden = collapse;

    if (collapse) {
      commentEl.style.setProperty('display', 'none', 'important');
      return;
    }

    commentEl.style.removeProperty('display');
    const disclosure = findDisclosure(commentEl);
    if (disclosure && !disclosure.open) disclosure.open = true;
  }

  // Makes the toggle and the heading say what state the comment is really in.
  // Written only on change, so scans do not disturb what is being read.
  function syncState(commentEl, record) {
    const collapsed = isCollapsed(commentEl);
    const expanded = String(!collapsed);
    if (record.button.getAttribute('aria-expanded') !== expanded) {
      record.button.setAttribute('aria-expanded', expanded);
      record.marker.textContent = collapsed ? '[+]' : '[-]';
    }

    const text = collapsed ? `${record.label}, collapsed` : record.label;
    if (record.heading.textContent !== text) record.heading.textContent = text;
  }

  function restoreComment(commentEl) {
    commentEl.classList.remove('reddit-acc-collapsed');
    commentEl.hidden = false;
    commentEl.style.removeProperty('display');
    // Cleared for comments touched by earlier versions of the extension, which
    // put these on the comment itself instead of on the control.
    commentEl.removeAttribute('aria-hidden');
    commentEl.removeAttribute('aria-expanded');
  }

  // Everything the heading and controls are built from, except the timestamp,
  // which Reddit keeps updating. When this changes, the element is showing a
  // different comment and what was injected for it is out of date.
  function identityOf(commentEl, author, bylineHidden) {
    const parentComment = getParentComment(commentEl);
    return JSON.stringify([
      commentEl.getAttribute('thingid') || commentEl.getAttribute('data-fullname'),
      author,
      parentComment && getCommentAuthor(parentComment),
      getCommentDepth(commentEl),
      bylineHidden
    ]);
  }

  function processComment(commentEl) {
    if (!isActualComment(commentEl)) return;
    if (!commentEl.parentNode) return;

    // Runs on every scan, not just the first, so the byline is suppressed again
    // after Reddit re-renders a comment and drops our attributes.
    const bylineHidden = suppressMetaRows(commentEl).length > 0;
    const author = getCommentAuthor(commentEl);
    const identity = identityOf(commentEl, author, bylineHidden);

    let record = injected.get(commentEl);
    if (record && record.identity !== identity) {
      removeRecord(commentEl, record);
      record = undefined;
    }

    if (!record) {
      restoreComment(commentEl);
      record = buildRecord(commentEl, author, bylineHidden, identity);
      injected.set(commentEl, record);
    }

    // Put back in place if Reddit dropped them or moved the comment. Reusing
    // the same nodes keeps the collapsed state.
    const { controls, heading } = record;
    if (heading.nextElementSibling !== commentEl || controls.nextElementSibling !== heading) {
      commentEl.before(controls, heading);
    }

    syncState(commentEl, record);
  }

  function removeRecord(commentEl, record) {
    record.controls.remove();
    record.heading.remove();
    injected.delete(commentEl);
  }

  // A comment Reddit took out of the page leaves its heading behind, since the
  // heading is a sibling rather than a child.
  function removeOrphans() {
    for (const [commentEl, record] of injected) {
      if (!commentEl.isConnected) removeRecord(commentEl, record);
    }
  }

  function buildRecord(commentEl, author, bylineHidden, identity) {
    const depth = getCommentDepth(commentEl);
    const headingLevel = Math.min(depth + MIN_HEADING_LEVEL, MAX_HEADING_LEVEL);
    const heading = document.createElement('h' + headingLevel);
    heading.className = HEADING_CLASS;

    // The heading holds text and nothing else. Anything focusable inside it
    // became its own line in browse mode, which is what made a comment cost
    // three arrow presses instead of one.
    const label = buildLabel(commentEl, author, bylineHidden);
    heading.textContent = label;

    // Controls sit immediately before the heading, so jumping by heading skips
    // them entirely and one press of up-arrow from the heading reaches the
    // toggle. Collapsing is a deliberate act; it does not belong in the path
    // between a heading and the text it labels.
    const controls = document.createElement('div');
    controls.className = CONTROLS_CLASS;
    controls.dataset.level = String(headingLevel);

    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'reddit-acc-toggle';
    button.setAttribute('aria-expanded', 'true');
    button.setAttribute('aria-controls', ensureCommentId(commentEl));

    const marker = document.createElement('span');
    marker.className = 'reddit-acc-marker';
    marker.setAttribute('aria-hidden', 'true');
    marker.textContent = '[-]';

    const buttonLabel = document.createElement('span');
    buttonLabel.className = 'reddit-acc-name';
    buttonLabel.textContent = `${author}'s thread`;
    button.append(marker, buttonLabel);

    // The profile link goes before the toggle, so the toggle stays the single
    // element between it and the heading.
    const profileHref = bylineHidden ? getProfileHref(commentEl, author) : null;
    if (profileHref) {
      const profileLink = document.createElement('a');
      profileLink.className = 'reddit-acc-profile';
      profileLink.href = profileHref;
      profileLink.textContent = 'profile';
      profileLink.setAttribute('aria-label', `${author}'s profile`);
      controls.appendChild(profileLink);
    }

    controls.appendChild(button);

    // Reddit binds its own collapse handlers across the comment subtree. Stop
    // the event from reaching them, but without preventDefault, which would
    // also suppress the focus the screen reader needs to announce the change.
    const stopRedditHandlers = (event) => event.stopPropagation();
    button.addEventListener('pointerdown', stopRedditHandlers);
    button.addEventListener('mousedown', stopRedditHandlers);

    // A native button already fires click for Enter and Space, so no key
    // handlers belong here; the ones this replaced double-toggled the thread.
    button.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();

      const willCollapse = button.getAttribute('aria-expanded') === 'true';
      const replyCount = willCollapse ? countReplies(commentEl) : 0;
      setCollapsed(commentEl, willCollapse);
      syncState(commentEl, record);

      // The screen reader announces "collapsed"/"expanded" from aria-expanded,
      // so only the reply count is worth adding, and only when hiding replies.
      if (willCollapse && replyCount > 0) {
        announce(replyCount + (replyCount === 1 ? ' reply hidden.' : ' replies hidden.'));
      }
    });

    const record = { identity, label, controls, heading, button, marker };
    return record;
  }

  function cleanupInjectedControls() {
    document.querySelectorAll('.' + HEADING_CLASS).forEach((heading) => heading.remove());
    document.querySelectorAll('.' + CONTROLS_CLASS).forEach((controls) => controls.remove());
    document.querySelectorAll('.reddit-acc-collapsed').forEach(restoreComment);
    restoreMetaRows();
    injected.clear();
  }

  function scanForComments() {
    if (isCommentPage()) {
      removeOrphans();
      document.querySelectorAll(COMMENT_SELECTORS).forEach(processComment);
    } else if (injected.size > 0) {
      cleanupInjectedControls();
    }
  }

  function scheduleScan() {
    if (scanTimer) clearTimeout(scanTimer);

    scanTimer = setTimeout(() => {
      scanTimer = null;
      scanForComments();
    }, SCAN_DEBOUNCE_MS);
  }

  function handleRouteChange() {
    if (location.href === currentUrl) return;
    currentUrl = location.href;
    scheduleScan();
  }

  function patchHistoryMethod(methodName) {
    const originalMethod = history[methodName];

    history[methodName] = function patchedHistoryMethod(...args) {
      const result = originalMethod.apply(this, args);
      handleRouteChange();
      return result;
    };
  }

  // Diagnostic: Alt+Shift+D copies the structure of the first comment on the
  // page to the clipboard. Reddit's markup cannot be inspected from outside a
  // logged-in session, so this exists to make one paste enough to fix a
  // mismatch. It reports element shape only - tag names, attributes, and how
  // much text a node holds - never the text of anyone's comment. Nothing is
  // sent anywhere. Remove before release if it is no longer needed.
  const DIAGNOSTIC_ATTRIBUTES = [
    'slot', 'role', 'aria-hidden', 'aria-expanded', 'aria-label',
    'tabindex', 'depth', 'author', 'data-testid', 'data-reddit-acc-suppressed'
  ];

  function describeElement(el, depth, lines) {
    const parts = [el.tagName.toLowerCase()];
    if (el.id) parts.push(`#${el.id}`);

    const className = typeof el.className === 'string' ? el.className.trim() : '';
    if (className) parts.push(`.${className.split(/\s+/).join('.')}`);

    for (const name of DIAGNOSTIC_ATTRIBUTES) {
      const value = el.getAttribute(name);
      if (value !== null) parts.push(`${name}="${value}"`);
    }

    const ownText = Array.from(el.childNodes)
      .filter((n) => n.nodeType === Node.TEXT_NODE)
      .reduce((total, n) => total + n.textContent.trim().length, 0);

    lines.push(`${'  '.repeat(depth)}${parts.join(' ')}${ownText ? ` [text:${ownText}]` : ''}`);

    if (depth < 7) {
      for (const child of el.children) describeElement(child, depth + 1, lines);
    }
    return lines;
  }

  function copyDiagnostic() {
    const comment = Array.from(document.querySelectorAll(COMMENT_SELECTORS)).find(isActualComment);
    if (!comment) {
      announce('No comment found to describe.');
      return;
    }

    const body = findBodyElement(comment);
    const rows = findMetaRows(comment);
    const report = [
      `url: ${location.pathname}`,
      `comment tag: ${comment.tagName.toLowerCase()}`,
      `body element: ${body ? body.tagName.toLowerCase() + ' ' + (body.getAttribute('slot') || body.id || '(no slot/id)') : 'NOT FOUND'}`,
      `rows hidden: ${rows.length}`,
      '',
      ...describeElement(comment, 0, [])
    ].join('\n');

    navigator.clipboard.writeText(report).then(
      () => announce('Comment structure copied to clipboard.'),
      () => {
        console.log('[Reddit Accessibility Enhancer] structure:\n' + report);
        announce('Clipboard blocked. Structure written to the console instead.');
      }
    );
  }

  function isInjectedNode(node) {
    return node instanceof Element && (
      node.classList.contains(HEADING_CLASS) ||
      node.classList.contains(CONTROLS_CLASS) ||
      node.id === LIVE_LOG_ID
    );
  }

  function isOwnMutation(mutation) {
    return Array.from(mutation.addedNodes).every(isInjectedNode) &&
      Array.from(mutation.removedNodes).every(isInjectedNode);
  }

  const observer = new MutationObserver((mutations) => {
    handleRouteChange();

    // Ignore the headings and live region we insert ourselves, or every scan
    // would schedule the next one and the observer would never settle.
    if (mutations.every(isOwnMutation)) return;
    scheduleScan();
  });

  patchHistoryMethod('pushState');
  patchHistoryMethod('replaceState');
  window.addEventListener('popstate', handleRouteChange);

  document.addEventListener('keydown', (event) => {
    if (!event.altKey || !event.shiftKey || event.ctrlKey || event.metaKey) return;
    if (event.key.toLowerCase() !== 'd') return;
    if (!isCommentPage()) return;

    event.preventDefault();
    copyDiagnostic();
  });

  // Opening or closing a comment through Reddit's own controls changes no
  // nodes, so the observer below never sees it. toggle does not bubble, hence
  // the capture phase.
  document.addEventListener('toggle', (event) => {
    const commentEl = event.target instanceof Element && event.target.closest(COMMENT_SELECTORS);
    const record = commentEl && injected.get(commentEl);
    if (record) syncState(commentEl, record);
  }, true);

  // Firefox runs content scripts again in tabs that are already open when the
  // extension updates. Clear whatever the previous copy left in the page.
  cleanupInjectedControls();

  observer.observe(document.body, { childList: true, subtree: true });
  scanForComments();
})();
