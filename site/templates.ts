// 页面模板。所有页面共用同一套外壳：顶栏、课程目录、正文、本页目录。
import { PI, chapters, parts, type ChapterInfo, type PartInfo } from '../course/syllabus.ts';
import { bookSidebar, bookToc } from './book.mjs';

/** 每章带编号的小节（构建时先渲染全部章节，再生成页面），供左侧目录展开。 */
let SECTIONS = new Map<string, { level: number; id: string; text: string; num?: string }[]>();
export function setSections(map: typeof SECTIONS) { SECTIONS = map; }

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const num = (n: number) => String(n).padStart(2, '0');
const REPO = 'https://github.com/Jialei-03/learn-pi-agent';

export function moxMark(size = 28) {
  return `<svg class="mox-mark" width="${size}" height="${size}" viewBox="0 0 64 64" aria-hidden="true"><circle cx="30" cy="6" r="4" fill="var(--signal)"/><path d="M30 10v6" stroke="currentColor" stroke-width="3" stroke-linecap="round"/><rect x="8" y="16" width="44" height="42" rx="19" fill="var(--paper)" stroke="currentColor" stroke-width="3.5"/><ellipse cx="30" cy="35" rx="15" ry="10.5" fill="currentColor"/><ellipse cx="24.5" cy="35" rx="2.8" ry="4" fill="var(--paper)"/><ellipse cx="35.5" cy="35" rx="2.8" ry="4" fill="var(--paper)"/><rect x="49" y="30" width="11" height="13" rx="3.5" fill="currentColor"/><path d="M52.5 34l4 5M56.5 34l-4 5" stroke="var(--signal)" stroke-width="1.8" stroke-linecap="round"/></svg>`;
}

export interface PageMeta {
  chapter: ChapterInfo & { part: PartInfo };
  frontmatter: Record<string, string | string[]>;
  headings: { level: number; id: string; text: string; num?: string }[];
}

function head(title: string, description: string, base: string) {
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="icon" href="${base}static/product-icon.svg" type="image/svg+xml">
<link rel="stylesheet" href="${base}static/style.css">
<script>document.documentElement.dataset.theme = localStorage.getItem('theme') || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');</script>
<script>try { for (const key of ['coursePanel', 'pagePanel']) { const saved = localStorage.getItem('learn-pi:' + key); if (saved === 'open' || saved === 'closed') document.documentElement.dataset[key] = saved; } } catch {}</script>
</head>`;
}

function panelButton(side: 'left' | 'right') {
  const left = side === 'left';
  const label = left ? '课程目录' : '本页目录';
  return `<button class="icon-btn ${left ? 'nav-toggle' : 'toc-toggle'}" type="button" aria-controls="${left ? 'course-sidebar' : 'page-sidebar'}" aria-expanded="false" aria-label="${label}" title="${label}"><svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="${left ? 'M9 4v16' : 'M15 4v16'}"/></svg></button>`;
}

function topbar(base: string, hasToc: boolean) {
  return `<header class="topbar">
  ${panelButton('left')}
  <a class="brand" href="${base}index.html"><img class="product-icon" src="${base}static/product-icon.svg" width="30" height="30" alt="Pi 原始图标"><span class="brand-name">Learn Pi Agent</span></a>
  <span class="topbar-title" aria-hidden="true"></span>
  <div class="topbar-actions">
    <button class="search-btn" type="button" data-search-open><svg viewBox="0 0 24 24" width="16" height="16"><circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" stroke-width="2"/><path d="M20 20l-4-4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg><span>搜索课程</span><kbd>⌘K</kbd></button>
    <a class="top-link" href="${base}interview.html">常见问题</a>
    <a class="top-link" href="${base}sources.html">源码索引</a>
    <a class="top-link" href="${base}map.html">源码导图</a>
    <button class="icon-btn theme-toggle" type="button" aria-label="切换深色模式"><svg class="sun" viewBox="0 0 24 24" width="18" height="18"><circle cx="12" cy="12" r="4.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg><svg class="moon" viewBox="0 0 24 24" width="18" height="18"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg></button>
    <a class="icon-btn" href="${REPO}" target="_blank" rel="noopener" aria-label="GitHub 仓库"><svg viewBox="0 0 24 24" width="18" height="18"><path fill="currentColor" d="M12 2a10 10 0 0 0-3.2 19.5c.5.1.7-.2.7-.5v-1.7c-2.8.6-3.4-1.2-3.4-1.2-.5-1.2-1.1-1.5-1.1-1.5-.9-.6.1-.6.1-.6 1 .1 1.5 1 1.5 1 .9 1.5 2.4 1.1 3 .8.1-.6.4-1.1.6-1.3-2.2-.3-4.6-1.1-4.6-5 0-1.1.4-2 1-2.7-.1-.3-.4-1.3.1-2.7 0 0 .8-.3 2.7 1a9.4 9.4 0 0 1 5 0c1.9-1.3 2.7-1 2.7-1 .5 1.4.2 2.4.1 2.7.6.7 1 1.6 1 2.7 0 3.9-2.4 4.7-4.6 5 .4.3.7.9.7 1.9V21c0 .3.2.6.7.5A10 10 0 0 0 12 2z"/></svg></a>
    ${hasToc ? panelButton('right') : ''}
  </div>
</header>`;
}

function sidebar(base: string, current?: string) {
  const footer = `<p class="nav-pin">源码基准 <a href="${PI.repo}/tree/${PI.commit}" target="_blank" rel="noopener">Pi ${PI.version}</a></p>`;
  return bookSidebar({
    parts: parts.map(p => ({ title: p.title, chapters: p.chapters.filter(c => c.status === 'ready') })),
    sections: SECTIONS, current, footer,
    href: (slug: string, id?: string) => `${base}chapters/${slug}.html${id ? '#' + id : ''}`,
  });
}

function searchDialog() {
  return `<div class="search-dialog" hidden role="dialog" aria-label="搜索课程"><div class="search-panel">
  <input type="search" placeholder="搜索章节、概念、源码文件……" aria-label="搜索">
  <ol class="search-results"></ol>
  <p class="search-hint"><kbd>↑</kbd><kbd>↓</kbd> 选择 · <kbd>Enter</kbd> 打开 · <kbd>Esc</kbd> 关闭</p>
</div></div>`;
}

function shell(base: string, current: string | undefined, main: string, toc = '', wide = false) {
  return `<body${wide ? ' class="wide"' : ''}>
${topbar(base, Boolean(toc))}
<div class="shell${toc ? ' has-toc' : ''}">
${sidebar(base, current)}
<main id="main">${main}</main>
${toc}
</div>
${searchDialog()}
<div class="scrim" hidden></div>
<script defer src="${base}static/mermaid.min.js"></script>
<script type="module" src="${base}static/app.js"></script>
</body>
</html>`;
}

const asList = (v: string | string[] | undefined) => (Array.isArray(v) ? v : v ? [v] : []);

export function layout(meta: PageMeta, content: string) {
  const { chapter, frontmatter: fm, headings } = meta;
  const ready = chapters.filter(c => c.status === 'ready');
  const index = ready.findIndex(c => c.slug === chapter.slug);
  const prev = ready[index - 1];
  const next = ready[index + 1];
  const learn = asList(fm.learn);
  const metaLine = [
    fm.time ? `<span>约 ${esc(String(fm.time).replace(/^约\s*/, ''))}</span>` : '',
    fm.prereq ? `<span>前置：${esc(String(fm.prereq))}</span>` : '',
  ].filter(Boolean).join('');
  const toc = bookToc(headings);
  const pager = `<nav class="pager">${prev ? `<a class="prev" href="${prev.slug}.html"><small>← 上一章</small><span>${esc(prev.title)}</span></a>` : '<span></span>'}${next ? `<a class="next" href="${next.slug}.html"><small>下一章 →</small><span>${esc(next.title)}</span></a>` : '<span></span>'}</nav>`;
  const main = `<article class="chapter">
<header class="chapter-head">
  <p class="eyebrow">第 ${num(chapter.n)} 章<span>·</span>${esc(chapter.part.title)}${chapter.extend ? '<span>·</span>扩展章节' : ''}</p>
  <a class="edit-page" href="${REPO}/blob/main/course/${chapter.slug}.md" target="_blank" rel="noopener" title="在 GitHub 上查看本章源文件" aria-label="在 GitHub 上查看本章源文件"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg></a>
  <h1><span class="h1-num">${chapter.n}</span>${esc(chapter.title)}</h1>
  <p class="lede">${esc(chapter.summary)}</p>
  ${learn.length ? `<div class="objectives"><p class="objectives-title">本章读什么</p><ul>${learn.map(l => `<li>${esc(l)}</li>`).join('')}</ul></div>` : ''}
  ${metaLine ? `<p class="chapter-meta">${metaLine}</p>` : ''}
</header>
<div class="prose">
${content}
</div>
${pager}
</article>`;
  return head(`${num(chapter.n)} ${chapter.title} · Learn Pi Agent`, chapter.summary, '../') + shell('../', chapter.slug, main, toc);
}

export function homePage() {
  const total = chapters.length;
  const roadmap = parts.map(part => `<section class="road-part">
    <h3>${esc(part.title)}<small>${esc(part.subtitle)}</small></h3>
    <ol>${part.chapters.map(c => {
      const ready = c.status === 'ready';
      const body = `<span class="road-num">${num(c.n)}</span><span class="road-text"><strong>${esc(c.title)}</strong><span>${esc(c.summary)}</span></span>${c.extend ? '<span class="road-tag">扩展</span>' : ''}`;
      return `<li class="${ready ? 'ready' : 'planned'}">${ready ? `<a href="chapters/${c.slug}.html">${body}</a>` : `<div title="编写中">${body}</div>`}</li>`;
    }).join('')}</ol>
  </section>`).join('');

  const main = `<div class="home">
<section class="hero">
  <div class="hero-copy">
    <p class="eyebrow">Pi 源码导读<span>·</span>${PI.version}</p>
    <h1>一次提问，<br><span class="hero-sub">Pi 怎样读到你的代码？</span></h1>
    <p class="hero-lead">从模型请求读取 README 开始，看 Pi 怎样打开文件、把结果交回模型，再把对话写进会话。每一步都能点进对应版本的源码。</p>
    <div class="hero-actions">
      <a class="btn primary" href="chapters/01-from-api-to-agent.html">从第一次工具调用读起</a>
      <a class="btn-link" href="chapters/00-course-map.html">先看课程地图 →</a>
    </div>
  </div>
  <figure class="hero-art"><img src="assets/course/ch01-harness.png" alt="模型发出工具请求，运行 Pi 的程序读取本地文件"></figure>
</section>

<section class="pillars" aria-label="按问题找章节">
  <article><h3><a href="chapters/02-model-protocol.html">工具调用 ID 从哪来？</a></h3><p>对照 MiniMax 录制，找到响应里的 id，再看下一次请求怎样带回它。</p></article>
  <article><h3><a href="chapters/07-sessions.html">重新打开时怎样续聊？</a></h3><p>沿着会话树的父节点回溯，找出当前分支究竟保留了哪些消息。</p></article>
  <article><h3><a href="chapters/12-mcp.html">外部工具怎样接进来？</a></h3><p>从 MCP 扩展发现工具，追到远端执行，再回到同一个工具循环。</p></article>
  <article><h3><a href="chapters/19-sdk-rpc.html">Python 怎样控制 Pi？</a></h3><p>看独立进程怎样通过标准输入输出发送命令、接收回执与运行事件。</p></article>
</section>

<section class="roadmap">
  <div class="roadmap-head"><h2>课程目录</h2><p>${total} 章 · 第 0 章到第 21 章。标有“扩展”的章节也会读到扩展 API 和具体实现。</p></div>
  ${roadmap}
</section>
</div>`;
  return head('Learn Pi Agent · 读懂生产级 Coding Agent', '沿着一次工具调用，读懂 Pi 的模型协议、循环、工具、会话和扩展。', '') + shell('', undefined, main, '', true);
}

// 同一份回答也出现在根目录的汇总页，保留它在原章节中的链接目标。
function faqLinks(answer: string, slug: string) {
  return answer.replace(/href="([^"]*)"/g, (original, href: string) => {
    if (/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(href)) return original;
    const url = new URL(href, `https://course.invalid/chapters/${slug}.html`);
    const path = url.pathname.slice(1).replace(/^(chapters\/\d{2}-[a-z0-9-]+)\.md$/, '$1.html');
    return `href="${path}${url.search}${url.hash}"`;
  });
}

export function interviewPage(items: { chapter: string; title: string; question: string; answer: string }[]) {
  const byChapter = new Map<string, typeof items>();
  for (const item of items) byChapter.set(item.chapter, [...(byChapter.get(item.chapter) ?? []), item]);
  const sections = [...byChapter.entries()].map(([slug, list]) => {
    const c = chapters.find(ch => ch.slug === slug)!;
    return `<section class="iv-group"><h2 id="${slug}"><span class="h-num">${num(c.n)}</span>${esc(c.title)}</h2>${list.map(i => `<details class="interview"><summary><span class="iv-q">${esc(i.question)}</span></summary><div class="iv-a">${faqLinks(i.answer, slug)}</div></details>`).join('')}<p class="iv-back"><a href="chapters/${slug}.html">回到第 ${c.n} 章 →</a></p></section>`;
  }).join('');
  const main = `<article class="chapter plain-page"><header class="chapter-head"><p class="eyebrow">汇总</p><h1>常见问题</h1><p class="lede">${items.length} 个问题按章节排列。展开可看解释，回到原章可对照完整的源码和调用过程。</p></header><div class="prose">${sections}</div></article>`;
  return head('常见问题 · Learn Pi Agent', 'Pi 源码阅读中的常见问题与解释', '') + shell('', undefined, main);
}

export function mapPage(content: string) {
  const main = `<article class="chapter plain-page map-page"><header class="chapter-head"><p class="eyebrow">导航</p><h1>源码思维导图</h1></header><div class="prose">${content}</div></article>`;
  return head('源码思维导图 · Learn Pi Agent', '课程读过的每一个 Pi 源码文件，按章节和目录组织', '') + shell('', undefined, main);
}

export function sourceIndexPage(citations: { chapter: string; title: string; file: string; start: number; end: number; url: string }[]) {
  const byFile = new Map<string, typeof citations>();
  for (const c of citations) byFile.set(c.file, [...(byFile.get(c.file) ?? []), c]);
  const rows = [...byFile.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([file, list]) => {
    const parts = file.split('/');
    const inPackage = parts[0] === 'packages' && parts.length > 2;
    const group = inPackage ? parts[1] : '仓库';
    const path = inPackage ? parts.slice(2).join('/') : file;
    return `<tr><td><span class="pkg">${esc(group)}</span><code>${esc(path)}</code></td><td>${list.map(c => `<a href="${c.url}" target="_blank" rel="noopener">L${c.start}${c.end > c.start ? '–' + c.end : ''}</a>`).join(' ')}</td><td>${[...new Set(list.map(c => c.chapter))].map(slug => { const ch = chapters.find(x => x.slug === slug)!; return `<a href="chapters/${slug}.html">${num(ch.n)}</a>`; }).join(' ')}</td></tr>`;
  }).join('');
  const main = `<article class="chapter plain-page"><header class="chapter-head"><p class="eyebrow">汇总</p><h1>源码索引</h1><p class="lede">课程引用过的 Pi 源码，按文件排列。所有链接都指向固定提交 <a href="${PI.repo}/tree/${PI.commit}" target="_blank" rel="noopener">${PI.version} · ${PI.commit.slice(0, 7)}</a>，行号在每次构建时校验。</p></header><div class="prose"><div class="table-wrap"><table class="source-table"><thead><tr><th>文件</th><th>摘录位置</th><th>章节</th></tr></thead><tbody>${rows}</tbody></table></div></div></article>`;
  return head('源码索引 · Learn Pi Agent', 'Pi 源码索引', '') + shell('', undefined, main);
}
