/**
 * Reddit Accessibility Enhancer - Content Script
 * Converts comment nesting into a heading structure for better screen reader navigation.
 */

(function () {
  console.log("Reddit Accessibility Enhancer active.");

  const processedComments = new Set();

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

  function processComment(commentEl) {
    if (processedComments.has(commentEl)) return;
    processedComments.add(commentEl);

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

  // Use MutationObserver for dynamic content
  const observer = new MutationObserver((mutations) => {
    scanForComments();
  });

  observer.observe(document.body, {
    childList: true,
    subtree: true
  });

  // Initial scan
  scanForComments();
})();
