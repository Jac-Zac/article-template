// Copyright 2026 Parallax. Licensed under the Apache License, Version 2.0.
'use strict';

const assert = require('assert');
const { spawn, spawnSync } = require('child_process');
const { once } = require('events');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { setTimeout: delay } = require('timers/promises');

describe('Article preview', function() {
  it('serves local edits and preserves the last successful build', async function() {
    this.timeout(20000);
    if (spawnSync(process.env.PANDOC || 'pandoc', ['--version']).status !== 0) this.skip();

    const workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'plx-preview-test-'));
    const article = path.join(workspace, 'article');
    const source = path.join(article, 'inputs', 'paper');
    fs.mkdirSync(source, { recursive: true });
    fs.mkdirSync(path.join(article, 'dist'));
    fs.writeFileSync(path.join(article, 'dist', 'widget.js'), 'const example = true;');
    fs.writeFileSync(path.join(article, 'article.json'), JSON.stringify({ source: 'inputs/paper' }));
    const main = path.join(source, 'main.tex');
    const draft = (title, body, file = main) => fs.writeFileSync(file,
      '\\documentclass{article}\n\\title{' + title + '}\n\\begin{document}\n' + body + '\n\\end{document}\n');
    draft('First draft', 'A paragraph.');
    fs.writeFileSync(path.join(source, 'widget.js'), 'const example = true;');

    const cli = path.join(__dirname, '../bin/preview.js');
    const child = spawn(process.execPath, [cli, article]);
    const closed = once(child, 'close');
    let log = '';
    child.stdout.on('data', chunk => { log += chunk; });
    child.stderr.on('data', chunk => { log += chunk; });

    async function waitFor(check) {
      const deadline = Date.now() + 5000;
      while (Date.now() < deadline && child.exitCode === null) {
        const result = await check();
        if (result) return result;
        await delay(100);
      }
      throw new Error('Preview did not reach the expected state.\n' + log);
    }

    try {
      const [, url] = await waitFor(() => log.match(/Article: (http:\/\/127\.0\.0\.1:\d+\/article\/)/));
      const page = async () => (await fetch(url)).text();
      assert.match(await page(), /<h1>First draft<\/h1>/);
      assert.strictEqual(await (await fetch(url + 'dist/widget.js')).text(), 'const example = true;');

      const published = path.join(workspace, 'published');
      const converter = path.join(__dirname, '../bin/plx-article.js');
      const build = spawnSync(process.execPath, [converter, 'build', article, '--source', source,
        '--out', published, '--template-base', '/template/'], { encoding: 'utf8' });
      assert.strictEqual(build.status, 0, build.stderr);
      assert.strictEqual(await (await fetch(url + 'inputs/paper/widget.js')).text(),
        fs.readFileSync(path.join(published, 'inputs/paper/widget.js'), 'utf8'));

      fs.writeFileSync(path.join(source, '.main.tex.swp'), 'editor recovery data');
      await delay(400);
      assert.strictEqual((log.match(/^wrote /gm) || []).length, 1);

      draft('Broken draft', 'See \\ref{sec:missing}.');
      await waitFor(() => log.includes('Preview build failed'));
      assert.match(await page(), /<h1>First draft<\/h1>/);

      const temporary = main + '~';
      draft('Revised draft', 'A revised paragraph.', temporary);
      fs.renameSync(temporary, main);
      await waitFor(async () => /<h1>Revised draft<\/h1>/.test(await page()));

      const external = path.join(workspace, 'downloads', 'paper');
      fs.writeFileSync(path.join(article, 'article.json'), JSON.stringify({ source: '../downloads/paper' }));
      await waitFor(() => log.includes(path.join(external, 'main.tex')));
      fs.mkdirSync(external, { recursive: true });
      draft('External draft', 'An external paragraph.', path.join(external, 'main.tex'));
      await waitFor(async () => /<h1>External draft<\/h1>/.test(await page()));

      fs.renameSync(external, path.join(workspace, 'previous-paper'));
      await delay(500);
      fs.mkdirSync(external);
      draft('Replacement draft', 'A replacement paragraph.', path.join(external, 'main.tex'));
      await waitFor(async () => /<h1>Replacement draft<\/h1>/.test(await page()));

      const incoming = path.join(workspace, 'incoming-paper');
      fs.mkdirSync(incoming);
      draft('Renamed draft', 'An atomically swapped directory.', path.join(incoming, 'main.tex'));
      fs.renameSync(external, path.join(workspace, 'replaced-paper'));
      fs.renameSync(incoming, external);
      await waitFor(async () => /<h1>Renamed draft<\/h1>/.test(await page()));
      draft('Saved after swap', 'The new source is watched.', path.join(external, 'main.tex'));
      await waitFor(async () => /<h1>Saved after swap<\/h1>/.test(await page()));
    } finally {
      child.kill();
      await closed;
      fs.rmSync(workspace, { recursive: true, force: true });
    }
  });
});
