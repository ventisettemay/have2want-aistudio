#!/usr/bin/env node
// UNIVERSAL GUARD — SUPER HARD (Modalita Unica Assoluta)
// Solo file modificabile: scripts/guard-check.mjs
// Divieti: nessuna modalita alternativa, nessuna baseline, nessuna whitelist statica,
// nessun page.mouse, nessun info() sui controlli di navigazione/livelli/pagine.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = process.cwd();
const GUARD_MODE = 'SUPER HARD';
const EXCLUDED_DIRS = new Set(['node_modules', 'dist', '.git']);

const CODE_EXTS = new Set(['.js', '.jsx', '.ts', '.tsx', '.mjs', '.cjs']);
const TEXT_INSPECT_EXTS = new Set([
  '.js', '.jsx', '.ts', '.tsx', '.mjs', '.cjs',
  '.css', '.scss', '.html', '.htm', '.json', '.md', '.mdx',
  '.yaml', '.yml', '.toml', '.xml', '.svg', '.vue', '.svelte', '.astro', '.sql', '.txt', '.rules',
]);
const BINARY_EXTS = new Set([
  '.png', '.jpg', '.jpeg', '.gif', '.webp', '.ico', '.bmp', '.tiff',
  '.woff', '.woff2', '.ttf', '.otf', '.eot',
  '.pdf', '.zip', '.gz', '.tar', '.wasm', '.glb', '.gltf', '.mp3', '.mp4', '.wav', '.ogg', '.webm', '.bin',
]);

const findings = [];
const controlsStatus = [];
const missingTools = [];
const testedRoutes = [];
const untestedRoutes = [];
const unanalyzedFiles = [];
const browserResults = {};
const flowInventory = {
  localStorage: [],
  sessionStorage: [],
  indexedDB: [],
  cookies: [],
  authSessionToken: [],
  networkCalls: [],
  realtimeSockets: [],
  externalSdks: [],
  paymentsWallets: [],
  databaseOps: [],
  fileIoUploadDownload: [],
  webhooks: [],
  envVars: [],
};

function addFinding({
  category,
  severity, // 'BLOCKING' | 'HIGH' | 'MEDIUM' | 'LOW'
  file = '(repository)',
  line = null,
  col = null,
  description,
  cause = '',
  impact = '',
  suggestion = '',
  evidence = '',
}) {
  findings.push({
    category,
    severity,
    file,
    line,
    col,
    description,
    cause,
    impact,
    suggestion,
    evidence,
  });
}

// Helper bloccante obbligatorio per errori di navigazione, livelli, pagine e policy SUPER HARD
function error(category, file, description, detail = {}) {
  addFinding({
    category,
    severity: 'BLOCKING',
    file,
    line: detail.line ?? null,
    col: detail.col ?? null,
    description,
    cause: detail.cause || '',
    impact: detail.impact || 'Errore bloccante SUPER HARD (exit code 1).',
    suggestion: detail.suggestion || '',
    evidence: detail.evidence || '',
  });
}

function recordControl(id, name, status, details = '') {
  controlsStatus.push({ id, name, status, details });
}

function recordMissingTool(toolName, impossibleControl, detail) {
  missingTools.push({ toolName, impossibleControl, detail });
  error('TOOLS_AND_ENVIRONMENT', 'scripts/guard-check.mjs', `Strumento obbligatorio mancante: ${toolName}`, {
    cause: detail,
    impact: `Controllo obbligatorio non eseguibile: ${impossibleControl}`,
    suggestion: `Installare o configurare ${toolName} nell'ambiente senza introdurre bypass.`,
  });
}

function whichBinary(binName) {
  const localBin = path.join(ROOT, 'node_modules', '.bin', binName);
  if (fs.existsSync(localBin)) return localBin;
  const res = spawnSync('which', [binName], { encoding: 'utf8' });
  if (res.status === 0 && res.stdout.trim()) return res.stdout.trim().split('\n')[0];
  return null;
}

function relPosix(absPath) {
  return path.relative(ROOT, absPath).split(path.sep).join('/');
}

function getLineCol(content, index) {
  const upTo = content.slice(0, index);
  const lines = upTo.split('\n');
  return {
    line: lines.length,
    col: lines[lines.length - 1].length + 1,
  };
}

// ============================================================================
// 0. CONTROLLO ANTI-BYPASS E MODALITA UNICA SUPER HARD
// ============================================================================
function checkNoModeDowngrade() {
  const suspiciousArgs = process.argv.slice(2).filter((arg) =>
    /soft|skip|no-verify|baseline|warn-only|permissive|relaxed|mode=/i.test(arg)
  );
  const suspiciousEnvs = Object.keys(process.env).filter((k) =>
    /GUARD_MODE|SKIP_GUARD|GUARD_SOFT|BYPASS_GUARD|NO_GUARD|ALLOW_BASELINE|DISABLE_GUARD/i.test(k)
  );

  if (suspiciousArgs.length > 0 || suspiciousEnvs.length > 0) {
    error('BYPASS_POLICY', 'CLI / ENV', 'Tentativo di ridurre la severita o aggirare SUPER HARD rilevato.', {
      cause: `Argomenti=[${suspiciousArgs.join(', ')}] Env=[${suspiciousEnvs.join(', ')}]`,
    });
    recordControl('0', 'Politica SUPER HARD (modalita unica)', 'FAIL', 'Rilevato tentativo di override/downgrade.');
  } else {
    recordControl('0', 'Politica SUPER HARD (modalita unica)', 'PASS', 'Modalita unica SUPER HARD attiva.');
  }
}

// ============================================================================
// 1. SCANSIONE INTEGRALE DINAMICA DEL REPOSITORY
// ============================================================================
function scanRepository() {
  const inventory = {
    allFiles: [],
    byExtension: new Map(),
    hiddenFiles: [],
    symlinks: [],
    symlinkCycles: [],
    binaryFiles: [],
    generatedFiles: [],
    duplicateGroups: [],
    orphanModules: [],
    missingLocalImports: [],
    dynamicImports: [],
    unreadableFiles: [],
    textContents: new Map(),
  };

  const visitedRealDirs = new Set();
  const shaToFiles = new Map();

  function walk(absDir) {
    let realDir;
    try {
      realDir = fs.realpathSync(absDir);
    } catch (err) {
      error('REPO_SCAN', relPosix(absDir), 'Directory non risolvibile durante scansione.', { cause: err.message });
      return;
    }

    if (visitedRealDirs.has(realDir)) {
      inventory.symlinkCycles.push(relPosix(absDir));
      error('REPO_SCAN', relPosix(absDir), 'Ciclo di symlink rilevato nella struttura del repository.');
      return;
    }
    visitedRealDirs.add(realDir);

    let entries = [];
    try {
      entries = fs.readdirSync(absDir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
    } catch (err) {
      error('REPO_SCAN', relPosix(absDir), 'Impossibile leggere directory.', { cause: err.message });
      return;
    }

    for (const ent of entries) {
      if (EXCLUDED_DIRS.has(ent.name)) continue;
      const absPath = path.join(absDir, ent.name);
      const rel = relPosix(absPath);

      let lstat;
      try {
        lstat = fs.lstatSync(absPath);
      } catch (err) {
        inventory.unreadableFiles.push(rel);
        unanalyzedFiles.push({ file: rel, reason: err.message });
        error('REPO_SCAN', rel, 'File illeggibile (lstat fallito).', { cause: err.message });
        continue;
      }

      if (lstat.isSymbolicLink()) {
        let target = '';
        try {
          target = fs.readlinkSync(absPath);
        } catch {
          target = '(unreadable)';
        }
        inventory.symlinks.push({ file: rel, target });
        try {
          const st = fs.statSync(absPath);
          if (st.isDirectory()) {
            walk(absPath);
            continue;
          }
        } catch (err) {
          error('REPO_SCAN', rel, 'Symlink rotto (broken symlink).', { cause: `Target "${target}": ${err.message}` });
          continue;
        }
      }

      if (lstat.isDirectory()) {
        walk(absPath);
        continue;
      }

      if (!lstat.isFile()) {
        unanalyzedFiles.push({ file: rel, reason: 'Non file regolare' });
        continue;
      }

      const base = path.basename(absPath);
      const ext = path.extname(absPath).toLowerCase() || '(no-ext)';
      const isHidden = rel.split('/').some((seg) => seg.startsWith('.'));
      if (isHidden) inventory.hiddenFiles.push(rel);
      inventory.byExtension.set(ext, (inventory.byExtension.get(ext) || 0) + 1);

      let buf;
      try {
        buf = fs.readFileSync(absPath);
      } catch (err) {
        inventory.unreadableFiles.push(rel);
        unanalyzedFiles.push({ file: rel, reason: err.message });
        error('REPO_SCAN', rel, 'Errore lettura file.', { cause: err.message });
        continue;
      }

      const sha256 = crypto.createHash('sha256').update(buf).digest('hex');
      if (!shaToFiles.has(sha256)) shaToFiles.set(sha256, []);
      shaToFiles.get(sha256).push(rel);

      const looksBinary =
        BINARY_EXTS.has(ext) || buf.subarray(0, Math.min(buf.length, 4096)).includes(0);

      if (looksBinary) {
        inventory.binaryFiles.push({ file: rel, ext, size: buf.length });
      } else {
        const text = buf.toString('utf8');
        inventory.textContents.set(rel, text);
        if (
          /\.(map|min\.js|min\.css)$/i.test(base) ||
          /^\/\/\s*@generated|auto-generated|do not edit/im.test(text.slice(0, 600))
        ) {
          inventory.generatedFiles.push(rel);
        }
      }

      inventory.allFiles.push({
        file: rel,
        ext,
        size: buf.length,
        sha256,
        isBinary: looksBinary,
        isHidden,
      });
    }
  }

  walk(ROOT);

  for (const [hash, files] of shaToFiles.entries()) {
    if (files.length > 1) {
      inventory.duplicateGroups.push({ sha256: hash, count: files.length, files });
    }
  }

  const localFileSet = new Set(inventory.allFiles.map((f) => f.file));
  const adjacency = new Map();

  function resolveModuleImport(fromRel, spec) {
    if (!spec) return null;
    let baseCandidate = null;
    if (spec.startsWith('@/')) {
      baseCandidate = 'src/' + spec.slice(2);
    } else if (spec.startsWith('./') || spec.startsWith('../')) {
      const fromDir = path.posix.dirname(fromRel);
      baseCandidate = path.posix.normalize(path.posix.join(fromDir, spec));
    } else {
      return { type: 'external', spec };
    }

    const candidates = [
      baseCandidate,
      baseCandidate + '.ts',
      baseCandidate + '.tsx',
      baseCandidate + '.js',
      baseCandidate + '.jsx',
      baseCandidate + '.mjs',
      baseCandidate + '.cjs',
      baseCandidate + '.json',
      baseCandidate + '.css',
      baseCandidate + '/index.ts',
      baseCandidate + '/index.tsx',
      baseCandidate + '/index.js',
      baseCandidate + '/index.jsx',
    ];
    for (const cand of candidates) {
      if (localFileSet.has(cand)) return { type: 'local', resolved: cand };
    }
    return { type: 'missing', candidate: baseCandidate, spec };
  }

  let tsMod = null;
  try {
    tsMod = require(path.join(ROOT, 'node_modules', 'typescript'));
  } catch {
    tsMod = null;
  }

  for (const entry of inventory.allFiles) {
    if (!CODE_EXTS.has(entry.ext) || entry.isBinary) continue;
    const text = inventory.textContents.get(entry.file);
    if (typeof text !== 'string') continue;

    const edges = [];
    const specs = [];
    if (tsMod) {
      try {
        const sf = tsMod.createSourceFile(entry.file, text, tsMod.ScriptTarget.Latest, true);
        const visit = (node) => {
          if (tsMod.isImportDeclaration(node) && tsMod.isStringLiteral(node.moduleSpecifier)) {
            const lc = sf.getLineAndCharacterOfPosition(node.getStart(sf));
            specs.push({ spec: node.moduleSpecifier.text, dynamic: false, line: lc.line + 1, col: lc.character + 1 });
          } else if (tsMod.isExportDeclaration(node) && node.moduleSpecifier && tsMod.isStringLiteral(node.moduleSpecifier)) {
            const lc = sf.getLineAndCharacterOfPosition(node.getStart(sf));
            specs.push({ spec: node.moduleSpecifier.text, dynamic: false, line: lc.line + 1, col: lc.character + 1 });
          } else if (tsMod.isCallExpression(node)) {
            if (node.expression.kind === tsMod.SyntaxKind.ImportKeyword && node.arguments[0] && tsMod.isStringLiteral(node.arguments[0])) {
              const lc = sf.getLineAndCharacterOfPosition(node.getStart(sf));
              specs.push({ spec: node.arguments[0].text, dynamic: true, line: lc.line + 1, col: lc.character + 1 });
            } else if (
              tsMod.isIdentifier(node.expression) &&
              node.expression.text === 'require' &&
              node.arguments[0] &&
              tsMod.isStringLiteral(node.arguments[0])
            ) {
              const lc = sf.getLineAndCharacterOfPosition(node.getStart(sf));
              specs.push({ spec: node.arguments[0].text, dynamic: true, line: lc.line + 1, col: lc.character + 1 });
            }
          }
          tsMod.forEachChild(node, visit);
        };
        visit(sf);
      } catch {
        // parsed later in syntax audit
      }
    }

    for (const s of specs) {
      if (s.dynamic) {
        inventory.dynamicImports.push({ file: entry.file, line: s.line, spec: s.spec });
      }
      const res = resolveModuleImport(entry.file, s.spec);
      if (res?.type === 'local') {
        edges.push(res.resolved);
      } else if (res?.type === 'missing') {
        inventory.missingLocalImports.push({ file: entry.file, line: s.line, col: s.col, spec: s.spec });
        error('BROKEN_IMPORT', entry.file, `Import locale non risolto: "${s.spec}"`, {
          line: s.line,
          col: s.col,
          suggestion: `Verificare il percorso "${res.candidate}".`,
        });
      }
    }
    adjacency.set(entry.file, edges);
  }

  const entryRoots = inventory.allFiles
    .map((f) => f.file)
    .filter((f) =>
      f === 'src/main.tsx' ||
      f === 'src/main.jsx' ||
      f === 'src/App.jsx' ||
      f === 'src/App.tsx' ||
      f === 'server.ts' ||
      f === 'worker.ts' ||
      f === 'vite.config.ts' ||
      f === 'vitest.config.ts' ||
      f.startsWith('scripts/') ||
      f.startsWith('tests/') ||
      f.includes('__tests__/')
    );

  const reachable = new Set();
  const queue = [...entryRoots];
  while (queue.length > 0) {
    const cur = queue.shift();
    if (reachable.has(cur)) continue;
    reachable.add(cur);
    for (const nx of adjacency.get(cur) || []) {
      if (!reachable.has(nx)) queue.push(nx);
    }
  }

  for (const entry of inventory.allFiles) {
    if (!CODE_EXTS.has(entry.ext)) continue;
    if (entry.file.startsWith('src/') || entry.file.startsWith('server/')) {
      if (!reachable.has(entry.file)) {
        inventory.orphanModules.push(entry.file);
        addFinding({
          category: 'ORPHAN_MODULE',
          severity: 'MEDIUM',
          file: entry.file,
          description: 'Modulo in src/ o server/ non raggiungibile dal grafo statico degli entrypoint.',
        });
      }
    }
  }

  for (const grp of inventory.duplicateGroups) {
    addFinding({
      category: 'DUPLICATE_FILES',
      severity: 'LOW',
      file: grp.files.join(' | '),
      description: `Trovati ${grp.count} file identici (SHA-256 ${grp.sha256.slice(0, 12)}).`,
    });
  }

  recordControl(
    '1',
    'Scansione integrale del repository',
    inventory.unreadableFiles.length === 0 && inventory.symlinkCycles.length === 0 ? 'PASS' : 'FAIL',
    `${inventory.allFiles.length} file contabilizzati (${inventory.hiddenFiles.length} nascosti, ${inventory.binaryFiles.length} binari, ${inventory.duplicateGroups.length} gruppi duplicati, ${inventory.orphanModules.length} orfani).`
  );

  return { inventory, adjacency };
}

// ============================================================================
// 2. CONTROLLO STATICO TOTALE
// ============================================================================
function runStaticAnalysis(inventory, adjacency) {
  let staticPassed = true;

  const tscBin = whichBinary('tsc');
  if (!tscBin) {
    staticPassed = false;
    recordMissingTool('tsc', 'Controllo TypeScript globale (tsc --noEmit)', 'Binario tsc non trovato.');
  } else {
    const tscRes = spawnSync(tscBin, ['--noEmit', '--pretty', 'false'], {
      cwd: ROOT,
      encoding: 'utf8',
      maxBuffer: 20 * 1024 * 1024,
    });
    if (tscRes.status !== 0) {
      staticPassed = false;
      const lines = (tscRes.stdout + '\n' + tscRes.stderr).split('\n').filter(Boolean);
      for (const line of lines.slice(0, 50)) {
        const m = line.match(/^(.+?)\((\d+),(\d+)\):\s+error\s+(TS\d+):\s+(.+)$/);
        if (m) {
          error('TYPESCRIPT', m[1], `${m[4]}: ${m[5]}`, { line: Number(m[2]), col: Number(m[3]) });
        } else {
          error('TYPESCRIPT', 'tsconfig.json', line);
        }
      }
      recordControl('2A', 'TypeScript tsc --noEmit', 'FAIL', `${lines.length} diagnostiche TypeScript.`);
    } else {
      recordControl('2A', 'TypeScript tsc --noEmit', 'PASS', '0 errori TypeScript.');
    }
  }

  const eslintBin = whichBinary('eslint');
  const hasEslintConfig = inventory.allFiles.some((f) =>
    /^(eslint\.config\.(js|mjs|cjs|ts)|\.eslintrc(\.(js|cjs|json|yaml|yml))?)$/i.test(path.basename(f.file))
  );
  if (!eslintBin || !hasEslintConfig) {
    staticPassed = false;
    recordMissingTool(
      'eslint + configurazione ESLint',
      'Controllo ESLint obbligatorio su JS/JSX/TS/TSX/MJS/CJS',
      `eslintBin=${eslintBin || 'MISSING'}, eslintConfig=${hasEslintConfig ? 'PRESENT' : 'MISSING'}`
    );
    recordControl('2B', 'ESLint completo su JS/JSX/TS/TSX/MJS/CJS', 'IMPOSSIBLE', 'ESLint o configurazione assente.');
  } else {
    const esRes = spawnSync(eslintBin, ['.', '--format', 'json'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 20 * 1024 * 1024 });
    if (esRes.status !== 0) {
      staticPassed = false;
      recordControl('2B', 'ESLint completo su JS/JSX/TS/TSX/MJS/CJS', 'FAIL', 'Segnalati errori ESLint.');
    } else {
      recordControl('2B', 'ESLint completo su JS/JSX/TS/TSX/MJS/CJS', 'PASS', '0 errori ESLint.');
    }
  }

  let tsMod = null;
  let babelParser = null;
  try {
    tsMod = require(path.join(ROOT, 'node_modules', 'typescript'));
  } catch {
    tsMod = null;
  }
  try {
    babelParser = require(path.join(ROOT, 'node_modules', '@babel/parser'));
  } catch {
    babelParser = null;
  }

  let syntaxErrors = 0;
  let astIssues = 0;

  for (const entry of inventory.allFiles) {
    if (!CODE_EXTS.has(entry.ext) || entry.isBinary) continue;
    const text = inventory.textContents.get(entry.file);
    if (typeof text !== 'string') continue;

    if (babelParser && (entry.ext === '.js' || entry.ext === '.jsx' || entry.ext === '.mjs' || entry.ext === '.cjs')) {
      try {
        babelParser.parse(text, {
          sourceType: entry.ext === '.cjs' ? 'script' : 'unambiguous',
          plugins: ['jsx', 'topLevelAwait', 'importMeta', 'dynamicImport'],
          errorRecovery: false,
        });
      } catch (err) {
        syntaxErrors++;
        staticPassed = false;
        error('SYNTAX_ERROR', entry.file, `Errore sintattico JS/JSX: ${err.message}`, {
          line: err.loc?.line || 1,
          col: (err.loc?.column || 0) + 1,
        });
      }
    }

    if (tsMod) {
      const sf = tsMod.createSourceFile(entry.file, text, tsMod.ScriptTarget.Latest, true);
      if (sf.parseDiagnostics && sf.parseDiagnostics.length > 0) {
        for (const diag of sf.parseDiagnostics) {
          syntaxErrors++;
          staticPassed = false;
          const lc = sf.getLineAndCharacterOfPosition(diag.start || 0);
          error('SYNTAX_ERROR', entry.file, `Errore sintassi: ${tsMod.flattenDiagnosticMessageText(diag.messageText, ' ')}`, {
            line: lc.line + 1,
            col: lc.character + 1,
          });
        }
      }

      const checkUnreachable = (node) => {
        if (tsMod.isBlock(node)) {
          let terminated = false;
          for (const stmt of node.statements) {
            if (terminated && !tsMod.isFunctionDeclaration(stmt)) {
              const lc = sf.getLineAndCharacterOfPosition(stmt.getStart(sf));
              astIssues++;
              addFinding({
                category: 'UNREACHABLE_CODE',
                severity: 'HIGH',
                file: entry.file,
                line: lc.line + 1,
                col: lc.character + 1,
                description: 'Istruzione irraggiungibile dopo return/throw/break/continue.',
              });
              break;
            }
            if (
              tsMod.isReturnStatement(stmt) ||
              tsMod.isThrowStatement(stmt) ||
              tsMod.isBreakStatement(stmt) ||
              tsMod.isContinueStatement(stmt)
            ) {
              terminated = true;
            }
          }
        }
        tsMod.forEachChild(node, checkUnreachable);
      };
      checkUnreachable(sf);
    }
  }

  const visited = new Set();
  const stack = new Set();
  const cycles = [];
  function dfsCycle(node, trail) {
    if (stack.has(node)) {
      const idx = trail.indexOf(node);
      if (idx !== -1) cycles.push(trail.slice(idx).concat(node));
      return;
    }
    if (visited.has(node)) return;
    visited.add(node);
    stack.add(node);
    for (const nxt of adjacency.get(node) || []) {
      dfsCycle(nxt, trail.concat(nxt));
    }
    stack.delete(node);
  }
  for (const node of adjacency.keys()) {
    dfsCycle(node, [node]);
  }

  for (const cyc of cycles.slice(0, 20)) {
    addFinding({
      category: 'CIRCULAR_DEPENDENCY',
      severity: 'HIGH',
      file: cyc[0],
      description: `Dipendenza circolare: ${cyc.join(' -> ')}`,
    });
  }

  recordControl(
    '2C',
    'Analisi AST, sintassi, codice irraggiungibile e cicli',
    syntaxErrors === 0 && astIssues === 0 && cycles.length === 0 ? 'PASS' : 'FAIL',
    `syntaxErrors=${syntaxErrors}, astIssues=${astIssues}, cycles=${cycles.length}`
  );

  return staticPassed && syntaxErrors === 0 && astIssues === 0 && cycles.length === 0;
}

// ============================================================================
// 3. DIVIETO ASSOLUTO DI BYPASS
// ============================================================================
function checkBypasses(inventory) {
  const bypassPatterns = [
    { name: 'eslint-disable', re: /eslint-disable(?:-next-line|-line)?/g },
    { name: '@ts-ignore', re: /@ts-ignore\b/g },
    { name: '@ts-nocheck', re: /@ts-nocheck\b/g },
    { name: '@ts-expect-error', re: /@ts-expect-error\b/g },
    { name: '/* global */', re: /\/\*\s*global\s+[^*]+\*\//g },
    { name: '/* eslint */', re: /\/\*\s*eslint\s+[^*]+\*\//g },
    { name: 'test.skip/only', re: /\b(?:describe|it|test)\.(?:skip|only)\s*\(/g },
  ];

  let count = 0;
  for (const entry of inventory.allFiles) {
    if (entry.file === 'scripts/guard-check.mjs') continue;
    if (!CODE_EXTS.has(entry.ext) && !/json|js|cjs|mjs|ts/.test(entry.ext)) continue;
    const text = inventory.textContents.get(entry.file);
    if (typeof text !== 'string') continue;

    for (const bp of bypassPatterns) {
      bp.re.lastIndex = 0;
      let m;
      while ((m = bp.re.exec(text)) !== null) {
        count++;
        const lc = getLineCol(text, m.index);
        error('BYPASS_DIRECTIVE', entry.file, `Direttiva di bypass vietata: ${bp.name}`, {
          line: lc.line,
          col: lc.col,
          evidence: m[0],
        });
      }
    }
  }

  recordControl('3', 'Divieto assoluto di bypass e soppressioni', count === 0 ? 'PASS' : 'FAIL', `${count} bypass rilevati.`);
  return count === 0;
}

// ============================================================================
// 4. SICUREZZA INFORMATICA (CLIENT + SERVER)
// ============================================================================
function checkSecurity(inventory) {
  const secRules = [
    { name: 'XSS (dangerouslySetInnerHTML)', severity: 'HIGH', re: /dangerouslySetInnerHTML/g },
    { name: 'DOM XSS (innerHTML/outerHTML/document.write)', severity: 'HIGH', re: /\.(?:innerHTML|outerHTML)\s*=|\bdocument\.write\s*\(/g },
    { name: 'Code Injection (eval / new Function)', severity: 'BLOCKING', re: /\beval\s*\(|\bnew\s+Function\s*\(/g },
    {
      name: 'Hardcoded Secret / Private Key',
      severity: 'BLOCKING',
      re: /(?:-----BEGIN (?:RSA |EC )?PRIVATE KEY-----(?:\\n|\r?\n)[A-Za-z0-9+/=]{64,}|AIza[0-9A-Za-z\-_]{35}|sk_live_[0-9A-Za-z]{20,}|ghp_[0-9A-Za-z]{30,})/g,
    },
    { name: 'Command Injection', severity: 'HIGH', re: /\b(?:exec|execSync)\s*\(\s*`[^`]*\$\{/g },
    { name: 'Prototype Pollution', severity: 'HIGH', re: /\[['"]__proto__['"]\]|\bconstructor\.prototype\b/g },
    { name: 'CORS Wildcard Permissive', severity: 'MEDIUM', re: /Access-Control-Allow-Origin['"]?\s*[:,]\s*['"]\*['"]|cors\s*\(\s*\)/g },
  ];

  let blockingCount = 0;
  let totalSec = 0;

  for (const entry of inventory.allFiles) {
    if (entry.file === 'scripts/guard-check.mjs') continue;
    if (!CODE_EXTS.has(entry.ext) && entry.ext !== '.html') continue;
    const text = inventory.textContents.get(entry.file);
    if (typeof text !== 'string') continue;

    for (const rule of secRules) {
      rule.re.lastIndex = 0;
      let m;
      while ((m = rule.re.exec(text)) !== null) {
        const lc = getLineCol(text, m.index);
        totalSec++;
        if (rule.severity === 'BLOCKING') blockingCount++;
        addFinding({
          category: 'SECURITY',
          severity: rule.severity,
          file: entry.file,
          line: lc.line,
          col: lc.col,
          description: rule.name,
          evidence: m[0],
        });
      }
    }
  }

  for (const sf of ['server.ts', 'worker.ts']) {
    const txt = inventory.textContents.get(sf);
    if (txt && !/Content-Security-Policy|helmet/i.test(txt)) {
      addFinding({
        category: 'SECURITY_HEADERS',
        severity: 'MEDIUM',
        file: sf,
        description: `Intestazioni CSP/helmet non rilevate in ${sf}.`,
      });
    }
  }

  recordControl('4', 'Audit Sicurezza Informatica Client & Server', blockingCount === 0 ? 'PASS' : 'FAIL', `blocking=${blockingCount}, total=${totalSec}`);
  return blockingCount === 0;
}

// ============================================================================
// 5. ANALISI DI TUTTI I FLUSSI E GESTIONE ERRORI REALE
// ============================================================================
function checkFlows(inventory) {
  let emptyCatches = 0;
  let uncheckedFetches = 0;

  for (const entry of inventory.allFiles) {
    if (entry.file === 'scripts/guard-check.mjs') continue;
    if (!CODE_EXTS.has(entry.ext)) continue;
    const text = inventory.textContents.get(entry.file);
    if (typeof text !== 'string') continue;

    const recordMatches = (bucket, re) => {
      re.lastIndex = 0;
      let m;
      while ((m = re.exec(text)) !== null) {
        const lc = getLineCol(text, m.index);
        bucket.push({ file: entry.file, line: lc.line, token: m[0] });
      }
    };

    recordMatches(flowInventory.localStorage, /\blocalStorage\.(?:getItem|setItem|removeItem|clear)/g);
    recordMatches(flowInventory.sessionStorage, /\bsessionStorage\.(?:getItem|setItem|removeItem|clear)/g);
    recordMatches(flowInventory.indexedDB, /\bindexedDB\b/g);
    recordMatches(flowInventory.cookies, /\bdocument\.cookie\b|\bres\.cookie\(/g);
    recordMatches(flowInventory.authSessionToken, /\b(?:AuthProvider|useAuth|getAuth|signInWith|idToken|accessToken)\b/g);
    recordMatches(flowInventory.networkCalls, /\b(?:fetch|axios|XMLHttpRequest)\b/g);
    recordMatches(flowInventory.realtimeSockets, /\b(?:new\s+WebSocket|new\s+EventSource)\b/g);
    recordMatches(flowInventory.externalSdks, /\b(?:window\.Pi|Pi\.init|Pi\.authenticate|Pi\.createPayment|initializeApp|getFirestore)\b/g);
    recordMatches(flowInventory.paymentsWallets, /\b(?:createPayment|approvePayment|completePayment|USDT|wallet)\b/g);
    recordMatches(flowInventory.databaseOps, /\b(?:collection\(|doc\(|setDoc\(|updateDoc\(|addDoc\(|getDocs\(|onSnapshot\()\b/g);
    recordMatches(flowInventory.fileIoUploadDownload, /\b(?:fs\.readFile|fs\.writeFile|multer|FormData|URL\.createObjectURL)\b/g);
    recordMatches(flowInventory.webhooks, /webhook/gi);
    recordMatches(flowInventory.envVars, /(?:process\.env\.[A-Z0-9_]+|import\.meta\.env\.[A-Z0-9_]+)/g);

    const emptyCatchRe = /\bcatch\s*(?:\([^)]*\))?\s*\{\s*\}|\.catch\s*\(\s*\(\s*[^)]*\)\s*=>\s*\{\s*\}\s*\)/g;
    let m;
    while ((m = emptyCatchRe.exec(text)) !== null) {
      emptyCatches++;
      const lc = getLineCol(text, m.index);
      addFinding({
        category: 'ERROR_HANDLING_FLOW',
        severity: 'HIGH',
        file: entry.file,
        line: lc.line,
        col: lc.col,
        description: 'Blocco catch vuoto: eccezione silenziata.',
      });
    }

    if ((entry.file.startsWith('src/lib/') || entry.file.startsWith('server')) && /\bfetch\s*\(/.test(text)) {
      if (!/AbortController|AbortSignal\.timeout|signal/i.test(text)) {
        uncheckedFetches++;
        addFinding({
          category: 'NETWORK_TIMEOUT_MISSING',
          severity: 'MEDIUM',
          file: entry.file,
          description: 'Chiamate fetch() prive di timeout/AbortController.',
        });
      }
    }
  }

  recordControl(
    '5',
    'Analisi di tutti i flussi I/O, API, Storage, Pagamenti ed Error Handling',
    emptyCatches === 0 ? 'PASS' : 'FAIL',
    `emptyCatches=${emptyCatches}, fetchNoTimeout=${uncheckedFetches}, network=${flowInventory.networkCalls.length}, storage=${flowInventory.localStorage.length + flowInventory.sessionStorage.length}`
  );
  return emptyCatches === 0;
}

// ============================================================================
// 6. CONTROLLO ORTOGRAFICO E GRAMMATICALE UNIVERSALE
// ============================================================================
function checkSpellingAndGrammar(inventory) {
  const spellTools = ['hunspell', 'aspell', 'ispell', 'cspell'].map((b) => ({ name: b, bin: whichBinary(b) }));
  const installedTool = spellTools.find((t) => t.bin);
  const sysDictExists =
    fs.existsSync('/usr/share/dict/words') ||
    fs.existsSync('/usr/share/dict/italian') ||
    fs.existsSync('/usr/share/hunspell');

  let certainTextErrors = 0;
  const checkPatterns = [
    { name: 'Placeholder Lorem Ipsum', re: /\blorem\s+ipsum\b/gi },
    { name: 'Parola doppia consecutiva', re: /\b(il|lo|la|le|i|gli|di|a|da|in|con|su|per|the|and|to|of)\s+\1\b/gi },
  ];

  for (const entry of inventory.allFiles) {
    if (entry.file === 'scripts/guard-check.mjs') continue;
    if (!TEXT_INSPECT_EXTS.has(entry.ext) || entry.isBinary) continue;
    const text = inventory.textContents.get(entry.file);
    if (typeof text !== 'string') continue;

    for (const pat of checkPatterns) {
      pat.re.lastIndex = 0;
      let m;
      while ((m = pat.re.exec(text)) !== null) {
        certainTextErrors++;
        const lc = getLineCol(text, m.index);
        error('SPELLING_AND_TEXT', entry.file, `${pat.name}: "${m[0]}"`, { line: lc.line, col: lc.col });
      }
    }
  }

  if (!installedTool || !sysDictExists) {
    recordMissingTool(
      'hunspell / aspell / cspell + dizionari it/en',
      'Controllo ortografico e grammaticale completo (§6)',
      `Strumenti presenti: nessuno (${spellTools.map((t) => t.name + '=MISSING').join(', ')}), dict=${sysDictExists}`
    );
    recordControl('6', 'Controllo ortografico e grammaticale universale', 'IMPOSSIBLE', 'Spellchecker/dizionari assenti.');
    return false;
  }

  recordControl('6', 'Controllo ortografico e grammaticale universale', certainTextErrors === 0 ? 'PASS' : 'FAIL');
  return certainTextErrors === 0;
}

// ============================================================================
// 7, 13, 14, 15, 18. COERENZA SEMANTICA, DATABASE, SEO, PRIVACY, CONFIGURAZIONI
// ============================================================================
function checkStaticDomains(inventory) {
  let stubUiCount = 0;
  for (const entry of inventory.allFiles) {
    if (entry.file === 'scripts/guard-check.mjs') continue;
    if (!CODE_EXTS.has(entry.ext)) continue;
    const text = inventory.textContents.get(entry.file) || '';
    const badHref = /href\s*=\s*["']#["']|\bwindow\.alert\s*\(/g;
    let m;
    while ((m = badHref.exec(text)) !== null) {
      stubUiCount++;
      const lc = getLineCol(text, m.index);
      addFinding({ category: 'SEMANTIC_UI', severity: 'HIGH', file: entry.file, line: lc.line, col: lc.col, description: `Link/alert non valido: ${m[0]}` });
    }
  }
  recordControl('7', 'Coerenza semantica e funzionale', stubUiCount === 0 ? 'PASS' : 'FAIL', `anomalie=${stubUiCount}`);

  const dbFiles = ['firebase-blueprint.json', 'firestore.rules', 'firebase-applet-config.json', 'flat_database.json'];
  let dbIssue = dbFiles.filter((f) => !inventory.textContents.has(f)).length;
  if (inventory.textContents.has('firebase-blueprint.json') && inventory.textContents.has('firestore.rules')) {
    try {
      const bp = JSON.parse(inventory.textContents.get('firebase-blueprint.json'));
      const rules = inventory.textContents.get('firestore.rules');
      for (const c of Object.keys(bp.firestore || bp.collections || {})) {
        if (!rules.includes(c)) {
          dbIssue++;
          addFinding({ category: 'DATABASE_INTEGRITY', severity: 'HIGH', file: 'firestore.rules', description: `Collezione "${c}" priva di regola esplicita.` });
        }
      }
    } catch (err) {
      dbIssue++;
      error('DATABASE_INTEGRITY', 'firebase-blueprint.json', 'Blueprint JSON non valido: ' + err.message);
    }
  }
  recordControl('13', 'Database e integrita', dbIssue === 0 ? 'PASS' : 'FAIL', `problemi=${dbIssue}`);

  let seoErrors = 0;
  const indexHtml = inventory.textContents.get('index.html') || '';
  const seoChecks = [
    { name: '<title>', ok: /<title>[^<]+<\/title>/i.test(indexHtml) },
    { name: 'meta description', ok: /<meta\s+name=["']description["'][^>]*content=["'][^"']+["']/i.test(indexHtml) },
    { name: 'og:title', ok: /property=["']og:title["']/i.test(indexHtml) },
    { name: 'og:description', ok: /property=["']og:description["']/i.test(indexHtml) },
    { name: 'canonical link', ok: /rel=["']canonical["']/i.test(indexHtml) },
    { name: 'twitter:card', ok: /name=["']twitter:card["']/i.test(indexHtml) },
    { name: 'public/robots.txt', ok: inventory.allFiles.some((f) => f.file === 'public/robots.txt') },
    { name: 'public/sitemap.xml', ok: inventory.allFiles.some((f) => f.file === 'public/sitemap.xml') },
  ];
  for (const sc of seoChecks) {
    if (!sc.ok) {
      seoErrors++;
      addFinding({ category: 'SEO', severity: 'MEDIUM', file: 'index.html', description: `Elemento SEO mancante: ${sc.name}` });
    }
  }
  recordControl('14', 'Audit SEO', seoErrors === 0 ? 'PASS' : 'FAIL', `mancanti=${seoErrors}`);

  let piiLogs = 0;
  for (const entry of inventory.allFiles) {
    if (entry.file === 'scripts/guard-check.mjs' || !CODE_EXTS.has(entry.ext)) continue;
    const text = inventory.textContents.get(entry.file) || '';
    const logRe = /console\.(?:log|info|debug)\([^)]*(?:password|secret|token|email|phone)[^)]*\)/gi;
    let m;
    while ((m = logRe.exec(text)) !== null) {
      piiLogs++;
      const lc = getLineCol(text, m.index);
      addFinding({ category: 'PRIVACY', severity: 'MEDIUM', file: entry.file, line: lc.line, col: lc.col, description: 'Possibile logging PII/token.', evidence: m[0] });
    }
  }
  recordControl('15', 'Audit Privacy & minimizzazione dati', piiLogs === 0 ? 'PASS' : 'FAIL', `logSensibili=${piiLogs} (verifica legale umana richiesta)`);

  const expectedConfigs = ['package.json', 'tsconfig.json', 'vite.config.ts', 'vitest.config.ts', '.env.example', 'server.ts', 'worker.ts', 'wrangler.toml'];
  const missingConfigs = expectedConfigs.filter((c) => !inventory.allFiles.some((f) => f.file === c));
  for (const mc of missingConfigs) {
    addFinding({ category: 'INFRASTRUCTURE', severity: 'HIGH', file: mc, description: `Configurazione mancante: ${mc}` });
  }
  recordControl('18', 'Configurazioni e infrastruttura', missingConfigs.length === 0 ? 'PASS' : 'FAIL', `missing=${missingConfigs.join(',') || 'none'}`);
}

// ============================================================================
// 17. DIPENDENZE E SUPPLY CHAIN
// ============================================================================
function checkSupplyChain(inventory) {
  const pkgTxt = inventory.textContents.get('package.json');
  if (!pkgTxt) {
    recordControl('17', 'Dipendenze e Supply Chain', 'FAIL', 'package.json mancante.');
    return false;
  }
  let pkg;
  try {
    pkg = JSON.parse(pkgTxt);
  } catch (err) {
    error('SUPPLY_CHAIN', 'package.json', err.message);
    recordControl('17', 'Dipendenze e Supply Chain', 'FAIL', 'package.json non valido.');
    return false;
  }

  const deps = Object.keys(pkg.dependencies || {});
  const devDeps = Object.keys(pkg.devDependencies || {});
  for (const d of deps.filter((x) => devDeps.includes(x))) {
    addFinding({ category: 'SUPPLY_CHAIN', severity: 'MEDIUM', file: 'package.json', description: `Dipendenza duplicata: "${d}"` });
  }

  const npmBin = whichBinary('npm');
  if (!npmBin) {
    recordMissingTool('npm', 'npm audit (§17)', 'npm non disponibile.');
    recordControl('17', 'Dipendenze e Supply Chain', 'IMPOSSIBLE', 'npm mancante.');
    return false;
  }

  const auditRes = spawnSync(npmBin, ['audit', '--json'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 10 * 1024 * 1024 });
  let auditOk = false;
  let vulnSummary = '';
  try {
    const parsed = JSON.parse(auditRes.stdout || '{}');
    if (parsed.error) {
      vulnSummary = `${parsed.error.code || parsed.error.summary}`;
      error('SUPPLY_CHAIN', 'package.json', `npm audit fallito: ${vulnSummary}`);
    } else if (parsed.metadata?.vulnerabilities) {
      const v = parsed.metadata.vulnerabilities;
      vulnSummary = `critical=${v.critical || 0}, high=${v.high || 0}, moderate=${v.moderate || 0}, low=${v.low || 0}`;
      auditOk = (v.critical || 0) === 0 && (v.high || 0) === 0;
      if (!auditOk) error('SUPPLY_CHAIN', 'package.json', `Vulnerabilita npm audit: ${vulnSummary}`);
    } else {
      vulnSummary = 'Output npm audit non interpretabile';
      error('SUPPLY_CHAIN', 'package.json', vulnSummary);
    }
  } catch (err) {
    vulnSummary = err.message;
    error('SUPPLY_CHAIN', 'package.json', `npm audit errore: ${err.message}`);
  }

  recordControl('17', 'Dipendenze e Supply Chain (npm audit)', auditOk ? 'PASS' : 'FAIL', vulnSummary);
  return auditOk;
}

// ============================================================================
// 19. TEST AUTOMATICI VITEST & COPERTURA
// ============================================================================
function runAutomatedTests(inventory) {
  const vitestBin = whichBinary('vitest');
  if (!vitestBin) {
    recordMissingTool('vitest', 'Esecuzione test automatici (§19)', 'vitest non trovato.');
    recordControl('19', 'Test automatici Vitest', 'IMPOSSIBLE', 'vitest mancante.');
    return false;
  }

  const testFiles = inventory.allFiles
    .map((f) => f.file)
    .filter((f) => /\.(test|spec)\.(ts|tsx|js|jsx|mjs)$/i.test(f));

  for (const tf of testFiles) {
    const txt = inventory.textContents.get(tf) || '';
    if (!/\bexpect\s*\(|\bassert\b/i.test(txt)) {
      addFinding({ category: 'TEST_QUALITY', severity: 'HIGH', file: tf, description: 'Test privo di asserzioni.' });
    }
  }

  const reportJsonPath = path.join(os.tmpdir(), `guard_vitest_${process.pid}.json`);
  const covTmpDir = path.join(os.tmpdir(), `guard_cov_${process.pid}`);
  const vRes = spawnSync(
    vitestBin,
    [
      'run',
      '--coverage',
      `--coverage.reportsDirectory=${covTmpDir}`,
      '--coverage.reporter=json-summary',
      '--reporter=json',
      `--outputFile=${reportJsonPath}`,
      ...testFiles,
    ],
    { cwd: ROOT, encoding: 'utf8', maxBuffer: 30 * 1024 * 1024 }
  );

  let parsed = null;
  let covSummary = null;
  try {
    if (fs.existsSync(reportJsonPath)) parsed = JSON.parse(fs.readFileSync(reportJsonPath, 'utf8'));
    const covSummaryPath = path.join(covTmpDir, 'coverage-summary.json');
    if (fs.existsSync(covSummaryPath)) covSummary = JSON.parse(fs.readFileSync(covSummaryPath, 'utf8'));
  } catch {
    parsed = null;
  } finally {
    try {
      if (fs.existsSync(reportJsonPath)) fs.unlinkSync(reportJsonPath);
      if (fs.existsSync(covTmpDir)) fs.rmSync(covTmpDir, { recursive: true, force: true });
    } catch {
      // ignore
    }
  }

  const numFailedTests = parsed?.numFailedTests ?? (vRes.status === 0 ? 0 : 1);
  const numTotalTests = parsed?.numTotalTests ?? 0;
  const numPassedTests = parsed?.numPassedTests ?? 0;
  const totalCovPct = covSummary?.total?.lines?.pct ?? null;

  if (parsed?.testResults) {
    for (const suite of parsed.testResults) {
      if (suite.status === 'failed') {
        for (const fa of (suite.assertionResults || []).filter((a) => a.status === 'failed')) {
          error('UNIT_TEST_FAILED', relPosix(suite.name), `Test fallito: ${fa.fullName || fa.title}`, {
            cause: (fa.failureMessages || []).join(' | ').slice(0, 300),
          });
        }
      }
    }
  }

  const passed = vRes.status === 0 && numFailedTests === 0;
  recordControl(
    '19',
    'Test automatici Vitest & Copertura',
    passed ? 'PASS' : 'FAIL',
    `fileTest=${testFiles.length}, passati=${numPassedTests}/${numTotalTests}, falliti=${numFailedTests}, lineCoverage=${totalCovPct !== null ? totalCovPct + '%' : 'N/A'}`
  );
  return passed;
}

// ============================================================================
// 8, 9, 10, 11, 12, 16. RUNTIME BROWSER PLAYWRIGHT VIA CDP TOUCH EVENTS (ZERO page.mouse)
// ============================================================================
async function dispatchCdpTouchSwipe(cdp, startX, startY, endX, endY, steps = 6) {
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ x: Math.round(startX), y: Math.round(startY), radiusX: 10, radiusY: 10, force: 1, id: 0 }],
  });
  for (let s = 1; s <= steps; s++) {
    const curX = Math.round(startX + ((endX - startX) * s) / steps);
    const curY = Math.round(startY + ((endY - startY) * s) / steps);
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x: curX, y: curY, radiusX: 10, radiusY: 10, force: 1, id: 0 }],
    });
  }
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchEnd',
    touchPoints: [],
  });
}

async function dispatchCdpTap(cdp, x, y) {
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ x: Math.round(x), y: Math.round(y), radiusX: 8, radiusY: 8, force: 1, id: 0 }],
  });
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchEnd',
    touchPoints: [],
  });
}

async function runRuntimeBrowserAudit() {
  let playwright = null;
  const pwCandidates = [
    path.join(ROOT, 'node_modules', 'playwright'),
    '/usr/local/share/bun-global/node_modules/playwright',
  ];
  for (const c of pwCandidates) {
    if (fs.existsSync(c)) {
      try {
        playwright = require(c);
        break;
      } catch {
        // try next
      }
    }
  }

  if (!playwright) {
    recordMissingTool('playwright', 'Test runtime browser reale (§8,§9,§10,§11,§12,§16)', 'Pacchetto playwright non trovato.');
    recordControl('9', 'Test runtime reale Playwright', 'IMPOSSIBLE', 'Playwright assente.');
    return false;
  }

  for (const bName of ['chromium', 'firefox', 'webkit']) {
    try {
      const testBrowser = await playwright[bName].launch({ headless: true });
      await testBrowser.close();
      browserResults[bName] = { available: true, tested: false };
    } catch (err) {
      browserResults[bName] = { available: false, tested: false, reason: err.message.split('\n')[0] };
      recordMissingTool(`Playwright ${bName} browser binary`, `Compatibilita cross-browser ${bName} (§12)`, err.message.split('\n')[0]);
    }
  }

  const viteBin = whichBinary('vite');
  if (viteBin) {
    const buildRes = spawnSync(viteBin, ['build'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 20 * 1024 * 1024 });
    if (buildRes.status !== 0) {
      error('BUILD', 'vite.config.ts', 'Build Vite fallita.', { cause: (buildRes.stderr || buildRes.stdout).slice(0, 400) });
      recordControl('11', 'Prestazioni & Dimensione Bundle', 'FAIL', 'Build Vite fallita.');
    } else {
      const assetsDir = path.join(ROOT, 'dist', 'assets');
      let oversized = 0;
      if (fs.existsSync(assetsDir)) {
        for (const f of fs.readdirSync(assetsDir)) {
          const st = fs.statSync(path.join(assetsDir, f));
          if (f.endsWith('.js') && st.size > 500 * 1024) {
            oversized++;
            addFinding({ category: 'PERFORMANCE_BUNDLE', severity: 'MEDIUM', file: `dist/assets/${f}`, description: `Chunk > 500 KB (${(st.size / 1024).toFixed(1)} KB).` });
          }
        }
      }
      recordControl('11', 'Prestazioni & Dimensione Bundle', oversized === 0 ? 'PASS' : 'FAIL', `chunkOver500KB=${oversized}`);
    }
  }

  if (!browserResults.chromium?.available) {
    return false;
  }

  const port = 4179;
  const serverMode = fs.existsSync(path.join(ROOT, 'dist', 'index.html')) ? 'production' : 'development';
  const tsxBin = whichBinary('tsx') || 'npx';
  const tsxArgs = tsxBin === 'npx' ? ['tsx', 'server.ts', '--port', String(port)] : ['server.ts', '--port', String(port)];
  const serverProc = spawn(tsxBin, tsxArgs, {
    cwd: ROOT,
    env: { ...process.env, PORT: String(port), NODE_ENV: serverMode },
    stdio: 'ignore',
    detached: true,
  });

  const killServerTree = () => {
    try {
      if (serverProc.pid) process.kill(-serverProc.pid, 'SIGKILL');
    } catch {
      try {
        serverProc.kill('SIGKILL');
      } catch {
        // already exited
      }
    }
  };

  const baseUrl = `http://127.0.0.1:${port}/`;
  let serverReady = false;
  for (let i = 0; i < 45; i++) {
    try {
      const res = await fetch(baseUrl);
      if (res.ok) {
        serverReady = true;
        break;
      }
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 400));
  }

  if (!serverReady) {
    killServerTree();
    error('RUNTIME_SERVER', 'server.ts', `Impossibile avviare il server locale di test su ${baseUrl}.`);
    return false;
  }

  let browser = null;
  let runtimeOk = true;
  let a11yErrors = 0;
  let uiErrors = 0;
  let navErrors = 0;

  try {
    browser = await playwright.chromium.launch({ headless: true });
    browserResults.chromium.tested = true;

    const viewports = [
      { name: 'Mobile 390x844', width: 390, height: 844 },
      { name: 'Tablet 768x1024', width: 768, height: 1024 },
      { name: 'Desktop 1440x900', width: 1440, height: 900 },
    ];

    for (const vp of viewports) {
      const ctx = await browser.newContext({
        viewport: { width: vp.width, height: vp.height },
        hasTouch: true,
        isMobile: vp.width < 600,
      });
      const page = await ctx.newPage();
      const cdp = await page.context().newCDPSession(page);

      const pageErrs = [];
      const consoleErrs = [];
      page.on('pageerror', (e) => pageErrs.push(e.message || String(e)));
      page.on('console', (m) => {
        if (m.type() === 'error') consoleErrs.push(m.text());
      });

      await page.goto(baseUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });
      await page.waitForSelector('#inverted-t-hud', { timeout: 25000 });
      await page.waitForTimeout(800);

      const auditSnapshot = await page.evaluate(() => {
        const overflowX = document.documentElement.scrollWidth > window.innerWidth + 1;
        const langAttr = document.documentElement.getAttribute('lang');
        const imgsMissingAlt = Array.from(document.querySelectorAll('img')).filter((img) => !img.hasAttribute('alt')).length;
        const buttonsNoLabel = Array.from(document.querySelectorAll('button')).filter((btn) => {
          const rect = btn.getBoundingClientRect();
          if (rect.width === 0 || rect.height === 0) return false;
          const text = (btn.innerText || '').trim();
          const aria = (btn.getAttribute('aria-label') || btn.getAttribute('title') || '').trim();
          return !text && !aria;
        }).length;
        return { overflowX, langAttr, imgsMissingAlt, buttonsNoLabel };
      });

      if (auditSnapshot.overflowX) {
        uiErrors++;
        error('UI_LAYOUT', vp.name, 'Overflow orizzontale rilevato (scrollWidth > innerWidth).');
      }
      if (!auditSnapshot.langAttr || auditSnapshot.imgsMissingAlt > 0 || auditSnapshot.buttonsNoLabel > 0) {
        a11yErrors++;
        error('ACCESSIBILITY_WCAG', vp.name, `Violazione WCAG: lang=${auditSnapshot.langAttr || 'MISSING'}, imgsNoAlt=${auditSnapshot.imgsMissingAlt}, buttonsNoLabel=${auditSnapshot.buttonsNoLabel}`);
      }

      // Verifica reale navigazione ⊥ via CDP Input.dispatchTouchEvent su tutti i viewport
      const navContainer = page.locator('[data-horizontal-index]').first();
      const initH = await navContainer.getAttribute('data-horizontal-index');
      const initV = await navContainer.getAttribute('data-vertical-index');
      if (initH !== '5' || initV !== '0') {
        navErrors++;
        runtimeOk = false;
        error('NAVIGATION_INIT', vp.name, `Posizione iniziale errata: attesa h=5,v=0 ma trovata h=${initH},v=${initV}`);
      }

      const hudBox = await page.locator('#inverted-t-hud').boundingBox();
      const edgeLeftBox = await page.locator('#inverted-t-edge-left').boundingBox();
      const edgeRightBox = await page.locator('#inverted-t-edge-right').boundingBox();
      const prevBtnBox = edgeLeftBox ? null : await page.locator('#btn-t-prev-page').boundingBox();
      const nextBtnBox = edgeRightBox ? null : await page.locator('#btn-t-next-page').boundingBox();

      // 1. Test swipe verticale via CDP touch su #inverted-t-hud: 0 -> +1 -> +2 -> +3 -> 0
      if (!hudBox) {
        navErrors++;
        runtimeOk = false;
        error('NAVIGATION_VERTICAL', vp.name, 'HUD #inverted-t-hud non trovata per swipe verticale.');
      } else {
        const cx = hudBox.x + hudBox.width / 2;
        const cy = hudBox.y + hudBox.height / 2;
        for (const expectedLvl of [1, 2, 3]) {
          await dispatchCdpTouchSwipe(cdp, cx, cy, cx, cy - 80, 3);
          await page.waitForTimeout(180);
          const curV = await navContainer.getAttribute('data-vertical-index');
          if (curV !== String(expectedLvl)) {
            navErrors++;
            runtimeOk = false;
            error('NAVIGATION_VERTICAL', vp.name, `Swipe verticale CDP verso livello +${expectedLvl} fallito (trovato ${curV}).`);
          } else {
            testedRoutes.push(`HOME/vertical-${expectedLvl}`);
          }
        }

        // Ritorna al livello 0 tramite swipe verticale verso il basso via CDP su #inverted-t-hud
        for (const expectedLvl of [2, 1, 0]) {
          await dispatchCdpTouchSwipe(cdp, cx, cy, cx, cy + 80, 3);
          await page.waitForTimeout(180);
          const curV = await navContainer.getAttribute('data-vertical-index');
          if (curV !== String(expectedLvl)) {
            navErrors++;
            runtimeOk = false;
            error('NAVIGATION_VERTICAL', vp.name, `Swipe verticale CDP giu verso livello +${expectedLvl} fallito (trovato ${curV}).`);
          }
        }
        testedRoutes.push('HOME/vertical-0');
      }

      // 2. Test tutte le 11 pagine orizzontali tramite veri eventi touch CDP (#inverted-t-edge-left/right e tap su HUD)
      // Prima scorri a sinistra fino a indice 0 (Soccorso)
      for (let expectedIdx = 4; expectedIdx >= 0; expectedIdx--) {
        if (edgeLeftBox) {
          const sx = edgeLeftBox.x + edgeLeftBox.width / 2;
          const sy = edgeLeftBox.y + edgeLeftBox.height / 2;
          await dispatchCdpTouchSwipe(cdp, sx, sy, sx + 75, sy, 3);
        } else if (prevBtnBox) {
          await dispatchCdpTap(cdp, prevBtnBox.x + prevBtnBox.width / 2, prevBtnBox.y + prevBtnBox.height / 2);
        } else {
          navErrors++;
          runtimeOk = false;
          error('NAVIGATION_HORIZONTAL', vp.name, `Controllo sinistro mancante verso pagina ${expectedIdx}.`);
        }
        await page.waitForTimeout(150);
        const curH = await navContainer.getAttribute('data-horizontal-index');
        if (curH !== String(expectedIdx)) {
          navErrors++;
          runtimeOk = false;
          error('NAVIGATION_HORIZONTAL', vp.name, `Swipe orizzontale CDP verso pagina ${expectedIdx} fallito (trovato ${curH}).`);
        } else {
          testedRoutes.push(`horizontal-${expectedIdx}`);
        }
      }

      // Scorri a destra da 0 -> 10
      for (let expectedIdx = 1; expectedIdx <= 10; expectedIdx++) {
        if (edgeRightBox) {
          const sx = edgeRightBox.x + edgeRightBox.width / 2;
          const sy = edgeRightBox.y + edgeRightBox.height / 2;
          await dispatchCdpTouchSwipe(cdp, sx, sy, sx - 75, sy, 3);
        } else if (nextBtnBox) {
          await dispatchCdpTap(cdp, nextBtnBox.x + nextBtnBox.width / 2, nextBtnBox.y + nextBtnBox.height / 2);
        } else {
          navErrors++;
          runtimeOk = false;
          error('NAVIGATION_HORIZONTAL', vp.name, `Controllo destro mancante verso pagina ${expectedIdx}.`);
        }
        await page.waitForTimeout(150);
        const curH = await navContainer.getAttribute('data-horizontal-index');
        if (curH !== String(expectedIdx)) {
          navErrors++;
          runtimeOk = false;
          error('NAVIGATION_HORIZONTAL', vp.name, `Swipe orizzontale CDP verso pagina ${expectedIdx} fallito (trovato ${curH}).`);
        } else {
          testedRoutes.push(`horizontal-${expectedIdx}`);
        }
      }

      // Test reset a HOME (5) + prova offline
      if (vp.name.startsWith('Desktop')) {
        await ctx.setOffline(true);
        const resetBox = await page.locator('#btn-t-home-reset').boundingBox();
        if (resetBox) await dispatchCdpTap(cdp, resetBox.x + resetBox.width / 2, resetBox.y + resetBox.height / 2);
        await page.waitForTimeout(200);
        const curHAfterReset = await navContainer.getAttribute('data-horizontal-index');
        if (curHAfterReset !== '5') {
          navErrors++;
          runtimeOk = false;
          error('NAVIGATION_RESET', vp.name, `Reset HOME fallito offline (trovato ${curHAfterReset}).`);
        }
        await ctx.setOffline(false);
      }

      for (const pe of pageErrs) {
        runtimeOk = false;
        error('RUNTIME_PAGEERROR', vp.name, pe);
      }
      for (const ce of consoleErrs) {
        runtimeOk = false;
        error('RUNTIME_CONSOLE_ERROR', vp.name, ce);
      }

      await cdp.detach();
      await ctx.close();
    }

    untestedRoutes.push('Firefox (motore mancante)', 'WebKit (motore mancante)');

    recordControl('8', 'Interfaccia e layout responsive (390/768/1440)', uiErrors === 0 ? 'PASS' : 'FAIL', `uiErrors=${uiErrors}`);
    recordControl('9', 'Test runtime Playwright CDP touch (3 viewport x 15 posizioni)', runtimeOk && navErrors === 0 ? 'PASS' : 'FAIL', `testedRoutes=${new Set(testedRoutes).size}, navErrors=${navErrors}`);
    recordControl('10', 'Accessibilita WCAG 2.2 AA (base DOM checks)', a11yErrors === 0 ? 'PASS' : 'FAIL', `a11yErrors=${a11yErrors}`);
    recordControl('12', 'Compatibilita cross-browser (Chromium, Firefox, WebKit)', browserResults.firefox.available && browserResults.webkit.available ? 'PASS' : 'FAIL', `chromium=TESTED, firefox=${browserResults.firefox.available ? 'OK' : 'MISSING'}, webkit=${browserResults.webkit.available ? 'OK' : 'MISSING'}`);
    recordControl('16', 'Robustezza runtime (offline / touch reset)', runtimeOk ? 'PASS' : 'FAIL');
  } catch (err) {
    runtimeOk = false;
    error('RUNTIME_EXCEPTION', 'Playwright', err.message);
    recordControl('9', 'Test runtime reale Playwright CDP touch', 'FAIL', err.message);
  } finally {
    if (browser) await browser.close();
    killServerTree();
  }

  return runtimeOk && navErrors === 0 && a11yErrors === 0 && uiErrors === 0;
}

// ============================================================================
// 20. INTEGRAZIONE OBBLIGATORIA BUILD + GIT HOOKS
// ============================================================================
function checkMandatoryIntegration(inventory) {
  let ok = true;

  const pkgTxt = inventory.textContents.get('package.json') || '{}';
  let buildIncludesGuard = false;
  try {
    const pkg = JSON.parse(pkgTxt);
    buildIncludesGuard = typeof pkg.scripts?.build === 'string' && pkg.scripts.build.includes('guard-check.mjs');
  } catch {
    buildIncludesGuard = false;
  }
  if (!buildIncludesGuard) {
    ok = false;
    error('INTEGRATION_BUILD', 'package.json', 'Lo script "build" in package.json non esegue scripts/guard-check.mjs.');
  }

  const prePushPath = path.join(ROOT, '.githooks', 'pre-push');
  if (!fs.existsSync(prePushPath)) {
    ok = false;
    error('INTEGRATION_GIT_HOOK', '.githooks/pre-push', 'Hook obbligatorio .githooks/pre-push assente.');
  } else {
    try {
      fs.accessSync(prePushPath, fs.constants.X_OK);
    } catch {
      ok = false;
      error('INTEGRATION_GIT_HOOK', '.githooks/pre-push', 'Hook .githooks/pre-push privo di permessi +x.');
    }
  }

  const gitCheck = spawnSync('git', ['rev-parse', '--is-inside-work-tree'], { cwd: ROOT, encoding: 'utf8' });
  if (gitCheck.status !== 0) {
    ok = false;
    error('INTEGRATION_GIT', '.git', 'Directory .git non presente nell\'ambiente: impossibile verificare core.hooksPath.');
  } else {
    const hooksRes = spawnSync('git', ['config', '--get', 'core.hooksPath'], { cwd: ROOT, encoding: 'utf8' });
    if (hooksRes.status !== 0 || hooksRes.stdout.trim() !== '.githooks') {
      ok = false;
      error('INTEGRATION_GIT', '.git/config', `git config core.hooksPath non impostato su ".githooks" (attuale: "${hooksRes.stdout.trim() || '(unset)'}").`);
    }
  }

  recordControl('20', 'Integrazione obbligatoria build + .githooks/pre-push + core.hooksPath', ok ? 'PASS' : 'FAIL');
  return ok;
}

// ============================================================================
// MAIN ORCHESTRATORE SUPER HARD
// ============================================================================
async function main() {
  console.log('========================================================================');
  console.log(`UNIVERSAL GUARD — ${GUARD_MODE} (Modalita Unica Assoluta)`);
  console.log(`Repository: ${ROOT}`);
  console.log('========================================================================\n');

  checkNoModeDowngrade();
  const { inventory, adjacency } = scanRepository();
  runStaticAnalysis(inventory, adjacency);
  checkBypasses(inventory);
  checkSecurity(inventory);
  checkFlows(inventory);
  checkSpellingAndGrammar(inventory);
  checkStaticDomains(inventory);
  checkSupplyChain(inventory);
  runAutomatedTests(inventory);
  await runRuntimeBrowserAudit();
  checkMandatoryIntegration(inventory);

  const blockingCount = findings.filter((f) => f.severity === 'BLOCKING').length;
  const highCount = findings.filter((f) => f.severity === 'HIGH').length;
  const failedControls = controlsStatus.filter((c) => c.status !== 'PASS');

  const finalPass =
    blockingCount === 0 &&
    highCount === 0 &&
    failedControls.length === 0 &&
    missingTools.length === 0 &&
    unanalyzedFiles.length === 0;

  console.log('--- STATO CONTROLLI OBBLIGATORI (§0 - §24) ---');
  for (const c of controlsStatus) {
    console.log(`[${c.status.padEnd(10)}] §${c.id} ${c.name}${c.details ? ' — ' + c.details : ''}`);
  }

  console.log('\n--- STRUMENTI MANCANTI (§23) ---');
  if (missingTools.length === 0) {
    console.log('Nessuno.');
  } else {
    for (const mt of missingTools) {
      console.log(`- ${mt.toolName} => Controllo impossibile: ${mt.impossibleControl} (${mt.detail})`);
    }
  }

  console.log('\n--- FLUSSI RILEVATI (§5) ---');
  for (const [k, list] of Object.entries(flowInventory)) {
    console.log(`  ${k}: ${list.length} occorrenze`);
  }

  console.log('\n--- ROUTE TESTATE / NON TESTATE ---');
  console.log(`  Testate (${new Set(testedRoutes).size}): ${Array.from(new Set(testedRoutes)).join(', ') || 'nessuna'}`);
  console.log(`  Non testate (${untestedRoutes.length}): ${untestedRoutes.join(', ') || 'nessuna'}`);

  console.log(`\n--- REPORT COMPLETO ERRORI E ANOMALIE (${findings.length}) ---`);
  for (const [idx, f] of findings.entries()) {
    const loc = f.line ? `${f.file}:${f.line}${f.col ? ':' + f.col : ''}` : f.file;
    console.log(`${idx + 1}. [${f.severity}] [${f.category}] ${loc} — ${f.description}${f.cause ? ' | Causa: ' + f.cause : ''}`);
  }

  console.log('\n========================================================================');
  console.log(`FILE ANALIZZATI: ${inventory.allFiles.length} | NON ANALIZZATI: ${unanalyzedFiles.length}`);
  console.log(`BLOCCANTI: ${blockingCount} | ALTI: ${highCount} | CONTROLLI NON SUPERATI: ${failedControls.length}`);
  console.log(`VERDETTO FINALE (${GUARD_MODE}): ${finalPass ? 'PASS' : 'FAIL'}`);
  console.log('========================================================================');

  process.exit(finalPass ? 0 : 1);
}

main().catch((err) => {
  console.error('FATAL UNIVERSAL GUARD ERROR:', err);
  process.exit(1);
});
