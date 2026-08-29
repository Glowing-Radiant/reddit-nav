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

  function buildLabel(commentEl) {
    const author = getCommentAuthor(commentEl);
    const parentComment = getParentComment(commentEl);
    if (!parentComment) return author;

    return author + ' replying to ' + getCommentAuthor(parentComment);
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

    const name = document.createElement('span');
    name.className = 'reddit-acc-name';
    name.textContent = buildLabel(commentEl);

    button.append(marker, name);
    heading.appendChild(button);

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
