/**
 * Reddit Accessibility Enhancer - Content Script
 *
 * Converts Reddit's visual comment nesting into a real heading structure so
 * screen reader users can navigate threads with heading keys, and adds one
 * collapse/expand control per comment.
 *
 * Accessibility contract:
 * - Each comment is preceded by a heading whose level reflects nesting depth.
 * - The heading contains exactly one focusable element: the disclosure button.
 *   This keeps a comment to a single stop in browse mode (NVDA/JAWS arrow keys)
 *   instead of splitting the heading, its label, and the button across lines.
 * - The button carries aria-expanded, so state is announced natively. The live
 *   region only adds information the screen reader does not already give.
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

  // Reddit's own byline sits between the heading and the comment body and costs
  // several arrow presses to get past. Its author and timestamp are hoisted into
  // the heading, so the row itself is redundant and is taken out of the
  // accessibility tree. Only rows whose structure is known are touched; on any
  // other layout nothing is hidden and the byline is left as it is.
  const META_SELECTORS = [
    '[slot="commentMeta"]',
    '[slot="commentAvatar"]'
  ].join(', ');

  const FOCUSABLE_SELECTORS = 'a[href], button, input, select, textarea, [tabindex]';

  let currentUrl = location.href;
  let scanTimer = null;
  let generatedId = 0;
  let hasInjected = false;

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

  // Anything that could be the comment body. A candidate byline containing one
  // of these is not a byline, and hiding it would hide the comment itself.
  const BODY_SELECTORS = '[slot="comment"], .usertext-body, .md, [data-testid="comment-top-meta"] ~ *';

  function findMetaRowFallback(commentEl) {
    // Only for new Reddit, and only as a safety net in case Reddit renames its
    // slots. Old Reddit is deliberately excluded: there the author link's
    // top-level ancestor is div.entry, which wraps the comment body too, so this
    // heuristic would hide the whole comment.
    if (commentEl.tagName !== 'SHREDDIT-COMMENT') return null;

    const link = queryOwn(commentEl, 'a[href*="/user/"]');
    if (!link) return null;

    let node = link;
    while (node.parentElement && node.parentElement !== commentEl) node = node.parentElement;
    if (node.parentElement !== commentEl) return null;

    // A byline carries a timestamp, holds no comment body, and is short.
    if (!node.querySelector('time[datetime]')) return null;
    if (node.matches(BODY_SELECTORS) || node.querySelector(BODY_SELECTORS)) return null;
    if (node.textContent.trim().length > 200) return null;

    return node;
  }

  function findMetaRows(commentEl) {
    const rows = queryAllOwn(commentEl, META_SELECTORS);
    if (rows.length > 0) return rows;

    const fallback = findMetaRowFallback(commentEl);
    return fallback ? [fallback] : [];
  }

  function suppressMetaRows(commentEl) {
    for (const row of findMetaRows(commentEl)) {
      if (row.dataset.redditAccSuppressed === 'true') continue;
      row.dataset.redditAccSuppressed = 'true';
      row.setAttribute('aria-hidden', 'true');

      // A focusable element inside aria-hidden content is still reachable by Tab
      // but announces nothing, so take these out of the tab order as well.
      for (const el of row.querySelectorAll(FOCUSABLE_SELECTORS)) {
        el.dataset.redditAccTabindex = el.getAttribute('tabindex') ?? '';
        el.setAttribute('tabindex', '-1');
      }
    }
  }

  function restoreMetaRows() {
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

  function isProcessed(commentEl) {
    // The heading is always the comment's immediately preceding sibling, so its
    // presence is the single source of truth. If Reddit re-renders and drops it,
    // the comment is simply processed again.
    return commentEl.previousElementSibling?.classList.contains(HEADING_CLASS) === true;
  }

  function setCollapsed(commentEl, button, marker, isCollapsed) {
    button.setAttribute('aria-expanded', String(!isCollapsed));
    marker.textContent = isCollapsed ? '[+]' : '[-]';
    commentEl.classList.toggle('reddit-acc-collapsed', isCollapsed);
    commentEl.hidden = isCollapsed;

    if (isCollapsed) {
      commentEl.style.setProperty('display', 'none', 'important');
    } else {
      commentEl.style.removeProperty('display');
    }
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

  function processComment(commentEl) {
    if (!isActualComment(commentEl)) return;
    if (!commentEl.parentNode) return;

    // Runs on every scan, not just the first, so the byline is suppressed again
    // after Reddit re-renders a comment and drops our attributes.
    suppressMetaRows(commentEl);

    if (isProcessed(commentEl)) return;

    restoreComment(commentEl);

    const depth = getCommentDepth(commentEl);
    const headingLevel = Math.min(depth + MIN_HEADING_LEVEL, MAX_HEADING_LEVEL);
    const heading = document.createElement('h' + headingLevel);
    heading.className = HEADING_CLASS;

    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'reddit-acc-toggle';
    button.setAttribute('aria-expanded', 'true');
    button.setAttribute('aria-controls', ensureCommentId(commentEl));

    const marker = document.createElement('span');
    marker.className = 'reddit-acc-marker';
    marker.setAttribute('aria-hidden', 'true');
    marker.textContent = '[-]';

    const author = getCommentAuthor(commentEl);
    const bylineHidden = findMetaRows(commentEl).length > 0;

    const name = document.createElement('span');
    name.className = 'reddit-acc-name';
    name.textContent = buildLabel(commentEl, author, bylineHidden);

    button.append(marker, name);
    heading.appendChild(button);

    // When Reddit's byline is hidden, carry its one irreplaceable part - the
    // link to the commenter - into the heading, on the same visual line as the
    // toggle. The visible text is short to keep the line quick to read; the
    // accessible name spells it out for anyone listing links out of context.
    const profileHref = bylineHidden ? getProfileHref(commentEl, author) : null;
    if (profileHref) {
      const profileLink = document.createElement('a');
      profileLink.className = 'reddit-acc-profile';
      profileLink.href = profileHref;
      profileLink.textContent = 'profile';
      profileLink.setAttribute('aria-label', `${author}'s profile`);
      heading.appendChild(profileLink);
    }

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
      setCollapsed(commentEl, button, marker, willCollapse);

      // The screen reader announces "collapsed"/"expanded" from aria-expanded,
      // so only the reply count is worth adding, and only when hiding replies.
      if (willCollapse && replyCount > 0) {
        announce(replyCount + (replyCount === 1 ? ' reply hidden.' : ' replies hidden.'));
      }
    });

    commentEl.parentNode.insertBefore(heading, commentEl);
    hasInjected = true;
  }

  function cleanupInjectedControls() {
    document.querySelectorAll('.' + HEADING_CLASS).forEach((heading) => heading.remove());
    document.querySelectorAll('.reddit-acc-collapsed').forEach(restoreComment);
    restoreMetaRows();
    hasInjected = false;
  }

  function scanForComments() {
    if (isCommentPage()) {
      document.querySelectorAll(COMMENT_SELECTORS).forEach(processComment);
    } else if (hasInjected) {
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

  function isInjectedNode(node) {
    return node instanceof Element &&
      (node.classList.contains(HEADING_CLASS) || node.id === LIVE_LOG_ID);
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

  observer.observe(document.body, { childList: true, subtree: true });
  scanForComments();
})();
