// Copyright 2026 Parallax. Licensed under the Apache License, Version 2.0.
'use strict';

const { execFile, spawn } = require('child_process');
const { randomUUID } = require('crypto');
const { once } = require('events');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { parseArgs, promisify } = require('util');

const exec = promisify(execFile);
const template = path.join(__dirname, '..');
const host = '127.0.0.1';
const overleafInterval = 15000;
const saveDebounce = 150;
const usage = 'usage: npm run preview -- <article folder> [--source <folder>] [--open]';
const eventsPath = '/__plx_preview_events';

function contains(folder, file) {
  const relative = path.relative(folder, file);
  return relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative);
}

function directoryIdentity(folder) {
  try {
    const stat = fs.statSync(folder);
    if (stat.isDirectory()) return `${stat.dev}:${stat.ino}`;
  } catch (error) {
    if (error.code !== 'ENOENT' && error.code !== 'ENOTDIR') throw error;
  }
}

function ignoreFile(file) {
  const name = path.basename(file);
  return name === '.git' || name === 'node_modules' || name === '.DS_Store' ||
    /^\..+\.sw[a-p]$/.test(name) || name.endsWith('~') || name.startsWith('.#') || /^#.+#$/.test(name);
}

function run(command, args, signal) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: 'inherit', signal });
    child.once('error', reject);
    child.once('close', code => {
      if (code === 0) resolve();
      else reject(new Error(command + ' exited with status ' + code));
    });
  });
}

function addReloadScript(file, revision) {
  const script = `<script>
    new EventSource('${eventsPath}').onmessage = event => {
      if (event.data !== '${revision}') location.reload();
    };
  </script>`;
  const html = fs.readFileSync(file, 'utf8');
  fs.writeFileSync(file, html.replace(/<\/body>(?=\s*<\/html>\s*$)/i, script + '\n</body>'));
}

function createPreviewServer(site, assets, subscribe) {
  const serveStatic = require('serve-static');
  const serveArticle = serveStatic(site);
  const serveTemplate = serveStatic(assets);
  return http.createServer((req, res) => {
    const port = req.socket.localPort;
    if (req.headers.host !== host + ':' + port && req.headers.host !== 'localhost:' + port) {
      res.writeHead(403).end();
      return;
    }
    res.setHeader('Cache-Control', 'no-store');
    if (req.url === eventsPath && req.method === 'GET') {
      subscribe(res);
      return;
    }
    const notFound = error => res.writeHead(error?.status || 404).end();
    if (req.url.startsWith('/template/')) {
      req.url = req.url.slice('/template'.length);
      serveTemplate(req, res, notFound);
    } else {
      serveArticle(req, res, notFound);
    }
  });
}

async function preview(argv) {
  const { values, positionals } = parseArgs({ args: argv, allowPositionals: true, options: {
    source: { type: 'string' }, open: { type: 'boolean' }, help: { type: 'boolean', short: 'h' },
  } });
  if (values.help) return console.log(usage);
  if (positionals.length !== 1) throw new Error(usage);
  const article = path.resolve(positionals[0]);
  if (!fs.statSync(article, { throwIfNoEntry: false })?.isDirectory()) throw new Error('Article folder does not exist: ' + article);
  const settingsFile = path.join(article, 'article.json');
  const readSettings = () => fs.existsSync(settingsFile) ? JSON.parse(fs.readFileSync(settingsFile, 'utf8')) : {};
  const localSource = () => path.resolve(path.join(article, readSettings().source || 'source'));
  const override = values.source === undefined ? undefined : path.resolve(values.source);
  const project = override === undefined ? readSettings().overleaf : undefined;
  if (project && (typeof project !== 'string' || !/^[\w-]+$/.test(project))) {
    throw new Error('Set "overleaf" in article.json to the Overleaf project ID.');
  }
  const remote = project ? 'https://git@git.overleaf.com/' + project : null;
  const assets = path.join(template, 'dist');
  if (['template.v2.js', 'figures.v1.js'].some(name => !fs.existsSync(path.join(assets, name)))) {
    throw new Error('Run npm ci and npm run build in the article-template checkout first.');
  }

  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'parallax-preview-'));
  const site = path.join(work, 'site');
  const output = path.join(site, 'article');
  const next = path.join(work, 'next');
  const draft = path.join(work, 'source');
  const controller = new AbortController();
  const signal = controller.signal;
  const subscribers = new Set();
  let revision = randomUUID();
  let server;
  let watcher;
  let sourceWatcher;
  let saveTimer;
  let syncTimer;

  function stop() {
    controller.abort();
    clearTimeout(saveTimer);
    clearTimeout(syncTimer);
    watcher?.close();
    sourceWatcher?.close();
    server?.closeAllConnections();
  }
  // npm can forward a signal after the terminal has already sent it to Node.
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
  process.on('SIGHUP', stop);
  process.once('exit', () => fs.rmSync(work, { recursive: true, force: true }));

  try {
    server = createPreviewServer(site, assets, response => {
      response.writeHead(200, { 'Content-Type': 'text/event-stream' });
      response.write(`data: ${revision}\n\n`);
      subscribers.add(response);
      response.once('close', () => subscribers.delete(response));
    });
    fs.mkdirSync(output, { recursive: true });
    const initialPage = path.join(output, 'index.html');
    fs.writeFileSync(initialPage, '<!doctype html><html lang="en"><head><meta charset="utf-8">' +
      '<title>Parallax article preview</title></head><body><p>Waiting for a successful build. Check the terminal for details.</p></body></html>');
    addReloadScript(initialPage, revision);

    let projectCommit;
    const git = args => exec('git', ['-C', draft, ...args], {
      signal, timeout: 20000, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
    });
    if (remote) {
      // The first clone can ask for an Overleaf Git token through Git itself.
      try {
        await run('git', ['clone', '--quiet', '--depth=1', '--', remote, draft], signal);
      } catch (error) {
        throw new Error('Could not clone the Overleaf project. Check Git access or use --source <folder> to preview a local copy.', { cause: error });
      }
      projectCommit = (await git(['rev-parse', 'HEAD'])).stdout.trim();
    }

    let chain = Promise.resolve();
    function enqueue(action) {
      chain = chain.then(() => { if (!signal.aborted) return action(); });
      return chain;
    }

    let outsideSource;
    async function watchSource(source) {
      const extra = remote || contains(article, source) ? undefined : source;
      if (extra === outsideSource) return;
      await sourceWatcher?.close();
      sourceWatcher = undefined;
      outsideSource = undefined;
      if (!extra || signal.aborted) return;

      // Watch from an existing parent so a source-folder replacement counts as an edit.
      let parent = path.dirname(extra);
      while (!fs.existsSync(parent) && parent !== path.dirname(parent)) parent = path.dirname(parent);
      const files = watchFiles(parent, file => ignoreFile(file) || contains(article, file) ||
        (!contains(file, extra) && !contains(extra, file)));
      sourceWatcher = files;
      let identity = directoryIdentity(extra);
      // A rename swap can leave the same path present while replacing its inode.
      files.on('raw', event => {
        if (event !== 'rename' || signal.aborted || files !== sourceWatcher) return;
        let current;
        try { current = directoryIdentity(extra); } catch (error) {
          console.error('File watcher failed: ' + error.message);
          return;
        }
        if (current === identity) return;
        identity = current;
        outsideSource = undefined;
        scheduleBuild();
      });
      outsideSource = extra;
      await once(files, 'ready', { signal });
    }

    async function refresh() {
      try {
        const source = remote ? draft : override ?? localSource();
        await watchSource(source);
        fs.rmSync(next, { recursive: true, force: true });
        await run(process.execPath, [path.join(template, 'bin/plx-article.js'), 'build', article,
          '--source', source, '--out', next, '--template-base', '/template/'], signal);
        if (signal.aborted) return;
        const builtRevision = randomUUID();
        addReloadScript(path.join(next, 'index.html'), builtRevision);
        fs.rmSync(output, { recursive: true, force: true });
        fs.renameSync(next, output);
        revision = builtRevision;
        for (const response of subscribers) response.write(`data: ${revision}\n\n`);
      } catch (error) {
        if (!signal.aborted) console.error('Preview build failed: ' + error.message);
      }
    }

    let queuedBuild = false;
    function scheduleBuild() {
      if (signal.aborted) return;
      clearTimeout(saveTimer);
      saveTimer = setTimeout(() => {
        if (queuedBuild) return;
        queuedBuild = true;
        enqueue(async () => {
          queuedBuild = false;
          await refresh();
        });
      }, saveDebounce);
    }

    let syncError;
    function scheduleSync() {
      syncTimer = setTimeout(async () => {
        await enqueue(async () => {
          try {
            await git(['fetch', '--quiet', '--depth=1', 'origin', 'HEAD']);
            const fetched = (await git(['rev-parse', 'FETCH_HEAD'])).stdout.trim();
            if (fetched !== projectCommit) {
              await git(['checkout', '--quiet', '--detach', fetched]);
              projectCommit = fetched;
              await refresh();
            }
            if (syncError) console.log('Overleaf sync resumed.');
            syncError = undefined;
          } catch (error) {
            if (signal.aborted) return;
            const message = error.stderr?.trim() || error.message;
            if (message !== syncError) console.error('Overleaf sync failed. Retrying automatically.\n' + message);
            syncError = message;
          }
        });
        if (!signal.aborted) scheduleSync();
      }, overleafInterval);
    }

    function watchFiles(folder, ignored = ignoreFile) {
      const files = require('chokidar-v4').watch(folder, { ignored, ignoreInitial: true, usePolling: false });
      files.on('all', scheduleBuild);
      files.on('error', error => { if (!signal.aborted) console.error('File watcher failed: ' + error.message); });
      return files;
    }

    watcher = watchFiles(article);
    await once(watcher, 'ready', { signal });
    await enqueue(refresh);
    if (signal.aborted) return;
    server.listen({ host, port: 0, signal });
    await once(server, 'listening', { signal });
    const url = `http://${host}:${server.address().port}/article/`;
    console.log(`Article: ${url}`);
    console.log(remote ? 'Watching local assets and Overleaf. Press Ctrl+C to stop.' : 'Watching local files. Press Ctrl+C to stop.');
    if (values.open) {
      require('opener')(url, { signal }, error => {
        if (error && !signal.aborted) console.error('Could not open the browser: ' + error.message);
      });
    }

    if (remote && !signal.aborted) scheduleSync();
  } catch (error) {
    const interrupted = signal.aborted;
    stop();
    if (!interrupted) throw error;
  }
}

preview(process.argv.slice(2)).catch(error => {
  console.error('error: ' + error.message);
  process.exitCode = 1;
});
