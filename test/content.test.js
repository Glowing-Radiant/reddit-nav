'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

// CONTENT_SCRIPT lets the same tests run against another version of the script.
const SCRIPT = fs.readFileSync(
  process.env.CONTENT_SCRIPT || path.join(__dirname, '..', 'extension', 'content.js'),
  'utf8'
);
const SCAN_WAIT_MS = 350; // longer than the script's 250 ms scan debounce

// New Reddit's comment shape, as described in the README.
function comment(author, { depth = 0, replies = '', open = true } = {}) {
  return `<shreddit-comment author="${author}" thingid="t1_${author}" depth="${depth}">
    <details role="article" ${open ? 'open' : ''}>
      <summary><a href="/user/${author}/">${author}</a> <time datetime="2026-01-01T00:00:00Z">3 hr. ago</time></summary>
      <div>
        <div slot="comment" id="t1_${author}-comment-rtjson-content"><p>Comment text by ${author}.</p></div>
        <div slot="actionRow"><button>Reply</button></div>
        ${replies}
      </div>
    </details>
  </shreddit-comment>`;
}

function load(t, body, url = 'https://www.reddit.com/r/test/comments/abc/title/') {
  const dom = new JSDOM(`<!doctype html><body><div id="tree">${body}</div></body>`, {
    url,
    runScripts: 'outside-only'
  });
  t.after(() => dom.window.close());
  dom.window.eval(SCRIPT);

  const { document } = dom.window;
  const find = (author) => document.querySelector(`[author="${author}"]`);
  return {
    dom,
    document,
    find,
    headings: () => Array.from(
      document.querySelectorAll('.reddit-acc-heading'),
      (h) => `${h.tagName.toLowerCase()} ${h.textContent}`
    ),
    toggle: (author) => find(author).previousElementSibling.previousElementSibling.querySelector('button'),
    // Any change outside our own nodes makes the script scan again.
    rescan: async () => {
      document.body.append(document.createElement('i'));
      await new Promise((resolve) => setTimeout(resolve, SCAN_WAIT_MS));
    }
  };
}

test('each comment gets a heading at its depth, with controls before it', (t) => {
  const page = load(t, comment('alice', { replies: comment('bobby', { depth: 1 }) }));

  assert.deepEqual(page.headings(), ['h2 alice, 3 hr. ago', 'h3 bobby replying to alice, 3 hr. ago']);
  assert.equal(page.document.querySelectorAll('.reddit-acc-heading a, .reddit-acc-heading button').length, 0);
  assert.equal(page.toggle('alice').getAttribute('aria-expanded'), 'true');
  assert.equal(page.find('alice').querySelector('summary').getAttribute('aria-hidden'), 'true');
});

test('the toggle hides and shows a comment', (t) => {
  const page = load(t, comment('alice', { replies: comment('bobby', { depth: 1 }) }));

  page.toggle('alice').click();
  assert.equal(page.find('alice').hidden, true);
  assert.equal(page.toggle('alice').getAttribute('aria-expanded'), 'false');
  assert.equal(page.headings()[0], 'h2 alice, 3 hr. ago, collapsed');
  assert.equal(page.document.querySelector('[role="status"]').textContent, '1 reply hidden.');

  page.toggle('alice').click();
  assert.equal(page.find('alice').hidden, false);
  assert.equal(page.toggle('alice').getAttribute('aria-expanded'), 'true');
  assert.equal(page.headings()[0], 'h2 alice, 3 hr. ago');
});

test('a comment Reddit ships closed is announced as collapsed and can be opened', (t) => {
  const page = load(t, comment('carol', { open: false }));
  assert.equal(page.toggle('carol').getAttribute('aria-expanded'), 'false');
  assert.deepEqual(page.headings(), ['h2 carol, 3 hr. ago, collapsed']);

  page.toggle('carol').click();
  assert.equal(page.find('carol').querySelector('details').open, true);
  assert.equal(page.toggle('carol').getAttribute('aria-expanded'), 'true');
  assert.deepEqual(page.headings(), ['h2 carol, 3 hr. ago']);
});

test('a closed reply does not make its parent look collapsed', (t) => {
  const page = load(t, comment('alice', { replies: comment('bobby', { depth: 1, open: false }) }));
  assert.equal(page.toggle('alice').getAttribute('aria-expanded'), 'true');
  assert.equal(page.toggle('bobby').getAttribute('aria-expanded'), 'false');
});

test("closing a comment with Reddit's own control updates the toggle", async (t) => {
  const page = load(t, comment('alice'));
  page.find('alice').querySelector('details').open = false;
  await new Promise((resolve) => setTimeout(resolve, 50));
  assert.equal(page.toggle('alice').getAttribute('aria-expanded'), 'false');
});

test('removing a comment removes its heading and controls', async (t) => {
  const page = load(t, comment('alice') + comment('carol'));
  page.find('carol').remove();
  await page.rescan();
  assert.deepEqual(page.headings(), ['h2 alice, 3 hr. ago']);
  assert.equal(page.document.querySelectorAll('.reddit-acc-controls').length, 1);
});

test('reusing an element for another comment rebuilds its heading', async (t) => {
  const page = load(t, comment('alice'));
  page.toggle('alice').click();
  const element = page.find('alice');
  element.setAttribute('author', 'david');
  element.setAttribute('thingid', 't1_david');
  await page.rescan();
  assert.deepEqual(page.headings(), ['h2 david, 3 hr. ago']);
  assert.equal(element.hidden, false);
});

test('a node placed between heading and comment does not duplicate the heading', async (t) => {
  const page = load(t, comment('alice'));
  page.toggle('alice').click();
  page.find('alice').before(page.document.createElement('hr'));
  await page.rescan();
  assert.deepEqual(page.headings(), ['h2 alice, 3 hr. ago, collapsed']);
  assert.equal(page.find('alice').hidden, true);
});

test('leaving a thread removes everything', async (t) => {
  const page = load(t, comment('alice'));
  page.dom.window.history.pushState({}, '', '/r/test/');
  await page.rescan();
  assert.equal(
    page.document.querySelectorAll('.reddit-acc-heading, .reddit-acc-controls, [data-reddit-acc-suppressed]').length,
    0
  );
});

test('running the script again does not duplicate headings', (t) => {
  const page = load(t, comment('alice'));
  page.dom.window.eval(SCRIPT);
  assert.deepEqual(page.headings(), ['h2 alice, 3 hr. ago']);
});

test('old Reddit keeps its byline, and depth comes from nesting', (t) => {
  const old = (author, replies = '') => `<div class="thing comment" id="thing_t1_${author}" data-fullname="t1_${author}">
    <div class="entry"><p class="tagline"><a class="author" href="/user/${author}">${author}</a> 5 points</p>
    <div class="usertext-body"><div class="md">Comment text by ${author}.</div></div></div>
    <div class="child">${replies}</div></div>`;
  const page = load(t, old('alice', old('bobby')), 'https://old.reddit.com/r/test/comments/abc/title/');
  assert.deepEqual(page.headings(), ['h2 alice', 'h3 bobby replying to alice']);
  assert.equal(page.document.querySelectorAll('[aria-hidden="true"]:not(.reddit-acc-marker)').length, 0);
});
