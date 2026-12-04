% parallax.cls: the Parallax paper class, version 1.0 (2026-11-23).
%
% Adapted from goodfire.cls and goodfire.sty, the Goodfire paper template
% distributed with "Large-scale Neuron Community Discovery Reveals
% Neuron-Sparse Behaviors in Language Models" (Shilov, Fel, Haklay, Bushnaq
% and Lewis, arXiv:2611.23112, 2026) under the Creative Commons Attribution 4.0
% licence, https://creativecommons.org/licenses/by/4.0/.
%
% Changes from the original: the running text set as in the NeurIPS style
% (Times at 10/11pt on a 5.5 by 9 inch text block, paragraphs separated by
% space), with Inter and TeX Gyre Pagella for the brand and Cabin kept for
% the abstract and links; Parallax colours and logos; A4 paper; authors and
% affiliations declared one at a time, so that the website converter can
% read them; a standfirst; links with icons instead of metadata rows; margin
% notes set as footnotes; one callout box instead of three; commands for the
% web version (\plxspan, \plxlayout, \plxtablestyle, \webonly, \pdfonly);
% the Silico mark and other Goodfire-specific commands removed.
%
% The GitHub, Hugging Face and arXiv icons in parallax-assets/ come from
% Simple Icons (CC0); the globe and link icons are Parallax's own.
%
% The Parallax name, wordmark and mark in parallax-assets/ belong to Parallax
% and are not covered by the licence above.
%
% Compiles with pdfLaTeX, as arXiv requires. See main.tex for how to use it.

\NeedsTeXFormat{LaTeX2e}
\ProvidesClass{parallax}[2026/11/23 v1.0 Parallax papers]

% Options: letterpaper for US letter paper (A4 otherwise); nostandfirst to
% leave the standfirst out of the PDF, while the web page keeps it.
\def\plx@paper{a4paper}
\newif\ifplx@showstandfirst
\plx@showstandfirsttrue
\DeclareOption{letterpaper}{\def\plx@paper{letterpaper}}
\DeclareOption{standfirst}{\plx@showstandfirsttrue}
\DeclareOption{nostandfirst}{\plx@showstandfirstfalse}
\DeclareOption*{\PassOptionsToClass{\CurrentOption}{article}}
\ProcessOptions\relax
\LoadClass{article}

\RequirePackage[utf8]{inputenc}
\RequirePackage[T1]{fontenc}
\RequirePackage{textcomp}
% The NeurIPS text block, 5.5 by 9 inches, centred on the page.
\RequirePackage[\plx@paper, textwidth=5.5in, textheight=9in, centering,
  headheight=15pt, headsep=0.3in, footskip=0.45in]{geometry}
\RequirePackage{setspace}
\RequirePackage{graphicx}
\graphicspath{{./}{figures/}}

% ---------------------------------------------------------------- fonts --
% Running text as in the NeurIPS style: Times at 10pt on 11pt, beside
% Computer Modern maths; captions are set in it too. Inter, the website's text
% face, sets the authors and affiliations of the title panel; Cabin, as in the
% Goodfire template, its abstract and links; TeX Gyre Pagella (a Palatino,
% close to the website's display serif) the title, the standfirst and the
% headings; Inconsolata the code. Cabin is chosen by name, without its
% package, which would make it the sans serif in place of Inter.
% Proportional figures: the default tabular ones give hyphens a figure's width.
\RequirePackage[proportional]{inter}
\renewcommand{\rmdefault}{ptm}
\renewcommand{\familydefault}{\rmdefault}
\RequirePackage[scaled=0.95, varqu, var0]{inconsolata}
\RequirePackage{anyfontsize}
\newcommand{\plxdisplay}{\fontfamily{qpl}\selectfont}
\newcommand{\plxcabin}{\fontfamily{Cabin-TLF}\selectfont}

\renewcommand{\normalsize}{%
  \@setfontsize\normalsize\@xpt\@xipt
  \abovedisplayskip 7\p@ \@plus 2\p@ \@minus 5\p@
  \abovedisplayshortskip \z@ \@plus 3\p@
  \belowdisplayskip \abovedisplayskip
  \belowdisplayshortskip 4\p@ \@plus 3\p@ \@minus 3\p@
}
\normalsize
\renewcommand{\small}{\@setfontsize\small\@ixpt\@xpt}
\renewcommand{\footnotesize}{\@setfontsize\footnotesize\@ixpt\@xpt}
\renewcommand{\scriptsize}{\@setfontsize\scriptsize\@viipt\@viiipt}
\renewcommand{\tiny}{\@setfontsize\tiny\@vipt\@viipt}
\renewcommand{\large}{\@setfontsize\large\@xiipt{14}}
\renewcommand{\Large}{\@setfontsize\Large\@xivpt{16}}
\renewcommand{\LARGE}{\@setfontsize\LARGE\@xviipt{20}}
\renewcommand{\huge}{\@setfontsize\huge\@xxpt{23}}
\renewcommand{\Huge}{\@setfontsize\Huge\@xxvpt{28}}

% Paragraphs separated by space, not indented, as in NeurIPS papers and on
% the website.
\setlength{\parindent}{0pt}
\setlength{\parskip}{5.5pt}

% --------------------------------------------------------------- colours --
\RequirePackage[table]{xcolor}
\definecolor{plxink}{HTML}{111411}
\definecolor{plxink1}{HTML}{303631}
\definecolor{plxink2}{HTML}{606A63}
\definecolor{plxink3}{HTML}{88918B}
\definecolor{plxrule}{HTML}{CFD6D0}
\definecolor{plxcream}{HTML}{F4F1EA}
\definecolor{plxcard}{HTML}{FBF8F0}
\definecolor{plxgold}{HTML}{C89A2A}
\definecolor{plxgolddeep}{HTML}{A37F1F}
\definecolor{plxgoldink}{HTML}{896600}
\definecolor{plxgoldsoft}{HTML}{E8C97A}
\definecolor{plxgoldtint}{HTML}{FBF5E7}
\definecolor{plxmodelbg}{HTML}{F4EBD6}
\definecolor{plxdatabg}{HTML}{E9EDE8}
% Tables: the best result and the second best, and the band of a section row
% (as on the web, mixed here on white paper).
\definecolor{plxbest}{HTML}{EED69B}
\definecolor{plxsecondbest}{HTML}{F8EFD7}
\definecolor{plxtablesection}{HTML}{F0EFEC}
\AtBeginDocument{\color{plxink}}

% -------------------------------------------------------------- packages --
\RequirePackage{mathtools,amssymb,amsfonts,amsthm,bm}
\RequirePackage{subcaption,float}
\RequirePackage{booktabs,multirow}

% \best{x} and \secondbest{x}: the best result and the second best, shading
% their cell in a table (the best also in bold), or marking them in a line
% of text such as a caption. \tablesection{n}{Label}: a row across n columns
% on a tinted band, starting a group of rows; write \\ after it.
\def\plx@tabulars{,tabular,tabular*,tabularx,longtable,array,}
\newcommand{\plx@shade}[2]{%
  \edef\plx@test{\noexpand\in@{,\@currenvir,}{\plx@tabulars}}\plx@test
  \ifin@\cellcolor{#1}#2\else{\setlength{\fboxsep}{1.5pt}\colorbox{#1}{#2}}\fi}
\DeclareRobustCommand{\best}[1]{\plx@shade{plxbest}{\textbf{#1}}}
\DeclareRobustCommand{\secondbest}[1]{\plx@shade{plxsecondbest}{#1}}
\newcommand{\tablesection}[2]{\rowcolor{plxtablesection}\multicolumn{#1}{l}{\textbf{#2}}}
\RequirePackage{enumitem}
\RequirePackage[most]{tcolorbox}
\RequirePackage{etoolbox}
\RequirePackage{xspace}
\RequirePackage[expansion=true]{microtype}
\RequirePackage[round]{natbib}
% Figures and tables of the body are set before the references, so none
% floats into them or past them into the appendix.
\RequirePackage{placeins}
\AtBeginDocument{\pretocmd{\bibliography}{\FloatBarrier}{}{}}
\RequirePackage{hyperref}
\RequirePackage[capitalize,nameinlink]{cleveref}
\RequirePackage{titlesec}
\RequirePackage{fancyhdr}
\RequirePackage{listings}
\RequirePackage{xstring}

\crefname{figure}{Figure}{Figures}
\crefname{table}{Table}{Tables}
\crefname{equation}{Equation}{Equations}
\crefname{appendix}{Appendix}{Appendices}
\urlstyle{same}

% Definitions, propositions and proofs (amsthm), after cleveref so that
% \cref names them. Theorems, propositions, lemmas and corollaries are set in
% italic; definitions, examples and remarks upright. Each kind is numbered on
% its own, as the website converter numbers them; proofs end with a square.
\theoremstyle{plain}
\newtheorem{theorem}{Theorem}
\newtheorem{proposition}{Proposition}
\newtheorem{lemma}{Lemma}
\newtheorem{corollary}{Corollary}
\theoremstyle{definition}
\newtheorem{definition}{Definition}
\newtheorem{example}{Example}
\theoremstyle{remark}
\newtheorem{remark}{Remark}
\theoremstyle{plain}

% Algorithms: pseudocode written with algpseudocode's commands (\State, \If,
% \For, \Function, ...) in an algorithm float, captioned above between
% rules; \begin{algorithmic}[1] numbers its lines.
\RequirePackage{algorithm}
\RequirePackage{algpseudocode}
\crefname{algorithm}{Algorithm}{Algorithms}
\apptocmd{\appendix}{\crefalias{section}{appendix}\crefalias{subsection}{appendix}}{}{}

\hypersetup{
  colorlinks,
  linkcolor=plxgoldink,
  citecolor=plxgoldink,
  urlcolor=plxgoldink,
  breaklinks=true,
}

\setlist{itemsep=1.5pt, parsep=1.5pt, topsep=3pt, partopsep=0pt, leftmargin=1.5em}
\setlist[itemize]{label={\color{plxgold}\textbullet}}
\setlist[enumerate]{label={\color{plxink2}\arabic*.}}

% Captions in the running text's font; tables, like figures, are captioned
% below, wherever \caption is written (the float package places it).
\RequirePackage{float}
\floatstyle{plain}
\restylefloat{table}
\captionsetup{font=normalsize, labelfont=bf, labelsep=colon}
\captionsetup[table]{position=below}
\captionsetup[wrapfigure]{margin=12pt}

% Code: a pale panel, as inline code on the website.
\lstset{
  basicstyle=\ttfamily\small,
  backgroundcolor=\color{plxcard},
  frame=single, rulecolor=\color{plxrule}, framerule=0.4pt,
  xleftmargin=0.5em, xrightmargin=0.5em, aboveskip=0.8em, belowskip=0.8em,
  keywordstyle=\color{plxgoldink}\bfseries,
  commentstyle=\color{plxink2},
  stringstyle=\color{plxink1},
  showstringspaces=false, columns=fullflexible, keepspaces=true,
  breaklines=true,
}

% Listings stay on one page: one that does not fit in the space left moves to
% the next page whole, taking the end of the sentence that introduces it, as
% LaTeX does for displayed equations. A listing longer than a page still
% breaks. The listing is set in a box first, and the space listings puts
% above and below it is moved outside the box, so that the spacing is as in
% the running text.
\newbox\plx@listing
\newskip\plx@listingbelow
\newif\ifplx@keeplisting
\BeforeBeginEnvironment{lstlisting}{%
  \plx@keeplistingfalse
  \if@inlabel\else\par\ifvmode\plx@keeplistingtrue\fi\fi
  \ifplx@keeplisting
    \penalty\@M
    \vspace{\lst@aboveskip}%
    \edef\plx@prevdepth{\the\prevdepth}%
    \setbox\plx@listing\vbox\bgroup
      \prevdepth\plx@prevdepth\relax
      \let\lst@aboveskip\z@
  \fi}
\AfterEndEnvironment{lstlisting}{%
  \ifplx@keeplisting
      \xdef\plx@prevdepth{\the\prevdepth}%
      \unskip
      \global\plx@listingbelow\lastskip
      \unskip
      \unpenalty
    \egroup
    \nointerlineskip
    \ifdim\dimexpr\ht\plx@listing+\dp\plx@listing\relax>\textheight
      \unvbox\plx@listing
    \else
      \box\plx@listing
    \fi
    \prevdepth\plx@prevdepth\relax
    \penalty-50
    \vspace{\plx@listingbelow}%
  \fi}

% Margin notes are footnotes, in the PDF and on the web (where every footnote
% is also set in the margin).
\renewcommand{\marginpar}[2][]{\unskip\footnote{#2}}
\providecommand{\marginnote}{}
\renewcommand{\marginnote}[2][]{\unskip\footnote{#2}}

% Quotations: a light gold panel with a gold bar down its side, as on the
% website.
\renewenvironment{quote}
  {\begin{tcolorbox}[enhanced, breakable, frame hidden, colback=plxgoldtint,
     arc=3pt, sharp corners=west, boxrule=0pt, boxsep=0pt,
     borderline west={2.2pt}{0pt}{plxgold},
     left=0.9em, right=0.9em, top=0.55em, bottom=0.55em,
     before skip=4pt, after skip=8pt]\color{plxink1}}
  {\end{tcolorbox}}

% ------------------------------------------------------------- headings --
% Sections and subsections share one size; numbering tells them apart.
\titleformat{\section}
  {\plxdisplay\fontsize{13.5pt}{17pt}\selectfont\color{plxink}}
  {\color{plxink2}\thesection}{0.6em}{}
\titleformat{\subsection}
  {\plxdisplay\fontsize{13.5pt}{17pt}\selectfont\color{plxink}}
  {\color{plxink2}\thesubsection}{0.6em}{}
\titleformat{\subsubsection}
  {\normalsize\bfseries\color{plxink}}
  {\color{plxink2}\thesubsubsection}{0.6em}{}
\titleformat{\paragraph}[runin]
  {\normalsize\bfseries\color{plxink}}{}{0pt}{}
\titlespacing*{\section}{0pt}{2.2ex plus 1ex minus .2ex}{1.1ex plus .2ex}
\titlespacing*{\subsection}{0pt}{1.8ex plus 1ex minus .2ex}{0.8ex plus .2ex}
\titlespacing*{\paragraph}{0pt}{1.2ex plus .5ex minus .2ex}{0.6em}

% -------------------------------------------------------- front matter --
% In the preamble:
%   \title{...}                   the headline
%   \standfirst{...}              optional: a line under the headline
%   \affiliation{key}{Name}[url]  each affiliation once
%   \author[affiliation=key, core, corresponding=email, url=...]{Name}
%                                 each author, in order; affiliation={a, b}
%                                 for several
%   \authorgroup                  optional, between two \author: the next
%                                 authors start a new group, on a new line
%                                 after a small space, as on the web
%   \abstract{...}                the abstract
%   \website{url}[text], \github{url}[text], \huggingface{url}[text],
%   \arxiv{url}[text], \resource{url}[text]
%                                 optional links under the abstract, each
%                                 with a gold icon; the text defaults to the
%                                 address
% and \maketitle at the start of the document.

\newcommand{\plx@title}{}
\renewcommand{\title}[1]{\gdef\plx@title{#1}\gdef\@title{#1}}
\newcommand{\plx@standfirst}{}
\newcommand{\standfirst}[1]{\gdef\plx@standfirst{#1}}
\newcommand{\plx@abstract}{}
\renewcommand{\abstract}[1]{\gdef\plx@abstract{#1}}
\newcommand{\plx@links}{}
\newcommand{\plx@icon}[1]{%
  \raisebox{-0.18em}{\includegraphics[height=1.1em]{parallax-assets/icon-#1}}}
% One link per line, in the order they are declared. Bold, the links are in a
% lighter gold than the other links (the icons are drawn in it too), so that
% they look the same tint as the small email addresses above.
\newcommand{\plx@link}[3]{%
  \mbox{\href{#2}{\plx@icon{#1}\hspace{0.4em}\textcolor{plxgolddeep}{#3}}}\par}
% The address without its scheme, "www." or final slash.
\newcommand{\plx@urltext}[1]{%
  \StrDel{#1}{https://}[\plx@u]\StrDel{\plx@u}{http://}[\plx@u]%
  \StrDel{\plx@u}{www.}[\plx@u]%
  \IfEndWith{\plx@u}{/}{\StrGobbleRight{\plx@u}{1}[\plx@u]}{}%
  \expandafter\nolinkurl\expandafter{\plx@u}}
\newcommand{\plx@addlink}[3]{%
  \g@addto@macro\plx@links{\plx@link{#1}{#2}{#3}}}
\NewDocumentCommand{\plx@declarelink}{m m o}{%
  \IfValueTF{#3}{\plx@addlink{#1}{#2}{#3}}{\plx@addlink{#1}{#2}{\plx@urltext{#2}}}}
\NewDocumentCommand{\website}{m o}{%
  \IfValueTF{#2}{\plx@declarelink{website}{#1}[#2]}{\plx@declarelink{website}{#1}}}
\NewDocumentCommand{\github}{m o}{%
  \IfValueTF{#2}{\plx@declarelink{github}{#1}[#2]}{\plx@declarelink{github}{#1}}}
\NewDocumentCommand{\huggingface}{m o}{%
  \IfValueTF{#2}{\plx@declarelink{huggingface}{#1}[#2]}{\plx@declarelink{huggingface}{#1}}}
\NewDocumentCommand{\arxiv}{m o}{%
  \IfValueTF{#2}{\plx@declarelink{arxiv}{#1}[#2]}{\plx@declarelink{arxiv}{#1}}}
\NewDocumentCommand{\resource}{m o}{%
  \IfValueTF{#2}{\plx@declarelink{link}{#1}[#2]}{\plx@declarelink{link}{#1}}}

\NewDocumentCommand{\affiliation}{m m o}{%
  \expandafter\gdef\csname plx@aff@name@#1\endcsname{#2}%
  \IfValueT{#3}{\expandafter\gdef\csname plx@aff@url@#1\endcsname{#3}}%
}

\pgfkeys{
  /plx/author/.is family, /plx/author,
  affiliation/.code={\gdef\plx@a@aff{#1}},
  affiliations/.code={\gdef\plx@a@aff{#1}},
  core/.code={\gdef\plx@a@core{1}},
  corresponding/.code={\gdef\plx@a@corr{1}\gdef\plx@a@email{#1}},
  corresponding/.default={},
  email/.code={\gdef\plx@a@email{#1}},
  url/.code={},
}

\newcommand{\plx@authors}{}
\newcount\plx@nauthors
\RenewDocumentCommand{\author}{O{} m}{%
  \gdef\plx@a@aff{}\gdef\plx@a@core{0}\gdef\plx@a@corr{0}\gdef\plx@a@email{}%
  \pgfkeys{/plx/author, #1}%
  \global\advance\plx@nauthors by 1
  \edef\plx@tmp{\noexpand\plx@author@entry
    {\unexpanded{#2}}{\plx@a@aff}{\plx@a@core}{\plx@a@corr}%
    {\unexpanded\expandafter{\plx@a@email}}}%
  \expandafter\g@addto@macro\expandafter\plx@authors\expandafter{\plx@tmp}%
}
% A group of authors starts after each \authorgroup. The mark does nothing
% while the authors are scanned, and starts a new line when they are shown.
\newcommand{\authorgroup}{\g@addto@macro\plx@authors{\plx@author@group}}
\newcommand{\plx@author@group}{}

% Affiliations are numbered in the order authors first name them. Numbers
% are shown only when the authors do not all share the same affiliations,
% as in the website's byline.
\newcount\plx@naff
\newcommand{\plx@afforder}{}
\newcommand{\plx@firstaffs}{}
\newif\ifplx@sameaffs
\newif\ifplx@anycore
\newif\ifplx@anycorr
\gdef\plx@emails{}
\newcount\plx@ncorr

\newcommand{\plx@number@aff}[1]{%
  \edef\plx@key{\zap@space#1 \@empty}%
  \ifcsname plx@aff@num@\plx@key\endcsname\else
    \global\advance\plx@naff by 1
    \expandafter\xdef\csname plx@aff@num@\plx@key\endcsname{\the\plx@naff}%
    \xdef\plx@afforder{\plx@afforder\plx@key,}%
  \fi
}

\newcommand{\plx@author@scan}[5]{%
  \forcsvlist{\plx@number@aff}{#2}%
  \edef\plx@a{\zap@space#2 \@empty}%
  \ifx\plx@firstaffs\relax\global\let\plx@firstaffs\plx@a\else
    \ifx\plx@a\plx@firstaffs\else\global\plx@sameaffsfalse\fi
  \fi
  \ifnum#3=1 \global\plx@anycoretrue\fi
  \ifnum#4=1 \global\plx@anycorrtrue
    \global\advance\plx@ncorr by 1
    \if\relax\detokenize{#5}\relax\else
      \ifx\plx@emails\@empty\gdef\plx@emails{\href{mailto:#5}{#5}}%
      \else\g@addto@macro\plx@emails{, \href{mailto:#5}{#5}}\fi
    \fi
  \fi
}

\newcommand{\plx@affnums}[1]{%
  \def\plx@sep{}%
  \renewcommand*{\do}[1]{\plx@sep\edef\plx@key{\zap@space##1 \@empty}%
    \csname plx@aff@num@\plx@key\endcsname\def\plx@sep{,}}%
  \docsvlist{#1}%
}

\newcommand{\plx@authorsep}{}
% A new group after at least one author: a new line, a little lower.
\newcommand{\plx@author@newgroup}{%
  \ifx\plx@authorsep\@empty\else\par\vskip 0.18cm\fi
  \gdef\plx@authorsep{}}
\newcommand{\plx@author@show}[5]{%
  \plx@authorsep\mbox{#1\textsuperscript{%
    \ifplx@sameaffs\else\plx@affnums{#2}\fi
    \ifnum#3=1 *\fi\ifnum#4=1 \textdagger\fi}}%
  \gdef\plx@authorsep{, }%
}

\newcommand{\plx@show@aff}[1]{%
  \edef\plx@key{#1}%
  \ifx\plx@key\@empty\else
    \mbox{\ifplx@sameaffs\else\textsuperscript{\csname plx@aff@num@\plx@key\endcsname}\fi
    \ifcsname plx@aff@url@\plx@key\endcsname
      \href{\csname plx@aff@url@\plx@key\endcsname}{\color{plxink2}\csname plx@aff@name@\plx@key\endcsname}%
    \else\csname plx@aff@name@\plx@key\endcsname\fi}\quad
  \fi
}

\newcommand{\maketitlebox}{%
  \global\plx@sameaffstrue\global\let\plx@firstaffs\relax
  \let\plx@author@entry\plx@author@scan\plx@authors
  \begin{tcolorbox}[enhanced, frame hidden, arc=6pt, colback=plxcream,
      left=0.7cm, right=0.7cm, top=1.7cm, bottom=0.55cm, boxsep=0pt,
      overlay={\node[anchor=north west, inner sep=0pt]
        at ([xshift=0.7cm, yshift=-0.65cm]frame.north west)
        {\includegraphics[height=0.55cm]{parallax-assets/wordmark}};}]
    % Sizes as in the Goodfire template, adjusted for the faces: the title,
    % authors and affiliations look as large as its Cabin at 18pt bold, 10pt
    % bold and 7pt, since Pagella sets smaller and Inter larger than Cabin.
    \sffamily\setlength{\parskip}{0pt}%
    {\raggedright\plxdisplay\fontsize{19pt}{23pt}\selectfont
      \color{plxink}\plx@title\par}
    \ifplx@showstandfirst\ifdefempty{\plx@standfirst}{}{%
      \vskip 0.3cm
      {\raggedright\plxdisplay\fontsize{11.5pt}{14.75pt}\selectfont\color{plxink1}%
        \plx@standfirst\par}}\fi
    \ifnum\plx@nauthors>0
      \vskip 0.5cm
      {\raggedright\hyphenpenalty=10000\exhyphenpenalty=10000
        \fontsize{9.2pt}{13.8pt}\selectfont\bfseries\color{plxink}%
        \gdef\plx@authorsep{}\let\plx@author@entry\plx@author@show
        \let\plx@author@group\plx@author@newgroup\plx@authors\par}
      \vskip 0.3cm
      % The affiliations, then the notes on a line of their own.
      {\raggedright\hyphenpenalty=10000\exhyphenpenalty=10000
        \fontsize{6.3pt}{8.6pt}\selectfont\color{plxink2}%
        \expandafter\forcsvlist\expandafter\plx@show@aff\expandafter{\plx@afforder}%
        \ifplx@anycore\par\vskip 0.2cm\else\ifplx@anycorr\par\vskip 0.2cm\fi\fi
        \ifplx@anycore\mbox{*\,Core contributor}\quad\fi
        \ifplx@anycorr\mbox{\textdagger\,\ifx\plx@emails\@empty
          Corresponding \ifnum\plx@ncorr>1 authors\else author\fi
          \else\plx@emails\fi}\fi
        \par}
    \fi
    \ifdefempty{\plx@abstract}{}{%
      \vskip 0.25cm
      {\plxcabin\small\setstretch{1.4}\color{plxink1}\plx@abstract\par}}
    \ifdefempty{\plx@links}{}{%
      \vskip 0.3cm
      {\raggedright\plxcabin\small\bfseries\setlength{\parskip}{3pt}\plx@links}}
  \end{tcolorbox}
  \vskip 0.7cm
  \thispagestyle{plain}%
}
\renewcommand{\maketitle}{\maketitlebox}

% ------------------------------------------------------ running heads --
\setlength{\headheight}{15pt}
\pagestyle{fancy}
\fancyhf{}
\renewcommand{\headrulewidth}{0pt}
\fancyhead[R]{\includegraphics[height=0.32cm]{parallax-assets/mark}}
\fancyfoot[C]{\footnotesize\color{plxink2}\thepage}
\fancypagestyle{plain}{%
  \fancyhf{}%
  \renewcommand{\headrulewidth}{0pt}%
  \fancyfoot[C]{\footnotesize\color{plxink2}\thepage}%
}

% -------------------------------------------------------------- callouts --
% \begin{callout}{A title}...\end{callout}: a finding or a definition the
% reader should not miss. As on the web, it sits on the light gold panel of
% quotations, under a bold title at the size of the text. The title is
% optional: \begin{callout}{}. A callout can break across pages.
\newtcolorbox{callout}[1]{%
  enhanced, breakable, width=\linewidth,
  frame hidden, colback=plxgoldtint, arc=3pt,
  boxrule=0pt, boxsep=0pt,
  left=0.9em, right=0.9em, top=2.8mm, bottom=2.8mm,
  before skip=3.5mm, after skip=3.5mm,
  before upper={\setlength{\parskip}{4pt}},
  IfBlankTF={#1}{}{title={#1}, coltitle=plxink,
    fonttitle=\normalsize\bfseries,
    attach title to upper={\par\nopagebreak\vspace{1mm}}},
}

% ----------------------------------------------------------------- chips --
% \model{Llama-3.1-8B} and \dataset{The Pile}: names set in small tinted
% chips, as on the website.
\newtcbox{\model}{on line, boxrule=0pt, arc=2pt, boxsep=0pt,
  left=2.5pt, right=2.5pt, top=1pt, bottom=1pt,
  colback=plxmodelbg, colframe=plxmodelbg, fontupper=\ttfamily\small}
\newtcbox{\dataset}{on line, boxrule=0pt, arc=2pt, boxsep=0pt,
  left=2.5pt, right=2.5pt, top=1pt, bottom=1pt,
  colback=plxdatabg, colframe=plxdatabg, fontupper=\ttfamily\small}

% ------------------------------------------------------ the web version --
% \plxspan{id}{text}: text that a figure on the web can update, such as a
%   number readers can drag. In the PDF it is just the text.
% \plxlayout{outset|page|screen}: inside a figure, its width on the web.
% \plxtablestyle{booktabs}: inside a table, booktabs rules on the web too,
%   instead of a rule under every row. The PDF always has them.
% \webonly{...} and \pdfonly{...}: text for one version only.
\newcommand{\plxspan}[2]{#2}
\newcommand{\plxlayout}[1]{}
\newcommand{\plxtablestyle}[1]{}
\newcommand{\webonly}[1]{}
\newcommand{\pdfonly}[1]{#1}

\frenchspacing
\widowpenalty=10000
\clubpenalty=10000

\endinput
