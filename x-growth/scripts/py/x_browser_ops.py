# x-growth browser operations (Python, executed through browser-use/browser-harness stdin).
#
# This file is NOT run directly. scripts/lib/xbrowser.mjs launches
# browser-harness.exe and pipes this file to its stdin, with the JSON payload in
# the X_GROWTH_BROWSER_PAYLOAD environment variable. Helpers such as js(),
# new_tab(), goto_url(), click_at_xy(), cdp() are pre-imported by browser-harness.
#
# Safety properties:
#  - every operation opens its own background tab and closes it in finally;
#  - focus emulation (needed for hidden tabs) is always disabled in finally;
#  - reads never click anything;
#  - the only clicks are: "Add another post" (composer), "Post"/"Post all"
#    (explicit publish/dry-run) and "Reply" (explicit publish/dry-run);
#  - no login, password, settings, DM, follow, like, repost or delete pages;
#  - CAPTCHA / login / rate-limit pages abort with a structured error and are
#    never bypassed;
#  - dryRun fills and verifies the exact text, then clears it WITHOUT clicking.

import os
import sys
import json
import time
import base64
import traceback

try:
    PAYLOAD = json.loads(os.environ.get("X_GROWTH_BROWSER_PAYLOAD", "{}"))
except Exception:
    PAYLOAD = {}

MARKER = "@@XGROWTH@@"
_OP_STATE = {"click_attempted": False, "clicked": False}


class Blocked(Exception):
    def __init__(self, kind, message):
        super().__init__(message)
        self.kind = kind
        self.message = message


def emit(obj):
    try:
        sys.stdout.write("\n" + MARKER + json.dumps(obj, ensure_ascii=True, default=str) + "\n")
        sys.stdout.flush()
    except Exception:
        pass


def js_json(code):
    raw = js(code)
    if raw is None:
        return None
    if isinstance(raw, (dict, list)):
        return raw
    if isinstance(raw, str):
        try:
            return json.loads(raw)
        except Exception:
            return raw
    return raw


# ---------------------------------------------------------------------------
# DOM probes
# ---------------------------------------------------------------------------

JS_STATE = r"""
(() => {
  const clean = s => (s || '').replace(/\u200b/g, '').replace(/\r/g, '').trim();
  const body = clean(document.body ? document.body.innerText : '');
  const url = location.href;
  const has = sel => !!document.querySelector(sel);
  let state = 'OK';
  let detail = '';
  if (/\/i\/flow\/login|\/i\/flow\/signup|\/login\b|\/account\/access/.test(url)) { state = 'LOGIN_REQUIRED'; detail = 'Redirected to X login'; }
  else if (/\/i\/premium_sign_up/.test(url)) { state = 'PREMIUM_GATED'; detail = 'Redirected to X Premium signup'; }
  else if (has('iframe[src*="arkose"]') || has('#arkose') || has('iframe[title*="captcha" i]') || /verify you are human|confirm you.re (not a robot|human)|performing security verification/i.test(body)) { state = 'CAPTCHA'; detail = 'X requested human verification'; }
  else if (/rate limit exceeded|you are unable to perform this action|something went wrong\. try reloading|too many requests|try again later|whoa there!/i.test(body)) { state = 'RATE_LIMITED'; detail = 'X rate-limit or temporary action block'; }
  else if (/sign in to x|sign in to see|join x today|log in to x/i.test(body) && (has('input[name="text"]') || has('input[autocomplete="username"]') || /\/i\/flow/.test(url))) { state = 'LOGIN_REQUIRED'; detail = 'X login wall'; }
  else if (/this account doesn.t exist|hmm\.\.\.this page doesn.t exist|this page doesn.t exist|these posts are protected|account suspended|this account.s media|something went wrong/i.test(body) && body.length < 1200) { state = 'UNAVAILABLE'; detail = body.slice(0, 160); }
  const empty = /no results|try searching for something else|nothing to see here|no posts yet|hasn.t posted|no one has posted|be the first to post|no mentions yet|when someone mentions you/i.test(body);
  const dialog = document.querySelector('[role=dialog]');
  return JSON.stringify({
    state, detail, url, title: document.title,
    articles: document.querySelectorAll('article').length,
    hasDialog: !!dialog,
    bodyLen: body.length,
    empty,
    bodyProbe: body.slice(0, 100)
  });
})()
"""

JS_EXTRACT_TWEETS = r"""
(() => {
  const clean = s => (s || '').replace(/\u200b/g, '').replace(/\r/g, '').replace(/\u00a0/g, ' ').trim();
  const parseCount = (raw) => {
    if (!raw) return null;
    const m = String(raw).replace(/,/g, '').match(/^([\d.]+)\s*([KMB])?/i);
    if (!m) return null;
    const n = parseFloat(m[1]);
    const suffix = (m[2] || '').toUpperCase();
    const mult = suffix === 'K' ? 1e3 : suffix === 'M' ? 1e6 : suffix === 'B' ? 1e9 : 1;
    return Math.round(n * mult);
  };
  const arts = [...document.querySelectorAll('article')];
  const out = [];
  for (const a of arts) {
    const timeEl = a.querySelector('time');
    const link = timeEl ? timeEl.closest('a[href*="/status/"]') : null;
    let href = link ? (link.getAttribute('href') || '') : '';
    let m = href.match(/^\/([^/]+)\/status\/(\d+)/);
    if (!m) {
      const alt = a.querySelector('a[href*="/status/"]');
      if (alt) { href = alt.getAttribute('href') || ''; m = href.match(/^\/([^/]+)\/status\/(\d+)/); }
    }
    if (!m) continue;
    const textEl = a.querySelector('[data-testid="tweetText"]') || a.querySelector('div[dir="auto"][lang]');
    let text = '';
    if (textEl) {
      text = clean(textEl.innerText || '');
      if (!text) {
        const clone = textEl.cloneNode(true);
        clone.querySelectorAll('br').forEach(br => br.replaceWith('\n'));
        text = clean(clone.textContent || '');
      }
    }
    const labels = [...a.querySelectorAll('button,[role=button]')].map(b => b.getAttribute('aria-label') || '').filter(Boolean);
    let replies = null, reposts = null, likes = null;
    for (const lab of labels) {
      let mm;
      if ((mm = lab.match(/^([\d.,]+\s*[KMB]?)\s+Repl/i))) { if (replies === null) replies = parseCount(mm[1]); }
      else if ((mm = lab.match(/^([\d.,]+\s*[KMB]?)\s+(?:reposts?|retweets?)/i))) { if (reposts === null) reposts = parseCount(mm[1]); }
      else if ((mm = lab.match(/^([\d.,]+\s*[KMB]?)\s+Likes?/i))) { if (likes === null) likes = parseCount(mm[1]); }
    }
    const hasAction = re => labels.some(l => re.test(l));
    if (likes === null && hasAction(/Like|Liked/i)) likes = 0;
    if (replies === null && hasAction(/Repl/i)) replies = 0;
    if (reposts === null && hasAction(/Repost|Retweet/i)) reposts = 0;
    const timeLabel = clean(timeEl ? timeEl.innerText : '');
    const datetime = timeEl ? (timeEl.getAttribute('datetime') || timeEl.getAttribute('title') || null) : null;
    out.push({
      id: m[2],
      handle: m[1].toLowerCase(),
      url: 'https://x.com/' + m[1] + '/status/' + m[2],
      text,
      timeLabel,
      datetime,
      metrics: { replies, reposts, likes },
      labels
    });
  }
  return JSON.stringify(out);
})()
"""

JS_PROFILE_HEADER = r"""
(() => {
  const clean = s => (s || '').replace(/\u200b/g, '').replace(/\r/g, '').replace(/\u00a0/g, ' ').trim();
  const parseCount = (raw) => {
    if (!raw) return null;
    const m = String(raw).replace(/,/g, '').match(/^([\d.]+)\s*([KMB])?/i);
    if (!m) return null;
    const n = parseFloat(m[1]);
    const suffix = (m[2] || '').toUpperCase();
    const mult = suffix === 'K' ? 1e3 : suffix === 'M' ? 1e6 : suffix === 'B' ? 1e9 : 1;
    return Math.round(n * mult);
  };
  const handle = __HANDLE__;
  const main = document.querySelector('main') || document.body;
  const spans = [...main.querySelectorAll('span')].filter(e => e.children.length === 0 && clean(e.textContent).toLowerCase() === '@' + handle);
  const hs = spans[0];
  if (!hs) return JSON.stringify(null);
  let cur = hs, box = null;
  for (let i = 0; i < 9 && cur; i++) {
    const t = clean(cur.innerText || '');
    if (/\bFollowers?\b/i.test(t) && /\bFollowing\b/i.test(t) && t.length < 1600) { box = cur; break; }
    cur = cur.parentElement;
  }
  if (!box) return JSON.stringify(null);
  const boxText = clean(box.innerText || '');
  const lines = boxText.split('\n').map(s => s.trim()).filter(Boolean);
  const h1 = box.querySelector('h1');
  const hi = lines.findIndex(l => l.toLowerCase() === '@' + handle);
  const name = h1 ? clean(h1.innerText) : (hi > 0 ? lines[hi - 1] : null);

  // Bio: direct child with dir="auto" (X renders the bio as its own block).
  let bioEl = [...box.children].find(c => c.getAttribute('dir') === 'auto');
  if (!bioEl) bioEl = [...box.querySelectorAll('div[dir="auto"]')].find(c => !c.closest('article') && clean(c.innerText || '').length > 0);
  const bio = bioEl ? clean(bioEl.innerText || '') : null;

  // Metadata strip: container with icon+text items (category, location, website, born, joined).
  let metaBox = null;
  for (const c of box.children) {
    const t = clean(c.innerText || '');
    if (/\b(Joined|Born)\b/i.test(t) && c.querySelectorAll(':scope > div').length >= 1) { metaBox = c; break; }
  }
  const items = [];
  if (metaBox) {
    for (const item of metaBox.children) {
      const t = clean(item.innerText || '');
      const a = item.querySelector('a[href]');
      const href = a ? a.getAttribute('href') : null;
      items.push({ text: t, href, ext: href && /^https?:\/\//i.test(href) ? href : null, svg: !!item.querySelector('svg') });
    }
  }
  const joinedItem = items.find(x => /^Joined\s+/i.test(x.text));
  const bornItem = items.find(x => /^Born\s+/i.test(x.text));
  const websiteItem = items.find(x => x.ext && x.text && !/^Joined\s+/i.test(x.text) && !/^Born\s+/i.test(x.text));
  const plain = items.filter(x => !x.ext && x.text && !/^Born\s+/i.test(x.text) && !/^Joined\s+/i.test(x.text) && /\S/.test(x.text));
  // X orders: [professional category], location, website, born, joined. Location is the
  // last plain icon+text item before the link/birth/join metadata.
  const locationItem = plain.length ? plain[plain.length - 1] : null;
  const categoryItems = plain.length > 1 ? plain.slice(0, -1) : [];

  // Counts: links ending with /following and /followers (or /verified_followers).
  let followers = null, following = null;
  for (const a of [...box.querySelectorAll('a[href]')]) {
    const href = a.getAttribute('href') || '';
    const t = clean(a.innerText || '');
    let mm;
    if (/\/following\/?$/.test(href) && (mm = t.match(/^([\d,.]+\s*[KMB]?)\s+Following/i))) following = parseCount(mm[1]);
    if (/followers\/?$/i.test(href) && (mm = t.match(/^([\d,.]+\s*[KMB]?)\s+Followers?/i))) followers = parseCount(mm[1]);
  }
  if (followers === null) { const l = lines.find(l => /^[\d,.]+\s*[KMB]?\s+Followers?$/i.test(l)); if (l) followers = parseCount(l); }
  if (following === null) { const l = lines.find(l => /^[\d,.]+\s*[KMB]?\s+Following$/i.test(l)); if (l) following = parseCount(l); }
  const postsLine = lines.find(l => /^[\d,.]+\s*[KMB]?\s+posts$/i.test(l));
  const posts = postsLine ? parseCount(postsLine) : null;

  return JSON.stringify({
    handle,
    name: name || null,
    bio: bio || null,
    category: categoryItems.map(x => x.text).join(', ') || null,
    location: locationItem ? locationItem.text : null,
    website: websiteItem ? websiteItem.text : null,
    website_url: websiteItem ? websiteItem.ext : null,
    born: bornItem ? bornItem.text.replace(/^Born\s+/i, '') : null,
    joined: joinedItem ? joinedItem.text.replace(/^Joined\s+/i, '') : null,
    followers, following,
    posts_count: posts,
    meta_items: items
  });
})()
"""

JS_COMPOSER_STATE = r"""
(() => {
  const d = document.querySelector('[role=dialog]');
  const vis = e => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.width > 2 && r.height > 2 && s.visibility !== 'hidden' && s.display !== 'none'; };
  const root = d || document.body;
  const tas = [...root.querySelectorAll('textarea')].map(e => { const r = e.getBoundingClientRect(); return { tag: 'TEXTAREA', label: e.getAttribute('aria-label'), value: e.value, x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), visible: vis(e) }; });
  const btns = [...root.querySelectorAll('button,[role=button]')].filter(vis).map(b => {
    const r = b.getBoundingClientRect();
    return { text: (b.innerText || '').trim().slice(0, 40), label: b.getAttribute('aria-label') || '', disabled: !!(b.disabled || b.getAttribute('aria-disabled') === 'true' || b.getAttribute('aria-disabled') === 'true'), x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2), w: Math.round(r.width), h: Math.round(r.height) };
  });
  return JSON.stringify({ dialog: !!d, url: location.href, tas, btns });
})()
"""

JS_REPLY_STATE = r"""
(() => {
  const vis = e => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.width > 2 && r.height > 2 && s.visibility !== 'hidden' && s.display !== 'none'; };
  const ta = [...document.querySelectorAll('textarea')].find(e => /post your reply|reply/i.test((e.getAttribute('aria-label') || '') + ' ' + (e.getAttribute('placeholder') || '') + ' ' + (e.getAttribute('data-placeholder') || '')));
  const root = document.querySelector('main') || document.body;
  const btns = [...root.querySelectorAll('button,[role=button]')].filter(vis).map(b => {
    const r = b.getBoundingClientRect();
    return { text: (b.innerText || '').trim().slice(0, 40), label: b.getAttribute('aria-label') || '', disabled: !!(b.disabled || b.getAttribute('aria-disabled') === 'true'), x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2), w: Math.round(r.width), h: Math.round(r.height) };
  });
  const ids = [...document.querySelectorAll('article a[href*="/status/"]')].map(a => { const m = (a.getAttribute('href') || '').match(/\/status\/(\d+)/); return m ? m[1] : null; }).filter(Boolean);
  const body = (document.body.innerText || '').replace(/\u200b/g, '');
  return JSON.stringify({
    url: location.href,
    textarea: ta ? { label: ta.getAttribute('aria-label'), value: ta.value, visible: vis(ta) } : null,
    textareas: [...document.querySelectorAll('textarea')].length,
    btns,
    articleIds: [...new Set(ids)],
    toast: /Your reply was sent|Your post was sent/i.test(body),
    articles: document.querySelectorAll('article').length
  });
})()
"""


JS_ANALYTICS = r"""
(() => {
  const clean = s => (s || '').replace(/\u200b/g, '').replace(/\r/g, '').replace(/\u00a0/g, ' ').trim();
  const parseCount = (raw) => {
    if (raw === null || raw === undefined) return null;
    const m = String(raw).replace(/,/g, '').match(/^([\d.]+)\s*([KMB])?/i);
    if (!m) return null;
    const n = parseFloat(m[1]);
    const suffix = (m[2] || '').toUpperCase();
    const mult = suffix === 'K' ? 1e3 : suffix === 'M' ? 1e6 : suffix === 'B' ? 1e9 : 1;
    return Math.round(n * mult);
  };
  const d = document.querySelector('[role=dialog]');
  if (!d) {
    return JSON.stringify({ available: false, reason: 'no analytics dialog', url: location.href, body: clean(document.body ? document.body.innerText : '').slice(0, 300) });
  }
  const dt = clean(d.innerText);
  if (!/Post Analytics/i.test(dt)) {
    return JSON.stringify({ available: false, reason: 'dialog is not Post Analytics', url: location.href, dialogText: dt.slice(0, 400) });
  }
  const dateLink = [...d.querySelectorAll('a[href*="/status/"]')].map(a => ({ text: clean(a.innerText), href: a.getAttribute('href') || '' })).find(a => /\/status\/\d+$/.test(a.href)) || null;
  const statusId = dateLink ? (dateLink.href.match(/\/status\/(\d+)/) || [])[1] || null : null;
  const lines = dt.split('\n').map(s => s.trim()).filter(Boolean);
  // Format: "Post Analytics", name, @handle, date, ...tweet text..., "<n> likes", "<n>", "<n> reposts", "<n>", "<n> replies", "<n>", "Impressions", "<n>", ...
  const grabAfter = (label) => {
    const re = new RegExp('^' + label + '$', 'i');
    const i = lines.findIndex(l => re.test(l));
    if (i < 0 || i + 1 >= lines.length) return null;
    return parseCount(lines[i + 1]);
  };
  const grabPrefixed = (word) => {
    const re = new RegExp('^([\\d.,]+\\s*[KMB]?)\\s+' + word + '$', 'i');
    for (const l of lines) { const m = l.match(re); if (m) return parseCount(m[1]); }
    return null;
  };
  const metrics = {
    likes: grabPrefixed('likes?'),
    reposts: grabPrefixed('reposts?'),
    replies: grabPrefixed('repl(?:y|ies)'),
    impressions: grabAfter('Impressions'),
    engagements: grabAfter('Engagements'),
    detail_expands: grabAfter('Detail expands'),
    profile_visits: grabAfter('Profile visits'),
    link_clicks: grabAfter('Link clicks'),
    bookmarks: null,
    quotes: null
  };
  const found = Object.values(metrics).some(v => v !== null);
  return JSON.stringify({
    available: found,
    reason: found ? null : 'no numeric metrics in dialog',
    url: location.href,
    status_id: statusId,
    date_label: dateLink ? dateLink.text : null,
    metrics: found ? metrics : null,
    labels_present: lines.filter(l => /^(Impressions|Engagements|Detail expands|Profile visits|Link clicks|Bookmarks|Quotes|Video views|Media views)$/i.test(l)),
    dialog_text: dt.slice(0, 500)
  });
})()
"""

def composer_state():
    v = js_json(JS_COMPOSER_STATE)
    if not isinstance(v, dict):
        raise RuntimeError("composer state probe failed")
    return v


def reply_state():
    v = js_json(JS_REPLY_STATE)
    if not isinstance(v, dict):
        raise RuntimeError("reply state probe failed")
    return v


def page_state():
    v = js_json(JS_STATE)
    if not isinstance(v, dict):
        raise RuntimeError("page state probe failed")
    return v


def raise_if_blocked(st):
    state = st.get("state")
    if state in ("LOGIN_REQUIRED", "CAPTCHA", "RATE_LIMITED", "UNAVAILABLE", "PREMIUM_GATED"):
        raise Blocked(state, st.get("detail") or state)


def extract_tweets():
    arr = js_json(JS_EXTRACT_TWEETS)
    return arr if isinstance(arr, list) else []


def scroll_down():
    js("(() => { window.scrollBy(0, 1600); return true; })()")


# ---------------------------------------------------------------------------
# Navigation / feeds
# ---------------------------------------------------------------------------

def wait_feed(timeout=22.0, want_dialog=False, want_reply=False):
    """Wait until articles (or an explicit empty state) are rendered, or abort on blocks."""
    deadline = time.monotonic() + timeout
    last = {}
    while True:
        st = page_state()
        last = st
        raise_if_blocked(st)
        if want_dialog:
            if st.get("hasDialog") and st.get("articles", 0) >= 0:
                probe = js_json("(() => { const d = document.querySelector('[role=dialog]'); return JSON.stringify({ ta: d ? d.querySelectorAll('textarea').length : 0 }); })()")
                if isinstance(probe, dict) and probe.get("ta", 0) > 0:
                    return st
        elif want_reply:
            rs = reply_state()
            if rs.get("textarea") and rs.get("articles", 0) > 0:
                return st
        else:
            if st.get("articles", 0) > 0:
                return st
            if st.get("empty") and st.get("bodyLen", 0) > 30:
                return st
        if time.monotonic() >= deadline:
            raise Blocked("PAGE_TIMEOUT", "Timed out waiting for X content (still loading, skeleton-only, or unexpected layout).")
        time.sleep(0.7)


def collect_tweets(max_scrolls=6, stale_limit=3, max_tweets=0, scroll_delay=1.8):
    seen = {}
    order = []
    stale = 0
    rounds = 0
    max_scrolls = max(0, int(max_scrolls or 0))
    for r in range(max_scrolls + 1):
        arr = extract_tweets()
        new = 0
        for t in arr:
            tid = str(t.get("id") or "")
            if not tid or tid in seen:
                continue
            seen[tid] = t
            order.append(tid)
            new += 1
            if max_tweets and len(order) >= max_tweets:
                break
        rounds = r + 1
        if max_tweets and len(order) >= max_tweets:
            break
        if new == 0:
            stale += 1
        else:
            stale = 0
        if r == max_scrolls:
            break
        if r >= 1 and stale >= stale_limit:
            break
        scroll_down()
        time.sleep(scroll_delay)
    out = [seen[i] for i in order]
    if max_tweets:
        out = out[:max_tweets]
    return out, rounds


def profile_header(handle):
    v = js_json(JS_PROFILE_HEADER.replace("__HANDLE__", json.dumps(handle)))
    return v if isinstance(v, dict) else None


def nav(url):
    goto_url(url)
    time.sleep(0.8)


# ---------------------------------------------------------------------------
# Operations
# ---------------------------------------------------------------------------

def op_profile():
    handle = str(PAYLOAD.get("handle") or "").strip().lstrip("@").lower()
    if not handle:
        raise Blocked("BAD_INPUT", "profile op needs handle")
    tab = PAYLOAD.get("tab") or "posts"
    url = "https://x.com/%s%s" % (handle, "/with_replies" if tab == "replies" else "")
    nav(url)
    wait_feed(timeout=float(PAYLOAD.get("waitTimeoutSec") or 22))
    header = profile_header(handle)
    tweets, rounds = collect_tweets(
        max_scrolls=int(PAYLOAD.get("maxScrolls", 8)),
        stale_limit=int(PAYLOAD.get("staleLimit", 3)),
        max_tweets=int(PAYLOAD.get("maxTweets", 0) or 0),
    )
    st = page_state()
    return {"url": st.get("url") or url, "handle": handle, "profile": header, "tweets": tweets, "rounds": rounds, "note": "empty" if not tweets else None}


def op_whoami():
    handle = str(PAYLOAD.get("handle") or "").strip().lstrip("@").lower()
    if not handle:
        raise Blocked("BAD_INPUT", "whoami op needs handle")
    url = "https://x.com/%s" % handle
    nav(url)
    wait_feed(timeout=float(PAYLOAD.get("waitTimeoutSec") or 22))
    header = profile_header(handle)
    if not header:
        raise Blocked("PROFILE_PARSE_FAILED", "Could not read the profile header for @%s" % handle)
    st = page_state()
    return {"url": st.get("url") or url, "handle": handle, "name": header.get("name"), "profile": header}


def op_search():
    import urllib.parse

    query = str(PAYLOAD.get("query") or "").strip()
    if not query:
        raise Blocked("BAD_INPUT", "search op needs query")
    mode = PAYLOAD.get("mode") or "latest"
    f = "live" if mode == "latest" else "top"
    url = "https://x.com/search?q=%s&src=typed_query&f=%s" % (urllib.parse.quote(query, safe=""), f)
    nav(url)
    st = wait_feed(timeout=float(PAYLOAD.get("waitTimeoutSec") or 22))
    tweets, rounds = collect_tweets(
        max_scrolls=int(PAYLOAD.get("maxScrolls", 2)),
        stale_limit=int(PAYLOAD.get("staleLimit", 2)),
        max_tweets=int(PAYLOAD.get("maxTweets", 0) or 0),
    )
    return {"query": query, "mode": mode, "url": st.get("url") or url, "tweets": tweets, "rounds": rounds, "note": "empty" if not tweets else None}


def op_tweet():
    import re

    url = str(PAYLOAD.get("url") or "").strip()
    wanted = str(PAYLOAD.get("tweetId") or "").strip()
    if not url:
        handle = str(PAYLOAD.get("handle") or "").strip().lstrip("@")
        if not handle or not wanted:
            raise Blocked("BAD_INPUT", "tweet op needs url or handle+tweetId")
        url = "https://x.com/%s/status/%s" % (handle, wanted)
    if not wanted:
        m = re.search(r"/status/(\d+)", url)
        wanted = m.group(1) if m else ""
    nav(url)
    st = wait_feed(timeout=float(PAYLOAD.get("waitTimeoutSec") or 22))
    tweets, rounds = collect_tweets(
        max_scrolls=int(PAYLOAD.get("maxScrolls", 1)),
        stale_limit=int(PAYLOAD.get("staleLimit", 2)),
        max_tweets=int(PAYLOAD.get("maxTweets", 0) or 0),
    )
    main = next((t for t in tweets if str(t.get("id")) == wanted), None)
    if main is None and tweets:
        main = tweets[0]
    if main is None:
        raise Blocked("TWEET_NOT_FOUND", "Could not find tweet %s on the detail page." % (wanted or url))
    replies = [t for t in tweets if str(t.get("id")) != str(main.get("id"))]
    return {"url": st.get("url") or url, "main": main, "tweets": tweets, "replies": replies, "rounds": rounds}


def op_mentions():
    url = "https://x.com/notifications/mentions"
    nav(url)
    st = wait_feed(timeout=float(PAYLOAD.get("waitTimeoutSec") or 22))
    tweets, rounds = collect_tweets(
        max_scrolls=int(PAYLOAD.get("maxScrolls", 2)),
        stale_limit=int(PAYLOAD.get("staleLimit", 2)),
        max_tweets=int(PAYLOAD.get("maxTweets", 40) or 0),
    )
    return {"url": st.get("url") or url, "tweets": tweets, "rounds": rounds, "note": "empty" if not tweets else None}


def wait_for_analytics(timeout=25.0):
    deadline = time.monotonic() + timeout
    last = None
    while True:
        st = page_state()
        raise_if_blocked(st)
        if st.get("hasDialog"):
            v = js_json(JS_ANALYTICS)
            if isinstance(v, dict):
                last = v
                if v.get("available"):
                    return v
                if v.get("dialogText") and "Post Analytics" not in str(v.get("dialogText")) and time.monotonic() < deadline - (timeout - 4.0):
                    # A different dialog (unexpected) — wait a little, then report it as unavailable.
                    pass
        if time.monotonic() >= deadline:
            if last:
                return last
            raise Blocked("ANALYTICS_UNAVAILABLE", "Post analytics did not open for this post.")
        time.sleep(0.7)


def op_analytics():
    import re

    url = str(PAYLOAD.get("url") or "").strip()
    wanted = str(PAYLOAD.get("tweetId") or "").strip()
    if not url:
        handle = str(PAYLOAD.get("handle") or "").strip().lstrip("@")
        if not handle or not wanted:
            raise Blocked("BAD_INPUT", "analytics op needs url or handle+tweetId")
        url = "https://x.com/%s/status/%s" % (handle, wanted)
    if not wanted:
        m = re.search(r"/status/(\d+)", url)
        wanted = m.group(1) if m else ""
    url = re.sub(r"/(analytics|photo/\d+|video/\d+)(\?.*)?$", "", url.split("?")[0])
    if not re.search(r"/status/\d+$", url):
        raise Blocked("BAD_INPUT", "analytics op needs a status URL")
    nav(url + "/analytics")
    # If the post has no ads/premium gate X redirects; block detection above reports it.
    v = wait_for_analytics(timeout=float(PAYLOAD.get("waitTimeoutSec") or 25))
    if not isinstance(v, dict) or not v.get("available"):
        return {
            "available": False,
            "tweet_id": wanted,
            "url": v.get("url") if isinstance(v, dict) else None,
            "reason": (v or {}).get("reason") if isinstance(v, dict) else "analytics unavailable",
            "dialog_text": (v or {}).get("dialog_text") if isinstance(v, dict) else None,
        }
    return {
        "available": True,
        "tweet_id": wanted,
        "url": v.get("url"),
        "status_id": v.get("status_id") or wanted,
        "date_label": v.get("date_label"),
        "metrics": v.get("metrics"),
        "labels_present": v.get("labels_present") or [],
        "dialog_text": v.get("dialog_text"),
    }


def op_user():
    handle = str(PAYLOAD.get("handle") or "").strip().lstrip("@").lower()
    if not handle:
        raise Blocked("BAD_INPUT", "user op needs handle")
    url = "https://x.com/%s" % handle
    nav(url)
    # Wait for the profile header OR a block/empty state (profiles with zero posts have no articles).
    deadline = time.monotonic() + float(PAYLOAD.get("waitTimeoutSec") or 22)
    header = None
    st = page_state()
    while True:
        st = page_state()
        raise_if_blocked(st)
        header = profile_header(handle)
        if header:
            break
        if time.monotonic() >= deadline:
            raise Blocked("PROFILE_PARSE_FAILED", "Could not read the profile header for @%s" % handle)
        time.sleep(0.7)
    return {"url": st.get("url") or url, "handle": handle, "profile": header, "tweets": collect_tweets(max_scrolls=int(PAYLOAD.get("maxScrolls", 0) or 0), stale_limit=1)[0]}


# ---------------------------------------------------------------------------
# Composer / reply writing (dry-run safe; single click only when dryRun=false)
# ---------------------------------------------------------------------------

def b64(text):
    return base64.b64encode(str(text).encode("utf-8")).decode("ascii")


def set_dialog_textarea(idx, text):
    code = r"""
(() => {
  const d = document.querySelector('[role=dialog]');
  const tas = d ? [...d.querySelectorAll('textarea')] : [];
  const t = tas[__IDX__];
  if (!t) return JSON.stringify({ ok: false, error: 'textarea index __IDX__ missing', count: tas.length });
  const text = new TextDecoder().decode(Uint8Array.from(atob(__B64__), c => c.charCodeAt(0)));
  const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
  t.focus();
  setter.call(t, text);
  t.dispatchEvent(new InputEvent('input', { bubbles: true, cancelable: true, inputType: 'insertText', data: text }));
  return JSON.stringify({ ok: true, same: t.value === text, len: t.value.length });
})()
"""
    code = code.replace("__IDX__", str(int(idx))).replace("__B64__", json.dumps(b64(text)))
    return js_json(code)


def clear_dialog_textareas():
    code = r"""
(() => {
  const d = document.querySelector('[role=dialog]');
  if (!d) return JSON.stringify({ ok: true, count: 0 });
  const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
  const tas = [...d.querySelectorAll('textarea')];
  for (const t of tas) {
    t.focus();
    setter.call(t, '');
    t.dispatchEvent(new InputEvent('input', { bubbles: true, cancelable: true, inputType: 'deleteContentBackward' }));
  }
  return JSON.stringify({ ok: true, count: tas.length });
})()
"""
    return js_json(code)


def find_composer_button(which):
    """Return a visible, enabled composer button dict by purpose: add / submit."""
    cs = composer_state()
    if which == "add":
        for b in cs.get("btns", []):
            if "add another post" in (b.get("label") or "").lower():
                if b.get("disabled"):
                    return None
                return b
        return None
    if which == "submit":
        texts = [b for b in cs.get("btns", []) if (b.get("text") or "").strip().lower() in ("post", "post all")]
        for b in texts:
            if not b.get("disabled"):
                return b
        # expose disabled submit so caller can report a useful error
        return texts[0] if texts else None
    return None


def find_reply_button():
    rs = reply_state()
    for b in rs.get("btns", []):
        if (b.get("text") or "").strip().lower() == "reply" and not b.get("disabled") and "replies" not in (b.get("label") or "").lower():
            return b
    return None


def set_reply_textarea(text):
    code = r"""
(() => {
  const ta = [...document.querySelectorAll('textarea')].find(e => /post your reply|reply/i.test((e.getAttribute('aria-label') || '') + ' ' + (e.getAttribute('placeholder') || '') + ' ' + (e.getAttribute('data-placeholder') || '')));
  if (!ta) return JSON.stringify({ ok: false, error: 'reply textarea missing' });
  const text = new TextDecoder().decode(Uint8Array.from(atob(__B64__), c => c.charCodeAt(0)));
  const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
  ta.focus();
  setter.call(ta, text);
  ta.dispatchEvent(new InputEvent('input', { bubbles: true, cancelable: true, inputType: 'insertText', data: text }));
  return JSON.stringify({ ok: true, same: ta.value === text, len: ta.value.length });
})()
"""
    return js_json(code.replace("__B64__", json.dumps(b64(text))))


def click_button(btn, label):
    if not btn:
        raise Blocked("BUTTON_NOT_FOUND", "Could not find an enabled %s button." % label)
    x, y = int(btn.get("x", -1)), int(btn.get("y", -1))
    if x < 2 or y < 2:
        raise Blocked("BUTTON_NOT_VISIBLE", "The %s button is not inside the viewport." % label)
    _OP_STATE["click_attempted"] = True
    click_at_xy(x, y)
    _OP_STATE["clicked"] = True


def wait_post_signal(timeout=20.0):
    """After clicking Post/Post all, wait for any confirmation signal. Returns likelySent boolean."""
    deadline = time.monotonic() + timeout
    sent = False
    while time.monotonic() < deadline:
        try:
            sig = js_json(r"""
            (() => {
              const body = (document.body.innerText || '').replace(/\u200b/g, '');
              const toast = /Your post was sent|Your reply was sent|Post sent|your post has been sent/i.test(body);
              const dialog = !!document.querySelector('[role=dialog] textarea');
              return JSON.stringify({ toast, dialog, url: location.href });
            })()
            """)
            if isinstance(sig, dict):
                if sig.get("toast"):
                    sent = True
                    break
                if not sig.get("dialog"):
                    sent = True
                    break
                if "/compose/post" not in str(sig.get("url") or ""):
                    sent = True
                    break
        except Exception:
            pass
        time.sleep(0.8)
    # Give X time to finish the write request before the tab is closed.
    time.sleep(2.5)
    return sent


def op_publish():
    mode = str(PAYLOAD.get("mode") or "post")
    texts = [str(t) for t in (PAYLOAD.get("texts") or [])]
    dry = bool(PAYLOAD.get("dryRun"))
    if mode not in ("post", "thread", "reply"):
        raise Blocked("BAD_INPUT", "publish mode must be post, thread or reply")
    if mode == "reply":
        if len(texts) != 1 or not texts[0].strip():
            raise Blocked("BAD_INPUT", "reply publish needs exactly one non-empty text")
        reply = PAYLOAD.get("reply") or {}
        url = str(reply.get("url") or "").strip()
        if not url:
            handle = str(reply.get("handle") or "").strip().lstrip("@")
            tid = str(reply.get("tweetId") or "").strip()
            if not handle or not tid:
                raise Blocked("BAD_INPUT", "reply publish needs reply.url or reply.handle + reply.tweetId")
            url = "https://x.com/%s/status/%s" % (handle, tid)
        nav(url)
        wait_feed(timeout=float(PAYLOAD.get("waitTimeoutSec") or 22), want_reply=True)
        rs = reply_state()
        pre_ids = list(rs.get("articleIds") or [])
        # Never append to a pre-filled draft: clear first, then set the approved text.
        set_reply_textarea("")
        time.sleep(0.4)
        res = set_reply_textarea(texts[0])
        if not isinstance(res, dict) or not res.get("ok") or not res.get("same"):
            try:
                set_reply_textarea("")
            except Exception:
                pass
            raise Blocked("TEXT_NOT_SET", "Reply textarea did not accept the exact text.")
        time.sleep(0.9)
        rs = reply_state()
        ta = rs.get("textarea") or {}
        if (ta.get("value") or "") != texts[0]:
            try:
                set_reply_textarea("")
            except Exception:
                pass
            raise Blocked("TEXT_MISMATCH", "Reply textarea value does not match the approved text exactly.")
        btn = None
        for _ in range(10):
            btn = find_reply_button()
            if btn:
                break
            time.sleep(0.4)
        if not btn or btn.get("disabled"):
            try:
                set_reply_textarea("")
            except Exception:
                pass
            raise Blocked("SUBMIT_DISABLED", "The Reply button is disabled or missing.")
        if dry:
            set_reply_textarea("")
            time.sleep(0.4)
            return {"dryRun": True, "mode": "reply", "filled": True, "textVerified": True, "button": btn, "preIds": pre_ids, "textLength": len(texts[0])}
        click_button(btn, "Reply")
        # After clicking, wait for the reply box to clear, a new article to appear, or a toast.
        deadline = time.monotonic() + 20.0
        sent = False
        while time.monotonic() < deadline:
            try:
                cur = reply_state()
                ta2 = cur.get("textarea") or {}
                new_ids = [i for i in (cur.get("articleIds") or []) if i not in pre_ids]
                if (ta2.get("value") or "") == "" or cur.get("toast") or (new_ids and any(t in (cur.get("toast") or "") for t in [])):
                    sent = True
                    break
                if cur.get("toast"):
                    sent = True
                    break
            except Exception:
                pass
            time.sleep(0.8)
        time.sleep(3.0)
        return {"dryRun": False, "mode": "reply", "clicked": True, "probablySent": sent, "preIds": pre_ids, "button": btn, "textLength": len(texts[0])}

    # Original post / thread through the composer dialog.
    if mode == "post" and len(texts) > 1:
        mode = "thread"
    if mode == "post" and len(texts) != 1:
        raise Blocked("BAD_INPUT", "post publish needs exactly one text")
    if mode == "thread" and not (2 <= len(texts) <= 7):
        raise Blocked("BAD_INPUT", "thread publish needs 2..7 texts")
    if any(not t.strip() for t in texts):
        raise Blocked("BAD_INPUT", "empty text part in publish payload")
    nav("https://x.com/compose/post")
    wait_feed(timeout=float(PAYLOAD.get("waitTimeoutSec") or 22), want_dialog=True)
    for i, text in enumerate(texts):
        if i > 0:
            cs = composer_state()
            if len(cs.get("tas") or []) < i + 1:
                add_btn = None
                for _ in range(10):
                    add_btn = find_composer_button("add")
                    if add_btn:
                        break
                    time.sleep(0.4)
                if not add_btn:
                    raise Blocked("ADD_POST_MISSING", "Could not find 'Add another post' button.")
                # Clicking Add another post is not publishing; record it separately.
                click_at_xy(int(add_btn["x"]), int(add_btn["y"]))
                for _ in range(15):
                    time.sleep(0.4)
                    if len((composer_state().get("tas") or [])) >= i + 1:
                        break
                if len((composer_state().get("tas") or [])) < i + 1:
                    raise Blocked("THREAD_SLOT_MISSING", "The composer did not add another post slot.")
        res = set_dialog_textarea(i, text)
        if not isinstance(res, dict) or not res.get("ok") or not res.get("same"):
            res2 = set_dialog_textarea(i, text)
            if not isinstance(res2, dict) or not res2.get("ok") or not res2.get("same"):
                clear_dialog_textareas()
                raise Blocked("TEXT_NOT_SET", "Composer textarea %d did not accept the exact text." % (i + 1))
        time.sleep(0.7)
    time.sleep(0.6)
    cs = composer_state()
    values = [t.get("value") or "" for t in (cs.get("tas") or [])]
    if len(values) != len(texts) or any(values[i] != texts[i] for i in range(len(texts))):
        clear_dialog_textareas()
        raise Blocked("TEXT_MISMATCH", "Composer values do not match the approved text exactly.")
    submit = None
    for _ in range(10):
        submit = find_composer_button("submit")
        if submit and not submit.get("disabled"):
            break
        time.sleep(0.4)
    if not submit or submit.get("disabled"):
        clear_dialog_textareas()
        raise Blocked("SUBMIT_DISABLED", "The Post button is disabled or missing (character limit or composer state).")
    expected = "Post" if mode == "post" else "Post all"
    if (submit.get("text") or "").strip().lower() != expected.lower():
        clear_dialog_textareas()
        raise Blocked("SUBMIT_MISMATCH", "Unexpected submit button label: %r" % (submit.get("text"),))
    if dry:
        clear_dialog_textareas()
        time.sleep(0.5)
        return {"dryRun": True, "mode": mode, "filled": True, "textVerified": True, "button": submit, "parts": len(texts)}
    click_button(submit, expected)
    sent = wait_post_signal(timeout=20.0)
    return {"dryRun": False, "mode": mode, "clicked": True, "probablySent": sent, "button": submit, "parts": len(texts)}


def dispatch(op):
    if op == "profile":
        return op_profile()
    if op == "whoami":
        return op_whoami()
    if op == "search":
        return op_search()
    if op == "tweet":
        return op_tweet()
    if op == "mentions":
        return op_mentions()
    if op == "publish":
        return op_publish()
    if op == "analytics":
        return op_analytics()
    if op == "user":
        return op_user()
    raise Blocked("BAD_OP", "Unknown browser op: %s" % op)


def main():
    op = PAYLOAD.get("op")
    tid = None
    focus_on = False
    result = None
    try:
        # Open our own tab first (works even if the daemon's previous current tab was closed),
        # then enable focus emulation BEFORE navigating so X renders content in a hidden tab.
        tid = new_tab("about:blank")
        cdp("Emulation.setFocusEmulationEnabled", enabled=True)
        focus_on = True
        result = dispatch(op)
        result = dict(result or {})
        result.setdefault("ok", True)
    except Blocked as e:
        result = {"ok": False, "errorKind": e.kind, "error": e.message}
    except Exception as e:
        result = {
            "ok": False,
            "errorKind": "BROWSER_SCRIPT_ERROR",
            "error": (str(e) or e.__class__.__name__)[:500],
            "trace": traceback.format_exc()[-1600:],
        }
    finally:
        if focus_on:
            try:
                cdp("Emulation.setFocusEmulationEnabled", enabled=False)
            except Exception:
                pass
        if tid:
            try:
                close_tab(tid)
            except Exception:
                pass
        if result is None:
            result = {"ok": False, "errorKind": "BROWSER_SCRIPT_ERROR", "error": "no result"}
        result["clicked"] = bool(_OP_STATE["clicked"])
        result["clickAttempted"] = bool(_OP_STATE["click_attempted"])
        emit(result)


main()
