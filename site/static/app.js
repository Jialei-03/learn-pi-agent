// 网站交互：主题、目录、复制、搜索、消息回放。无依赖。
import { wireBoxHtml } from './wire-notes.js';
import './sidebar-controls.js';

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const base = new URL('.', import.meta.url).href.replace(/static\/$/, '');

// 旧版把整本教程放在首页，用 #/<slug> 切章。新版正文和附录各有各的 URL。
const homePath = new URL(base).pathname;
if (location.pathname === homePath || location.pathname === homePath + 'index.html') {
  const archive = 'https://github.com/Jialei-03/learn-pi-agent/blob/3674d4383cc54f9c892596f00a2ada41856f0dc5/';
  const routes = {
    '00-course-structure': 'chapters/00-course-map.html',
    '00-source-learning-path': 'chapters/00-course-map.html',
    '01-from-llm-to-agent': 'chapters/01-from-api-to-agent.html',
    '02-model-api-and-message-protocols': 'chapters/02-model-protocol.html',
    '03-agent-loop-state-machine-and-stopping': 'chapters/03-agent-loop.html',
    '04-tools-and-function-calling': 'chapters/04-tool-system.html',
    '05-context-engineering-and-structured-output': 'chapters/06-context-assembly.html',
    '06-session-memory-retrieval-and-compaction': 'chapters/08-compaction.html',
    '07-mcp-protocol-and-pi-integration': 'chapters/12-mcp.html',
    '08-skills-and-prompt-templates': 'chapters/11-skills.html',
    '09-extensions-plugins-and-packages': 'chapters/09-extensions.html',
    '10-workflow-vs-agent': archive + 'docs/10-workflow-vs-agent.md',
    '11-workflow-patterns': archive + 'docs/11-workflow-patterns.md',
    '12-planning-and-reasoning-patterns': 'chapters/16-plan-todo-checkpoint.html',
    '13-agent-sdk-and-app-integration': 'chapters/19-sdk-rpc.html',
    '14-multi-agent-and-a2a': 'chapters/17-subagents.html',
    '15-sandbox-code-agent-and-computer-use': 'chapters/15-sandbox.html',
    '16-durable-execution-and-human-in-the-loop': 'chapters/18-long-running.html',
    '17-security-guardrails-and-governance': 'chapters/14-permissions.html',
    '18-observability-evaluation-and-harness-engineering': 'chapters/20-evals.html',
    glossary: archive + 'references/glossary.md',
    'mox-ip': 'chapters/00-course-map.html',
    'open-source-agent-reading': archive + 'references/open-source-agent-reading.md',
    papers: archive + 'references/papers.md',
    'source-map': 'map.html',
    'version-baseline': 'sources.html',
  };
  const openOldBookmark = () => {
    // 小节经过重写，旧版的 ?section=… 书签从对应章节开头读起。
    const match = /^#\/([a-z0-9-]+)(?:\?section=[^&#]*)?$/.exec(location.hash);
    if (match && Object.hasOwn(routes, match[1])) location.replace(new URL(routes[match[1]], base).href);
  };
  openOldBookmark();
  addEventListener('hashchange', openOldBookmark);
}

// ── 主题 ───────────────────────────────────────
$('.theme-toggle')?.addEventListener('click', () => {
  const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = next;
  localStorage.setItem('theme', next);
});

// 点击或用方向键在源码和本段注释之间定位，只滚动代码框内部。
function revealWithin(container, row) {
  const box = container.getBoundingClientRect();
  const item = row.getBoundingClientRect();
  const top = box.top + container.clientTop;
  const bottom = top + container.clientHeight;
  if (item.top < top || item.height > container.clientHeight) container.scrollTop += item.top - top;
  else if (item.bottom > bottom) container.scrollTop += item.bottom - bottom;
}

function selectCodeLine(origin, key) {
  const fromGuide = origin.classList.contains('guide-number');
  const pre = fromGuide ? origin.closest('.line-guide').previousElementSibling : origin.closest('pre');
  const guide = pre?.nextElementSibling;
  if (!guide?.classList.contains('line-guide')) return;

  let entry = guide.querySelector(`li[data-line="${origin.dataset.guide ?? origin.dataset.line}"]`);
  if (key === 'ArrowDown') entry = entry?.nextElementSibling ?? entry;
  if (key === 'ArrowUp') entry = entry?.previousElementSibling ?? entry;
  if (key === 'Home') entry = guide.querySelector('li:first-child');
  if (key === 'End') entry = guide.querySelector('li:last-child');
  if (!entry) return;
  const row = pre.querySelector(`.line[data-line="${entry.dataset.line}"]`);
  if (!row) return;

  const box = pre.closest('.annotated-box');
  if (box.classList.contains('notes-hidden')) {
    box.classList.remove('notes-hidden');
    box.querySelector(':scope > figcaption > .note-toggle')?.setAttribute('aria-pressed', 'true');
  }
  for (const selected of pre.querySelectorAll('.line.is-current')) selected.classList.remove('is-current');
  for (const tabbable of pre.querySelectorAll('.line[tabindex="0"]')) tabbable.tabIndex = -1;
  const previous = guide.querySelector('li.is-current');
  previous?.classList.remove('is-current');
  guide.querySelector('.guide-number[tabindex="0"]')?.setAttribute('tabindex', '-1');

  for (const member of pre.querySelectorAll(`.line[data-guide="${entry.dataset.line}"]`)) member.classList.add('is-current');
  entry.classList.add('is-current');
  const number = entry.querySelector('.guide-number');
  number.tabIndex = 0;
  const focusRow = !fromGuide && origin.dataset.guide === entry.dataset.line ? origin : row;
  focusRow.tabIndex = 0;
  if (key) (fromGuide ? number : focusRow).focus({ preventScroll: true });
  revealWithin(pre, focusRow);
  revealWithin(guide, entry);
}

document.addEventListener('keydown', event => {
  if (event.altKey || event.ctrlKey || event.metaKey) return;
  const origin = event.target.closest('.line[role="button"], .guide-number');
  if (!origin || !['Enter', ' ', 'ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
  event.preventDefault();
  selectCodeLine(origin, event.key);
});

// ── 复制与展开 ─────────────────────────────────
document.addEventListener('click', async event => {
  const origin = event.target.closest('.line[role="button"], .guide-number');
  if (origin) {
    if (window.getSelection()?.isCollapsed !== false) selectCodeLine(origin);
    return;
  }
  const toggle = event.target.closest('.note-toggle');
  if (toggle) {
    const box = toggle.closest('.annotated-box');
    const hidden = box.classList.toggle('notes-hidden');
    toggle.setAttribute('aria-pressed', String(!hidden));
    return;
  }
  const copy = event.target.closest('.copy');
  if (copy) {
    const figure = copy.closest('figure');
    const text = copy.dataset.copy ?? $$('.line-code', figure).map(l => l.textContent).join('\n');
    const label = copy.getAttribute('data-copy-label') ?? copy.textContent;
    copy.setAttribute('data-copy-label', label);
    try { await navigator.clipboard.writeText(text); copy.textContent = '已复制'; copy.classList.add('done'); }
    catch { copy.textContent = '复制失败'; }
    setTimeout(() => { copy.textContent = label; copy.classList.remove('done'); }, 1400);
  }
  const expand = event.target.closest('.expand');
  if (expand) expand.closest('.src').classList.remove('collapsed');
});

// ── 本页目录高亮 ───────────────────────────────
const tocLinks = $$('.toc a[href^="#"]').filter(a => a.getAttribute('href').length > 1 && a.getAttribute('href') !== '#main');
if (tocLinks.length) {
  const targets = tocLinks.map(a => document.getElementById(decodeURIComponent(a.getAttribute('href').slice(1)))).filter(Boolean);
  const update = () => {
    const y = window.scrollY + 120;
    let current = targets[0];
    for (const t of targets) if (t.offsetTop <= y) current = t;
    for (const a of tocLinks) a.classList.toggle('active', a.getAttribute('href') === '#' + current?.id);
  };
  addEventListener('scroll', update, { passive: true });
  update();
}

// ── 搜索 ───────────────────────────────────────
const dialog = $('.search-dialog');
let index;
let selected = 0;
const openSearch = async () => {
  dialog.hidden = false;
  const input = $('input', dialog);
  input.value = '';
  input.focus();
  render('');
  index ??= await fetch(base + 'static/search.json').then(r => r.json()).catch(() => []);
  render(input.value);                     // 索引加载期间用户可能已经开始输入
};
const closeSearch = () => { dialog.hidden = true; };
const escapeHtml = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const mark = (text, q) => (q ? escapeHtml(text).replace(new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), m => `<mark>${m}</mark>`) : escapeHtml(text));
function render(q) {
  const list = $('.search-results', dialog);
  const query = q.trim().toLowerCase();
  const hits = (index ?? [])
    .map(item => {
      const inTitle = (item.section ?? item.title).toLowerCase().indexOf(query);   // 小节条目只按小节标题匹配
      const inText = item.text.toLowerCase().indexOf(query);
      const score = !query ? (item.text ? 1 : 0) : inTitle >= 0 ? 3 - inTitle / 200 : inText >= 0 ? 1 : -1;
      return { item, score, inText };
    })
    .filter(h => h.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 12);
  selected = 0;
  if (!hits.length) { list.innerHTML = `<li class="empty">没有找到“${escapeHtml(q)}”。试试 steering、compaction、toolResult……</li>`; return; }
  list.innerHTML = hits.map(({ item, inText }, i) => {
    const snippet = query && inText >= 0 ? '…' + item.text.slice(Math.max(0, inText - 30), inText + 60) + '…' : '';
    const label = item.section ? `${item.chapter} · ${escapeHtml(item.title.split('：')[0])} › ${mark(item.section, query)}` : `${item.chapter} · ${mark(item.title, query)}`;
    return `<li class="${i === 0 ? 'sel' : ''}"><a href="${base}${item.url}"><span>${label}</span>${snippet ? `<small>${mark(snippet, query)}</small>` : ''}</a></li>`;
  }).join('');
}
if (dialog) {
  $$('[data-search-open]').forEach(b => b.addEventListener('click', openSearch));
  dialog.addEventListener('click', e => { if (e.target === dialog) closeSearch(); });
  $('input', dialog).addEventListener('input', e => render(e.target.value));
  addEventListener('keydown', e => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); dialog.hidden ? openSearch() : closeSearch(); }
    if (dialog.hidden) return;
    const items = $$('.search-results li:not(.empty)', dialog);
    if (e.key === 'Escape') closeSearch();
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      selected = (selected + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
      items.forEach((li, i) => li.classList.toggle('sel', i === selected));
      items[selected]?.scrollIntoView({ block: 'nearest' });
    }
    if (e.key === 'Enter') $('a', items[selected])?.click();
  });
}

// ── 消息回放 ───────────────────────────────────
// 数据格式：{ title, subtitle, steps: [{ kind, label, explain, messages: [...], fresh: [索引], wire? }] }
const ICON = { request: '→', response: '←', tool: '⚙', end: '■' };
function msgHtml(m, isNew) {
  const fullText = m.text ? `<div class="tp-text">${escapeHtml(m.text)}</div>` : '';
  const text = m.text?.length > 220
    ? `<details class="tp-full"><summary><span class="tp-preview">${escapeHtml(m.text.slice(0, 180))}…</span>完整消息</summary>${fullText}</details>`
    : fullText;
  const calls = (m.calls ?? []).map(c => `<div class="tp-call">工具调用 <b>${escapeHtml(c.name)}</b>${escapeHtml(JSON.stringify(c.args))}${c.id ? ` · id: <code>${escapeHtml(c.id)}</code>` : ''}</div>`).join('');
  const label = [m.role, m.name, m.error ? 'isError' : ''].filter(Boolean).map(escapeHtml).join(' · ');
  const idField = m.role === 'tool' ? 'tool_call_id' : 'toolCallId';
  return `<div class="tp-msg ${escapeHtml(m.role)}${m.error ? ' error' : ''}${isNew ? ' new' : ''}"><div class="tp-role">${label}</div>${m.callId ? `<div class="tp-call">${idField}: <code>${escapeHtml(m.callId)}</code></div>` : ''}${text}${calls}</div>`;
}
for (const el of $$('.trace-player')) {
  const data = JSON.parse($('script', el).textContent);
  let at = 0;
  let timer;
  el.innerHTML = `<div class="tp-head"><div><div class="tp-title">${escapeHtml(data.title)}</div>${data.subtitle ? `<div class="tp-sub">${escapeHtml(data.subtitle)}</div>` : ''}</div>
    <div class="tp-controls"><button class="tp-btn" data-act="prev">上一步</button><button class="tp-btn primary" data-act="next">下一步</button><button class="tp-btn" data-act="play">自动播放</button></div></div>
    <div class="tp-body"><ol class="tp-steps">${data.steps.map((s, i) => `<li data-i="${i}"><span class="tp-step-icon ${s.kind}">${ICON[s.kind] ?? '·'}</span><span class="tp-step-label">${escapeHtml(s.label)}</span></li>`).join('')}</ol><div class="tp-stage"></div></div>`;
  const stage = $('.tp-stage', el);
  const show = i => {
    at = Math.max(0, Math.min(data.steps.length - 1, i));
    const step = data.steps[at];
    const fresh = new Set(step.fresh ?? []);
    stage.innerHTML = `<div class="tp-explain">${step.explain}</div>
      ${step.kind === 'request' ? `<div class="tp-meter">本次请求发送 ${step.messages.length} 条消息</div>` : ''}
      <div class="tp-msgs">${step.messages.map((m, j) => msgHtml(m, fresh.has(j))).join('')}</div>
      ${step.wire ? `<details class="tp-wire"><summary>${escapeHtml(step.wireTitle ?? `查看消息数据（${step.wireLabel ?? 'JSON'}）`)}</summary>${wireBoxHtml(step.wire, escapeHtml)}</details>` : ''}`;
    $$('.tp-steps li', el).forEach((li, j) => { li.classList.toggle('active', j === at); li.classList.toggle('done', j < at); });
    $('[data-act="prev"]', el).disabled = at === 0;
    $('[data-act="next"]', el).disabled = at === data.steps.length - 1;
    const stepsList = $('.tp-steps', el);
    const active = $('li.active', stepsList);
    if (active) {
      const item = active.getBoundingClientRect();
      const list = stepsList.getBoundingClientRect();
      if (item.bottom > list.bottom) stepsList.scrollTop += item.bottom - list.bottom;
      if (item.top < list.top) stepsList.scrollTop += item.top - list.top;
      if (item.right > list.right) stepsList.scrollLeft += item.right - list.right;
      if (item.left < list.left) stepsList.scrollLeft += item.left - list.left;
    }
  };
  const stop = () => { clearInterval(timer); timer = undefined; $('[data-act="play"]', el).textContent = '自动播放'; };
  el.addEventListener('click', e => {
    const li = e.target.closest('.tp-steps li');
    if (li) { stop(); show(Number(li.dataset.i)); }
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'prev') { stop(); show(at - 1); }
    if (act === 'next') { stop(); show(at + 1); }
    if (act === 'play') {
      if (timer) return stop();
      if (at === data.steps.length - 1) show(0);
      e.target.textContent = '暂停';
      timer = setInterval(() => (at >= data.steps.length - 1 ? stop() : show(at + 1)), 2200);
    }
  });
  show(0);
}
// Render locally bundled Mermaid diagrams. No CDN and no network access is required.
// Keep the original source for copying and for re-rendering after a theme change.
const lessonDiagrams = [...document.querySelectorAll('pre.mermaid')].map(el => ({ el, source: el.textContent }));
let diagramRender = Promise.resolve();
function renderLessonDiagrams() {
  diagramRender = diagramRender.catch(() => {}).then(async () => {
    if (!lessonDiagrams.length || !window.mermaid) return;
    const dark = document.documentElement.dataset.theme === 'dark';
    window.mermaid.initialize({ startOnLoad: false, securityLevel: 'strict', theme: dark ? 'dark' : 'neutral', themeVariables: { fontSize: '14px' }, fontFamily: 'system-ui, sans-serif', flowchart: { htmlLabels: false, useMaxWidth: true, rankSpacing: 20, nodeSpacing: 24, padding: 8 }, sequence: { useMaxWidth: true } });
    for (const { el, source } of lessonDiagrams) {
      el.removeAttribute('data-processed'); el.textContent = source;
      try { await window.mermaid.run({ nodes: [el] }); el.closest('figure').classList.remove('diagram-error'); }
      catch { el.textContent = source; el.closest('figure').classList.add('diagram-error'); }
    }
  });
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', renderLessonDiagrams);
else renderLessonDiagrams();
document.querySelector('.theme-toggle')?.addEventListener('click', renderLessonDiagrams);

// 点击图示放大查看（复杂的流程图在正文栏里字太小）
document.addEventListener('click', event => {
  const figure = event.target.closest('figure.diagram, figure.lesson-diagram, figure.stepper-figure');
  if (!figure || event.target.closest('a, button, .stepper-bar')) return;
  // 分步动画放大的是当前这一步
  const svg = figure.querySelector('.stepper-frame.active svg') ?? figure.querySelector('svg');
  if (!svg) return;
  const overlay = document.createElement('div');
  overlay.className = 'diagram-zoom';
  overlay.innerHTML = '<div><p>点击任意位置或按 Esc 关闭</p></div>';
  overlay.firstChild.appendChild(svg.cloneNode(true));
  const close = () => { overlay.remove(); document.removeEventListener('keydown', onKey); };
  const onKey = e => { if (e.key === 'Escape') close(); };
  overlay.addEventListener('click', close);
  document.addEventListener('keydown', onKey);
  document.body.appendChild(overlay);
});

// ───────── 书本式导航 ─────────
(() => {
  const OPEN_KEY = 'nav-open';
  const saved = new Set(JSON.parse(localStorage.getItem(OPEN_KEY) || '[]'));
  document.querySelectorAll('.nav-ch').forEach(li => {
    if (saved.has(li.dataset.slug)) li.classList.add('open');
    const btn = li.querySelector('.nav-ch-toggle');
    if (!btn) return;
    btn.setAttribute('aria-expanded', String(li.classList.contains('open')));
    btn.addEventListener('click', () => {
      const open = li.classList.toggle('open');
      btn.setAttribute('aria-expanded', String(open));
      open ? saved.add(li.dataset.slug) : saved.delete(li.dataset.slug);
      localStorage.setItem(OPEN_KEY, JSON.stringify([...saved]));
    });
  });
  // 当前章的小节跟着滚动高亮
  const current = document.querySelector('.nav-ch.current');
  const links = current ? [...current.querySelectorAll('.nav-sections a[data-id]')] : [];
  const heads = links.map(a => document.getElementById(a.dataset.id)).filter(Boolean);
  const topbar = document.querySelector('.topbar');
  const titleSlot = document.querySelector('.topbar-title');
  const h1 = document.querySelector('.chapter-head h1');
  if (titleSlot && h1) titleSlot.textContent = [...h1.childNodes].map(n => n.textContent.trim()).filter(Boolean).join(' ');
  const back = document.createElement('button');
  back.className = 'back-to-top';
  back.type = 'button';
  back.innerHTML = '<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>回到顶部';
  back.addEventListener('click', () => scrollTo({ top: 0, behavior: 'smooth' }));
  document.body.appendChild(back);
  let last = 0;
  const update = () => {
    const y = scrollY;
    if (h1 && topbar) topbar.classList.toggle('show-title', h1.getBoundingClientRect().bottom < 60);
    back.classList.toggle('show', y > 800 && y < last);   // 往回滚时才出现，和 Material 一样
    last = y;
    if (heads.length) {
      let active = heads[0];
      for (const h of heads) if (h.getBoundingClientRect().top < 200) active = h;
      links.forEach(a => a.classList.toggle('active', a.dataset.id === active.id));
    }
  };
  addEventListener('scroll', update, { passive: true });
  update();
})();

// ───────── 分步动画图 ─────────
document.querySelectorAll('.stepper').forEach(el => {
  const frames = [...el.querySelectorAll('.stepper-frame')];
  const notes = frames.map(f => f.dataset.note || '');
  const note = el.querySelector('.stepper-note');
  const count = el.querySelector('.stepper-count');
  const badge = el.querySelector('.stepper-badge');
  const dots = el.querySelector('.stepper-dots');
  const [playBtn, prevBtn, nextBtn] = ['play', 'prev', 'next'].map(k => el.querySelector(`[data-act="${k}"]`));
  dots.innerHTML = frames.map(() => '<span></span>').join('');
  let i = 0, timer = null;
  const PLAY = '<svg viewBox="0 0 24 24" width="18" height="18"><path d="M7 4l13 8-13 8z" fill="currentColor"/></svg>';
  const PAUSE = '<svg viewBox="0 0 24 24" width="18" height="18"><path d="M7 4h4v16H7zM13 4h4v16h-4z" fill="currentColor"/></svg>';
  const show = n => {
    i = (n + frames.length) % frames.length;
    frames.forEach((f, k) => f.classList.toggle('active', k === i));
    note.innerHTML = notes[i];
    count.textContent = `${i + 1} / ${frames.length}`;
    badge.textContent = `Step ${i + 1}`;
    [...dots.children].forEach((d, k) => d.classList.toggle('on', k === i));
    prevBtn.disabled = !timer && i === 0;
    nextBtn.disabled = !timer && i === frames.length - 1;
  };
  const stop = () => { clearInterval(timer); timer = null; playBtn.innerHTML = PLAY; playBtn.setAttribute('aria-label', '播放'); show(i); };
  playBtn.innerHTML = PLAY;
  playBtn.addEventListener('click', () => {
    if (timer) return stop();
    if (i === frames.length - 1) show(0);
    timer = setInterval(() => (i === frames.length - 1 ? stop() : show(i + 1)), 2200);
    playBtn.innerHTML = PAUSE; playBtn.setAttribute('aria-label', '暂停');
  });
  prevBtn.addEventListener('click', () => { if (timer) stop(); show(i - 1); });
  nextBtn.addEventListener('click', () => { if (timer) stop(); show(i + 1); });
  el.addEventListener('keydown', e => { if (e.key === 'ArrowRight') nextBtn.click(); if (e.key === 'ArrowLeft') prevBtn.click(); });
  show(0);
  // 每一步的图高度不同：舞台取最高的一帧，切换时页面不跳
  const stage = el.querySelector('.stepper-stage');
  const fit = () => { stage.style.minHeight = Math.max(...frames.map(f => f.offsetHeight)) + 44 + 'px'; };
  new ResizeObserver(fit).observe(stage);
  frames.forEach(f => new ResizeObserver(fit).observe(f));
});

// ───────── 代码标签页：选中的标签在整站同步（和 hello-algo 切换语言一样）─────────
(() => {
  const KEY = 'code-tab';
  const pick = (group, label) => {
    const tabs = [...group.querySelectorAll('.code-tabs-bar button')];
    const target = tabs.find(b => b.dataset.label === label) ?? tabs[0];
    tabs.forEach(b => b.setAttribute('aria-selected', String(b === target)));
    group.querySelectorAll('.code-tab').forEach(p => p.classList.toggle('active', p.dataset.label === target.dataset.label));
  };
  const groups = [...document.querySelectorAll('.code-tabs')];
  groups.forEach(g => {
    pick(g, localStorage.getItem(KEY));
    g.querySelectorAll('.code-tabs-bar button').forEach(b => b.addEventListener('click', () => {
      localStorage.setItem(KEY, b.dataset.label);
      groups.forEach(x => pick(x, b.dataset.label));
    }));
  });
})();
