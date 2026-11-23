#!/usr/bin/env node
// Copyright 2026 Parallax. Licensed under the Apache License, Version 2.0.
//
// Builds a web article from a Parallax LaTeX project.
//
//   plx-article build <article folder> [--out <folder>] [--template-base <url>]
//                     [--source <folder>] [--force]
//
// The article folder holds article.json, the copy of the Overleaf project in
// source/, and the web versions of figures with their data. See
// convert/build.js and the README. Problems are listed at the end; any error
// makes the command fail, unless --force is given, but the page is written
// either way so that it can be previewed.

'use strict';

const path = require('path');
const { build } = require('../convert/build');

function parse(argv) {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--force') args.force = true;
    else if (a.startsWith('--')) args[a.slice(2)] = argv[++i];
    else args._.push(a);
  }
  return args;
}

function main() {
  const args = parse(process.argv.slice(2));
  const [command, folder] = args._;
  if (command !== 'build' || !folder) {
    console.error('usage: plx-article build <article folder> [--out <folder>] [--template-base <url>] [--source <folder>] [--force]');
    process.exit(2);
  }
  const articleDir = path.resolve(folder);
  const outDir = path.resolve(args.out || path.join(articleDir, 'dist'));
  let result;
  try {
    result = build(articleDir, outDir, {
      templateBase: args['template-base'],
      sourceDir: args.source && path.resolve(args.source),
    });
  } catch (e) {
    console.error('error: ' + e.message);
    process.exit(1);
  }
  for (const w of result.warnings) console.error('warning: ' + w);
  for (const e of result.errors) console.error('error: ' + e);
  console.log('wrote ' + path.relative(process.cwd(), result.outFile) +
    (result.errors.length ? ' with ' + result.errors.length + ' error' + (result.errors.length > 1 ? 's' : '') : ''));
  if (result.errors.length && !args.force) process.exit(1);
}

main();
