import { mkdirSync, readdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'docs-site');
const ASSETS = path.join(OUT, 'assets');
const REPO = 'GerardPolloRebozado/surface-volume';
const BRANCH = 'dev';

const CATEGORIES = [
  'Getting started',
  'Documentation home',
  'Architecture decisions',
  'Feature evidence',
  'Agent guides',
  'API contracts',
  'Security',
  'Software reference',
  'Project organization',
  'Architecture notes',
  'Stack decision',
  'Technology spikes',
  'Packages',
  'Documentation',
];

const SUBCATEGORY = {
  'README.md': 'Documentation home',
  adr: 'Architecture decisions',
  evidence: 'Feature evidence',
  agents: 'Agent guides',
  api: 'API contracts',
  security: 'Security',
  software: 'Software reference',
  organization: 'Project organization',
  architecture: 'Architecture notes',
  decision: 'Stack decision',
  spikes: 'Technology spikes',
};

function walk(dir, relative = '') {
  const result = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue;
    const rel = relative ? `${relative}/${entry.name}` : entry.name;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) result.push(...walk(full, rel));
    else if (entry.name.endsWith('.md')) result.push(rel);
  }
  return result;
}

function collect() {
  const files = [];
  for (const name of ['README.md', 'HOWTOCONTRIBUTE.md', 'AGENTS.md']) {
    if (existsSync(path.join(ROOT, name))) files.push(name);
  }
  for (const rel of walk(path.join(ROOT, 'docs'))) files.push(`docs/${rel}`);
  for (const pkg of readdirSync(path.join(ROOT, 'packages'), { withFileTypes: true })) {
    if (!pkg.isDirectory() || pkg.name.startsWith('api-client')) continue;
    for (const name of ['README.md', 'AGENTS.md']) {
      const rel = `packages/${pkg.name}/${name}`;
      if (existsSync(path.join(ROOT, rel))) files.push(rel);
    }
  }
  return files.sort();
}

function categoryOf(rel) {
  if (!rel.includes('/')) return 'Getting started';
  const [first, second] = rel.split('/');
  if (first === 'packages') return 'Packages';
  if (first === 'docs') return SUBCATEGORY[second] ?? 'Documentation';
  return 'Documentation';
}

function titleOf(rel, source) {
  const heading = source.match(/^#\s+(.+)$/m);
  if (heading) return heading[1].replace(/[*`]/g, '').trim();
  const name = path.basename(rel, '.md');
  return name.replace(/[-_]/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

function outPath(rel) {
  return rel.replace(/\.md$/, '.html');
}

function slug(text) {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'section';
}

function escapeHtml(text) {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

const pages = collect().map((rel) => {
  const source = readFileSync(path.join(ROOT, rel), 'utf8').replace(/^\uFEFF/, '');
  return { rel, source, title: titleOf(rel, source), category: categoryOf(rel), out: outPath(rel) };
});
const byRel = new Set(pages.map((page) => page.rel));
const directories = new Set();
for (const page of pages) {
  const parts = page.rel.split('/');
  for (let i = 1; i < parts.length; i += 1) directories.add(parts.slice(0, i).join('/'));
}

function resolveLink(sourceRel, href) {
  const [rawPath, ...anchorParts] = href.split('#');
  const anchor = anchorParts.length ? `#${anchorParts.join('#')}` : '';
  if (!rawPath) return anchor || '#';
  if (/^(https?:|mailto:|data:)/.test(rawPath)) return href;
  const clean = decodeURIComponent(rawPath.replace(/^\//, ''));
  let target = path.posix.normalize(path.posix.join(path.posix.dirname(sourceRel), clean));
  if (byRel.has(target)) return outPath(target) + anchor;
  if (target.endsWith('.md') && !existsSync(path.join(ROOT, target))) return outPath(target) + anchor;
  if (byRel.has(target + '.md')) return outPath(target + '.md') + anchor;
  if (directories.has(target) || pages.some((page) => page.rel.startsWith(target + '/'))) {
    return `${target}/index.html${anchor}`;
  }
  return `https://github.com/${REPO}/blob/${BRANCH}/${target}`;
}

function inline(text, sourceRel) {
  let out = escapeHtml(text);
  out = out.replace(/`([^`]+)`/g, '<code>$1</code>');
  const prefix = prefixFor(outPath(sourceRel));
  out = out.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (match, label, href) => {
    const target = resolveLink(sourceRel, href);
    const link = /^(https?:|mailto:|data:|#)/.test(target) ? target : `${prefix}${target}`;
    return `<a href="${link}">${label}</a>`;
  });
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  out = out.replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>');
  return out;
}

function tableRow(line) {
  return line.replace(/^\s*\|/, '').replace(/\|\s*$/, '').split('|').map((cell) => cell.trim());
}

function renderMarkdown(source, sourceRel) {
  const lines = source.replace(/\r\n/g, '\n').split('\n');
  const out = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i += 1; continue; }

    const fence = line.match(/^```(\w*)/);
    if (fence) {
      const code = [];
      i += 1;
      while (i < lines.length && !lines[i].startsWith('```')) { code.push(lines[i]); i += 1; }
      i += 1;
      out.push(`<pre><code class="language-${escapeHtml(fence[1])}">${escapeHtml(code.join('\n'))}</code></pre>`);
      continue;
    }

    const heading = line.match(/^(#{1,6})\s+(.+)$/);
    if (heading) {
      const level = heading[1].length;
      const text = heading[2].replace(/`/g, '');
      const id = slug(text);
      out.push(`<h${level} id="${id}">${inline(text, sourceRel)}<a class="anchor" href="#${id}">#</a></h${level}>`);
      i += 1;
      continue;
    }

    if (/^(-{3,}|\*{3,})$/.test(line.trim())) { out.push('<hr>'); i += 1; continue; }

    if (/^\s*>/.test(line)) {
      const quote = [];
      while (i < lines.length && /^\s*>/.test(lines[i])) { quote.push(lines[i].replace(/^\s*>\s?/, '')); i += 1; }
      out.push(`<blockquote><p>${inline(quote.join(' '), sourceRel)}</p></blockquote>`);
      continue;
    }

    if (/^\s*\|/.test(line) && i + 1 < lines.length && /^\s*\|[\s:|-]+\|\s*$/.test(lines[i + 1])) {
      const header = tableRow(line);
      i += 2;
      const rows = [];
      while (i < lines.length && /^\s*\|/.test(lines[i])) { rows.push(tableRow(lines[i])); i += 1; }
      out.push('<div class="table-wrap"><table><thead><tr>' +
        header.map((cell) => `<th>${inline(cell, sourceRel)}</th>`).join('') +
        '</tr></thead><tbody>' +
        rows.map((row) => `<tr>${row.map((cell) => `<td>${inline(cell, sourceRel)}</td>`).join('')}</tr>`).join('') +
        '</tbody></table></div>');
      continue;
    }

    const listMatch = line.match(/^(\s*)([-*]|\d+\.)\s+(.+)$/);
    if (listMatch) {
      const ordered = /\d/.test(listMatch[2]);
      const items = [];
      while (i < lines.length) {
        const item = lines[i].match(/^(\s*)([-*]|\d+\.)\s+(.+)$/);
        if (!item) break;
        items.push(`<li>${inline(item[3], sourceRel)}</li>`);
        i += 1;
      }
      out.push(`<${ordered ? 'ol' : 'ul'}>${items.join('')}</${ordered ? 'ol' : 'ul'}>`);
      continue;
    }

    const paragraph = [line];
    i += 1;
    while (i < lines.length && lines[i].trim() && !/^(#{1,6}\s|```|\s*>|\s*\||\s*[-*]\s|\s*\d+\.\s|(-{3,}|\*{3,})$)/.test(lines[i])) {
      paragraph.push(lines[i]);
      i += 1;
    }
    out.push(`<p>${inline(paragraph.join(' '), sourceRel)}</p>`);
  }
  return out.join('\n');
}

function prefixFor(out) {
  const depth = out.split('/').length - 1;
  return depth === 0 ? './' : '../'.repeat(depth);
}

function navHtml(currentOut) {
  const groups = new Map();
  for (const page of pages) {
    if (!groups.has(page.category)) groups.set(page.category, []);
    groups.get(page.category).push(page);
  }
  return CATEGORIES.filter((name) => groups.has(name)).map((name) => {
    const links = groups.get(name).map((page) =>
      `<a href="${prefixFor(currentOut)}${page.out}"${page.out === currentOut ? ' class="active"' : ''}>${escapeHtml(page.title)}</a>`,
    ).join('\n');
    return `<div class="nav-group"><h3>${escapeHtml(name)}</h3>${links}</div>`;
  }).join('\n');
}

function shell({ title, body, out, breadcrumb }) {
  const prefix = prefixFor(out);
  const edit = out === 'index.html' ? '' : out.replace(/\.html$/, '.md');
  return `<!doctype html>
<html lang="en" data-theme="light">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<title>${escapeHtml(title)} · Surface Volume docs</title>
<link rel="stylesheet" href="${prefix}assets/site.css">
<script>window.DOCS_ROOT=${JSON.stringify(prefix)};</script>
</head>
<body>
<div class="sidebar-overlay"></div>
<div class="layout">
<aside class="sidebar">
  <div class="brand">surface<span class="dot">.</span>volume docs<small>automation platform</small></div>
  <input type="search" data-search placeholder="Search all docs…" aria-label="Search documentation">
  <nav aria-label="Documentation">${navHtml(out)}</nav>
</aside>
<div class="main">
  <header class="topbar">
    <button type="button" data-menu-toggle aria-label="Toggle navigation">☰</button>
    <div class="breadcrumbs">${escapeHtml(breadcrumb)}</div>
    ${edit ? `<a class="link-button" href="https://github.com/${REPO}/edit/${BRANCH}/${edit}">Edit on GitHub</a>` : ''}
    <button type="button" data-theme-toggle aria-label="Toggle colour theme">◐ Theme</button>
  </header>
  <main class="content">${body}</main>
  <div class="search-results" data-results></div>
</div>
</div>
<script src="${prefix}assets/site.js"></script>
</body>
</html>
`;
}

function pager(page, index) {
  const prev = pages[index - 1];
  const next = pages[index + 1];
  if (!prev && !next) return '';
  return `<div class="pager">${prev ? `<a href="${prefixFor(page.out)}${prev.out}"><span>← Previous</span>${escapeHtml(prev.title)}</a>` : '<span></span>'}${next ? `<a class="next" href="${prefixFor(page.out)}${next.out}"><span>Next →</span>${escapeHtml(next.title)}</a>` : ''}</div>`;
}

function landing() {
  const card = (title, category, description) => {
    const page = pages.find((item) => item.category === category);
    if (!page) return '';
    return `<a class="card" href="${page.out}"><span class="eyebrow">${escapeHtml(category)}</span><h2>${escapeHtml(title)}</h2><p>${escapeHtml(description)}</p></a>`;
  };
  const body = `<div class="hero">
  <h1>Surface Volume docs</h1>
  <p>Everything about the platform in one place: how to run it, how to extend it, why it is built this way, and the evidence that each requirement works.</p>
</div>
<div class="stats">
  <div class="stat"><strong>${pages.length}</strong><span>documents</span></div>
  <div class="stat"><strong>${pages.filter((p) => p.category === 'Architecture decisions').length}</strong><span>decisions</span></div>
  <div class="stat"><strong>${pages.filter((p) => p.category === 'Feature evidence').length}</strong><span>evidence notes</span></div>
  <div class="stat"><strong>4</strong><span>runtimes</span></div>
</div>
<div class="cards">
${card('Get running', 'Getting started', 'Clone, configure, migrate and start the whole stack.')}
${card('How to contribute', 'Getting started', 'Add a connector, action, trigger or control node.')}
${card('Architecture decisions', 'Architecture decisions', 'The ADRs behind the stack, engine and deployment.')}
${card('Feature evidence', 'Feature evidence', 'Reproducible proof for every catalogue feature.')}
${card('API contracts', 'API contracts', 'Discovery schema and portable template format.')}
${card('Agent guides', 'Agent guides', 'Deep dives for AI coding agents.')}
${card('Software reference', 'Software reference', 'Triggers and actions by service.')}
${card('Feature status', 'Documentation', 'What is actually implemented, with source links.')}
</div>
<h2 id="how-to-use">How to use this site</h2>
<p>Use the search box to find a phrase across every document, the sidebar to browse by section, and the theme button to switch between light and dark. Each page links back to its Markdown source on GitHub.</p>`;
  return shell({ title: 'Home', body, out: 'index.html', breadcrumb: 'docs / home' });
}

function directoryIndex(dir) {
  const children = pages
    .filter((page) => page.rel.startsWith(dir + '/'))
    .map((page) => `<a class="card" href="${path.posix.relative(dir, page.out)}"><span class="eyebrow">${escapeHtml(page.category)}</span><h2>${escapeHtml(page.title)}</h2></a>`)
    .join('\n');
  const subdirs = [...new Set(pages.filter((p) => p.rel.startsWith(dir + '/')).map((p) => p.rel.slice(dir.length + 1).split('/')[0]).filter((part) => part && !part.endsWith('.md')))];
  const subLinks = subdirs.map((name) => `<a class="card" href="${name}/index.html"><span class="eyebrow">Section</span><h2>${escapeHtml(name)}</h2></a>`).join('\n');
  return shell({
    title: dir,
    out: `${dir}/index.html`,
    breadcrumb: dir.replace(/\//g, ' / '),
    body: `<h1>${escapeHtml(dir)}</h1><p>Browse the documents in this section.</p><div class="cards">${subLinks}${children}</div>`,
  });
}

mkdirSync(ASSETS, { recursive: true });
writeFileSync(path.join(ASSETS, 'site.css'), readFileSync(path.join(ROOT, 'scripts/docs-site/site.css')));
writeFileSync(path.join(ASSETS, 'site.js'), readFileSync(path.join(ROOT, 'scripts/docs-site/site.js')));

const index = pages.map((page) => ({
  title: page.title,
  path: page.out,
  text: page.source.replace(/[#*`|>]/g, ' ').replace(/\s+/g, ' ').slice(0, 12000),
  excerpt: page.source.split('\n').find((line) => line.trim() && !line.startsWith('#'))?.slice(0, 110) ?? page.category,
}));
writeFileSync(path.join(ASSETS, 'search-index.json'), JSON.stringify(index));
writeFileSync(path.join(OUT, 'index.html'), landing());

for (const dir of directories) {
  const target = path.join(OUT, dir, 'index.html');
  mkdirSync(path.dirname(target), { recursive: true });
  writeFileSync(target, directoryIndex(dir));
}

pages.forEach((page, i) => {
  const target = path.join(OUT, page.out);
  mkdirSync(path.dirname(target), { recursive: true });
  const body = renderMarkdown(page.source, page.rel) + pager(page, i);
  writeFileSync(target, shell({
    title: page.title,
    body,
    out: page.out,
    breadcrumb: `${page.category} / ${page.title}`,
  }));
});

const broken = [];
function checkLinks(dir = OUT) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) { checkLinks(full); continue; }
    if (!entry.name.endsWith('.html')) continue;
    const html = readFileSync(full, 'utf8');
    for (const href of html.matchAll(/href="([^"#]+)(#[^"]*)?"/g)) {
      const value = href[1];
      if (/^(https?:|mailto:|data:)/.test(value)) continue;
      const target = path.resolve(path.dirname(full), value);
      if (!existsSync(target)) broken.push(`${path.relative(OUT, full)} → ${value}`);
    }
  }
}
checkLinks();
if (broken.length) {
  console.error(`Broken links in generated site (${broken.length}):`);
  for (const item of broken.slice(0, 30)) console.error('  ' + item);
  process.exit(1);
}

console.log(`Built ${pages.length} pages and ${directories.size} section indexes into docs-site/`);
console.log(`Preview: python3 -m http.server 8088 --directory docs-site`);
