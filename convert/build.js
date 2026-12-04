// Copyright 2026 Parallax. Licensed under the Apache License, Version 2.0.
//
// Builds a web article from a Parallax LaTeX project. An article folder holds
//
//   article.json   settings: the main file, publication date, URL and so on
//   source/        a copy of the Overleaf project (never edited by hand)
//   figures/       web versions of figures: <name>.html for interactive ones,
//                  or an image; each replaces figures/<name>.* from source/
//   data/          files the figures load
//   head.html      optional: styles and scripts for the page's <head>
//
// and the build writes index.html, with the figures, data and bibliography
// it needs, to the output folder.

'use strict';

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { JSDOM } = require('jsdom');
const latex = require('./latex');
const icons = require('./icons');

const FILTER = path.join(__dirname, 'parallax.lua');
const WEB_IMAGE_TYPES = ['.svg', '.png', '.jpg', '.jpeg', '.webp', '.gif'];
const WEB_VIDEO_TYPES = ['.mp4', '.webm'];
const SOURCE_IMAGE_TYPES = ['.svg', '.png', '.jpg', '.jpeg', '.pdf', '.webp', '.gif'];
const LAYOUTS = {
  'plx-wide': 'l-page', 'plx-layout-wide': 'l-page', 'plx-layout-outset': 'l-body-outset', 'plx-layout-page': 'l-page',
  'plx-layout-screen': 'l-screen', 'plx-layout-body': 'l-body',
};

class Report {
  constructor() { this.errors = []; this.warnings = []; }
  error(message) { this.errors.push(message); }
  warn(message) { this.warnings.push(message); }
}

function pandocCommand() {
  return process.env.PANDOC || 'pandoc';
}

function pandocVersion() {
  const result = spawnSync(pandocCommand(), ['--version'], { encoding: 'utf8' });
  if (result.error || result.status !== 0) {
    throw new Error('Pandoc is needed to build articles: install it, or set PANDOC to its path');
  }
  return result.stdout.split('\n')[0].replace(/^pandoc\s+/, '').trim();
}

/* Runs Pandoc with the Parallax filter on a LaTeX document; returns HTML. */
function runPandoc(document, macros, cwd, report, theorems) {
  const metaFile = path.join(require('os').tmpdir(), 'plx-meta-' + process.pid + '.json');
  fs.writeFileSync(metaFile, JSON.stringify({ 'plx-macros': macros, 'plx-theorems': (theorems || []).join(' ') }));
  const result = spawnSync(pandocCommand(), [
    '--from', 'latex+raw_tex', '--to', 'html5', '--wrap', 'none',
    '--lua-filter', FILTER, '--metadata-file', metaFile,
  ], { input: document, encoding: 'utf8', cwd, maxBuffer: 64 * 1024 * 1024 });
  fs.unlinkSync(metaFile);
  if (result.error) throw result.error;
  for (const line of (result.stderr || '').split('\n')) {
    const m = line.match(/^plx-(error|warning): (.*)$/);
    if (m) report[m[1] === 'error' ? 'error' : 'warn'](m[2]);
    else if (/\[WARNING\]/.test(line)) report.warn('Pandoc: ' + line.replace(/^\[WARNING\]\s*/, ''));
  }
  if (result.status !== 0) {
    throw new Error('Pandoc failed:\n' + result.stderr);
  }
  return result.stdout;
}

/* Converts a fragment of LaTeX, such as the title, to HTML. */
function fragmentToHTML(text, macros, cwd, report, inline) {
  if (!text) return '';
  let html = runPandoc(macros + '\n\\begin{document}\n' + text + '\n\\end{document}\n', macros, cwd, report).trim();
  if (inline) html = html.replace(/^<p>([\s\S]*)<\/p>$/, '$1');
  return html;
}

function textOf(html) {
  return new JSDOM('<body>' + html + '</body>').window.document.body.textContent.replace(/\s+/g, ' ').trim();
}

function escapeHTML(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// ------------------------------------------------------------ bibliography --

function readBibliography(file) {
  if (!file || !fs.existsSync(file)) return {};
  const parse = require('bibtex-parse-js');
  const entries = {};
  for (const entry of parse.toJSON(fs.readFileSync(file, 'utf8'))) {
    if (entry.citationKey) entries[entry.citationKey] = entry.entryTags || {};
  }
  return entries;
}

function surnames(entry) {
  const authors = String(entry.author || entry.AUTHOR || '').replace(/[{}]/g, '').split(/\s+and\s+/i)
    .map(a => a.trim()).filter(Boolean);
  return authors.map(a => (a.includes(',') ? a.split(',')[0] : a.split(/\s+/).pop()).trim());
}

function authorText(entry) {
  const names = surnames(entry);
  if (names.length === 0) return '';
  if (names.length === 1) return names[0];
  if (names.length === 2) return names[0] + ' and ' + names[1];
  return names[0] + ' et al.';
}

// -------------------------------------------------------------- references --

function joinWords(items) {
  if (items.length <= 1) return items.join('');
  return items.slice(0, -1).join(', ') + ' and ' + items[items.length - 1];
}

const NAMES = {
  figure: ['Figure', 'Figures'], subfigure: ['Figure', 'Figures'], table: ['Table', 'Tables'],
  section: ['Section', 'Sections'], appendix: ['Appendix', 'Appendices'], equation: ['Equation', 'Equations'],
  algorithm: ['Algorithm', 'Algorithms'],
};

/* A theorem-like environment's name, singular and plural: Lemma, Lemmas. */
function theoremNames(name) {
  return [name, /[^aeiou]y$/.test(name) ? name.slice(0, -1) + 'ies' : name + 's'];
}

/* The HTML for \ref, \cref and friends. A named reference, such as
   \cref's, carries its name inside the link ("Figure 2"), as cleveref does
   with nameinlink: in a list, only the first link of each group has it
   ("Figures 2 and 3"). Figure and section numbers are filled in by the
   template (resolveCrossRefs), with the name and any subfigure letter
   around them. */
function renderReference(cmd, keys, labels, report) {
  const items = keys.split(',').map(k => k.trim()).filter(Boolean).map(key => {
    const info = labels[key];
    if (!info) report.error('reference to a label that does not exist: ' + key);
    const kind = !info ? 'unknown' : (info.kind === 'section' && info.appendix ? 'appendix'
      : info.kind === 'theorem' ? 'theorem:' + info.name : info.kind);
    // The link, given the words that go before its number inside it.
    let link;
    if (info && info.kind === 'theorem') {
      link = name => '<a class="thm-ref" href="#' + latex.toId(key) + '">' + name + info.number + '</a>';
    } else if (info && info.kind === 'equation') {
      const number = info.number || '??';
      link = name => '<a class="eq-ref" href="#' + latex.toId(key) + '">' + name + (cmd === 'ref' ? number : '(' + number + ')') + '</a>';
    } else {
      const target = info && info.kind === 'subfigure' ? (info.parent || key) : key;
      const suffix = info && info.kind === 'subfigure' ? ' data-ref-suffix="' + info.letter + '"' : '';
      const plain = info && info.kind === 'section' ? ' data-ref-style="plain"' : '';
      link = name => '<a class="fig-ref"' + plain + (name ? ' data-ref-prefix="' + name + '"' : '') + suffix +
        ' href="#' + latex.toId(target) + '"></a>';
    }
    return { kind, link };
  });
  if (cmd === 'pageref' || cmd === 'cpageref' || cmd === 'Cpageref') {
    report.warn('page references have no meaning on the web: \\' + cmd + '{' + keys + '}');
  }
  const named = ['cref', 'Cref', 'autoref', 'Autoref', 'cpageref', 'Cpageref'].includes(cmd);
  if (!named) return joinWords(items.map(i => i.link('')));
  // Group consecutive items of one kind under one name, as cleveref does.
  const groups = [];
  for (const item of items) {
    const last = groups[groups.length - 1];
    if (last && last.kind === item.kind) last.items.push(item);
    else groups.push({ kind: item.kind, items: [item] });
  }
  return joinWords(groups.map(g => {
    const names = g.kind.startsWith('theorem:') ? theoremNames(g.kind.slice(8)) : NAMES[g.kind];
    const name = names ? (g.items.length > 1 ? names[1] : names[0]) + '&nbsp;' : '';
    return joinWords(g.items.map((item, i) => item.link(i === 0 ? name : '')));
  }));
}

// ------------------------------------------------------------------ figures --

function findFile(base, types) {
  if (path.extname(base) && fs.existsSync(base)) return base;
  for (const type of types) {
    if (fs.existsSync(base + type)) return base + type;
  }
  return null;
}

/* Copies (or converts) an image into the output, in `folder`; returns its web path. */
/*
  The opening picture: "hero": {"picture": "hero/intro.gif", "alt": "...",
  "caption": "...", "still": "hero/intro.png", "width": "page"}, or just the
  picture's path. A video (.mp4, .webm) plays muted, in a loop. "still" is
  shown instead to readers who ask for reduced motion (a video then waits
  for its controls); "width" is "text", "page" (the default) or "screen".
*/
function renderHero(setting, articleDir, outDir, report) {
  const hero = typeof setting === 'string' ? { picture: setting } : (setting || {});
  const file = hero.picture ? findFile(path.join(articleDir, hero.picture), WEB_IMAGE_TYPES.concat(WEB_VIDEO_TYPES)) : null;
  if (!file) {
    report.error('hero picture not found in the web folder: ' + (hero.picture || '(none)'));
    return '';
  }
  if (!hero.alt) report.warn('the hero picture has no "alt" text to describe it to readers who cannot see it');
  const src = escapeHTML(publishImage(file, outDir, report, 'hero'));
  const alt = escapeHTML(hero.alt || '');
  let still = null;
  if (hero.still) {
    const stillFile = findFile(path.join(articleDir, hero.still), WEB_IMAGE_TYPES);
    if (stillFile) still = escapeHTML(publishImage(stillFile, outDir, report, 'hero'));
    else report.error('hero still not found in the web folder: ' + hero.still);
  }
  let media;
  if (WEB_VIDEO_TYPES.includes(path.extname(file).toLowerCase())) {
    media = '<video src="' + src + '"' + (still ? ' poster="' + still + '"' : '') +
      ' autoplay muted loop playsinline preload="auto"' + (alt ? ' aria-label="' + alt + '"' : '') + '></video>';
  } else if (still) {
    media = '<picture><source media="(prefers-reduced-motion: reduce)" srcset="' + still + '">' +
      '<img src="' + src + '" alt="' + alt + '"></picture>';
  } else {
    media = '<img src="' + src + '" alt="' + alt + '">';
  }
  const width = ['text', 'page', 'screen'].includes(hero.width) ? hero.width : 'page';
  const caption = hero.caption ? '\n<figcaption>' + escapeHTML(hero.caption) + '</figcaption>' : '';
  return '<figure class="plx-hero plx-hero--' + width + '">\n' + media + caption + '\n</figure>\n';
}

function publishImage(file, outDir, report, folder = 'figures') {
  const name = path.basename(file);
  const ext = path.extname(file).toLowerCase();
  fs.mkdirSync(path.join(outDir, folder), { recursive: true });
  if (ext !== '.pdf') {
    fs.copyFileSync(file, path.join(outDir, folder, name));
    return folder + '/' + name;
  }
  const stem = path.basename(file, ext);
  const svg = path.join(outDir, folder, stem + '.svg');
  const result = spawnSync('pdftocairo', ['-svg', file, svg]);
  if (!result.error && result.status === 0) return folder + '/' + stem + '.svg';
  const png = path.join(outDir, folder, stem);
  const raster = spawnSync('pdftoppm', ['-png', '-r', '200', '-singlefile', file, png]);
  if (!raster.error && raster.status === 0) return folder + '/' + stem + '.png';
  report.error('cannot convert ' + file + ' for the web: install Poppler (pdftocairo), or add a web version');
  return folder + '/' + name;
}

/*
  Tables, before Pandoc reads them. It ends a table's header at a partial
  rule (\cmidrule, \cline), leaking the rule's columns into the next cell,
  and reads one header row at most. The rules go (the web shows grouped
  columns by spanning header cells), and every row between \toprule and the
  first \midrule is marked, to become a header row after Pandoc.
*/
function prepareTables(body) {
  const spans = latex.verbatimSpans(body);
  return body.replace(/\\begin\{tabular\*?\}[\s\S]*?\\end\{tabular\*?\}/g, (tabular, offset) => {
    if (latex.inSpans(spans, offset)) return tabular;
    const t = tabular.replace(/\\(cmidrule|cline)(\([^)]*\))?\{[^}]*\}/g, '');
    const top = /\\toprule(\s*\[[^\]]*\])?/.exec(t);
    const mid = top ? t.indexOf('\\midrule', top.index + top[0].length) : -1;
    if (!top || mid < 0) return t;
    const start = top.index + top[0].length;
    const pieces = t.slice(start, mid).split(/\\\\(?:\s*\[[^\]]*\])?/);
    if (pieces.filter(p => p.trim()).length < 2) return t;
    const head = pieces.map(p => (p.trim() ? '\\plxheadrow ' + p.replace(/^\s+/, '') : p)).join('\\\\');
    return t.slice(0, start) + head + t.slice(mid);
  });
}

/* Rows marked by prepareTables go into the table's header, as header cells. */
function liftHeaderRows(doc, article) {
  for (const table of Array.from(article.querySelectorAll('table'))) {
    const marks = Array.from(table.querySelectorAll('span[data-plx-head-row]'));
    if (!marks.length) continue;
    let thead = table.querySelector('thead');
    if (!thead) {
      thead = doc.createElement('thead');
      table.insertBefore(thead, table.querySelector('tbody'));
    }
    for (const mark of marks) {
      let row = mark.parentNode;
      while (row && row.tagName !== 'TR') row = row.parentNode;
      mark.parentNode.removeChild(mark);
      if (!row) continue;
      for (const cell of Array.from(row.children)) {
        if (cell.tagName !== 'TD') continue;
        const th = doc.createElement('th');
        for (const attr of Array.from(cell.attributes)) th.setAttribute(attr.name, attr.value);
        th.innerHTML = cell.innerHTML.trim();
        row.replaceChild(th, cell);
      }
      thead.appendChild(row);
    }
  }
}

/*
  Section rows: a \tablesection, or a row whose one cell spans the table,
  becomes a header cell across the table on a tinted band.
*/
function sectionRows(doc, article) {
  for (const table of Array.from(article.querySelectorAll('table'))) {
    const rows = Array.from(table.querySelectorAll('tr'));
    const span = cell => parseInt(cell.getAttribute('colspan') || '1', 10);
    const columns = Math.max(0, ...rows.map(r => Array.from(r.children).reduce((n, c) => n + span(c), 0)));
    for (const row of rows) {
      if (row.parentNode.tagName === 'THEAD') continue;
      const mark = row.querySelector('span[data-plx-table-section]');
      const cells = Array.from(row.children);
      const filled = cells.filter(c => c.textContent.trim() || c.querySelector('img, mark'));
      if (!mark && !(columns > 1 && filled.length === 1 && span(filled[0]) === columns)) continue;
      const th = doc.createElement('th');
      th.setAttribute('colspan', String(columns));
      th.setAttribute('scope', 'rowgroup');
      th.innerHTML = '<span class="plx-table-section__label">' + (mark ? mark.innerHTML : filled[0].innerHTML.trim()) + '</span>';
      while (row.firstChild) row.removeChild(row.firstChild);
      row.appendChild(th);
      row.className = 'plx-table-section';
    }
  }
}

// -------------------------------------------------------------------- build --

/*
  Builds the article in `articleDir` into `outDir`. Options:
    templateBase  URL of the folder holding template.v2.js (default "/template/")
    sourceDir     the LaTeX project (default articleDir/source)
  Returns { errors, warnings, outFile }.
*/
function build(articleDir, outDir, options) {
  const opts = Object.assign({ templateBase: '/template/' }, options);
  const report = new Report();
  const settingsFile = path.join(articleDir, 'article.json');
  const settings = fs.existsSync(settingsFile) ? JSON.parse(fs.readFileSync(settingsFile, 'utf8')) : {};
  const sourceDir = path.resolve(opts.sourceDir || path.join(articleDir, settings.source || 'source'));
  const mainFile = path.join(sourceDir, settings.main || 'main.tex');
  if (!fs.existsSync(mainFile)) throw new Error('no ' + mainFile);
  pandocVersion();

  const { preamble, body: rawBody } = latex.readSource(mainFile);
  const front = latex.readFrontMatter(preamble);
  const macros = latex.readMacros(preamble);
  const theorems = latex.readTheorems(preamble);
  for (const warning of theorems.warnings) report.warn(warning);
  for (const name of macros.unsupported) {
    report.warn(name + ' has an optional argument, which KaTeX does not support in display equations');
  }
  // A figure* or table* spans the page on the web: Pandoc reads them as
  // plain figures and tables.
  const widened = rawBody
    .replace(/\\begin\{(figure|table)\*\}(\s*\[[^\]]*\])?/g, (w, env, place) => '\\begin{' + env + '}' + (place || '') + '\\plxlayout{wide}')
    .replace(/\\end\{(figure|table)\*\}/g, '\\end{$1}');
  const numbered = latex.numberEquations(prepareTables(widened));
  const labels = Object.assign(latex.scanLabels(numbered.body, theorems.theorems), numbered.labels);

  // The body, through Pandoc.
  // Pandoc numbers and labels theorem-like environments it has been told of.
  const document = macros.latex + '\n' + theorems.latex + '\n\\begin{document}\n' + numbered.body + '\n\\end{document}\n';
  const html = runPandoc(document, macros.latex, sourceDir, report, theorems.theorems.map(t => t.env));
  const dom = new JSDOM('<!doctype html><html><head></head><body><d-article></d-article></body></html>');
  const doc = dom.window.document;
  const article = doc.querySelector('d-article');
  article.innerHTML = html;

  // Ids from labels: fig:probe becomes fig-probe.
  for (const el of Array.from(article.querySelectorAll('[id]'))) {
    if (/[^A-Za-z0-9_-]/.test(el.id)) el.id = latex.toId(el.id);
  }

  // Display equations.
  for (const el of Array.from(article.querySelectorAll('plx-math'))) {
    const eq = numbered.equations[Number(el.getAttribute('n'))];
    const fragment = doc.createDocumentFragment();
    for (const label of eq ? eq.anchors : []) {
      const anchor = doc.createElement('span');
      anchor.id = latex.toId(label);
      anchor.className = 'eq-anchor';
      fragment.appendChild(anchor);
    }
    const math = doc.createElement('d-math');
    math.setAttribute('block', '');
    math.textContent = eq ? eq.tex : '';
    fragment.appendChild(math);
    el.parentNode.replaceChild(fragment, el);
  }

  // Cross-references.
  for (const el of Array.from(article.querySelectorAll('plx-ref'))) {
    const span = doc.createElement('span');
    span.innerHTML = renderReference(el.getAttribute('cmd'), el.getAttribute('keys'), labels, report);
    el.parentNode.replaceChild(fragmentOf(doc, span), el);
  }

  // Bibliography and citations.
  const bibNames = [];
  for (const el of Array.from(article.querySelectorAll('plx-bibliography'))) {
    bibNames.push(...el.getAttribute('src').split(',').map(s => s.trim()).filter(Boolean));
    el.parentNode.removeChild(el);
  }
  // Pandoc reads \bibliography itself, so the source is the reference.
  for (const c of latex.findCommands(numbered.body, 'bibliography', 1)) {
    if (c.args[0]) bibNames.push(...c.args[0].text.split(',').map(s => s.trim()).filter(Boolean));
  }
  if (front.bibliography) bibNames.push(front.bibliography);
  const bibFiles = bibNames.map(name => {
    const file = path.join(sourceDir, /\.bib$/.test(name) ? name : name + '.bib');
    if (!fs.existsSync(file)) report.error('bibliography not found: ' + file);
    return file;
  }).filter(f => fs.existsSync(f));
  const bibliography = Object.assign({}, ...bibFiles.map(readBibliography));
  for (const el of Array.from(article.querySelectorAll('plx-cite'))) {
    const keys = el.getAttribute('keys').split(',').map(k => k.trim()).filter(Boolean);
    for (const key of keys) {
      if (!bibliography[key]) report.error('citation key not in the bibliography: ' + key);
    }
    const mode = el.getAttribute('mode');
    const prefix = el.getAttribute('prefix');
    const suffix = el.getAttribute('suffix');
    let markup = '<d-cite key="' + escapeHTML(keys.join(',')) + '"></d-cite>';
    if (mode === 'text') {
      markup = escapeHTML(joinWords(keys.map(k => authorText(bibliography[k] || {}) || k))) + '&nbsp;' + markup;
    }
    if (prefix) markup = escapeHTML(prefix) + ' ' + markup;
    if (suffix) markup = markup + ', ' + escapeHTML(suffix);
    const span = doc.createElement('span');
    span.innerHTML = markup;
    el.parentNode.replaceChild(fragmentOf(doc, span), el);
  }

  // Headings: unnumbered, appendix, and the sections that close the page.
  for (const h of Array.from(article.querySelectorAll('.plx-unnumbered'))) {
    h.classList.remove('plx-unnumbered', 'unnumbered');
    h.setAttribute('no-toc', '');
    if (!h.className) h.removeAttribute('class');
  }
  for (const h of Array.from(article.querySelectorAll('.plx-appendix'))) {
    h.classList.remove('plx-appendix');
    h.setAttribute('appendix', '');
    if (!h.className) h.removeAttribute('class');
  }
  const footer = [];
  for (const h of Array.from(article.querySelectorAll('h2.plx-footer'))) {
    const section = [h];
    let next = h.nextSibling;
    while (next && !(next.nodeType === 1 && next.tagName === 'H2')) {
      section.push(next);
      next = next.nextSibling;
    }
    const h3 = doc.createElement('h3');
    h3.innerHTML = h.innerHTML;
    footer.push(h3.outerHTML + section.slice(1).map(n => (n.nodeType === 1 ? n.outerHTML : n.textContent)).join(''));
    for (const n of section) n.parentNode.removeChild(n);
  }

  // Figures: layout, web versions and images.
  const webFigures = path.join(articleDir, 'figures');
  let interactive = false;
  for (const figure of Array.from(article.querySelectorAll('figure'))) {
    figure.removeAttribute('data-latex-placement');
    const layouts = Array.from(figure.classList).filter(cls => LAYOUTS[cls]);
    for (const cls of layouts) figure.classList.remove(cls);
    // An explicit \plxlayout wins over the width of a figure*.
    const chosen = layouts.filter(cls => cls !== 'plx-layout-wide').pop() || layouts.pop();
    if (chosen && LAYOUTS[chosen] !== 'l-body') figure.classList.add(LAYOUTS[chosen]);
    if (!figure.className) figure.removeAttribute('class');
    const caption = Array.from(figure.children).find(c => c.tagName === 'FIGCAPTION');
    if (caption && caption.children.length === 1 && caption.firstElementChild.tagName === 'P') {
      caption.innerHTML = caption.firstElementChild.innerHTML;
    }
    if (Array.from(figure.children).some(c => c.tagName === 'FIGURE')) figure.classList.add('plx-subfigures');
  }
  for (let img of Array.from(article.querySelectorAll('img, embed'))) {
    const src = img.getAttribute('src') || '';
    const stem = path.basename(src, path.extname(src));
    if (img.tagName === 'EMBED') {
      // Pandoc embeds PDF images; on the web they become ordinary images.
      const replacement = doc.createElement('img');
      replacement.setAttribute('src', src);
      if (img.getAttribute('alt')) replacement.setAttribute('alt', img.getAttribute('alt'));
      img.parentNode.replaceChild(replacement, img);
      img = replacement;
    }
    img.removeAttribute('style');
    // A width given as a fraction of the line (width=0.5\linewidth) is kept
    // in figures at the width of the text; wider layouts fill their width.
    const share = img.getAttribute('data-plx-width');
    img.removeAttribute('data-plx-width');
    let holder = img.parentNode;
    while (holder && holder.tagName !== 'FIGURE') holder = holder.parentNode;
    const widened = holder && /(^|\s)l-(?!body(\s|$))/.test(holder.className);
    if (share && !widened) img.setAttribute('style', 'width: ' + share + '%');
    if (img.getAttribute('alt')) {
      img.setAttribute('alt', img.getAttribute('alt').replace(/\\([%&$#_{}])/g, '$1').replace(/~/g, '\u00a0'));
    }
    if (!img.getAttribute('alt')) report.warn('image without a description (alt text): ' + src);
    const fragment = path.join(webFigures, stem + '.html');
    if (fs.existsSync(fragment)) {
      const holder = doc.createElement('div');
      holder.innerHTML = fs.readFileSync(fragment, 'utf8');
      const parent = img.parentNode;
      const target = parent.tagName === 'P' && parent.childNodes.length === 1 ? parent : img;
      target.parentNode.replaceChild(fragmentOf(doc, holder), target);
      interactive = true;
      continue;
    }
    const web = findFile(path.join(webFigures, stem), WEB_IMAGE_TYPES);
    if (web) {
      img.setAttribute('src', publishImage(web, outDir, report));
      continue;
    }
    const source = findFile(path.join(sourceDir, src), SOURCE_IMAGE_TYPES);
    if (!source) {
      report.error('figure not found in the project or among the web versions: ' + src);
      continue;
    }
    img.setAttribute('src', publishImage(source, outDir, report));
  }
  // Images Pandoc wrapped in paragraphs inside figures read better unwrapped.
  for (const p of Array.from(article.querySelectorAll('figure > p'))) {
    if (p.children.length === 1 && p.firstElementChild.tagName === 'IMG' && !p.textContent.trim()) {
      p.parentNode.replaceChild(p.firstElementChild, p);
    }
  }

  liftHeaderRows(doc, article);
  sectionRows(doc, article);

  // Tables with captions become numbered tables.
  for (const div of Array.from(article.querySelectorAll('div[id]'))) {
    const table = Array.from(div.children).find(c => c.tagName === 'TABLE');
    if (!table || div.children.length !== 1) continue;
    const figure = doc.createElement('figure');
    figure.id = div.id;
    figure.className = ['plx-table'].concat(Array.from(div.classList).map(c => LAYOUTS[c]).filter(Boolean),
      div.classList.contains('plx-table-booktabs') ? ['plx-table-booktabs'] : []).join(' ');
    // The caption goes under the table, as in the PDF. The table scrolls
    // sideways on its own when it is wider than the column; the caption stays.
    const caption = table.querySelector('caption');
    const scroller = doc.createElement('div');
    scroller.className = 'plx-table-scroll';
    scroller.appendChild(table);
    figure.appendChild(scroller);
    if (caption) {
      const figcaption = doc.createElement('figcaption');
      figcaption.innerHTML = caption.innerHTML.replace(/^\s*<p>([\s\S]*)<\/p>\s*$/, '$1');
      caption.parentNode.removeChild(caption);
      figure.appendChild(figcaption);
    }
    div.parentNode.replaceChild(figure, div);
  }
  for (const table of Array.from(article.querySelectorAll('table'))) {
    table.removeAttribute('style');
    for (const col of Array.from(table.querySelectorAll('colgroup'))) col.parentNode.removeChild(col);
    for (const row of Array.from(table.querySelectorAll('tr.odd, tr.even, tr.header'))) row.removeAttribute('class');
  }

  // Code blocks.
  for (const pre of Array.from(article.querySelectorAll('pre'))) {
    const code = pre.querySelector('code') || pre;
    const language = (pre.className || code.className || '').split(/\s+/).filter(c => c && c !== 'sourceCode')[0];
    const block = doc.createElement('d-code');
    block.setAttribute('block', '');
    if (language) block.setAttribute('language', language.toLowerCase());
    block.textContent = code.textContent;
    pre.parentNode.replaceChild(block, pre);
  }
  for (const div of Array.from(article.querySelectorAll('div.sourceCode'))) {
    while (div.firstChild) div.parentNode.insertBefore(div.firstChild, div);
    div.parentNode.removeChild(div);
  }

  // Front matter.
  const cwd = sourceDir;
  const titleHTML = fragmentToHTML(front.title, macros.latex, cwd, report, true);
  const standfirstHTML = fragmentToHTML(front.standfirst, macros.latex, cwd, report, true);
  const abstractHTML = fragmentToHTML(front.abstract, macros.latex, cwd, report, false);
  if (!front.title) report.error('no \\title in the preamble');
  const affiliation = key => {
    const a = front.affiliations[key];
    if (!a) {
      report.error('affiliation not declared with \\affiliation: ' + key);
      return { name: key };
    }
    const out = { name: textOf(fragmentToHTML(a.name, macros.latex, cwd, report, true)) };
    if (a.url) out.url = a.url;
    return out;
  };
  const authors = front.authors.map(a => {
    const out = { author: textOf(fragmentToHTML(a.name, macros.latex, cwd, report, true)) };
    if (a.url) out.authorURL = a.url;
    out.affiliations = a.affiliations.map(affiliation);
    if (a.core) out.core = true;
    if (a.corresponding) out.corresponding = true;
    if (a.email) out.email = a.email;
    if (a.newGroup) out.newGroup = true;
    return out;
  });
  // Links under the abstract; one to this very page is left out.
  const bare = url => url.replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/$/, '');
  const ownURL = settings.url ? bare(settings.url) : null;
  const links = front.links.filter(link => !(ownURL && bare(link.url) === ownURL)).map(link => {
    const text = link.text ? fragmentToHTML(link.text, macros.latex, cwd, report, true) : escapeHTML(bare(link.url));
    return '<a class="plx-link" href="' + escapeHTML(link.url) + '">' + icons[link.kind] +
      '<span>' + text + '</span></a>';
  });
  const description = settings.description || textOf(standfirstHTML) ||
    (textOf(abstractHTML).match(/^.*?[.!?](\s|$)/) || [''])[0].trim();
  const frontMatter = {
    title: textOf(titleHTML),
    description,
    published: settings.published || front.date || undefined,
    authors,
  };
  for (const key of ['url', 'doi', 'githubPath', 'githubCompareUpdatesUrl', 'journal', 'license', 'updated']) {
    if (settings[key]) frontMatter[key] = settings[key];
  }
  if (!frontMatter.published) report.warn('no publication date: set "published" in article.json');
  if (Object.keys(macros.katex).length) frontMatter.katex = { macros: macros.katex };

  // Maths: every formula must render with the KaTeX the template loads.
  checkMaths(article, macros.katex, report);

  // Fragments of the web versions may need the figures toolkit.
  const headFile = path.join(articleDir, 'head.html');
  const head = fs.existsSync(headFile) ? fs.readFileSync(headFile, 'utf8') : '';
  if (head) interactive = true;

  // Picture cards under the title, one per section: the web version's own,
  // so they are listed in article.json ("cards") and their pictures sit in
  // the web folder. The template numbers them and takes the section's title
  // unless given text.
  const cardLinks = (Array.isArray(settings.cards) ? settings.cards : []).map(card => {
    const label = String(card.section || '');
    const info = labels[label];
    if (!info) report.error('a card for a section label that does not exist: ' + (label || '(none)'));
    else if (info.kind !== 'section') report.error('a card must point at a section: ' + label);
    const picture = card.picture ? findFile(path.join(articleDir, card.picture), WEB_IMAGE_TYPES) : null;
    if (!picture) report.error('card picture not found in the web folder: ' + (card.picture || '(none)'));
    const img = picture ? '<img src="' + escapeHTML(publishImage(picture, outDir, report, 'cards')) + '" alt="">' : '';
    return '<a href="#' + latex.toId(label) + '">' + img + escapeHTML(card.text || '') + '</a>';
  });
  const cardsBlock = cardLinks.length ? '<d-section-cards>\n' + cardLinks.join('\n') + '\n</d-section-cards>\n' : '';

  // An opening picture in the title block, above the cards (which the
  // template moves into it) or in their place:
  // a GIF or another web image, or a short looping video, listed in
  // article.json ("hero") like the cards, as the web version's own.
  const heroBlock = settings.hero ? renderHero(settings.hero, articleDir, outDir, report) : '';

  // The page.
  const base = opts.templateBase.replace(/\/?$/, '/');
  // The abstract, labelled like the byline's columns, then the links.
  const abstractLabel = abstractHTML
    ? '<div class="plx-abstract__label" id="plx-abstract-label">Abstract</div>\n' : '';
  const abstractBlock = abstractHTML || links.length
    ? '<div class="plx-abstract"' + (abstractHTML ? ' role="region" aria-labelledby="plx-abstract-label"' : '') + '>\n' +
      abstractLabel + abstractHTML +
      (links.length ? '\n<p class="plx-links">' + links.join('\n') + '</p>' : '') + '\n</div>\n'
    : '';
  const toc = settings.toc === false ? '' : '<d-toc></d-toc>\n';
  const bibliographyTag = bibFiles.length
    ? '<d-bibliography src="' + escapeHTML(path.basename(bibFiles[0])) + '"></d-bibliography>\n' : '';
  const page = `<!doctype html>
<!-- Built from ${escapeHTML(path.basename(mainFile))} by article-template's plx-article: edit the LaTeX, not this file. -->
<html lang="${escapeHTML(settings.lang || 'en-GB')}">
<head>
<meta charset="utf-8">
<script src="${base}template.v2.js"></script>
${interactive ? `<script src="${base}figures.v1.js"></script>\n` : ''}<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHTML(frontMatter.title)}</title>
${head}
</head>
<body>
<distill-header></distill-header>
<d-front-matter>
<script type="text/json">${JSON.stringify(frontMatter, null, 2).replace(/<\//g, '<\\/')}</script>
</d-front-matter>
<d-title>
<h1>${titleHTML}</h1>
${standfirstHTML ? '<p>' + standfirstHTML + '</p>\n' : ''}${heroBlock}</d-title>
${cardsBlock}<d-byline></d-byline>
<d-article>
${toc}${abstractBlock}${article.innerHTML.trim()}
</d-article>
<d-appendix>
${footer.join('\n')}
${bibliographyTag}</d-appendix>
<distill-footer></distill-footer>
</body>
</html>
`;

  fs.mkdirSync(outDir, { recursive: true });
  const outFile = path.join(outDir, 'index.html');
  fs.writeFileSync(outFile, page);
  if (bibFiles.length) {
    // One file is served; several are merged into it.
    const merged = bibFiles.map(f => fs.readFileSync(f, 'utf8')).join('\n\n');
    fs.writeFileSync(path.join(outDir, path.basename(bibFiles[0])), merged);
  }
  copyAssets(articleDir, outDir);
  return { errors: report.errors, warnings: report.warnings, outFile };
}

function fragmentOf(doc, holder) {
  const fragment = doc.createDocumentFragment();
  while (holder.firstChild) fragment.appendChild(holder.firstChild);
  return fragment;
}

function checkMaths(article, katexMacros, report) {
  let katex;
  try {
    katex = require('katex');
  } catch (e) {
    report.warn('KaTeX is not installed, so formulas were not checked');
    return;
  }
  for (const el of Array.from(article.querySelectorAll('d-math'))) {
    const tex = el.textContent;
    try {
      katex.renderToString(tex, {
        displayMode: el.hasAttribute('block'),
        throwOnError: true,
        macros: Object.assign({}, katexMacros),
      });
    } catch (e) {
      report.error('formula KaTeX cannot render (' + e.message.replace(/^KaTeX parse error: /, '') + '): ' +
        tex.replace(/\s+/g, ' ').trim().slice(0, 120));
    }
  }
}

/* Copies data/ and the other files of the web folder into the output. */
function copyAssets(articleDir, outDir) {
  const skip = new Set(['article.json', 'head.html', 'source', 'figures', 'node_modules', '.git']);
  const copy = (from, to) => {
    const stat = fs.statSync(from);
    if (stat.isDirectory()) {
      fs.mkdirSync(to, { recursive: true });
      for (const name of fs.readdirSync(from)) copy(path.join(from, name), path.join(to, name));
    } else {
      fs.copyFileSync(from, to);
    }
  };
  if (path.resolve(articleDir) === path.resolve(outDir)) return;
  for (const name of fs.readdirSync(articleDir)) {
    if (skip.has(name) || name.startsWith('.')) continue;
    const from = path.join(articleDir, name);
    if (path.resolve(from) === path.resolve(outDir)) continue;
    copy(from, path.join(outDir, name));
  }
}

module.exports = { build, renderReference, authorText, pandocVersion };
