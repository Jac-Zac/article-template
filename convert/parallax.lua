--[[
  Copyright 2026 Parallax. Licensed under the Apache License, Version 2.0.

  Pandoc filter for Parallax articles written in LaTeX. It runs on the body of
  the article, which bin/plx-article.js has prepared, and turns what Pandoc
  cannot map by itself into the template's markup or into placeholders that
  the build fills in afterwards:

    <plx-math n="3">         a display equation, numbered in advance
    <plx-ref cmd keys>       \ref, \cref, \Cref, \autoref, \eqref
    <plx-cite mode keys>     a citation (normal, in text, or year only)
    <plx-bibliography src>   \bibliography{...}

  Headings move down one level (\section is <h2>), \paragraph becomes a
  run-in label, and unnumbered, appendix and closing sections are marked with
  the classes plx-unnumbered, plx-appendix and plx-footer.

  Messages go to stderr as lines starting with "plx-warning:" or
  "plx-error:", which the build reports.
]]

local macros = ''
local APPENDIX = '<plx-appendix></plx-appendix>'
-- The theorem-like environments Pandoc was told of (see readTheorems).
local THEOREMS = {}

local FOOTER_TITLES = {
  ['acknowledgements'] = true, ['acknowledgments'] = true,
  ['author contributions'] = true, ['contributions'] = true,
  ['updates and corrections'] = true,
}

local IGNORED = {
  centering = true, maketitle = true, maketitlebox = true,
  tableofcontents = true, clearpage = true, newpage = true,
  cleardoublepage = true, FloatBarrier = true, noindent = true,
  medskip = true, bigskip = true, smallskip = true, vfill = true,
  hfill = true, par = true, bibliographystyle = true, label = true,
  pdfonly = true, sloppy = true, raggedright = true,
  small = true, footnotesize = true, normalsize = true, needspace = true,
  vspace = true, hspace = true, nopagebreak = true, pagebreak = true,
  linebreak = true, crefalias = true, crefname = true, Crefname = true,
  phantomsection = true, addcontentsline = true, nocite = true,
  setlength = true, addtolength = true, captionsetup = true, ['break'] = true,
  rowcolor = true, cellcolor = true, rowcolors = true,
}

local UNSUPPORTED_ENVIRONMENTS = {
  tikzpicture = 'TikZ drawings', axis = 'PGFPlots charts',
  pgfpicture = 'PGF drawings', forest = 'forest trees',
}

local function warn(kind, message)
  io.stderr:write('plx-' .. kind .. ': ' .. message .. '\n')
end

local function escape_html(s)
  return (s:gsub('&', '&amp;'):gsub('<', '&lt;'):gsub('>', '&gt;'):gsub('"', '&quot;'))
end

local function html_inline(text)
  return pandoc.RawInline('html', text)
end

local function html_block(text)
  return pandoc.RawBlock('html', text)
end

-- Reads a LaTeX command at the start of `s`: its name, then its optional
-- [..] and mandatory {..} arguments, balanced. Returns name, args (a list of
-- {kind = 'opt'|'arg', text = ...}) and the index after the command.
local function parse_command(s, start)
  start = start or 1
  local name, pos = s:match('^\\([%a@]+%*?)()', start)
  if not name then return nil end
  local args = {}
  while true do
    local ws = s:match('^%s*()', pos)
    local open = s:sub(ws, ws)
    local close = open == '{' and '}' or (open == '[' and ']' or nil)
    if not close then break end
    local depth, i = 0, ws
    local found = nil
    while i <= #s do
      local c = s:sub(i, i)
      if c == '\\' then
        i = i + 2
      else
        if c == '{' then depth = depth + 1
        elseif c == '}' then depth = depth - 1 end
        if close == ']' and c == ']' and depth == 0 then found = i break end
        if close == '}' and c == '}' and depth == 0 then found = i break end
        i = i + 1
      end
    end
    if not found then break end
    table.insert(args, { kind = open == '{' and 'arg' or 'opt', text = s:sub(ws + 1, found - 1) })
    pos = found + 1
  end
  return name, args, pos
end

local function mandatory(args)
  local out = {}
  for _, a in ipairs(args) do
    if a.kind == 'arg' then table.insert(out, a.text) end
  end
  return out
end

local filter -- defined below, used to convert fragments recursively

-- Converts a LaTeX fragment to Pandoc blocks with this filter applied.
local function read_fragment(text)
  local doc = pandoc.read(macros .. '\n' .. text, 'latex+raw_tex')
  return doc:walk(filter).blocks
end

local function fragment_html(text, inline)
  local blocks = read_fragment(text)
  local html = pandoc.write(pandoc.Pandoc(blocks), 'html', { wrap_text = 'none' })
  if inline then
    html = html:gsub('^%s*<p>(.-)</p>%s*$', '%1')
  end
  return (html:gsub('%s+$', ''))
end

local REF_COMMANDS = {
  ref = true, cref = true, Cref = true, autoref = true, Autoref = true,
  eqref = true, pageref = true, nameref = true, cpageref = true, Cpageref = true,
  labelcref = true,
}

local CHIPS = { model = 'model', dataset = 'dataset' }

-- Turns one raw LaTeX command into inline content, or nil to keep it.
local function convert_command(text, block)
  local name, args, after = parse_command(text, 1)
  if not name then return nil end
  local rest = text:sub(after)
  if not rest:match('^%s*$') then return nil end
  local bare = name:gsub('%*$', '')
  local m = mandatory(args)

  if IGNORED[bare] then return {} end
  if bare == 'appendix' then
    return block and html_block(APPENDIX) or html_inline(APPENDIX)
  end
  if bare == 'plxmath' then
    local markup = '<plx-math n="' .. escape_html(m[1] or '') .. '"></plx-math>'
    return block and html_block(markup) or html_inline(markup)
  end
  if REF_COMMANDS[bare] then
    local markup = '<plx-ref cmd="' .. bare .. '" keys="' .. escape_html(m[1] or '') .. '"></plx-ref>'
    return html_inline(markup)
  end
  if bare == 'bibliography' or bare == 'printbibliography' then
    local markup = '<plx-bibliography src="' .. escape_html(m[1] or '') .. '"></plx-bibliography>'
    return block and html_block(markup) or html_inline(markup)
  end
  if CHIPS[bare] then
    return html_inline('<code class="plx-chip plx-chip--' .. CHIPS[bare] .. '">' ..
      escape_html(m[1] or '') .. '</code>')
  end
  if bare == 'best' or bare == 'secondbest' then
    return html_inline('<mark class="plx-' .. bare .. '">' .. fragment_html(m[1] or '', true) .. '</mark>')
  end
  if bare == 'tablesection' then
    -- Becomes a section row (see sectionRows in build.js).
    return html_inline('<span data-plx-table-section>' .. fragment_html(m[2] or '', true) .. '</span>')
  end
  if bare == 'plxheadrow' then
    -- Marks a header row of a table (see prepareTables in build.js).
    return html_inline('<span data-plx-head-row></span>')
  end
  if bare == 'plxspan' then
    return html_inline('<span id="' .. escape_html(m[1] or '') .. '">' ..
      fragment_html(m[2] or '', true) .. '</span>')
  end
  if bare == 'webonly' then
    local body = m[1] or ''
    if block then return read_fragment(body) end
    -- Keep a space at either end, as in \webonly{Drag the slider: }the...
    local lead = body:match('^%s') and ' ' or ''
    local trail = body:match('%s$') and ' ' or ''
    return html_inline(lead .. fragment_html(body, true) .. trail)
  end
  if bare == 'textcolor' or bare == 'colorbox' then
    return html_inline(fragment_html(m[#m] or '', true))
  end
  return nil
end

local function raw_latex(el)
  return el.format == 'latex' or el.format == 'tex'
end

-- Macro definitions Pandoc has already applied, and citation commands that
-- the Cite around them replaces.
local function passed_over(text)
  return text:match('^%s*\\newcommand') or text:match('^%s*\\renewcommand')
    or text:match('^%s*\\providecommand') or text:match('^%s*\\DeclareMathOperator')
    or text:match('^%s*\\DeclareRobustCommand') or text:match('^%s*\\def[^%a]')
    or text:match('^%s*\\%a*cite%a*')
end

local function environment_of(text)
  return text:match('^%s*\\begin{([^}]+)}')
end

-- Pseudocode written with algpseudocode. Each statement command starts a
-- line; the number is how many {..} arguments it takes.
local ALG_STATEMENTS = {
  State = 0, Statex = 0, Require = 0, Ensure = 0,
  If = 1, ElsIf = 1, Else = 0, EndIf = 0,
  For = 1, ForAll = 1, EndFor = 0, While = 1, EndWhile = 0,
  Repeat = 0, Until = 1, Loop = 0, EndLoop = 0,
  Function = 2, EndFunction = 0, Procedure = 2, EndProcedure = 0,
}
local ALG_OPENS = { If = true, For = true, ForAll = true, While = true, Repeat = true,
  Loop = true, Function = true, Procedure = true }
local ALG_CLOSES = { EndIf = true, EndFor = true, EndWhile = true, Until = true,
  EndLoop = true, EndFunction = true, EndProcedure = true }
local ALG_UNNUMBERED = { Require = true, Ensure = true, Statex = true }

-- Reads `n` {..} groups from position `pos` of `s`: their texts and the end.
local function read_groups(s, pos, n)
  local out = {}
  for _ = 1, n do
    local ws = s:match('^%s*()', pos)
    local group = s:match('^%b{}', ws)
    if not group then break end
    table.insert(out, group:sub(2, -2))
    pos = ws + #group
  end
  return out, pos
end

-- A line of pseudocode as HTML, with its \Comment apart.
local function pseudocode_text(t)
  local comment = nil
  t = t:gsub('\\Comment%s*(%b{})', function(g) comment = g:sub(2, -2) return '' end)
  t = t:gsub('\\Return%f[%A]', '\\textbf{return}')
  t = t:gsub('\\Call%s*(%b{})%s*(%b{})', function(n, a)
    return '\\textsc{' .. n:sub(2, -2) .. '}(' .. a:sub(2, -2) .. ')'
  end)
  t = t:match('^%s*(.-)%s*$')
  return t ~= '' and fragment_html(t, true) or '', comment and fragment_html(comment, true) or nil
end

-- \begin{algorithmic}[n]...\end{algorithmic} as lines of pseudocode,
-- indented as their blocks nest and numbered every n lines.
local function pseudocode_html(text)
  local opt = text:match('^%s*\\begin{algorithmic}%s*%[(%d*)%]')
  local body = text:gsub('^%s*\\begin{algorithmic}%s*%b[]', ''):gsub('^%s*\\begin{algorithmic}', '')
    :gsub('\\end{algorithmic}%s*$', '')
  body = body:gsub('([^\\])%%[^\n]*', '%1')
  local every = tonumber(opt or '') or 0
  -- Statements, at brace depth 0.
  local statements = {}
  local i, depth = 1, 0
  while i <= #body do
    local c = body:sub(i, i)
    if c == '{' then depth = depth + 1 i = i + 1
    elseif c == '}' then depth = depth - 1 i = i + 1
    elseif c == '\\' then
      local name = body:match('^\\(%a+)', i)
      if name and depth == 0 and ALG_STATEMENTS[name] then
        local args, after = read_groups(body, i + 1 + #name, ALG_STATEMENTS[name])
        if #statements > 0 then statements[#statements].text = body:sub(statements[#statements].from, i - 1) end
        table.insert(statements, { name = name, args = args, from = after })
        i = after
      else
        i = i + 1 + (name and #name or 1)
      end
    else
      i = i + 1
    end
  end
  if #statements > 0 then statements[#statements].text = body:sub(statements[#statements].from) end

  local lines, indent, count = {}, 0, 0
  for _, st in ipairs(statements) do
    local n, a = st.name, st.args
    local code, comment = pseudocode_text(st.text or '')
    local cond = a[1] and fragment_html(a[1], true) or ''
    local head
    if n == 'State' or n == 'Statex' then head = ''
    elseif n == 'Require' then head = '<b>Require:</b> '
    elseif n == 'Ensure' then head = '<b>Ensure:</b> '
    elseif n == 'If' then head = '<b>if</b> ' .. cond .. ' <b>then</b> '
    elseif n == 'ElsIf' then head = '<b>else if</b> ' .. cond .. ' <b>then</b> '
    elseif n == 'Else' then head = '<b>else</b> '
    elseif n == 'For' then head = '<b>for</b> ' .. cond .. ' <b>do</b> '
    elseif n == 'ForAll' then head = '<b>for all</b> ' .. cond .. ' <b>do</b> '
    elseif n == 'While' then head = '<b>while</b> ' .. cond .. ' <b>do</b> '
    elseif n == 'Until' then head = '<b>until</b> ' .. cond .. ' '
    elseif n == 'Repeat' then head = '<b>repeat</b> '
    elseif n == 'Loop' then head = '<b>loop</b> '
    elseif n == 'Function' or n == 'Procedure' then
      head = '<b>' .. n:lower() .. '</b> <span class="plx-pseudocode__name">' .. cond .. '</span>(' ..
        (a[2] and fragment_html(a[2], true) or '') .. ') '
    else
      -- EndIf, EndFor, ...: "end if", "end for".
      head = '<b>end ' .. n:sub(4):lower():gsub('forall', 'for') .. '</b> '
    end
    if ALG_CLOSES[n] or n == 'ElsIf' or n == 'Else' then indent = math.max(0, indent - 1) end
    local number = ''
    if every > 0 and not ALG_UNNUMBERED[n] then
      count = count + 1
      if count % every == 0 then number = tostring(count) end
    end
    table.insert(lines, '<div class="plx-pseudocode__line" style="--plx-indent: ' .. indent .. '">' ..
      (every > 0 and '<span class="plx-pseudocode__number">' .. number .. '</span>' or '') ..
      '<span class="plx-pseudocode__code">' .. (head .. code):gsub('%s+$', '') .. '</span>' ..
      (comment and '<span class="plx-pseudocode__comment">' .. comment .. '</span>' or '') .. '</div>')
    if ALG_OPENS[n] or n == 'ElsIf' or n == 'Else' then indent = indent + 1 end
  end
  return '<div class="plx-pseudocode' .. (every > 0 and ' plx-pseudocode--numbered' or '') .. '">' ..
    table.concat(lines) .. '</div>'
end

-- \begin{algorithm}: its caption above the pseudocode, as in the PDF; the
-- template numbers it "Algorithm N".
local function algorithm_html(text)
  local label = text:match('\\label%s*{([^}]*)}')
  local caption = ''
  local at = text:find('\\caption', 1, true)
  if at then
    local _, args = parse_command(text, at)
    caption = mandatory(args)[1] or ''
    caption = caption:gsub('\\label%s*%b{}', '')
  end
  local code = text:match('\\begin{algorithmic}.-\\end{algorithmic}') or ''
  return '<figure class="plx-algorithm"' .. (label and ' id="' .. escape_html(label) .. '"' or '') .. '>' ..
    '<figcaption>' .. fragment_html(caption, true) .. '</figcaption>' .. pseudocode_html(code) .. '</figure>'
end

local function convert_environment(text)
  local env = environment_of(text)
  if not env then return nil end
  local base = env:gsub('%*$', '')
  if UNSUPPORTED_ENVIRONMENTS[base] then
    warn('error', UNSUPPORTED_ENVIRONMENTS[base] .. ' do not convert: turn the drawing into an image (\\begin{' .. env .. '})')
    return {}
  end
  if env == 'figure*' or env == 'table*' or env == 'wrapfigure' then
    local inner = text:gsub('^%s*\\begin{' .. env:gsub('%*', '%%*') .. '}%b[]', '')
      :gsub('^%s*\\begin{' .. env:gsub('%*', '%%*') .. '}%b{}%b{}', '')
      :gsub('^%s*\\begin{' .. env:gsub('%*', '%%*') .. '}', '')
      :gsub('\\end{' .. env:gsub('%*', '%%*') .. '}%s*$', '')
    local target = base == 'table' and 'table' or 'figure'
    local blocks = read_fragment('\\begin{' .. target .. '}' .. inner .. '\\end{' .. target .. '}')
    for _, b in ipairs(blocks) do
      if b.t == 'Figure' and env == 'figure*' then b.classes:insert('plx-wide') end
      if b.t == 'Div' and env == 'table*' then b.classes:insert('plx-wide') end
    end
    return blocks
  end
  if base == 'algorithm' then return html_block(algorithm_html(text)) end
  if base == 'algorithmic' then
    warn('error', 'pseudocode converts only in an algorithm float: put \\begin{algorithmic} in \\begin{algorithm}')
    return {}
  end
  if base == 'callout' then
    local title = ''
    local body = text
    local open = text:match('^%s*\\begin{callout}()')
    if open then
      local rest = text:sub(open)
      local t = rest:match('^%s*(%b{})')
      if t then
        title = t:sub(2, -2)
        rest = rest:gsub('^%s*%b{}', '', 1)
      end
      body = rest:gsub('\\end{callout}%s*$', '')
    end
    local out = {}
    table.insert(out, html_block('<div class="plx-callout">'))
    if not title:match('^%s*$') then
      table.insert(out, html_block('<p class="plx-callout__title">' .. fragment_html(title, true) .. '</p>'))
    end
    for _, b in ipairs(read_fragment(body)) do table.insert(out, b) end
    table.insert(out, html_block('</div>'))
    return out
  end
  return nil
end

-- List items of one paragraph each read as tight items.
function tighten(items)
  local out = {}
  for _, item in ipairs(items) do
    local blocks = {}
    for _, b in ipairs(item) do
      if b.t == 'Para' and #item == 1 then table.insert(blocks, pandoc.Plain(b.content))
      else table.insert(blocks, b) end
    end
    table.insert(out, blocks)
  end
  return out
end

local function summary(text)
  return (text:gsub('%s+', ' '):sub(1, 70))
end

local function header_title(el)
  return pandoc.utils.stringify(el.content):lower():gsub('%s+$', ''):gsub('%.$', '')
end

filter = {
  traverse = 'typewise',

  Meta = function(meta)
    if meta['plx-macros'] then
      macros = pandoc.utils.stringify(meta['plx-macros'])
    end
    if meta['plx-theorems'] then
      for env in pandoc.utils.stringify(meta['plx-theorems']):gmatch('%S+') do THEOREMS[env] = true end
    end
  end,

  RawInline = function(el)
    if not raw_latex(el) then return nil end
    if passed_over(el.text) then return el.text:match('^%s*\\%a*cite') and nil or {} end
    local converted = convert_command(el.text, false)
    if converted ~= nil then return converted end
    if el.text:match('^\\marginpar') or el.text:match('^\\marginnote') then return nil end
    warn('warning', 'dropped LaTeX it cannot convert: ' .. summary(el.text))
    return {}
  end,

  Cite = function(el)
    local keys, mode, prefix, suffix = {}, 'normal', {}, {}
    for _, c in ipairs(el.citations) do
      table.insert(keys, c.id)
      if c.mode == 'AuthorInText' then mode = 'text' end
      if c.mode == 'SuppressAuthor' then mode = 'year' end
      if #c.prefix > 0 then table.insert(prefix, pandoc.utils.stringify(c.prefix)) end
      if #c.suffix > 0 then table.insert(suffix, pandoc.utils.stringify(c.suffix)) end
    end
    return html_inline('<plx-cite mode="' .. mode .. '" keys="' .. escape_html(table.concat(keys, ',')) ..
      '" prefix="' .. escape_html(table.concat(prefix, '; ')) ..
      '" suffix="' .. escape_html(table.concat(suffix, '; ')) .. '"></plx-cite>')
  end,

  Image = function(el)
    -- Written by hand so that PDF images keep their description: Pandoc
    -- would embed them without one. The build finds the file. A width that
    -- is a fraction of the line (Pandoc gives it as a percentage) is kept.
    local width = ''
    local share = tonumber((el.attributes.width or ''):match('^([%d.]+)%%$'))
    if share and share > 0 and share < 100 then
      width = ' data-plx-width="' .. string.format('%g', share) .. '"'
    end
    return html_inline('<img src="' .. escape_html(el.src) .. '" alt="' ..
      escape_html(pandoc.utils.stringify(el.caption)) .. '"' .. width .. '>')
  end,

  Math = function(el)
    if el.mathtype == 'DisplayMath' then
      return html_inline('<d-math block>' .. escape_html(el.text) .. '</d-math>')
    end
    return html_inline('<d-math>' .. escape_html(el.text) .. '</d-math>')
  end,

  Note = function(el)
    local html = pandoc.write(pandoc.Pandoc(el.content), 'html', { wrap_text = 'none' })
    html = html:gsub('^%s*<p>(.-)</p>%s*$', '%1'):gsub('%s+$', '')
    return html_inline('<d-footnote>' .. html .. '</d-footnote>')
  end,

  Inlines = function(inlines)
    -- A citation sits right after its word on the web, as d-cite expects.
    local out = pandoc.Inlines({})
    for i, el in ipairs(inlines) do
      local nextel = inlines[i + 1]
      local before_cite = nextel and nextel.t == 'RawInline' and nextel.format == 'html'
        and nextel.text:match('^<plx%-cite mode="normal"')
      if before_cite and (el.t == 'Space' or el.t == 'SoftBreak') then
        -- drop the space
      elseif before_cite and el.t == 'Str' and el.text:match('\u{a0}$') then
        out:insert(pandoc.Str((el.text:gsub('\u{a0}$', ''))))
      else
        out:insert(el)
      end
    end
    return out
  end,

  Para = function(el)
    -- Margin notes are footnotes on the web, as in the PDF: every footnote
    -- shows in the margin where there is room, and in the list at the end.
    -- The note's mark takes the place of the command, against the word
    -- before it. A paragraph of nothing but margin notes joins the one
    -- before it (see Blocks).
    local content = pandoc.Inlines({})
    local found, words = false, false
    for _, x in ipairs(el.content) do
      if x.t == 'RawInline' and raw_latex(x) and (x.text:match('^\\marginpar') or x.text:match('^\\marginnote')) then
        local _, args = parse_command(x.text, 1)
        local m = mandatory(args)
        while #content > 0 and (content[#content].t == 'Space' or content[#content].t == 'SoftBreak') do
          content:remove(#content)
        end
        content:insert(html_inline('<d-footnote>' .. fragment_html(m[1] or '', true) .. '</d-footnote>'))
        found = true
      else
        content:insert(x)
        if x.t ~= 'Space' and x.t ~= 'SoftBreak' then words = true end
      end
    end
    if not found then return nil end
    if not words then
      return pandoc.Div({ pandoc.Para(content) }, pandoc.Attr('', { 'plx-notes-only' }))
    end
    return pandoc.Para(content)
  end,

  RawBlock = function(el)
    if not raw_latex(el) then return nil end
    if passed_over(el.text) then return {} end
    -- Kept for the figure or table around it to read.
    if el.text:match('^%s*\\plxlayout{%a+}%s*$') then return nil end
    local style = el.text:match('^%s*\\plxtablestyle{(%a*)}%s*$')
    if style then
      if style ~= 'booktabs' then
        warn('warning', 'table style it does not know: \\plxtablestyle{' .. style .. '}; the only one is booktabs')
        return {}
      end
      return nil
    end
    -- A margin note on its own line, between paragraphs: a footnote, whose
    -- mark joins the paragraph before (see Para and Blocks).
    if el.text:match('^%s*\\marginpar') or el.text:match('^%s*\\marginnote') then
      local _, args = parse_command((el.text:gsub('^%s+', '')), 1)
      local m = mandatory(args)
      local note = html_inline('<d-footnote>' .. fragment_html(m[1] or '', true) .. '</d-footnote>')
      return pandoc.Div({ pandoc.Para({ note }) }, pandoc.Attr('', { 'plx-notes-only' }))
    end
    local env = convert_environment(el.text)
    if env ~= nil then return env end
    local converted = convert_command(el.text, true)
    if converted ~= nil then return converted end
    local envname = environment_of(el.text)
    if envname then
      warn('error', 'environment it cannot convert: \\begin{' .. envname .. '}')
    else
      warn('warning', 'dropped LaTeX it cannot convert: ' .. summary(el.text))
    end
    return {}
  end,

  BulletList = function(el)
    return pandoc.BulletList(tighten(el.content))
  end,

  OrderedList = function(el)
    el.content = tighten(el.content)
    return el
  end,

  Figure = function(el)
    local content = {}
    for _, b in ipairs(el.content) do
      if b.t == 'RawBlock' and raw_latex(b) then
        local layout = b.text:match('^\\plxlayout{(%a+)}')
        if layout then el.classes:insert('plx-layout-' .. layout) end
      else
        table.insert(content, b)
      end
    end
    el.content = content
    return el
  end,

  Table = function(el)
    -- Since Pandoc 3.10 a LaTeX table label is on the table itself.
    -- Restore the enclosing Div used by the layout and HTML passes.
    if el.identifier == '' then return nil end
    local id = el.identifier
    el.identifier = ''
    return pandoc.Div({ el }, pandoc.Attr(id))
  end,

  Header = function(el)
    el.level = el.level + 1
    local title = header_title(el)
    if el.level == 2 and el.classes:includes('unnumbered') and FOOTER_TITLES[title] then
      el.classes:insert('plx-footer')
    elseif el.classes:includes('unnumbered') then
      el.classes:insert('plx-unnumbered')
    end
    return el
  end,

  Blocks = function(blocks)
    -- \paragraph{Label.} becomes a bold label at the start of its paragraph.
    -- A \plxlayout or \plxtablestyle in a table: Pandoc moves it out, before
    -- the table, and it goes back to the table here (figures keep theirs;
    -- see Figure).
    local out = pandoc.Blocks({})
    local layout = nil
    local style = nil
    local i = 1
    while i <= #blocks do
      local b = blocks[i]
      local nextb = blocks[i + 1]
      if b.t == 'RawBlock' and raw_latex(b) then
        layout = b.text:match('^%s*\\plxlayout{(%a+)}%s*$') or layout
        style = b.text:match('^%s*\\plxtablestyle{(booktabs)}%s*$') or style
      elseif b.t == 'Div' and (layout or style) then
        for _, c in ipairs(b.content) do
          if c.t == 'Table' then
            if layout then b.classes:insert('plx-layout-' .. layout) end
            if style then b.classes:insert('plx-table-' .. style) end
            break
          end
        end
        layout, style = nil, nil
      else
        layout, style = nil, nil
      end
      local last = out[#out]
      if b.t == 'Div' and b.classes:includes('plx-notes-only') then
        -- Margin notes on their own: their marks go at the end of the
        -- paragraph before, or stay in a paragraph of their own.
        if last and last.t == 'Para' then
          last.content:extend(b.content[1].content)
        else
          out:insert(b.content[1])
        end
        i = i + 1
      elseif b.t == 'Header' and b.level >= 5 and nextb and nextb.t == 'Para' then
        local inlines = pandoc.Inlines({ pandoc.Strong(b.content), pandoc.Space() })
        inlines:extend(nextb.content)
        out:insert(pandoc.Para(inlines))
        i = i + 2
      else
        out:insert(b)
        i = i + 1
      end
    end
    return out
  end,

  Pandoc = function(doc)
    -- Marks the first section after \appendix, in document order.
    local seen, marked = false, false
    local blocks = pandoc.Blocks({})
    for _, b in ipairs(doc.blocks) do
      local found = false
      if b.t == 'RawBlock' and b.format == 'html' and b.text == APPENDIX then
        found, b = true, nil
      elseif b.t == 'Para' or b.t == 'Plain' then
        local keep = pandoc.Inlines({})
        for _, x in ipairs(b.content) do
          if x.t == 'RawInline' and x.format == 'html' and x.text == APPENDIX then
            found = true
          else
            keep:insert(x)
          end
        end
        if found then
          while #keep > 0 and (keep[#keep].t == 'Space' or keep[#keep].t == 'SoftBreak') do keep:remove(#keep) end
          if #keep == 0 then b = nil else b.content = keep end
        end
      end
      if b then
        if b.t == 'Header' and seen and not marked and b.level == 2 and not b.classes:includes('plx-footer') then
          b.classes:insert('plx-appendix')
          marked = true
        end
        blocks:insert(b)
      end
      if found then seen = true end
    end
    doc.blocks = blocks
    return doc
  end,
}

-- Definitions, propositions, proofs: Pandoc numbers and labels them; this
-- pass gives each the id of the \label inside it, before the main filter
-- drops raw labels, sets the label's full stop in bold as amsthm does, and
-- marks a proof's closing square.
local theorems = {
  Div = function(el)
    local kind = el.classes[1]
    if not kind or not (THEOREMS[kind] or kind == 'proof') then return nil end
    local label = nil
    el = el:walk({
      RawInline = function(x)
        if x.format == 'latex' and not label then
          local l = x.text:match('^%s*\\label%s*{([^}]*)}%s*$')
          if l then label = l return {} end
        end
      end,
    })
    if label and el.identifier == '' then el.identifier = label end
    el.classes:insert(kind == 'proof' and 'plx-proof' or 'plx-theorem')
    local first = el.content[1]
    if first and (first.t == 'Para' or first.t == 'Plain') then
      local c = first.content
      if kind ~= 'proof' and c[1] and c[1].t == 'Strong' and c[2] and c[2].t == 'Str' and c[2].text == '.' then
        c[1].content:insert(pandoc.Str('.'))
        c:remove(2)
      end
      -- One space after the label, where the label was removed.
      local tidy = pandoc.Inlines({})
      for _, x in ipairs(c) do
        local prev = tidy[#tidy]
        local blank = x.t == 'Space' or x.t == 'SoftBreak'
        if not (blank and prev and (prev.t == 'Space' or prev.t == 'SoftBreak')) then tidy:insert(x) end
      end
      -- No space at the start of the italic text that follows the label.
      for _, x in ipairs(tidy) do
        if x.t == 'Emph' then
          while x.content[1] and (x.content[1].t == 'Space' or x.content[1].t == 'SoftBreak') do x.content:remove(1) end
          break
        end
      end
      first.content = tidy
    end
    if kind == 'proof' then
      local last = el.content[#el.content]
      if last and (last.t == 'Para' or last.t == 'Plain') then
        local c = last.content
        local x = c[#c]
        local square = '\u{25FB}'
        if x and x.t == 'Str' and x.text:sub(-#square) == square then
          local rest = x.text:sub(1, -#square - 1):gsub('\u{A0}$', '')
          c:remove(#c)
          if rest ~= '' then c:insert(pandoc.Str(rest)) end
          c:insert(pandoc.RawInline('html', '<span class="plx-qed" aria-hidden="true">' .. square .. '</span>'))
        end
      end
    end
    return el
  end,
}

return {
  { Meta = filter.Meta },
  theorems,
  filter,
}
