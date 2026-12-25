import fs from 'node:fs';
import path from 'node:path';
import { P, MEMORY_FILES, ensureDirs } from './paths.mjs';
import { getDb, getMeta, getMetaJson } from './db.mjs';
import { mdCell, truncate, safeJsonParse, toIstIso, todayIst, addDays, PILLARS, istDate } from './util.mjs';
import { metricsSummaryText, extractTweetMetrics, num } from './metrics.mjs';
import { loadControl } from './control.mjs';

const GENERATED = '<!-- Generated from state/x-growth.db by `node scripts/x.mjs memory render`. Structured data in SQLite is canonical; do not hand-edit this file. -->';

export const PILLAR_LABELS = {
  'ai-agents': 'AI agents and agentic systems',
  'opencode-coding-agents': 'OpenCode and coding agents',
  'mcp-tool-use': 'MCP and tool-use systems',
  'rag-vector-db': 'RAG and vector databases',
  'llm-infra-local': 'LLM infrastructure and local models',
  'open-source-ai': 'Open-source AI',
  'ai-experiments': 'AI engineering experiments',
  'dev-tools-projects': 'Developer tools and technical projects',
};

export function accountInfo() {
  const a = getMetaJson('account_json');
  if (a && a.handle) {
    return {
      source: a.source || 'browser audit',
      verified_at: a.verified_at || null,
      handle: a.handle,
      name: a.name || '',
      bio: a.bio || '',
      category: a.category || '',
      location: a.location || '',
      website: a.website || '',
      website_url: a.website_url || '',
      born: a.born || '',
      joined: a.joined || '',
      followers: a.followers ?? null,
      following: a.following ?? null,
      tweetCount: a.posts_count ?? null,
      audited: true,
    };
  }
  const ctrl = loadControl();
  return {
    source: 'pending browser audit',
    verified_at: null,
    handle: ctrl.handle || 'notshubhamdev',
    name: '',
    bio: '',
    category: '',
    location: '',
    website: '',
    website_url: '',
    born: '',
    joined: '',
    followers: null,
    following: null,
    tweetCount: null,
    audited: false,
  };
}

function header(title) {
  return [`# ${title}`, '', GENERATED, ''];
}

function learningsFor(db, areas) {
  const marks = areas.map(() => '?').join(',');
  return db.prepare(`SELECT * FROM learnings WHERE area IN (${marks}) ORDER BY id DESC LIMIT 50`).all(...areas);
}

function renderAccount(db) {
  const a = accountInfo();
  const auditAt = getMeta('audit_completed_at');
  const baseline = getMetaJson('baseline_json');
  const rec = getMetaJson('posting_recommendation');
  const ctrl = loadControl();
  const L = header('Account Context');
  L.push('## Identity (verified from the logged-in X profile in the browser)');
  L.push(`- Handle: @${a.handle}`);
  L.push(`- Name: ${a.name || 'pending audit'}`);
  L.push(`- Bio: ${(a.bio || 'pending audit').replace(/\n/g, ' / ')}`);
  if (a.category) L.push(`- Profile category: ${a.category}`);
  if (a.location) L.push(`- Location: ${a.location}`);
  if (a.website) L.push(`- Website listed: ${a.website}${a.website_url ? ` (${a.website_url})` : ''}`);
  if (a.born) L.push(`- Born: ${a.born}`);
  if (a.joined) L.push(`- Joined: ${a.joined}`);
  L.push(`- Data source: ${a.source}${a.verified_at ? ` at ${a.verified_at}` : ''}`);
  if (a.audited) {
    L.push(`- Followers / following / posts shown in header: ${num(a.followers)} / ${num(a.following)} / ${num(a.tweetCount)}`);
  } else {
    L.push('- Followers / following / posts: pending live browser audit (`node scripts/x.mjs audit`)');
  }
  L.push('');
  L.push('## Positioning');
  L.push('Building AI Agents, Developer Tools and Open-Source AI Systems.');
  L.push('');
  L.push('## Content pillars');
  for (const p of PILLARS) L.push(`- \`${p}\` — ${PILLAR_LABELS[p]}`);
  L.push('');
  L.push('## Audience and goals');
  L.push('- Relevant audience: AI engineers, developers, researchers, founders building with agents and open-source AI.');
  L.push('- Goals: build a relevant audience for projects, collaborations and opportunities; quality conversations over vanity metrics.');
  L.push('- Non-goals: follow-for-follow, engagement bait, spam, automated likes/follows/DMs, fabricated results.');
  L.push('');
  L.push('## Account audit');
  if (auditAt) {
    L.push(`- Completed: ${auditAt} (browser scrape, no X API)`);
    if (baseline) {
      L.push(`- Baseline: ${num(baseline.followers)} followers, ${num(baseline.following)} following; sample ${baseline.sample_tweets} posts (${baseline.originals} originals, ${baseline.replies} replies; ${baseline.window_note || `last ${baseline.window_days} days`}).`);
      L.push(`- Per-post analytics were available for ${baseline.analytics_sample_size ?? 0} of the sampled originals. Avg impressions / original: ${baseline.avg_impressions_original === null || baseline.avg_impressions_original === undefined ? 'unavailable' : Math.round(baseline.avg_impressions_original)}; median: ${baseline.median_impressions_original === null || baseline.median_impressions_original === undefined ? 'unavailable' : Math.round(baseline.median_impressions_original)}; avg ER: ${baseline.avg_engagement_rate_original === null || baseline.avg_engagement_rate_original === undefined ? 'unavailable' : (baseline.avg_engagement_rate_original * 100).toFixed(2) + '%'}.`);
    }
    L.push(`- Latest audit report: reports/audit-${auditAt ? istDate(new Date(auditAt)) : '—'}.md · raw data: state/audit-latest.json`);
    L.push('- Account-level analytics is X Premium-gated for this account (observed: /i/account_analytics redirects to Premium signup). Per-post analytics is read from the Post Analytics dialog: Impressions, Engagements, Detail expands, Profile visits. Link clicks and bookmarks are not exposed.');
  } else {
    L.push('- Status: PENDING. Run `node scripts/x.mjs consent grant --yes` (after reading the scope) and then `node scripts/x.mjs audit`.');
    L.push('- Content strategy and content production stay gated until the audit has been completed.');
  }
  if (rec) {
    L.push('');
    L.push('## Recommended posting frequency');
    L.push(`- ${rec.frequency}`);
    L.push(`- Basis: ${rec.basis}`);
    L.push(`- Reply drafts: up to ${ctrl.limits.max_reply_drafts_per_day} personalized reply drafts per day, always human-approved before posting.`);
  }
  L.push('');
  L.push('## Safety boundaries');
  L.push('- Browser-only via browser-use/browser-harness on the already-logged-in X session. No X API, no OAuth, no passwords/OTPs/cookies requested or stored.');
  L.push('- Autopublish is OFF by default. When OFF, an original post/thread is published only after an editor pass, human approval bound to the exact text, and a human-set schedule. Replies ALWAYS need human approval.');
  L.push('- Never automate likes, follows, reposts, DMs, or profile edits. No CAPTCHA bypass: blocked pages abort the operation.');
  L.push(`- Daily caps: ${ctrl.limits.max_original_per_day} original/thread post(s), ${ctrl.limits.max_threads_per_day} thread(s), ${ctrl.limits.max_replies_published_per_day} replies, ${ctrl.limits.max_x_writes_per_day} total X write actions, ${ctrl.limits.max_x_reads_per_day} browser reads, ${ctrl.limits.max_agent_runs_per_day} agent runs.`);
  L.push('- Emergency stop: `node scripts/x.mjs stop` (writes state/STOP, pauses control and disables scheduled tasks). Resume with `node scripts/x.mjs resume`.');
  L.push('- Audit trail: every browser operation, approval, ingest and publish attempt is recorded in SQLite (actions table) and state/logs/.');
  L.push('');
  L.push('## Related memory');
  L.push('- memory/PROJECTS.md — verified project facts usable as original content sources (read-only reference).');
  L.push('- state/audit-latest.json — full baseline sample with DOM + per-post analytics metrics.');
  L.push('');
  return L.join('\n');
}

function renderStyle(db) {
  const sm = getMetaJson('style_metrics_json');
  const L = header('Writing Style');
  L.push('## Auto-observed baseline (from audit)');
  if (sm && sm.count) {
    L.push(`- Sample: ${sm.count} original posts`);
    L.push(`- Length: average ${sm.avg_chars} chars, median ${sm.median_chars}, max ${sm.max_chars}`);
    L.push(`- Links: ${sm.link_pct}% · line breaks: ${sm.newline_pct}% · questions: ${sm.question_pct}% · numbers: ${sm.number_pct}% · emoji: ${sm.emoji_pct}% · hashtags: ${sm.hashtag_pct}% · first-person: ${sm.first_person_pct}%`);
    if (sm.top_openers?.length) L.push(`- Frequent meaningful words: ${sm.top_openers.join(', ')}`);
    L.push('- These are counts from real posts in the baseline sample. They describe the past voice, not a target style.');
  } else {
    L.push('- Pending audit. Run `node scripts/x.mjs audit` to compute style metrics from real posts.');
  }
  L.push('');
  const samples = db.prepare("SELECT * FROM baseline_tweets WHERE kind = 'original' ORDER BY created_at DESC LIMIT 10").all();
  if (samples.length) {
    L.push('## Recent original posts (real voice reference)');
    for (const t of samples) {
      L.push(`- ${t.created_at ? String(t.created_at).slice(0, 10) : '—'} — ${truncate(t.text, 280)}${t.url ? ` (${t.url})` : ''}`);
    }
    L.push('');
  }
  L.push('## Style rules learned from the account (written by agents)');
  const ls = learningsFor(db, ['writing_style']);
  if (!ls.length) L.push('- None recorded yet. The writer and editor record observed rules here after studying real posts.');
  for (const l of ls) L.push(`- ${l.text}${l.evidence ? ` _(${truncate(l.evidence, 120)})_` : ''}`);
  L.push('');
  L.push('## Default writing constraints');
  L.push('- Sound natural, technically informed, direct and authentic; match the observed voice above when it exists.');
  L.push('- One idea per post; open with the concrete finding, number, failure or claim.');
  L.push('- Show evidence: what was run, what happened, and what it does not prove. Cite sources in `source_refs`.');
  L.push('- Threads (2–7 posts) only when a single post cannot carry the idea.');
  L.push('- Avoid: generic AI phrasing, "game changer", "let\'s dive in", "here\'s why that matters", emoji bullets, hashtag piles, engagement bait, fake personal experiences, copied text, repetitive hooks already used in previous posts.');
  L.push('- First person only for things the user actually did or built; documented project facts may come from memory/PROJECTS.md. Do not invent usage, benchmarks or results.');
  L.push('');
  return L.join('\n');
}

function renderStrategy(db) {
  const strat = getMetaJson('strategy_json');
  const ctrl = loadControl();
  const L = header('Content Strategy');
  L.push('## Operating rules');
  L.push('- Editorial mix: original technical posts, educational posts, threads, project updates, engineering breakdowns, technical opinions, tool comparisons, research explainers, experiment lessons.');
  L.push(`- Daily caps: ${ctrl.limits.max_original_per_day} original post(s) including threads, ${ctrl.limits.max_threads_per_day} thread(s), ${ctrl.limits.max_reply_drafts_per_day} reply drafts (human-approved only), ${ctrl.limits.max_replies_published_per_day} replies published.`);
  L.push(`- Autopublish: ${ctrl.autopublish ? 'ON (original posts/threads only, editor-passed, human-scheduled)' : 'OFF (supervised: every original needs human approval + schedule; replies always need human approval)'}.`);
  L.push('- Weekly experiments test format, topic, hook, posting time, thread structure, and educational vs opinion content against the baseline.');
  L.push('- Data reality: account-level analytics is Premium-gated; per-post analytics (impressions, engagements, detail expands, profile visits) is only available for posts where X shows it. Never invent metrics.');
  L.push('');
  L.push('## Active strategy');
  if (strat) {
    L.push(`- Week of ${strat.week_start}`);
    if (strat.positioning) L.push(`- Positioning: ${strat.positioning}`);
    if (strat.posting_frequency) L.push(`- Posting frequency: ${strat.posting_frequency}`);
    if (strat.themes?.length) L.push(`- Themes: ${strat.themes.join('; ')}`);
    if (strat.notes) L.push(`- Notes: ${strat.notes}`);
  } else {
    L.push('- No weekly strategy yet. It is produced by `x-strategist` in the first content phase after the account audit (or interactively via `opencode run --agent x-strategist`).');
  }
  L.push('');
  const week = todayIst();
  const cal = db.prepare('SELECT * FROM calendar WHERE date >= ? ORDER BY date, scheduled_time, id LIMIT 21').all(addDays(week, -1));
  L.push('## Content calendar (next 3 weeks)');
  if (!cal.length) {
    L.push('- Empty. `x-strategist` fills it when planning the week.');
  } else {
    L.push('| Date | Time (IST) | Pillar | Format | Topic | Status | Post |');
    L.push('|---|---|---|---|---|---|---|');
    for (const c of cal) {
      L.push(`| ${c.date} | ${c.scheduled_time || '—'} | ${mdCell(c.pillar, 30)} | ${mdCell(c.format, 24)} | ${mdCell(c.topic, 70)} | ${c.status} | ${c.post_id || '—'} |`);
    }
  }
  L.push('');
  const exps = db.prepare("SELECT * FROM experiments WHERE status IN ('running','planned') ORDER BY created_at DESC LIMIT 10").all();
  L.push('## Current experiments');
  if (!exps.length) L.push('- None planned yet.');
  for (const e of exps) {
    let variants = '';
    try {
      const v = JSON.parse(e.variants_json || '[]');
      if (Array.isArray(v) && v.length) variants = ` · variants: ${v.join(' / ')}`;
    } catch {
      /* ignore */
    }
    L.push(`- **${e.name}** (${e.id}, ${e.status}): ${e.hypothesis || 'no hypothesis'} · variable: ${e.variable || '—'} · metric: ${e.metric || '—'}${variants}`);
  }
  L.push('');
  const ls = learningsFor(db, ['strategy']);
  L.push('## Strategy learnings');
  if (!ls.length) L.push('- None yet.');
  for (const l of ls) L.push(`- ${l.text}${l.evidence ? ` _(${truncate(l.evidence, 120)})_` : ''}`);
  L.push('');
  return L.join('\n');
}

function metricShort(m) {
  if (!m) return 'pending';
  const parts = [];
  parts.push(m.impressions !== null && m.impressions !== undefined ? `${m.impressions} imp` : 'impressions unavailable');
  if (m.engagements !== null && m.engagements !== undefined) parts.push(`${m.engagements} eng`);
  if (m.impressions === null || m.impressions === undefined) {
    if (m.likes !== null && m.likes !== undefined) parts.push(`${m.likes} likes`);
    if (m.replies !== null && m.replies !== undefined) parts.push(`${m.replies} replies`);
  }
  return parts.join(' · ');
}

function renderHistory(db) {
  const L = header('Content History');
  const counts = db.prepare('SELECT status, COUNT(*) AS n FROM posts GROUP BY status ORDER BY status').all();
  L.push('## Pipeline counts');
  L.push(counts.length ? counts.map((c) => `- ${c.status}: ${c.n}`).join('\n') : '- No drafts yet.');
  L.push('');
  const published = db.prepare("SELECT * FROM posts WHERE status = 'published' AND kind != 'reply' ORDER BY published_at DESC LIMIT 40").all();
  L.push('## Published original posts and threads');
  if (!published.length) {
    L.push('- None yet.');
  } else {
    L.push('| ID | Published (IST) | Kind | Pillar | Format | Metrics | URL | Text |');
    L.push('|---|---|---|---|---|---|---|---|');
    for (const p of published) {
      const m = p.metrics_json ? safeJsonParse(p.metrics_json) : null;
      L.push(`| ${p.id} | ${p.published_at ? toIstIso(new Date(p.published_at)).slice(0, 16) : '—'} | ${p.kind} | ${p.pillar || '—'} | ${p.format || '—'} | ${metricShort(m)} | ${p.published_url || '—'} | ${mdCell(p.text, 120)} |`);
    }
  }
  L.push('');
  const replies = db.prepare("SELECT * FROM posts WHERE status = 'published' AND kind = 'reply' ORDER BY published_at DESC LIMIT 25").all();
  L.push('## Published replies');
  if (!replies.length) L.push('- None yet.');
  for (const r of replies) L.push(`- ${r.id} → @${r.target_author || '?'} (${r.target_tweet_id}): ${mdCell(r.text, 140)} ${r.published_url || ''}`);
  L.push('');
  const active = db.prepare("SELECT * FROM posts WHERE status IN ('draft','needs_revision','ready','approved','scheduled','publishing','uncertain') ORDER BY created_at DESC LIMIT 25").all();
  L.push('## In pipeline (draft / needs_revision / ready / approved / scheduled / publishing / uncertain)');
  if (!active.length) L.push('- None.');
  for (const p of active) {
    L.push(`- ${p.id} [${p.kind} · ${p.status} · editor=${p.editor_verdict || 'pending'}] ${mdCell(p.text, 140)}${p.scheduled_for ? ` · scheduled ${toIstIso(new Date(p.scheduled_for)).slice(0, 16)} IST` : ''}`);
  }
  L.push('');
  L.push('> Duplicate guard: before creating or editing a draft, the pipeline compares its text against every non-rejected draft and published post; near-duplicates are refused automatically.');
  L.push('');
  return L.join('\n');
}

function renderResearch(db) {
  const L = header('Research Memory');
  const rows = db.prepare('SELECT * FROM research ORDER BY found_at DESC, id DESC LIMIT 45').all();
  L.push('## How to use');
  L.push('- Findings are stored with source URL and date. Never state a claim beyond what the cited source supports; anything marked `unverified` must be checked before use.');
  L.push('- To add findings, write a `research` JSON file to `state/inbox/` and run `node scripts/x.mjs ingest <file>` (same for drafts, replies, opportunities, people, learnings, plans and editor reviews).');
  L.push('');
  const total = db.prepare('SELECT COUNT(*) AS n FROM research').get().n;
  L.push(`## Saved findings (latest ${Math.min(rows.length, total)} of ${total})`);
  if (!rows.length) L.push('- None yet. The x-researcher agent fills this during research phases.');
  for (const r of rows) {
    L.push(`- **[${r.source_type || 'source'}] ${r.title}** — ${r.published_at || 'date unknown'} — ${r.pillar || 'general'} — _${r.evidence_level || 'unverified'}_`);
    L.push(`  ${r.url}`);
    if (r.summary) L.push(`  ${truncate(r.summary, 300)}`);
    if (r.why_it_matters) L.push(`  Why it matters: ${truncate(r.why_it_matters, 240)}`);
  }
  L.push('');
  return L.join('\n');
}

function renderNetworking(db) {
  const L = header('Networking Memory');
  L.push('## Rules');
  L.push('- Discovery and drafting only. No automated follows, likes, reposts or DMs. Replies are drafts for human approval.');
  L.push('- At most one reply draft per author per day; skip pile-ons, politics and fights.');
  L.push('- Be useful first: reply only where there is something specific and technical to add. No self-promotion links unless directly relevant.');
  L.push('');
  const people = db.prepare('SELECT * FROM people ORDER BY last_seen DESC LIMIT 40').all();
  L.push('## People to know');
  if (!people.length) L.push('- None yet.');
  else {
    L.push('| Handle | Name | Focus | Followers | Relation | Why relevant / notes |');
    L.push('|---|---|---|---|---|---|');
    for (const p of people) {
      L.push(`| @${p.handle} | ${mdCell(p.name, 30)} | ${mdCell(p.focus, 40)} | ${p.follower_count ?? '—'} | ${p.relation || 'discovered'} | ${mdCell(p.notes || p.relevance, 140)} |`);
    }
  }
  L.push('');
  const opps = db.prepare('SELECT * FROM opportunities ORDER BY discovered_at DESC, id DESC LIMIT 30').all();
  L.push('## Tracked conversations');
  if (!opps.length) L.push('- None yet.');
  for (const o of opps) {
    L.push(`- [${o.status}] @${o.author_handle || '?'} · ${o.tweet_url || o.tweet_id} — ${mdCell(o.why_relevant || o.tweet_text, 150)}${o.draft_id ? ` · draft ${o.draft_id}` : ''}`);
  }
  L.push('');
  return L.join('\n');
}

function renderPerformance(db) {
  const L = header('Performance Learnings');
  const baseline = db.prepare('SELECT * FROM snapshots ORDER BY id ASC LIMIT 1').get();
  const snaps = db.prepare('SELECT * FROM snapshots ORDER BY id DESC LIMIT 30').all().reverse();
  L.push('## Account snapshots');
  if (!snaps.length) L.push('- None yet (pending audit).');
  else {
    L.push('| Taken (IST) | Source | Followers | Following | Posts | Refreshed impressions | Refreshed engagements |');
    L.push('|---|---|---|---|---|---|---|');
    for (const s of snaps) {
      L.push(`| ${toIstIso(new Date(s.taken_at)).slice(0, 16)} | ${s.source || '—'} | ${s.followers ?? '—'} | ${s.following ?? '—'} | ${s.tweet_count ?? '—'} | ${s.impressions ?? '—'} | ${s.engagements ?? '—'} |`);
    }
    const latest = snaps[snaps.length - 1];
    if (baseline && latest && snaps.length > 1) {
      const df = latest.followers !== null && baseline.followers !== null ? latest.followers - baseline.followers : null;
      L.push('');
      L.push(`- Change since baseline: ${df === null ? 'unavailable' : `${df >= 0 ? '+' : ''}${df} followers`}`);
    }
  }
  L.push('');
  L.push('> "Refreshed impressions" are the sum for posts refreshed in that snapshot (not account-wide impressions; the account-level total is Premium-gated).');
  L.push('');
  const ls = db.prepare("SELECT * FROM learnings WHERE area IN ('performance','research','process','account','strategy','writing_style') ORDER BY id DESC LIMIT 40").all();
  L.push('## Learnings');
  if (!ls.length) L.push('- None yet. Hypotheses only until supported by numbers.');
  for (const l of ls) L.push(`- [${l.area}] ${l.text}${l.evidence ? ` _(${truncate(l.evidence, 140)})_` : ''} _(${String(l.created_at).slice(0, 10)})_`);
  L.push('');
  const exps = db.prepare('SELECT * FROM experiments ORDER BY week_start DESC LIMIT 12').all();
  L.push('## Experiments log');
  if (!exps.length) L.push('- None yet.');
  for (const e of exps) {
    L.push(`- **${e.name}** (${e.id}, ${e.status || 'planned'}): ${e.hypothesis || ''} → result: ${e.result || 'pending'}${e.decision ? ` · decision: ${e.decision}` : ''}`);
  }
  L.push('');
  L.push('## Reports');
  try {
    const reports = fs.readdirSync(P.reports).filter((f) => f.endsWith('.md')).sort().reverse().slice(0, 12);
    if (reports.length) for (const r of reports) L.push(`- reports/${r}`);
    else L.push('- None yet.');
  } catch {
    L.push('- None yet.');
  }
  L.push('');
  L.push('## Notes on data (browser-only)');
  L.push('- Account-level analytics redirects to X Premium signup for this account, so daily account impressions / profile visits / link clicks are unavailable.');
  L.push('- Per-post analytics (Post Analytics dialog) shows Impressions, Engagements, Detail expands, Profile visits and like/repost/reply counts. Link clicks and bookmarks were not exposed (observed 2026-12-25).');
  L.push('- Posts without per-post analytics have only visible likes/replies/reposts; impressions are reported as unavailable, never estimated.');
  L.push('- Small samples are hypotheses, not findings.');
  L.push('');
  return L.join('\n');
}

export function renderMemory(db = getDb()) {
  ensureDirs();
  const files = {
    [MEMORY_FILES.account]: renderAccount(db),
    [MEMORY_FILES.style]: renderStyle(db),
    [MEMORY_FILES.strategy]: renderStrategy(db),
    [MEMORY_FILES.history]: renderHistory(db),
    [MEMORY_FILES.research]: renderResearch(db),
    [MEMORY_FILES.networking]: renderNetworking(db),
    [MEMORY_FILES.performance]: renderPerformance(db),
  };
  for (const [name, content] of Object.entries(files)) {
    fs.writeFileSync(path.join(P.memory, name), content.trimEnd() + '\n');
  }
  return Object.keys(files).map((f) => path.join(P.memory, f));
}

export function memoryFileFor(name) {
  const map = {
    account: MEMORY_FILES.account,
    style: MEMORY_FILES.style,
    strategy: MEMORY_FILES.strategy,
    history: MEMORY_FILES.history,
    research: MEMORY_FILES.research,
    networking: MEMORY_FILES.networking,
    performance: MEMORY_FILES.performance,
  };
  const file = map[name] || name;
  return path.join(P.memory, file);
}

export function showMemory(name) {
  const file = memoryFileFor(name);
  if (!fs.existsSync(file)) return `Memory file not found: ${file}`;
  return fs.readFileSync(file, 'utf8');
}

export const _internal = { PILLARS, metricText: metricsSummaryText, extractTweetMetrics };
