// Copyright 2026 Parallax. Licensed under the Apache License, Version 2.0.
//
// Reading a Parallax article's LaTeX before Pandoc sees it: inlining \input
// files, dropping comments, reading the front matter from the preamble,
// numbering display equations the way LaTeX does, and finding what each
// \label points to.

'use strict';

const fs = require('fs');
const path = require('path');

const VERBATIM_ENVIRONMENTS = ['verbatim', 'Verbatim', 'lstlisting', 'minted', 'comment'];

/* Index just after the group that opens at s[i] ('{' or '['), or -1. */
function closeGroup(s, i) {
  const open = s[i];
  const close = open === '{' ? '}' : ']';
  let depth = 0;
  for (let j = i; j < s.length; j++) {
    const c = s[j];
    if (c === '\\') { j++; continue; }
    if (c === '{') depth++;
    else if (c === '}') depth--;
    if (open === '[' && c === ']' && depth === 0) return j + 1;
    if (open === '{' && c === '}' && depth === 0) return j + 1;
  }
  return -1;
}

/*
  Reads the arguments of the command whose name ends at `i`: optional [..]
  and mandatory {..} groups, as many as follow. Returns { args, end }, where
  args are { optional, text } in order.
*/
function readArgs(s, i, max) {
  const args = [];
  let j = i;
  while (max === undefined || args.length < max) {
    let k = j;
    while (k < s.length && /\s/.test(s[k]) && !(s[k] === '\n' && s[k + 1] === '\n')) k++;
    if (s[k] !== '{' && s[k] !== '[') break;
    const end = closeGroup(s, k);
    if (end < 0) break;
    args.push({ optional: s[k] === '[', text: s.slice(k + 1, end - 1) });
    j = end;
  }
  return { args, end: j };
}

/* Spans of verbatim-like environments, where nothing is a command. */
function verbatimSpans(s) {
  const spans = [];
  const re = new RegExp('\\\\begin\\{(' + VERBATIM_ENVIRONMENTS.join('|') + ')\\}', 'g');
  let m;
  while ((m = re.exec(s))) {
    const endTag = '\\end{' + m[1] + '}';
    const end = s.indexOf(endTag, m.index);
    const stop = end < 0 ? s.length : end + endTag.length;
    spans.push([m.index, stop]);
    re.lastIndex = stop;
  }
  return spans;
}

function inSpans(spans, i) {
  return spans.some(([a, b]) => i >= a && i < b);
}

/* Removes % comments, keeping \% and verbatim environments intact. */
function stripComments(s) {
  const spans = verbatimSpans(s);
  let out = '';
  let i = 0;
  while (i < s.length) {
    const span = spans.find(([a]) => a === i);
    if (span) {
      out += s.slice(span[0], span[1]);
      i = span[1];
      continue;
    }
    const c = s[i];
    if (c === '\\') {
      out += s.slice(i, i + 2);
      i += 2;
      continue;
    }
    if (c === '%') {
      // Drop to the end of the line, and the line break with it, as TeX does.
      const nl = s.indexOf('\n', i);
      if (nl < 0) break;
      i = nl + 1;
      while (s[i] === ' ' || s[i] === '\t') i++;
      continue;
    }
    out += c;
    i++;
  }
  return out;
}

/* Inlines \input{..} and \include{..} files, recursively. */
function inlineInputs(s, dir, seen) {
  seen = seen || new Set();
  return s.replace(/\\(input|include)\s*\{([^}]+)\}/g, (whole, cmd, name) => {
    let file = path.resolve(dir, name.trim());
    if (!fs.existsSync(file) && fs.existsSync(file + '.tex')) file += '.tex';
    if (!fs.existsSync(file) || seen.has(file)) return whole;
    seen.add(file);
    const text = stripComments(fs.readFileSync(file, 'utf8'));
    return inlineInputs(text, path.dirname(file), seen) + (cmd === 'include' ? '\n\\clearpage\n' : '');
  });
}

/* Reads main.tex: comments gone, inputs inlined, split at \begin{document}. */
function readSource(file) {
  const dir = path.dirname(file);
  const text = inlineInputs(stripComments(fs.readFileSync(file, 'utf8')), dir);
  const begin = text.indexOf('\\begin{document}');
  const end = text.lastIndexOf('\\end{document}');
  if (begin < 0) throw new Error(file + ' has no \\begin{document}');
  return {
    preamble: text.slice(0, begin),
    body: text.slice(begin + '\\begin{document}'.length, end < 0 ? text.length : end),
  };
}

/* All uses of \name in s, with their arguments. */
function findCommands(s, name, max) {
  const out = [];
  const re = new RegExp('\\\\' + name + '(?![A-Za-z@])', 'g');
  let m;
  while ((m = re.exec(s))) {
    const { args, end } = readArgs(s, m.index + m[0].length, max);
    out.push({ index: m.index, end, args });
    re.lastIndex = end;
  }
  return out;
}

function parseKeyValues(text) {
  const out = {};
  let depth = 0;
  let current = '';
  const parts = [];
  for (const c of text) {
    if (c === '{') depth++;
    if (c === '}') depth--;
    if (c === ',' && depth === 0) { parts.push(current); current = ''; continue; }
    current += c;
  }
  parts.push(current);
  for (const part of parts) {
    const p = part.trim();
    if (!p) continue;
    const eq = p.indexOf('=');
    if (eq < 0) { out[p] = true; continue; }
    let value = p.slice(eq + 1).trim();
    if (value.startsWith('{') && value.endsWith('}')) value = value.slice(1, -1);
    out[p.slice(0, eq).trim()] = value;
  }
  return out;
}

/*
  The front matter, from the class's commands in the preamble. Text values
  are still LaTeX; the build converts them.
*/
function readFrontMatter(preamble) {
  const one = name => {
    const found = findCommands(preamble, name);
    const last = found[found.length - 1];
    if (!last) return '';
    const mandatory = last.args.filter(a => !a.optional);
    return mandatory.length ? mandatory[0].text.trim() : '';
  };
  const affiliations = {};
  for (const c of findCommands(preamble, 'affiliation', 3)) {
    const [key, name] = c.args.filter(a => !a.optional).map(a => a.text.trim());
    const url = c.args.find(a => a.optional);
    if (key) affiliations[key] = { name, url: url ? url.text.trim() : undefined };
  }
  const authors = [];
  // \authorgroup between two authors starts a new group with the second.
  const groups = findCommands(preamble, 'authorgroup', 0).map(c => c.index);
  let previousEnd = null;
  for (const c of findCommands(preamble, 'author', 2)) {
    const opt = c.args.find(a => a.optional);
    const name = c.args.find(a => !a.optional);
    if (!name) continue;
    const newGroup = previousEnd !== null && groups.some(i => i > previousEnd && i < c.index);
    previousEnd = c.end;
    const keys = opt ? parseKeyValues(opt.text) : {};
    const affs = String(keys.affiliation || keys.affiliations || '')
      .split(',').map(k => k.trim()).filter(Boolean);
    authors.push({
      name: name.text.trim(),
      affiliations: affs,
      core: Boolean(keys.core),
      corresponding: keys.corresponding !== undefined,
      email: typeof keys.corresponding === 'string' ? keys.corresponding : (keys.email || undefined),
      url: keys.url || undefined,
      newGroup,
    });
  }
  // Links under the abstract, in the order they are declared.
  const links = [];
  const kinds = { website: 'website', github: 'github', huggingface: 'huggingface', arxiv: 'arxiv', resource: 'link' };
  const linkRe = /\\(website|github|huggingface|arxiv|resource)(?![A-Za-z@])/g;
  let lm;
  while ((lm = linkRe.exec(preamble))) {
    const { args, end } = readArgs(preamble, lm.index + lm[0].length, 2);
    linkRe.lastIndex = end;
    const url = args.find(a => !a.optional);
    if (!url) continue;
    const text = args.slice(args.indexOf(url) + 1).find(a => a.optional);
    links.push({ kind: kinds[lm[1]], url: url.text.trim(), text: text ? text.text.trim() : undefined });
  }
  const bibliography = (findCommands(preamble, 'addbibresource', 1)[0] || { args: [] }).args.map(a => a.text)[0];
  return {
    title: one('title'),
    standfirst: one('standfirst'),
    abstract: one('abstract'),
    date: one('date'),
    affiliations,
    authors,
    links,
    bibliography,
  };
}

const MACRO_COMMANDS = ['newcommand', 'renewcommand', 'providecommand', 'DeclareMathOperator',
  'DeclareRobustCommand', 'def'];

/*
  Macro definitions from the preamble: as LaTeX, for Pandoc, and as KaTeX
  macros, for the display equations the build passes to KaTeX directly.
*/
function readMacros(preamble) {
  const latex = [];
  const katex = {};
  const unsupported = [];
  const re = /\\(newcommand|renewcommand|providecommand|DeclareMathOperator|DeclareRobustCommand)(\*?)/g;
  let m;
  while ((m = re.exec(preamble))) {
    const { args, end } = readArgs(preamble, m.index + m[0].length);
    latex.push(preamble.slice(m.index, end));
    re.lastIndex = end;
    const mandatory = args.filter(a => !a.optional);
    if (mandatory.length < 2) continue;
    const name = mandatory[0].text.trim();
    if (!/^\\[A-Za-z@]+$/.test(name)) continue;
    if (m[1] === 'DeclareMathOperator') {
      katex[name] = '\\operatorname' + m[2] + '{' + mandatory[1].text + '}';
      continue;
    }
    const optional = args.filter(a => a.optional);
    if (optional.length > 1) {
      unsupported.push(name);
      continue;
    }
    katex[name] = mandatory[1].text;
  }
  const defs = /\\def\s*(\\[A-Za-z@]+)((?:#\d)*)\s*\{/g;
  while ((m = defs.exec(preamble))) {
    const open = m.index + m[0].length - 1;
    const end = closeGroup(preamble, open);
    if (end < 0) continue;
    latex.push(preamble.slice(m.index, end));
    if (!m[1].includes('@')) katex[m[1]] = preamble.slice(open + 1, end - 1);
    defs.lastIndex = end;
  }
  return { latex: latex.join('\n'), katex, unsupported };
}

// ------------------------------------------------------------- equations --

const DISPLAY_ENVIRONMENTS = ['equation', 'align', 'gather', 'multline', 'flalign', 'alignat',
  'eqnarray', 'displaymath'];

/* Whether s[i] is escaped by an odd number of backslashes before it. */
function escaped(s, i) {
  let k = 0;
  while (i - k - 1 >= 0 && s[i - k - 1] === '\\') k++;
  return k % 2 === 1;
}

/* Splits rows at top-level \\, ignoring those inside braces or environments. */
function splitRows(s) {
  const rows = [];
  let depth = 0;
  let envDepth = 0;
  let start = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '\\') {
      if (s.startsWith('\\begin{', i)) envDepth++;
      else if (s.startsWith('\\end{', i)) envDepth--;
      else if (s[i + 1] === '\\' && depth === 0 && envDepth === 0) {
        rows.push(s.slice(start, i));
        let j = i + 2;
        if (s[j] === '[') { const e = closeGroup(s, j); if (e > 0) j = e; }
        start = j;
        i = j - 1;
        continue;
      }
      i++;
      continue;
    }
    if (c === '{') depth++;
    else if (c === '}') depth--;
  }
  rows.push(s.slice(start));
  return rows;
}

function takeLabels(s) {
  const labels = [];
  const text = s.replace(/\\label\s*\{([^}]*)\}/g, (w, label) => { labels.push(label.trim()); return ''; });
  return { text, labels };
}

/*
  Replaces each display equation in the body with \plxmath{n}, numbering
  them as LaTeX would: every row of a numbered environment gets the next
  number unless it has \nonumber, \notag or its own \tag. Returns the new
  body, the equations (KaTeX source and anchors) and the labels found.
*/
function numberEquations(body) {
  const spans = verbatimSpans(body);
  const equations = [];
  const labels = {};
  let counter = 0;
  let out = '';
  let i = 0;
  const begin = new RegExp('\\\\begin\\{(' + DISPLAY_ENVIRONMENTS.join('|') + ')(\\*?)\\}|\\\\\\[|\\$\\$', 'g');
  for (;;) {
    begin.lastIndex = i;
    const m = begin.exec(body);
    if (!m) break;
    if (inSpans(spans, m.index) || escaped(body, m.index)) {
      out += body.slice(i, m.index + m[0].length);
      i = m.index + m[0].length;
      continue;
    }
    let env;
    let starred;
    let contentStart = m.index + m[0].length;
    let endTag;
    if (m[0] === '\\[') { env = 'displaymath'; starred = true; endTag = '\\]'; }
    else if (m[0] === '$$') { env = 'displaymath'; starred = true; endTag = '$$'; }
    else { env = m[1]; starred = m[2] === '*'; endTag = '\\end{' + env + m[2] + '}'; }
    let columns = '';
    if (env === 'alignat') {
      const { args, end } = readArgs(body, contentStart, 1);
      if (args.length) { columns = '{' + args[0].text + '}'; contentStart = end; }
    }
    const endIndex = body.indexOf(endTag, contentStart);
    if (endIndex < 0) break;
    const content = body.slice(contentStart, endIndex);
    const numbered = !starred && env !== 'displaymath';
    const anchors = [];
    let tex;
    const multiRow = ['align', 'gather', 'flalign', 'alignat', 'eqnarray'].includes(env);
    if (multiRow) {
      const rows = splitRows(content).map((row, r, all) => ({ row, last: r === all.length - 1 }))
        .filter(({ row, last }) => !(last && row.trim() === ''));
      const texRows = rows.map(({ row }) => {
        const taken = takeLabels(row);
        let text = taken.text;
        const suppressed = /\\(nonumber|notag)\b/.test(text);
        text = text.replace(/\\(nonumber|notag)\b/g, '');
        const ownTag = text.match(/\\tag\*?\s*\{([^}]*)\}/);
        let number = null;
        if (ownTag) number = ownTag[1];
        else if (numbered && !suppressed) {
          counter += 1;
          number = String(counter);
          text = text.replace(/\s*$/, '') + ' \\tag{' + number + '}';
        }
        for (const label of taken.labels) {
          labels[label] = { kind: 'equation', number };
          anchors.push(label);
        }
        if (env === 'eqnarray') {
          // a &=& b becomes a &= b
          let seen = 0;
          text = text.replace(/(^|[^\\])&/g, (w, pre) => (++seen === 2 ? pre : w));
        }
        return text.trim();
      });
      const target = env === 'gather' ? 'gather*' : (env === 'alignat' ? 'alignat*' : 'align*');
      tex = '\\begin{' + target + '}' + columns + '\n' + texRows.join(' \\\\\n') + '\n\\end{' + target + '}';
    } else {
      const taken = takeLabels(content);
      let text = taken.text;
      const suppressed = /\\(nonumber|notag)\b/.test(text);
      text = text.replace(/\\(nonumber|notag)\b/g, '');
      const ownTag = text.match(/\\tag\*?\s*\{([^}]*)\}/);
      let number = null;
      if (ownTag) number = ownTag[1];
      else if (numbered && !suppressed) {
        counter += 1;
        number = String(counter);
        text = text.replace(/\s*$/, '') + ' \\tag{' + number + '}';
      }
      for (const label of taken.labels) {
        labels[label] = { kind: 'equation', number };
        anchors.push(label);
      }
      tex = env === 'multline' ? '\\begin{multline*}' + text + '\\end{multline*}' : text.trim();
    }
    equations.push({ tex, anchors });
    out += body.slice(i, m.index) + '\\plxmath{' + (equations.length - 1) + '}';
    i = endIndex + endTag.length;
  }
  out += body.slice(i);
  return { body: out, equations, labels };
}

// --------------------------------------------------------------- theorems --

/*
  The theorem-like environments: the class's own, then any the preamble adds
  with \newtheorem. Each has a name, a style (plain, definition or remark,
  set by the last \theoremstyle) and the environment whose counter it
  shares, if any. `latex` declares them all for Pandoc, which numbers and
  labels them; scanLabels numbers them the same way for references.
*/
const CLASS_THEOREMS = [
  ['theorem', 'Theorem', 'plain'], ['proposition', 'Proposition', 'plain'],
  ['lemma', 'Lemma', 'plain'], ['corollary', 'Corollary', 'plain'],
  ['definition', 'Definition', 'definition'], ['example', 'Example', 'definition'],
  ['remark', 'Remark', 'remark'],
];

function readTheorems(preamble) {
  const text = stripComments(preamble);
  const theorems = CLASS_THEOREMS.map(([env, name, style]) => ({ env, name, style, series: env, numbered: true }));
  const warnings = [];
  let style = 'plain';
  const re = /\\theoremstyle\s*\{(\w+)\}|\\newtheorem(\*?)/g;
  let m;
  while ((m = re.exec(text))) {
    if (m[1]) {
      style = m[1];
      continue;
    }
    const { args } = readArgs(text, re.lastIndex, 3);
    const mandatory = args.filter(a => !a.optional).map(a => a.text.trim());
    if (mandatory.length < 2) continue;
    const [env, name] = mandatory;
    // \newtheorem{env}[shared]{Name} or \newtheorem{env}{Name}[within].
    const shared = args.length > 1 && args[1].optional ? args[1].text.trim() : null;
    const within = !shared && args.length > 2 && args[2].optional ? args[2].text.trim() : null;
    if (within) warnings.push('\\newtheorem{' + env + '} is numbered within ' + within + 's in the PDF, but simply 1, 2, 3 on the web');
    const existing = theorems.findIndex(t => t.env === env);
    const entry = { env, name, style, series: shared || env, numbered: !m[2] };
    if (existing >= 0) theorems[existing] = entry;
    else theorems.push(entry);
  }
  const latex = theorems.map(t => '\\theoremstyle{' + t.style + '}\\newtheorem' + (t.numbered ? '' : '*') +
    '{' + t.env + '}' + (t.series !== t.env ? '[' + t.series + ']' : '') + '{' + t.name + '}').join('\n');
  return { theorems, latex, warnings };
}

// ----------------------------------------------------------------- labels --

const SECTION_LEVELS = { section: 1, subsection: 2, subsubsection: 3 };

/*
  What each \label names: a figure (or subfigure of one), a table, an
  algorithm, a theorem-like environment with its number, or a section, and
  whether that section is in the appendix. `theorems` comes from
  readTheorems; without it, the class's own are assumed.
*/
function scanLabels(body, theorems) {
  const spans = verbatimSpans(body);
  const labels = {};
  const stack = [];
  const kinds = {};
  for (const t of theorems || readTheorems('').theorems) kinds[t.env] = t;
  const counters = {};
  let inAppendix = false;
  let lastSection = null;
  const re = /\\(begin|end)\s*\{([^}]+)\}|\\(section|subsection|subsubsection)(\*?)|\\appendix\b|\\label\s*\{([^}]*)\}/g;
  let m;
  while ((m = re.exec(body))) {
    if (inSpans(spans, m.index)) continue;
    if (m[1] === 'begin') {
      const env = m[2].replace(/\*$/, '');
      const entry = { env, label: null };
      const theorem = kinds[m[2]];
      if (theorem && theorem.numbered) {
        counters[theorem.series] = (counters[theorem.series] || 0) + 1;
        entry.theorem = { kind: theorem.env, name: theorem.name, number: String(counters[theorem.series]) };
      }
      stack.push(entry);
      continue;
    }
    if (m[1] === 'end') {
      stack.pop();
      continue;
    }
    if (m[3]) {
      lastSection = { level: SECTION_LEVELS[m[3]], numbered: !m[4], appendix: inAppendix };
      continue;
    }
    if (m[0].startsWith('\\appendix')) {
      inAppendix = true;
      continue;
    }
    if (m[5] !== undefined) {
      const label = m[5].trim();
      const envs = stack.map(e => e.env);
      const sub = envs.lastIndexOf('subfigure') > envs.lastIndexOf('figure') ? true : false;
      const theorem = stack.filter(e => e.theorem).pop();
      if (theorem) {
        labels[label] = { kind: 'theorem', name: theorem.theorem.name, number: theorem.theorem.number };
      } else if (envs.includes('algorithm')) {
        labels[label] = { kind: 'algorithm' };
      } else if (envs.includes('figure') || envs.includes('wrapfigure') || envs.includes('subfigure')) {
        const owner = stack.filter(e => ['figure', 'wrapfigure'].includes(e.env)).pop();
        const subEntry = stack.filter(e => e.env === 'subfigure').pop();
        if (sub && subEntry) {
          subEntry.label = label;
          owner.subs = (owner.subs || []).concat(label);
          labels[label] = { kind: 'subfigure', owner };
        } else if (owner) {
          owner.label = label;
          labels[label] = { kind: 'figure' };
        }
      } else if (envs.includes('table')) {
        labels[label] = { kind: 'table' };
      } else if (lastSection) {
        labels[label] = { kind: 'section', appendix: lastSection.appendix, level: lastSection.level };
      } else {
        labels[label] = { kind: 'other' };
      }
    }
  }
  // Subfigures point at their figure's label once it is known.
  for (const [label, info] of Object.entries(labels)) {
    if (info.kind === 'subfigure') {
      const owner = info.owner;
      labels[label] = {
        kind: 'subfigure',
        parent: owner && owner.label,
        letter: String.fromCharCode(97 + (owner && owner.subs ? owner.subs.indexOf(label) : 0)),
      };
    }
  }
  return labels;
}

/* The id a label gets on the web: fig:probe becomes fig-probe. */
function toId(label) {
  return String(label).trim().replace(/[^A-Za-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '');
}

module.exports = {
  closeGroup, readArgs, stripComments, inlineInputs, readSource, findCommands,
  parseKeyValues, readFrontMatter, readMacros, readTheorems, splitRows, numberEquations, scanLabels, toId,
  verbatimSpans, inSpans,
};
