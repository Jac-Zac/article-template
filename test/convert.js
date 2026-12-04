// Copyright 2026 Parallax
//
// Licensed under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License.
// You may obtain a copy of the License at
//
//      http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software
// distributed under the License is distributed on an "AS IS" BASIS,
// WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
// See the License for the specific language governing permissions and
// limitations under the License.

/* The LaTeX converter (convert/): how it reads the preamble, numbers
   equations and resolves references, and a build of the starter article,
   which needs Pandoc (set PANDOC to its path if it is not on the PATH). */

const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");
const expect = require("chai").expect;
const latex = require("../convert/latex");
const { build, renderReference, authorText } = require("../convert/build");

describe("LaTeX converter", function() {
  describe("source", function() {
    it("should drop comments but keep \\% and verbatim text", function() {
      const s = latex.stripComments("50\\% done % a comment\nnext\n\\begin{verbatim}\n% kept\n\\end{verbatim}\n");
      expect(s).to.equal("50\\% done next\n\\begin{verbatim}\n% kept\n\\end{verbatim}\n");
    });

    it("should read authors, affiliations and rows from the preamble", function() {
      const front = latex.readFrontMatter(String.raw`
        \title{A \emph{title}}
        \standfirst{One line.}
        \affiliation{plx}{Parallax}[https://www.parallx.ai/]
        \affiliation{uni}{A University}
        \author[affiliation=plx, core]{Alex Example}
        \author[affiliation={plx, uni}, corresponding=sam@example.com]{Sam Placeholder}
        \authorgroup
        \author[affiliation=uni]{Robin Sample}
        \abstract{An abstract.}
        \github{https://github.com/parallx-ai/article-template}
        \huggingface{https://huggingface.co/parallx-ai}[Models]`);
      expect(front.title).to.equal("A \\emph{title}");
      expect(front.standfirst).to.equal("One line.");
      expect(front.affiliations.plx).to.deep.equal({ name: "Parallax", url: "https://www.parallx.ai/" });
      expect(front.authors.map(a => [a.name, a.affiliations, a.core, a.corresponding, a.email])).to.deep.equal([
        ["Alex Example", ["plx"], true, false, undefined],
        ["Sam Placeholder", ["plx", "uni"], false, true, "sam@example.com"],
        ["Robin Sample", ["uni"], false, false, undefined],
      ]);
      expect(front.authors.map(a => a.newGroup)).to.deep.equal([false, false, true]);
      expect(front.links).to.deep.equal([
        { kind: "github", url: "https://github.com/parallx-ai/article-template", text: undefined },
        { kind: "huggingface", url: "https://huggingface.co/parallx-ai", text: "Models" },
      ]);
    });

    it("should pass the preamble's macros to KaTeX", function() {
      const m = latex.readMacros(String.raw`\newcommand{\probe}{p_W}
        \newcommand{\vect}[1]{\mathbf{#1}}
        \DeclareMathOperator{\softmax}{softmax}
        \DeclareMathOperator*{\argmax}{arg\,max}
        \newcommand{\opt}[2][x]{#1#2}`);
      expect(m.katex).to.deep.equal({
        "\\probe": "p_W", "\\vect": "\\mathbf{#1}",
        "\\softmax": "\\operatorname{softmax}", "\\argmax": "\\operatorname*{arg\\,max}",
      });
      expect(m.unsupported).to.deep.equal(["\\opt"]);
    });
  });

  describe("equations", function() {
    const body = String.raw`Text \\[2pt] more, $$x$$ and \[ y \].
\begin{equation} a = b \label{eq:one} \end{equation}
\begin{align} a &= b \label{eq:two} \\ c &= d \notag \\ e &= f \tag{*} \label{eq:star} \\ g &= h \end{align}
\begin{equation*} z \end{equation*}
\begin{verbatim} \begin{equation} kept \end{equation} \end{verbatim}`;
    const out = latex.numberEquations(body);

    it("should number rows as LaTeX does", function() {
      expect(out.equations.map(e => e.tex)).to.deep.equal([
        "x", "y", "a = b \\tag{1}",
        "\\begin{align*}\na &= b \\tag{2} \\\\\nc &= d \\\\\ne &= f \\tag{*} \\\\\ng &= h \\tag{3}\n\\end{align*}",
        "z",
      ]);
      expect(out.labels).to.deep.equal({
        "eq:one": { kind: "equation", number: "1" },
        "eq:two": { kind: "equation", number: "2" },
        "eq:star": { kind: "equation", number: "*" },
      });
    });

    it("should leave line breaks, verbatim text and starred displays alone", function() {
      expect(out.body).to.contain("Text \\\\[2pt] more");
      expect(out.body).to.contain("\\begin{equation} kept \\end{equation}");
      expect(out.body.match(/\\plxmath\{\d+\}/g)).to.have.length(5);
    });

    it("should give KaTeX every row it can render", function() {
      const katex = require("katex");
      for (const eq of out.equations) {
        expect(() => katex.renderToString(eq.tex, { displayMode: true, throwOnError: true })).not.to.throw();
      }
    });
  });

  describe("references", function() {
    const labels = latex.scanLabels(String.raw`
      \section{Intro}\label{sec:intro}
      \begin{figure}\begin{subfigure}{.5\linewidth}\caption{L}\label{fig:a}\end{subfigure}
        \begin{subfigure}{.5\linewidth}\caption{R}\label{fig:b}\end{subfigure}\caption{Both}\label{fig:ab}\end{figure}
      \begin{table}\caption{T}\label{tab:t}\end{table}
      \appendix
      \section{More}\label{app:more}`);
    const report = { errors: [], warnings: [], error(m) { this.errors.push(m); }, warn(m) { this.warnings.push(m); } };
    Object.assign(labels, { "eq:x": { kind: "equation", number: "4" } });

    it("should know what each label names", function() {
      expect(labels["sec:intro"]).to.include({ kind: "section", appendix: false });
      expect(labels["app:more"]).to.include({ kind: "section", appendix: true });
      expect(labels["fig:ab"]).to.deep.equal({ kind: "figure" });
      expect(labels["fig:b"]).to.deep.equal({ kind: "subfigure", parent: "fig:ab", letter: "b" });
      expect(labels["tab:t"]).to.deep.equal({ kind: "table" });
    });

    it("should name references as cleveref does, with the name inside the link", function() {
      expect(renderReference("cref", "fig:ab", labels, report))
        .to.equal('<a class="fig-ref" data-ref-prefix="Figure&nbsp;" href="#fig-ab"></a>');
      expect(renderReference("cref", "fig:ab,tab:t,app:more", labels, report)).to.equal(
        '<a class="fig-ref" data-ref-prefix="Figure&nbsp;" href="#fig-ab"></a>, ' +
        '<a class="fig-ref" data-ref-prefix="Table&nbsp;" href="#tab-t"></a> and ' +
        '<a class="fig-ref" data-ref-style="plain" data-ref-prefix="Appendix&nbsp;" href="#app-more"></a>');
      expect(renderReference("cref", "fig:ab,fig:c", Object.assign({ "fig:c": { kind: "figure" } }, labels), report)).to.equal(
        '<a class="fig-ref" data-ref-prefix="Figures&nbsp;" href="#fig-ab"></a> and <a class="fig-ref" href="#fig-c"></a>');
      expect(renderReference("cref", "fig:b", labels, report)).to.equal(
        '<a class="fig-ref" data-ref-prefix="Figure&nbsp;" data-ref-suffix="b" href="#fig-ab"></a>');
      expect(renderReference("cref", "sec:intro,app:more", labels, report)).to.equal(
        '<a class="fig-ref" data-ref-style="plain" data-ref-prefix="Section&nbsp;" href="#sec-intro"></a> and ' +
        '<a class="fig-ref" data-ref-style="plain" data-ref-prefix="Appendix&nbsp;" href="#app-more"></a>');
      expect(renderReference("cref", "eq:x", labels, report)).to.equal('<a class="eq-ref" href="#eq-x">Equation&nbsp;(4)</a>');
      expect(renderReference("eqref", "eq:x", labels, report)).to.equal('<a class="eq-ref" href="#eq-x">(4)</a>');
      expect(renderReference("ref", "fig:b", labels, report)).to.equal('<a class="fig-ref" data-ref-suffix="b" href="#fig-ab"></a>');
      expect(report.errors).to.have.length(0);
      renderReference("cref", "fig:missing", labels, report);
      expect(report.errors).to.deep.equal(["reference to a label that does not exist: fig:missing"]);
    });

    it("should name authors in text as natbib does", function() {
      expect(authorText({ author: "Olah, Chris" })).to.equal("Olah");
      expect(authorText({ author: "Chris Olah and Shan Carter" })).to.equal("Olah and Carter");
      expect(authorText({ author: "Olah, Chris and Cammarata, Nick and Schubert, Ludwig" })).to.equal("Olah et al.");
    });
  });

  describe("a short article", function() {
    const pandoc = process.env.PANDOC || "pandoc";
    const it_ = spawnSync(pandoc, ["--version"]).error ? it.skip : it;
    let html, warnings, outDir;

    before(function() {
      if (spawnSync(pandoc, ["--version"]).error) return;
      this.timeout(60000);
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), "plx-one-version-"));
      fs.mkdirSync(path.join(dir, "figures"));
      fs.mkdirSync(path.join(dir, "web"));
      fs.copyFileSync(path.join(__dirname, "..", "latex", "starter", "figures", "selectivity.png"),
        path.join(dir, "figures", "selectivity.png"));
      fs.writeFileSync(path.join(dir, "main.tex"), String.raw`\documentclass{parallax}
\title{One version}
\author{A. Tester}
\abstract{Testing.}
\begin{document}
\maketitle
\begin{figure}
  \includegraphics[width=0.5\linewidth, alt={A chart.}]{figures/selectivity}
  \caption{\webonly{Drag the slider: }\pdfonly{At layer 16, }the text is shaded.}
  \label{fig:x}
\end{figure}
Read \webonly{this }\pdfonly{that }on the web.

A note in the margin.
\marginpar{First note.}

\marginpar{Second note.}

Next paragraph.
\begin{table}
  \plxtablestyle{plain}
  \begin{tabular}{ll}
    \toprule
    A & B \\
    \bottomrule
  \end{tabular}
  \caption{A table.}
  \label{tab:x}
\end{table}
\section*{Acknowledgements}
Thanks to the testers.
\end{document}
`);
      fs.writeFileSync(path.join(dir, "web", "opening.svg"), '<svg xmlns="http://www.w3.org/2000/svg" width="4" height="2"/>');
      fs.writeFileSync(path.join(dir, "web", "article.json"), JSON.stringify({
        source: "..", main: "main.tex", published: "2026-12-02",
        hero: { picture: "opening.svg", alt: "An opening picture.", caption: "Seen from <both> sides." },
      }));
      const result = build(path.join(dir, "web"), path.join(dir, "out"), { templateBase: "../" });
      outDir = path.dirname(result.outFile);
      warnings = result.warnings;
      html = fs.readFileSync(result.outFile, "utf8");
    });

    it_("should warn about a table style it does not know, and keep the default", function() {
      expect(warnings.join("\n")).to.contain("table style it does not know: \\plxtablestyle{plain}");
      expect(html).to.contain('<figure id="tab-x" class="plx-table">');
    });

    it_("should keep \\webonly text with its spaces and drop \\pdfonly text, in captions too", function() {
      expect(html).to.match(/<figcaption>Drag the slider: the text is shaded\.<\/figcaption>/);
      expect(html).to.include("Read this on the web.");
      expect(html).to.not.include("At layer 16");
      expect(html).to.not.include("that");
    });

    it_("should set the opening picture from article.json in the title block", function() {
      expect(html).to.match(/<figure class="plx-hero plx-hero--page">\n<img src="hero\/opening.svg" alt="An opening picture.">\n<figcaption>Seen from &lt;both&gt; sides.<\/figcaption>\n<\/figure>\n<\/d-title>/);
      expect(fs.existsSync(path.join(outDir, "hero", "opening.svg"))).to.equal(true);
    });

    it_("should make margin notes footnotes, marked against the word before", function() {
      expect(html).to.include('<p>A note in the margin.<d-footnote>First note.</d-footnote><d-footnote>Second note.</d-footnote></p>');
      expect(html).to.match(/<p>Next paragraph\.<\/p>/);
      expect(html).to.not.include("<aside>");
    });

    it_("should move the acknowledgements to the closing section", function() {
      expect(html).to.match(/<d-appendix>\s*<h3>Acknowledgements<\/h3>\s*<p>Thanks to the testers\.<\/p>/);
    });
  });

  describe("theorems and algorithms", function() {
    const pandoc = process.env.PANDOC || "pandoc";
    const it_ = spawnSync(pandoc, ["--version"]).error ? it.skip : it;
    let html;

    it("should read the class's theorems and the preamble's own", function() {
      const { theorems, latex: declared, warnings } = latex.readTheorems(String.raw`\newtheorem{claim}[proposition]{Claim}
        \theoremstyle{definition}\newtheorem{fact}{Fact}[section]\newtheorem*{note}{Note}`);
      const byEnv = Object.fromEntries(theorems.map(t => [t.env, t]));
      expect(byEnv.proposition).to.include({ name: "Proposition", style: "plain", series: "proposition" });
      expect(byEnv.definition.style).to.equal("definition");
      expect(byEnv.claim).to.include({ series: "proposition", style: "plain" });
      expect(byEnv.fact.style).to.equal("definition");
      expect(byEnv.note.numbered).to.equal(false);
      expect(declared).to.include(String.raw`\newtheorem{claim}[proposition]{Claim}`);
      expect(warnings).to.have.length(1);
      const labels = latex.scanLabels(String.raw`\begin{proposition}\label{p}x\end{proposition}
        \begin{claim}\label{c}y\end{claim}\begin{definition}\label{d}z\end{definition}
        \begin{algorithm}\caption{A}\label{a}\end{algorithm}`, theorems);
      expect(labels).to.deep.equal({
        p: { kind: "theorem", name: "Proposition", number: "1" },
        c: { kind: "theorem", name: "Claim", number: "2" },
        d: { kind: "theorem", name: "Definition", number: "1" },
        a: { kind: "algorithm" },
      });
    });

    before(function() {
      if (spawnSync(pandoc, ["--version"]).error) return;
      this.timeout(60000);
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), "plx-theorems-"));
      fs.mkdirSync(path.join(dir, "web"));
      fs.writeFileSync(path.join(dir, "main.tex"), String.raw`\documentclass{parallax}
\title{Theorems}
\author{A. Tester}
\abstract{Testing.}
\begin{document}
\maketitle
\begin{definition}[Selectivity]\label{def:sel}
The selectivity at layer $\ell$.
\end{definition}
\begin{proposition}\label{prop:bound}
It is at most one half.
\end{proposition}
\begin{proof}
By \cref{def:sel}.
\end{proof}
See \cref{def:sel,prop:bound} and \cref{alg:probe}.
\begin{algorithm}
  \caption{Training a probe}
  \label{alg:probe}
  \begin{algorithmic}[1]
    \Require labels $y$
    \For{$t = 1, \dots, T$}
      \If{$t > 1$}
        \State $W \gets W - \eta g$ \Comment{a step}
      \EndIf
    \EndFor
    \State \Return $W$
  \end{algorithmic}
\end{algorithm}
\end{document}
`);
      fs.writeFileSync(path.join(dir, "web", "article.json"),
        JSON.stringify({ source: "..", main: "main.tex", published: "2026-12-02" }));
      html = fs.readFileSync(build(path.join(dir, "web"), path.join(dir, "out"), { templateBase: "../" }).outFile, "utf8");
    });

    it_("should number and label theorems, and close proofs with a square", function() {
      expect(html).to.match(/<div id="def-sel" class="definition plx-theorem">\s*<p><strong>Definition 1<\/strong> \(Selectivity\)\. The selectivity/);
      expect(html).to.match(/<div id="prop-bound" class="proposition plx-theorem">\s*<p><strong>Proposition 1\.<\/strong> <em>It is at most one half\.<\/em>/);
      expect(html).to.match(/<div class="proof plx-proof">\s*<p><em>Proof\.<\/em> By <a class="thm-ref" href="#def-sel">Definition&nbsp;1<\/a>\.<span class="plx-qed" aria-hidden="true">/);
    });

    it_("should name theorems and algorithms in references", function() {
      expect(html).to.include('See <a class="thm-ref" href="#def-sel">Definition&nbsp;1</a> and ' +
        '<a class="thm-ref" href="#prop-bound">Proposition&nbsp;1</a> and ' +
        '<a class="fig-ref" data-ref-prefix="Algorithm&nbsp;" href="#alg-probe">');
    });

    it_("should set an algorithm's pseudocode as numbered, indented lines under its caption", function() {
      const figure = html.match(/<figure class="plx-algorithm" id="alg-probe">[\s\S]*?<\/figure>/)[0];
      expect(figure).to.match(/^<figure class="plx-algorithm" id="alg-probe"><figcaption>(<span class="fig-num">Algorithm 1: <\/span>)?Training a probe<\/figcaption>/);
      const lines = figure.match(/<div class="plx-pseudocode__line"[^>]*>[\s\S]*?<\/div>/g);
      const numbers = lines.map(l => l.match(/__number">(\d*)</)[1]);
      const indents = lines.map(l => l.match(/--plx-indent: (\d+)/)[1]);
      expect(numbers).to.deep.equal(["", "1", "2", "3", "4", "5", "6"]);
      expect(indents).to.deep.equal(["0", "0", "1", "2", "1", "0", "0"]);
      expect(lines[1]).to.include("<b>for</b>");
      expect(lines[3]).to.include('<span class="plx-pseudocode__comment">a step</span>');
      expect(lines[4]).to.include("<b>end if</b>");
    });
  });

  describe("the starter article", function() {
    const pandoc = process.env.PANDOC || "pandoc";
    const available = !spawnSync(pandoc, ["--version"]).error;
    const it_ = available ? it : it.skip;
    let result;
    let html;

    before(function() {
      if (!available) return;
      this.timeout(60000);
      const out = fs.mkdtempSync(path.join(os.tmpdir(), "plx-starter-"));
      result = build(path.join(__dirname, "..", "latex", "starter-web"), out, { templateBase: "../" });
      html = fs.readFileSync(result.outFile, "utf8");
    });

    it_("should build without errors", function() {
      expect(result.errors).to.deep.equal([]);
    });

    it_("should keep the figures, their widths and web versions", function() {
      expect(html).to.contain('<figure id="fig-probe" class="l-page">');
      expect(html).to.contain('<figure id="fig-explorer" class="l-page">\n<div id="probe-explorer"></div>');
      expect(html).to.contain('<figure id="fig-lens" class="l-body-outset">');
      expect(html).to.contain('<svg class="parallax-diagram"');
      expect(html).to.match(/<figure id="tab-probe" class="plx-table plx-table-booktabs"><div class="plx-table-scroll"><table[\s\S]*?<\/table><\/div>\s*<figcaption>Example data/);
    });

    it_("should keep a narrower figure's width, in the text column only", function() {
      expect(html).to.match(/<figure id="fig-selectivity">\s*<img src="figures\/selectivity.png" alt="[^"]+" style="width: 55%">/);
      expect(html).to.match(/<figure id="fig-probe" class="l-page">\s*<img src="figures\/probe-light.png" alt="[^"]+">/);
    });

    it_("should widen a table* and keep a header of two rows", function() {
      const table = html.match(/<figure id="tab-models" class="plx-table l-page">([\s\S]*?)<\/figure>/)[1];
      const head = table.match(/<thead>([\s\S]*?)<\/thead>/)[1];
      expect(head.match(/<tr>/g)).to.have.length(2);
      expect(head).to.contain('<th colspan="4" style="text-align: center;">Probe accuracy at depth (%)</th>');
      expect(head).to.contain('<th style="text-align: left;">Model</th>');
      expect(table).not.to.contain("4-7");
      expect(table.match(/<tbody>([\s\S]*?)<\/tbody>/)[1].match(/<tr>/g)).to.have.length(5);
    });

    it_("should turn \\tablesection into section rows and mark the best results", function() {
      const table = html.match(/<figure id="tab-models"[^>]*>([\s\S]*?)<\/figure>/)[1];
      expect(table.match(/<tr class="plx-table-section"><th colspan="10" scope="rowgroup"><span class="plx-table-section__label">[^<]+<\/span><\/th><\/tr>/g)).to.have.length(2);
      expect(table).to.contain('<span class="plx-table-section__label">Larger models</span>');
      expect(table.match(/<mark class="plx-best">/g)).to.have.length(5);
      expect(table.match(/<mark class="plx-secondbest">/g)).to.have.length(5);
      expect(table).to.contain('<mark class="plx-best">91.2</mark>');
    });

    it_("should put a card under the title for each card in article.json", function() {
      const cards = html.match(/<d-section-cards>([\s\S]*?)<\/d-section-cards>/)[1];
      expect(cards.match(/<a href="#[^"]+">/g)).to.deep.equal([
        '<a href="#sec-page">', '<a href="#sec-figures">', '<a href="#sec-notes">', '<a href="#sec-code">', '<a href="#sec-publishing">',
      ]);
      expect(cards).to.contain('<img src="cards/notes.svg" alt="">Notes and citations</a>');
      expect(fs.existsSync(path.join(path.dirname(result.outFile), "cards", "page.svg"))).to.equal(true);
      expect(html.indexOf("<d-section-cards>")).to.be.below(html.indexOf("<d-byline>"));
    });

    it_("should number equations and point references at them", function() {
      expect(html).to.contain('<span id="eq-loss" class="eq-anchor"></span><d-math block="">');
      expect(html).to.contain("\\tag{1}");
      expect(html).to.contain('<a class="eq-ref" href="#eq-loss">(1)</a>');
    });

    it_("should give Table 1 the booktabs style on the web, and Table 2 the default", function() {
      expect(html).to.contain('<figure id="tab-probe" class="plx-table plx-table-booktabs">');
      expect(html).to.contain('<figure id="tab-models" class="plx-table l-page">');
      expect(result.warnings.join("\n")).not.to.contain("plxtablestyle");
    });

    it_("should mark the appendix", function() {
      expect(html).to.contain('<h2 id="app-convert" appendix="">');
    });

    it_("should label the abstract", function() {
      expect(html).to.match(/<div class="plx-abstract" role="region" aria-labelledby="plx-abstract-label">\s*<div class="plx-abstract__label" id="plx-abstract-label">Abstract<\/div>\s*<p>This project is a starting template/);
    });

    it_("should link the code and models, but not the page itself, with icons", function() {
      const links = html.match(/<p class="plx-links">([\s\S]*?)<\/p>/)[1];
      expect(links).to.contain('<a class="plx-link" href="https://github.com/parallx-ai/article-template"><svg class="plx-link__icon"');
      expect(links).to.contain("<span>github.com/parallx-ai/article-template</span>");
      expect(links).to.contain("<span>Example models</span>");
      expect(links).not.to.contain("writing-for-parallax");
    });

    it_("should write the byline from the authors", function() {
      const json = JSON.parse(html.match(/<script type="text\/json">([\s\S]*?)<\/script>/)[1]);
      expect(json.authors).to.have.length(10);
      expect(json.authors.map(a => a.author).slice(0, 3)).to.deep.equal(["Alex Example", "Sam Placeholder", "Robin Sample"]);
      expect(json.authors[1]).to.include({ core: true, corresponding: true, email: "sam@example.com" });
      expect(json.authors[9]).to.include({ author: "Priya Mockup", corresponding: true, email: "priya@example.com" });
      expect(json.authors[4].affiliations.map(a => a.name)).to.deep.equal(["A University", "A Research Lab"]);
      expect(json.authors.map((a, i) => a.newGroup ? i : null).filter(i => i !== null)).to.deep.equal([3, 9]);
      expect(json.katex.macros).to.deep.equal({ "\\probe": "p_W", "\\softmax": "\\operatorname{softmax}" });
    });
  });
});
