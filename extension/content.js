/**
 * Reddit Accessibility Enhancer - Content Script
 * Converts comment nesting into a heading structure for better screen reader navigation.
 */

(function () {
  console.log("Reddit Accessibility Enhancer active.");

  const processedComments = new Set();
  let currentUrl = location.href;
  let scanTimer = null;

  function createLiveLog() {
    const log = document.createElement('div');
    log.id = 'reddit-acc-live-log';
    log.setAttribute('aria-live', 'polite');
    log.className = 'sr-only';
    document.body.appendChild(log);
    return log;
  }

  function getCommentAuthor(commentEl) {
    // Shreddit (Newest Reddit)
    const shredditAuthor = commentEl.getAttribute('author');
    if (shredditAuthor) return shredditAuthor;

    // New Reddit
    const authorLink = commentEl.querySelector('a[data-testid="comment_author_link"], a[href*="/user/"]');
    if (authorLink) return authorLink.textContent.replace('u/', '');

    // Old Reddit
    const oldAuthor = commentEl.querySelector('.author');
    if (oldAuthor) return oldAuthor.textContent;

    return "Unknown Author";
  }

  function getCommentDepth(commentEl) {
    // Shreddit
    const depthAttr = commentEl.getAttribute('depth');
    if (depthAttr !== null) return parseInt(depthAttr, 10);

    // New Reddit
    // Comments are nested in divs with specific styles or indicators.
    // This is trickier, often measured by left padding or specific wrappers.
    let depth = 0;
    let parent = commentEl.parentElement;
    while (parent && !parent.classList.contains('CommentTree')) {
       if (parent.getAttribute('data-testid') === 'threadline' || parent.style.paddingLeft) {
         // rough heuristic
       }
       parent = parent.parentElement;
    }
    
    // Fallback search for nested structures
    const nestingIndicators = commentEl.querySelectorAll('div[data-testid="comment-nesting-indicator"]');
    if (nestingIndicators.length > 0) return nestingIndicators.length;

    return 0;
  }

  function getParentAuthor(commentEl) {
    // Find the nearest ancestor comment and get its author
    let parent = commentEl.parentElement;
    while (parent) {
      if (parent.tagName === 'SHREDDIT-COMMENT' || parent.getAttribute('data-testid') === 'comment' || parent.classList.contains('comment')) {
        return getCommentAuthor(parent);
      }
      parent = parent.parentElement;
    }
    return null;
  }

  function expandCommentByDefault(commentEl) {
    commentEl.classList.remove('reddit-acc-collapsed');
    commentEl.removeAttribute('collapsed');
    commentEl.setAttribute('aria-expanded', 'true');
  }

  function processComment(commentEl) {
    if (processedComments.has(commentEl)) return;
    processedComments.add(commentEl);
    expandCommentByDefault(commentEl);

    const author = getCommentAuthor(commentEl);
    const depth = getCommentDepth(commentEl);
    const parentAuthor = getParentAuthor(commentEl);

    // Create heading level (H2 for root, H3 for depth 1, etc.)
    // Cap at H6 for HTML standards, though screen readers can handle more.
    const headingLevel = Math.min(depth + 2, 6);
    const heading = document.createElement(`h${headingLevel}`);
    
    // Retro Forum Style Labelling
    let label = `${author}`;
    if (parentAuthor) {
      label += ` replying to ${parentAuthor}`;
    } else {
      label += ` started a thread`;
    }

    heading.textContent = label;
    heading.className = 'reddit-acc-heading';
    
    // Create toggle button
    const toggleBtn = document.createElement('button');
    toggleBtn.className = 'reddit-acc-toggle';
    toggleBtn.textContent = '[-]';
    toggleBtn.setAttribute('aria-expanded', 'true');
    toggleBtn.setAttribute('aria-label', `Collapse ${author}'s thread`);
    
    toggleBtn.onclick = (e) => {
      e.preventDefault();
      e.stopPropagation();
      const isExpanded = toggleBtn.getAttribute('aria-expanded') === 'true';
      const newState = !isExpanded;
      
      toggleBtn.setAttribute('aria-expanded', newState.toString());
      toggleBtn.textContent = newState ? '[-]' : '[+]';
      
      if (newState) {
        commentEl.classList.remove('reddit-acc-collapsed');
      } else {
        commentEl.classList.add('reddit-acc-collapsed');
      }
      
      // Announce to screen reader
      const liveLog = document.getElementById('reddit-acc-live-log') || createLiveLog();
      const replyCount = commentEl.querySelectorAll('shreddit-comment, div[data-testid="comment"]').length;
      liveLog.textContent = `${newState ? 'Expanded' : 'Collapsed'} ${author}'s comment. ${!newState ? replyCount + ' hidden replies.' : ''}`;
    };

    heading.prepend(toggleBtn);
    
    // Add ARIA labels to ensure screen readers treat it correctly
    heading.setAttribute('aria-label', `Comment level ${depth}: ${label}`);

    // Insert at the top of the comment element
    if (commentEl.firstChild) {
      commentEl.insertBefore(heading, commentEl.firstChild);
    } else {
      commentEl.appendChild(heading);
    }
  }

  function scanForComments() {
    // Shreddit
    const shredditComments = document.querySelectorAll('shreddit-comment');
    shredditComments.forEach(processComment);

    // New Reddit
    const newRedditComments = document.querySelectorAll('div[data-testid="comment"]');
    newRedditComments.forEach(processComment);

    // Old Reddit
    const oldRedditComments = document.querySelectorAll('.comment');
    oldRedditComments.forEach(processComment);
  }

  function scheduleScan() {
    if (scanTimer) {
      clearTimeout(scanTimer);
    }

    scanTimer = setTimeout(() => {
      scanTimer = null;
      scanForComments();
    }, 250);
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

  // Use MutationObserver for dynamic content
  const observer = new MutationObserver((mutations) => {
    handleRouteChange();
    scheduleScan();
  });

  observer.observe(document.body, {
    childList: true,
    subtree: true
  });

  patchHistoryMethod('pushState');
  patchHistoryMethod('replaceState');
  window.addEventListener('popstate', handleRouteChange);

  // Initial scan
  scanForComments();
})();
