# Parallax publication template

The template for research articles on [parallx.ai](https://www.parallx.ai). It is a fork of the [Distill template](https://github.com/distillpub/template) that looks like the website: its header and footer, Inter and the site's display serif, and the cream, ink and gold palette. The running text is set in STIX Two Text, 17.5px, in a column that keeps its width (650px) until the screen is too narrow for it.

An article is written once, in LaTeX on Overleaf, and becomes both a PDF (for arXiv) and a web page at `parallx.ai/research/<slug>/` whose figures can be interactive. Text only ever moves one way: from Overleaf to the web.

## Creating a new article

1. **Start the LaTeX project.** [Open the starter in Overleaf](https://www.overleaf.com/docs?snip_uri=https%3A%2F%2Fgithub.com%2Fparallx-ai%2Farticle-template%2Freleases%2Flatest%2Fdownload%2Fparallax-overleaf-starter.zip&engine=pdflatex), which creates a new project from it, or download [`parallax-overleaf-starter.zip`](https://github.com/parallx-ai/article-template/releases/latest/download/parallax-overleaf-starter.zip) and upload it in Overleaf with *New Project → Upload Project*. Both links give the starter of the latest release; each release (a tag such as `parallax-v1.0.0`) keeps its own. Its `main.tex` is the authors' guide: it describes every feature by using it, so read its PDF, then replace its text with yours. Share the project with your co-authors. It compiles with pdfLaTeX, so arXiv accepts it as it is.
2. **Make the article's web folder** in the website repository, `research/<slug>/`, starting from `latex/starter-web/`:

   ```
   research/<slug>/
     article.json   {"main": "main.tex", "published": "2026-11-23", "url": "https://www.parallx.ai/research/<slug>/"}
     source/        the Overleaf project, as downloaded (never edited by hand)
     figures/       optional web versions of figures
     cards/         pictures for the section cards listed in article.json
     hero/          optional opening picture (an image or a GIF) listed in article.json
     data/          files those figures load
     head.html      optional styles and scripts for the page's <head>
   ```

   To open the web page with picture cards linking to its sections, list them in `article.json`: `"cards": [{"section": "sec:results", "picture": "cards/results.svg"}]`, with an optional `"text"` in place of the section's title. They are the web version's own: the PDF has none.

   To open it with a picture under the title instead, or above the cards, add `"hero": {"picture": "hero/intro.gif", "alt": "What it shows"}`. The picture can be a GIF or any other image (SVG, PNG, JPEG, WebP), or a short MP4 or WebM video, which plays muted in a loop. It takes an optional `"caption"`, a `"width"` of `"text"`, `"page"` (the default) or `"screen"`, and a `"still"` image shown instead of a GIF to readers who ask for reduced motion (a video then waits for its controls). Like the cards, it is the web version's own.

   Fill `source/` from Overleaf (*Menu → Download → Source*, unzipped) or with Overleaf's Git integration.
3. **Add web versions of figures** where the web can do better than the PDF. For `\includegraphics{figures/probe}`, a `figures/probe.html` fragment (drawn with [`figures.v1.js`](#interactive-figures)) or a `figures/probe.png` in the web folder replaces the PDF's image on the page. Figures without one use the project's image.
4. **Build and preview.** From a checkout of this repository, with [Pandoc](https://pandoc.org) (tested with 3.9 and 3.14) and Poppler (`pdftocairo`) installed:

   ```bash
   npm run article -- build path/to/research/<slug> --out dist/<slug> --template-base ../
   npm run dev   # then open http://localhost:8088/<slug>/
   ```

   The build checks every formula, citation, reference and figure, and names any LaTeX it cannot convert (TikZ, say). Errors fail the build, but the page is still written so that you can look at it.

   For live preview, run `npm ci` once with Node.js 18.3 or newer and start the viewer.

   ```bash
   npm run preview -- path/to/research/my-article --open
   ```

   The preview rebuilds on local saves and shows the last successful build. To preview the text from Overleaf, set `overleaf` in `article.json` to the project ID and configure [Git authentication](https://docs.overleaf.com/integrations-and-add-ons/git-integration-and-github-synchronization/git-integration/git-integration-authentication-tokens) with a credential helper. Use `--source <folder>` to preview a local copy. Refresh `source/` before publishing.

5. **Publish.** Submit the Overleaf project to arXiv for the PDF. Publish the built folder at `parallx.ai/research/<slug>/`, with this template's `dist/` served at `/template/` (the default `--template-base`).

To change the article later, edit it in Overleaf, replace `source/` with a fresh download and build again. Web-only content (figure versions, data, `head.html`) is edited in the web folder.

### What the class adds to ordinary LaTeX

- `\standfirst{…}` under the title; `\documentclass[nostandfirst]{parallax}` leaves it out of the PDF and keeps it on the web. Under the abstract: `\website{url}`, `\github`, `\huggingface`, `\arxiv` and `\resource`, each taking an optional `[text]` and drawn with a gold icon.
- `\affiliation{key}{Name}[url]` and `\author[affiliation=key, core, corresponding=email]{Name}` for the byline; `\authorgroup` between two `\author` starts a new group of authors, on a new line after a small space, in both versions.
- `\plxlayout{outset|page|screen}` in a figure or table sets its width on the web (`figure*` and `table*` are `page`). In the PDF both stay within the text.
- In tables, `\best{…}` and `\secondbest{…}` shade the best result and the second best in gold (the best in bold), and `\tablesection{n}{Label}` starts a group of rows on a tinted band across `n` columns. Both versions draw them; on the web, tables follow the evaluation tables of thinkingmachines.ai, and a table wider than the screen scrolls with its labels kept in view.
- The `callout` environment, `\model{…}` and `\dataset{…}` chips, and `\webonly{…}` / `\pdfonly{…}` for text in one version only, captions included: an interactive figure's caption can say how to use it on the web and what its screenshot shows in the PDF.
- `\plxspan{id}{text}` marks text that an interactive figure can update.
- Definitions, propositions and proofs: `theorem`, `proposition`, `lemma` and `corollary` (in italic), `definition`, `example` and `remark` (upright), each numbered on its own, and `proof`. `\newtheorem` adds others, and both versions number and name them alike.
- Algorithms: pseudocode written with `algpseudocode` in an `algorithm` float, captioned above; `\begin{algorithmic}[1]` numbers the lines in both versions. On the web, pseudocode converts only inside the float.

Everything else is standard: `\cite`/`\citep`/`\citet` with a `.bib`, `\cref`/`\eqref`, `\href`/`\url`, `equation`/`align`, `figure`/`subfigure`, `table`/`tabular` (with `booktabs` rules, `\multicolumn` and headers of several rows), `lstlisting`, `\footnote`, `\appendix` and `\section*{Acknowledgements}`. Figures, tables, sections, appendices, equations, theorems and algorithms get the same numbers in both versions; on the web a reference's name is part of its link ("Figure 2"). Give every image a description with `\includegraphics[alt={…}]`: the sync warns about images without one.

Articles follow the Parallax house style: British English, and sentence case for headings, captions, chart titles and table headers. Charts are made with [plxviz](https://github.com/parallx-ai/plxviz); the scripts in `examples/` draw the starter's. A figure at the width of the text keeps a narrower `\includegraphics` width on the web, as a share of the column.

## Writing an article in HTML

Articles can also be written straight in HTML, the Distill way, with one script, JSON front matter and the `<d-*>` elements of the [Distill guide](https://distill.pub/guide/). Start from `examples/index.html`, which uses every element (open it with `npm run dev`). `examples/kitchen-sink.html` is the upstream demo. The Parallax additions:

- **Front matter**: also accepts `url`, `doi`, `journal`, `githubPath` (links the source from the "Reuse" section) and `license`. Authors can be marked `"core": true` (*) and `"corresponding": true` with an `"email"` (†), and `"newGroup": true` starts a new group of authors in the byline.
- **Structure**: `h2`–`h4` are numbered and linked. `<h2 appendix>` starts lettered appendices, and `no-toc` leaves a heading unnumbered. `<d-toc></d-toc>` adds the contents: in the left margin beside the start of the article where there is room, then folded into a card in the top left corner that names the section being read and opens the full list. `<d-section-cards>` adds picture cards linking to sections, and a `<figure class="plx-hero">` in `<d-title>` an opening picture above them.
- **References**: an empty `<a class="fig-ref" href="#fig-id"></a>` becomes the figure's or table's number, or "§2.1" for a section. A name written just before it (`Figure <a class="fig-ref" …>`, or `Section`, `Table`, `Appendix`…) moves into the link, which then reads "Figure 2" or "Section 2.1"; `data-ref-prefix` and `data-ref-suffix` set the words around the number by hand.
- **Footnotes**: `<d-footnote>` notes are listed at the end of the article and, on screens 1150px and wider, also set in the right margin beside their marks; a note longer than six lines unrolls while pointed at. On narrower screens the mark shows the note on hover or tap.
- **Tables**: `<mark class="plx-best">` and `<mark class="plx-secondbest">` shade results in gold, and a `<tr class="plx-table-section">` holding one `<th colspan>` starts a group of rows.

## Interactive figures

`figures.v1.js` is an optional toolkit, loaded after the template from the same folder. It defines `plx` (and `d3`), and draws in [plxviz](https://github.com/parallx-ai/plxviz)'s colours:

```html
<figure id="fig-layers"><div id="layers"></div><figcaption>Accuracy by layer.</figcaption></figure>
<script>
  const chosen = plx.state({ layer: 16 });
  plx.figure("#layers", async (mount, context) => {
    const rows = await plx.load("data/probe.parquet");
    const c = plx.chart(mount, { height: 280 });
    plx.axes(c, { xLabel: "Layer", yLabel: "Accuracy", yFormat: ".0%" });
    context.watch(chosen, ({ layer }) => { /* move a marker */ });
  });
</script>
```

It covers:
- **Drawing**: `plx.figure` draws when the figure comes into view and redraws when its width changes.
- **Charts**: charts, axes, error bars and colour bars.
- **Colours**: plxviz's colours and heatmap scales.
- **Reading**: tooltips and hover readouts.
- **Controls**: shared state, with sliders, toggles and numbers that readers drag within a sentence.
- **Data**: readers for JSON, CSV, NumPy and Parquet files.
- **Model text**: text shaded token by token, and ranked top-k token lists.

The functions are described in `src/figures/`, and Figures 3 and 4 of `examples/index.html` use most of them. Changes that could break published figures go into a new `figures.v2.js`.

## Developing the template

```bash
npm ci
npm run dev      # watches src/ and serves dist/ and examples/ on http://localhost:8088
npm run build    # builds dist/: template.v2.js, figures.v1.js, fonts/ and katex/
npm test         # the converter's tests need Pandoc
npm run starter  # zips latex/starter/ into dist/ for Overleaf
```

- **Releasing**: tag a version and push the tag (`git tag -a parallax-v1.1.0 -m "…" && git push origin parallax-v1.1.0`). Parallax's versions are tagged `parallax-v*`; the `v0.x` and `v2.x` tags are Distill's, from before the fork. The *Release the Overleaf starter* workflow builds the starter zip and attaches it to that tag's GitHub Release, which the links above then serve.

- **Deploying**: serve `dist/` as one folder. The template loads Inter and KaTeX from it, so no font or maths service is contacted; only the polyfills for very old browsers still come from distill.pub.
- **Brand**: colours and fonts are CSS properties in `src/styles/parallax-tokens.css` (`--plx-*`, mirrored from the website's `global.css`), and articles can use them too. Names, links and logos are in `src/distill-components/parallax-brand.js`; keep them in sync with the website's `SiteNav.astro` and `SiteFooter.astro`. One departure from the website: link text uses a darker gold, `#896600`, to reach WCAG AA contrast on cream.
- **Chart palette**: `src/figures/palette.json` is a copy of plxviz's. Update it with `node bin/sync-palette.js path/to/plxviz` and rebuild; the tests check the colours against plxviz's reference values.
- **Converter**: the converter lives in `convert/` (Pandoc with a Lua filter, then Node) and its command is `bin/plx-article.js`.

## Licences

The code is the Distill template's, under the [Apache License 2.0](LICENSE); files changed for Parallax say so in their headers. Inter and STIX Two Text are under the SIL Open Font License, KaTeX under MIT, and `figures.v1.js` bundles d3 (ISC, d3-ease BSD-3-Clause) and hyparquet (MIT), with their licences at the end of the file. `latex/starter/parallax.cls` adapts the Goodfire paper template distributed with arXiv:2611.23112 under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/); its header lists the changes. The Parallax name, wordmark and mark in `src/assets/parallax/` belong to Parallax and are not covered by the Apache License.
