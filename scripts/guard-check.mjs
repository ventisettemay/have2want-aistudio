import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = process.cwd();
const EXCLUDED_DIRS = new Set(['node_modules', 'dist', '.git']);
const CODE_EXTENSIONS = new Set(['.js', '.jsx', '.ts', '.tsx', '.mjs', '.cjs']);
const ALL_TARGET_EXTENSIONS = new Set([...CODE_EXTENSIONS, '.css']);
const JS_ESLINT_EXTENSIONS = new Set(['.js', '.jsx', '.mjs', '.cjs']);
const TS_EXTENSIONS = new Set(['.ts', '.tsx']);

const MODE = 'SUPER HARD';

const STANDARD_GLOBALS = {
  // ECMAScript
  Array: 'readonly',
  ArrayBuffer: 'readonly',
  BigInt: 'readonly',
  Boolean: 'readonly',
  DataView: 'readonly',
  Date: 'readonly',
  Error: 'readonly',
  EvalError: 'readonly',
  Float32Array: 'readonly',
  Float64Array: 'readonly',
  Function: 'readonly',
  Infinity: 'readonly',
  Int8Array: 'readonly',
  Int16Array: 'readonly',
  Int32Array: 'readonly',
  Intl: 'readonly',
  JSON: 'readonly',
  Map: 'readonly',
  Math: 'readonly',
  NaN: 'readonly',
  Number: 'readonly',
  Object: 'readonly',
  Promise: 'readonly',
  Proxy: 'readonly',
  RangeError: 'readonly',
  ReferenceError: 'readonly',
  Reflect: 'readonly',
  RegExp: 'readonly',
  Set: 'readonly',
  String: 'readonly',
  Symbol: 'readonly',
  SyntaxError: 'readonly',
  TypeError: 'readonly',
  URIError: 'readonly',
  Uint8Array: 'readonly',
  Uint8ClampedArray: 'readonly',
  Uint16Array: 'readonly',
  Uint32Array: 'readonly',
  WeakMap: 'readonly',
  WeakSet: 'readonly',
  decodeURI: 'readonly',
  decodeURIComponent: 'readonly',
  encodeURI: 'readonly',
  encodeURIComponent: 'readonly',
  globalThis: 'readonly',
  isFinite: 'readonly',
  isNaN: 'readonly',
  parseFloat: 'readonly',
  parseInt: 'readonly',
  structuredClone: 'readonly',
  undefined: 'readonly',
  // Browser + Web APIs
  AbortController: 'readonly',
  AbortSignal: 'readonly',
  Audio: 'readonly',
  AudioContext: 'readonly',
  Blob: 'readonly',
  BroadcastChannel: 'readonly',
  CanvasRenderingContext2D: 'readonly',
  ClipboardItem: 'readonly',
  CustomEvent: 'readonly',
  DOMException: 'readonly',
  DOMParser: 'readonly',
  Document: 'readonly',
  Element: 'readonly',
  Event: 'readonly',
  EventTarget: 'readonly',
  File: 'readonly',
  FileList: 'readonly',
  FileReader: 'readonly',
  FormData: 'readonly',
  GeolocationPosition: 'readonly',
  HTMLElement: 'readonly',
  HTMLCanvasElement: 'readonly',
  HTMLInputElement: 'readonly',
  HTMLVideoElement: 'readonly',
  Headers: 'readonly',
  Image: 'readonly',
  IntersectionObserver: 'readonly',
  KeyboardEvent: 'readonly',
  Location: 'readonly',
  MediaDevices: 'readonly',
  MediaRecorder: 'readonly',
  MediaStream: 'readonly',
  MouseEvent: 'readonly',
  MutationObserver: 'readonly',
  Node: 'readonly',
  Notification: 'readonly',
  Option: 'readonly',
  Performance: 'readonly',
  PointerEvent: 'readonly',
  RTCPeerConnection: 'readonly',
  RTCSessionDescription: 'readonly',
  RTCIceCandidate: 'readonly',
  ReadableStream: 'readonly',
  Request: 'readonly',
  ResizeObserver: 'readonly',
  Response: 'readonly',
  SpeechSynthesisUtterance: 'readonly',
  Storage: 'readonly',
  TextDecoder: 'readonly',
  TextEncoder: 'readonly',
  Touch: 'readonly',
  TouchEvent: 'readonly',
  URL: 'readonly',
  URLSearchParams: 'readonly',
  WebGLRenderingContext: 'readonly',
  WebSocket: 'readonly',
  Worker: 'readonly',
  XMLHttpRequest: 'readonly',
  alert: 'readonly',
  atob: 'readonly',
  btoa: 'readonly',
  cancelAnimationFrame: 'readonly',
  clearInterval: 'readonly',
  clearTimeout: 'readonly',
  confirm: 'readonly',
  console: 'readonly',
  crypto: 'readonly',
  devicePixelRatio: 'readonly',
  document: 'readonly',
  fetch: 'readonly',
  getComputedStyle: 'readonly',
  history: 'readonly',
  indexedDB: 'readonly',
  innerHeight: 'readonly',
  innerWidth: 'readonly',
  localStorage: 'readonly',
  location: 'readonly',
  matchMedia: 'readonly',
  navigator: 'readonly',
  performance: 'readonly',
  prompt: 'readonly',
  queueMicrotask: 'readonly',
  requestAnimationFrame: 'readonly',
  screen: 'readonly',
  sessionStorage: 'readonly',
  setInterval: 'readonly',
  setTimeout: 'readonly',
  speechSynthesis: 'readonly',
  window: 'readonly',
  // Node.js
  Buffer: 'readonly',
  __dirname: 'readonly',
  __filename: 'readonly',
  exports: 'readonly',
  global: 'readonly',
  module: 'readonly',
  process: 'readonly',
  require: 'readonly',
};

const KNOWN_GLOBAL_NAMES = new Set(Object.keys(STANDARD_GLOBALS));

const BYPASS_PATTERNS = [
  { id: 'eslint-disable', re: /\beslint-disable(?:-next-line|-line)?\b/ },
  { id: 'ts-ignore', re: /@ts-ignore\b/ },
  { id: 'ts-nocheck', re: /@ts-nocheck\b/ },
  { id: 'ts-expect-error', re: /@ts-expect-error\b/ },
  { id: 'eslint-global', re: /\/\*\s*global\b/ },
];

const IO_DOOR_RULES = [
  { category: 'localStorage', re: /\blocalStorage\b/ },
  { category: 'sessionStorage', re: /\bsessionStorage\b/ },
  { category: 'indexedDB', re: /\bindexedDB\b/ },
  { category: 'auth_session', re: /\b(?:getAuth|signInWith\w+|onAuthStateChanged|createUserWithEmailAndPassword|signOut|currentUser|sessionToken)\b/ },
  { category: 'external_sdk', re: /\b(?:window\.Pi|Pi\.init|Pi\.authenticate|Pi\.createPayment|firebase|cloudinary|gapi|google\.maps)\b/ },
  { category: 'payment_wallet', re: /\b(?:createPayment|completePayment|approvePayment|PI_WALLET_SEED|walletAddress|a2uReconcil|withdraw)\b/ },
  { category: 'network', re: /\b(?:fetch|axios|WebSocket)\b/ },
  { category: 'env_var', re: /\b(?:process\.env|import\.meta\.env)\b/ },
];

const SPELLING_ERROR_RULES = [
  { wrong: /\brecieve\b/i, right: 'receive' },
  { wrong: /\boccured\b/i, right: 'occurred' },
  { wrong: /\bseperate\b/i, right: 'separate' },
  { wrong: /\bdefinately\b/i, right: 'definitely' },
  { wrong: /\buntill\b/i, right: 'until' },
  { wrong: /\bwich\b/i, right: 'which' },
  { wrong: /\bteh\b/i, right: 'the' },
  { wrong: /\bpubblicita'\b/i, right: 'pubblicità' },
  { wrong: /\bqual'e'\b/i, right: "qual è" },
  { wrong: /\bqual'è\b/i, right: 'qual è' },
  { wrong: /\bpò\b/i, right: "po'" },
];

const report = {
  mode: MODE,
  startedAt: new Date().toISOString(),
  accountedFiles: [],
  controlsExecuted: [],
  confirmedErrors: [],
  probableIssues: [],
  verifiedFalsePositives: [],
  unanalyzedFiles: [],
  untestedRoutes: [],
  unavailableControls: [],
  vulnerabilities: [],
  textualErrors: [],
  functionalErrors: [],
  ioDoorStats: {},
  suggestedFixes: [],
  coverage: {},
};

function tryResolve(pkg) {
  try {
    return require.resolve(pkg, { paths: [ROOT] });
  } catch {
    return null;
  }
}

function tryLoad(pkg) {
  const resolved = tryResolve(pkg);
  if (!resolved) return null;
  try {
    return require(resolved);
  } catch {
    return null;
  }
}

function toRel(fullPath) {
  return path.relative(ROOT, fullPath).replace(/\\/g, '/');
}

function scanRepositoryFiles(dir, out = []) {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch (err) {
    report.confirmedErrors.push({
      control: 'scan',
      file: toRel(dir),
      line: 0,
      message: `Impossibile leggere la directory: ${err?.message || String(err)}`,
    });
    return out;
  }

  for (const entry of entries) {
    if (entry.isDirectory()) {
      if (EXCLUDED_DIRS.has(entry.name)) continue;
      scanRepositoryFiles(path.join(dir, entry.name), out);
      continue;
    }
    if (!entry.isFile()) continue;
    const ext = path.extname(entry.name).toLowerCase();
    if (!ALL_TARGET_EXTENSIONS.has(ext)) continue;
    out.push(path.join(dir, entry.name));
  }
  return out;
}

function getLineNumberFromOffset(text, offset) {
  let line = 1;
  for (let i = 0; i < offset && i < text.length; i += 1) {
    if (text.charCodeAt(i) === 10) line += 1;
  }
  return line;
}

function collectCssDiagnostics(relPath, content) {
  let depth = 0;
  let inComment = false;
  let inSingle = false;
  let inDouble = false;
  let commentLine = 0;
  let line = 1;

  for (let i = 0; i < content.length; i += 1) {
    const ch = content[i];
    const next = content[i + 1];
    if (ch === '\n') {
      line += 1;
      continue;
    }
    if (inComment) {
      if (ch === '*' && next === '/') {
        inComment = false;
        i += 1;
      }
      continue;
    }
    if (inSingle) {
      if (ch === '\\') {
        i += 1;
      } else if (ch === "'") {
        inSingle = false;
      }
      continue;
    }
    if (inDouble) {
      if (ch === '\\') {
        i += 1;
      } else if (ch === '"') {
        inDouble = false;
      }
      continue;
    }
    if (ch === '/' && next === '*') {
      inComment = true;
      commentLine = line;
      i += 1;
      continue;
    }
    if (ch === "'") {
      inSingle = true;
      continue;
    }
    if (ch === '"') {
      inDouble = true;
      continue;
    }
    if (ch === '{') {
      depth += 1;
    } else if (ch === '}') {
      depth -= 1;
      if (depth < 0) {
        report.confirmedErrors.push({
          control: 'css_syntax',
          file: relPath,
          line,
          message: 'Parentesi graffa chiusa "}" non bilanciata nel CSS',
        });
        depth = 0;
      }
    }
  }

  if (inComment) {
    report.confirmedErrors.push({
      control: 'css_syntax',
      file: relPath,
      line: commentLine,
      message: 'Commento CSS non chiuso',
    });
  }
  if (depth !== 0) {
    report.confirmedErrors.push({
      control: 'css_syntax',
      file: relPath,
      line,
      message: `Parentesi graffe CSS non bilanciate (depth=${depth})`,
    });
  }
}

function runBypassAndTokenScan(ts, relPath, content, ext) {
  const scriptKind =
    ext === '.tsx'
      ? ts.ScriptKind.TSX
      : ext === '.ts'
        ? ts.ScriptKind.TS
        : ext === '.jsx'
          ? ts.ScriptKind.JSX
          : ts.ScriptKind.JS;

  const scanner = ts.createScanner(
    ts.ScriptTarget.Latest,
    false,
    scriptKind === ts.ScriptKind.TSX || scriptKind === ts.ScriptKind.JSX
      ? ts.LanguageVariant.JSX
      : ts.LanguageVariant.Standard,
    content
  );

  let token = scanner.scan();
  while (token !== ts.SyntaxKind.EndOfFileToken) {
    const tokenText = scanner.getTokenText();
    const tokenStart = scanner.getTokenPos();
    const line = getLineNumberFromOffset(content, tokenStart);

    if (
      token === ts.SyntaxKind.SingleLineCommentTrivia ||
      token === ts.SyntaxKind.MultiLineCommentTrivia
    ) {
      for (const pattern of BYPASS_PATTERNS) {
        if (pattern.re.test(tokenText)) {
          report.confirmedErrors.push({
            control: 'bypass_directive',
            file: relPath,
            line,
            message: `Direttiva di bypass vietata rilevata (${pattern.id}): ${tokenText.trim().slice(0, 120)}`,
          });
        }
      }
    } else if (
      token === ts.SyntaxKind.StringLiteral ||
      token === ts.SyntaxKind.NoSubstitutionTemplateLiteral ||
      token === ts.SyntaxKind.TemplateHead ||
      token === ts.SyntaxKind.TemplateMiddle ||
      token === ts.SyntaxKind.TemplateTail ||
      token === ts.SyntaxKind.RegularExpressionLiteral
    ) {
      for (const pattern of BYPASS_PATTERNS) {
        if (pattern.re.test(tokenText)) {
          report.verifiedFalsePositives.push({
            control: 'bypass_directive',
            file: relPath,
            line,
            message: `Stringa/regex contenente "${pattern.id}" non è una direttiva di bypass reale (esclusa dopo analisi token)`,
          });
        }
      }

      if (token !== ts.SyntaxKind.RegularExpressionLiteral) {
        for (const rule of SPELLING_ERROR_RULES) {
          const match = tokenText.match(rule.wrong);
          if (match) {
            report.textualErrors.push({
              control: 'spelling',
              file: relPath,
              line,
              message: `Possibile errore ortografico certo: "${match[0]}" -> "${rule.right}"`,
            });
          }
        }
      }

      if (/\bAIza[0-9A-Za-z_-]{35}\b/.test(tokenText)) {
        report.vulnerabilities.push({
          control: 'secret_scan',
          file: relPath,
          line,
          severity: 'high',
          message: 'Possibile Google API key hardcoded nel codice sorgente (AIza...)',
        });
      }
      if (/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/.test(tokenText)) {
        report.vulnerabilities.push({
          control: 'secret_scan',
          file: relPath,
          line,
          severity: 'critical',
          message: 'Chiave privata hardcoded nel codice sorgente',
        });
      }
      if (/\bsk-[A-Za-z0-9]{24,}\b/.test(tokenText)) {
        report.vulnerabilities.push({
          control: 'secret_scan',
          file: relPath,
          line,
          severity: 'critical',
          message: 'Possibile secret key (sk-...) hardcoded nel codice sorgente',
        });
      }
    }

    token = scanner.scan();
  }
}

function collectDeclaredNames(ts, sourceFile) {
  const declared = new Set(KNOWN_GLOBAL_NAMES);

  function addBindingName(nameNode) {
    if (!nameNode) return;
    if (ts.isIdentifier(nameNode)) {
      declared.add(nameNode.text);
      return;
    }
    if (ts.isObjectBindingPattern(nameNode) || ts.isArrayBindingPattern(nameNode)) {
      for (const el of nameNode.elements) {
        if (ts.isBindingElement(el)) addBindingName(el.name);
      }
    }
  }

  function visit(node) {
    if (ts.isImportClause(node)) {
      if (node.name) declared.add(node.name.text);
      if (node.namedBindings) {
        if (ts.isNamespaceImport(node.namedBindings)) {
          declared.add(node.namedBindings.name.text);
        } else if (ts.isNamedImports(node.namedBindings)) {
          for (const spec of node.namedBindings.elements) {
            declared.add(spec.name.text);
          }
        }
      }
    } else if (ts.isVariableDeclaration(node)) {
      addBindingName(node.name);
    } else if (ts.isFunctionDeclaration(node) || ts.isClassDeclaration(node)) {
      if (node.name) declared.add(node.name.text);
    } else if (ts.isParameter(node)) {
      addBindingName(node.name);
    } else if (ts.isCatchClause(node) && node.variableDeclaration) {
      addBindingName(node.variableDeclaration.name);
    } else if (ts.isEnumDeclaration(node) || ts.isInterfaceDeclaration(node) || ts.isTypeAliasDeclaration(node)) {
      declared.add(node.name.text);
    }
    ts.forEachChild(node, visit);
  }

  visit(sourceFile);
  return declared;
}

function hasErrorHandlingAncestorOrChain(ts, node) {
  let curr = node;
  while (curr) {
    if (ts.isTryStatement(curr)) return true;
    if (curr.parent && ts.isPropertyAccessExpression(curr.parent) && curr.parent.name.text === 'catch') {
      return true;
    }
    if (curr.parent && ts.isCallExpression(curr.parent)) {
      const callExpr = curr.parent.expression;
      if (ts.isPropertyAccessExpression(callExpr) && callExpr.name.text === 'catch') {
        return true;
      }
    }
    if (
      ts.isVariableDeclaration(curr) &&
      curr.parent?.parent &&
      ts.isVariableStatement(curr.parent.parent)
    ) {
      const enclosing = curr.parent.parent.parent;
      if (enclosing && ts.isBlock(enclosing) && enclosing.parent && ts.isTryStatement(enclosing.parent)) {
        return true;
      }
    }
    curr = curr.parent;
  }
  return false;
}

function callHasOnErrorCallback(ts, callNode) {
  for (const arg of callNode.arguments) {
    if (!ts.isObjectLiteralExpression(arg)) continue;
    for (const prop of arg.properties) {
      if (
        (ts.isPropertyAssignment(prop) || ts.isMethodDeclaration(prop)) &&
        prop.name &&
        /^(?:onError|onerror|catch)$/i.test(prop.name.getText())
      ) {
        return true;
      }
    }
  }
  return false;
}

function isChainedWithCatch(ts, callNode) {
  let curr = callNode;
  while (curr.parent) {
    if (ts.isAwaitExpression(curr.parent) || ts.isParenthesizedExpression(curr.parent)) {
      curr = curr.parent;
      continue;
    }
    if (ts.isPropertyAccessExpression(curr.parent) && curr.parent.expression === curr) {
      if (curr.parent.name.text === 'catch') return true;
      if (curr.parent.parent && ts.isCallExpression(curr.parent.parent)) {
        curr = curr.parent.parent;
        continue;
      }
    }
    break;
  }
  return false;
}

function isWebSocketErrorHandledInBlock(ts, newNode) {
  let block = newNode.parent;
  while (block && !ts.isBlock(block) && !ts.isSourceFile(block)) {
    block = block.parent;
  }
  if (!block) return false;
  const text = block.getText();
  return /\.onerror\b|addEventListener\s*\(\s*['"]error['"]/.test(text);
}

function collectIdentifiersInArgs(ts, callNode) {
  const refs = [];
  function walkArg(node) {
    if (ts.isIdentifier(node)) {
      const p = node.parent;
      if (p && ts.isPropertyAccessExpression(p) && p.name === node) return;
      if (p && ts.isPropertyAssignment(p) && p.name === node) return;
      if (p && ts.isShorthandPropertyAssignment(p) && p.name === node) {
        refs.push(node.text);
        return;
      }
      refs.push(node.text);
      return;
    }
    ts.forEachChild(node, walkArg);
  }
  for (const arg of callNode.arguments) {
    walkArg(arg);
  }
  return refs;
}

function runAstDoorAndSecurityAnalysis(ts, relPath, content, ext) {
  const scriptKind =
    ext === '.tsx'
      ? ts.ScriptKind.TSX
      : ext === '.ts'
        ? ts.ScriptKind.TS
        : ext === '.jsx'
          ? ts.ScriptKind.JSX
          : ts.ScriptKind.JS;

  const sourceFile = ts.createSourceFile(relPath, content, ts.ScriptTarget.Latest, true, scriptKind);

  if (TS_EXTENSIONS.has(ext) && sourceFile.parseDiagnostics && sourceFile.parseDiagnostics.length > 0) {
    for (const diag of sourceFile.parseDiagnostics) {
      const pos = diag.start || 0;
      const line = sourceFile.getLineAndCharacterOfPosition(pos).line + 1;
      const msg = ts.flattenDiagnosticMessageText(diag.messageText, '\n');
      report.confirmedErrors.push({
        control: 'ts_parse',
        file: relPath,
        line,
        message: msg,
      });
    }
  }

  for (const rule of IO_DOOR_RULES) {
    if (rule.re.test(content)) {
      report.ioDoorStats[rule.category] = (report.ioDoorStats[rule.category] || 0) + 1;
    }
  }

  const declared = collectDeclaredNames(ts, sourceFile);
  const isGuardSelf = relPath === 'scripts/guard-check.mjs';

  function visit(node) {
    if (ts.isCallExpression(node)) {
      const exprText = node.expression.getText(sourceFile);
      const line = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1;

      // Vulnerabilità certe
      if (!isGuardSelf && (exprText === 'eval' || exprText === 'window.eval')) {
        report.vulnerabilities.push({
          control: 'security_ast',
          file: relPath,
          line,
          severity: 'high',
          message: 'Uso di eval() rilevato nel codice applicativo',
        });
      }
      if (!isGuardSelf && exprText === 'document.write') {
        report.vulnerabilities.push({
          control: 'security_ast',
          file: relPath,
          line,
          severity: 'high',
          message: 'Uso di document.write() rilevato (rischio XSS)',
        });
      }

      // Chiamate di rete
      const isNetworkCall =
        exprText === 'fetch' ||
        exprText === 'window.fetch' ||
        exprText === 'globalThis.fetch' ||
        /^axios(?:\.(?:get|post|put|patch|delete|request))?$/.test(exprText);

      // Chiamate di pagamento
      const isPaymentCall =
        exprText === 'Pi.createPayment' ||
        exprText === 'window.Pi.createPayment' ||
        exprText === 'completePayment' ||
        exprText === 'approvePayment';

      // Escludi dichiarazioni / stringhe e la funzione di attesa locale che wrappa Promise
      if ((isNetworkCall || isPaymentCall) && !isGuardSelf) {
        const handled =
          hasErrorHandlingAncestorOrChain(ts, node) ||
          isChainedWithCatch(ts, node) ||
          (isPaymentCall && callHasOnErrorCallback(ts, node));

        // Check if caller returns the promise directly from a helper function
        const isReturnedHelper =
          node.parent &&
          (ts.isReturnStatement(node.parent) || ts.isArrowFunction(node.parent));

        if (!handled && !isReturnedHelper) {
          report.confirmedErrors.push({
            control: isPaymentCall ? 'payment_error_handling' : 'network_error_handling',
            file: relPath,
            line,
            message: `Chiamata ${exprText}(...) senza try/catch, .catch() o callback onError nello scope diretto`,
          });
        } else if (!handled && isReturnedHelper) {
          report.probableIssues.push({
            control: isPaymentCall ? 'payment_error_handling' : 'network_error_handling',
            file: relPath,
            line,
            message: `Chiamata ${exprText}(...) restituita direttamente al chiamante senza catch locale (verificare gestione errori nel caller)`,
          });
        }

        const argRefs = collectIdentifiersInArgs(ts, node);
        for (const ref of argRefs) {
          if (!declared.has(ref)) {
            report.confirmedErrors.push({
              control: 'io_undeclared_ref',
              file: relPath,
              line,
              message: `Identificatore "${ref}" passato a ${exprText}(...) non risulta dichiarato nello scope locale o importato`,
            });
          }
        }
      }
    }

    if (ts.isNewExpression(node)) {
      const exprText = node.expression.getText(sourceFile);
      const line = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1;
      if (!isGuardSelf && exprText === 'Function') {
        report.vulnerabilities.push({
          control: 'security_ast',
          file: relPath,
          line,
          severity: 'high',
          message: 'Uso di new Function() rilevato nel codice applicativo',
        });
      }
      if (!isGuardSelf && exprText === 'WebSocket') {
        const handled =
          hasErrorHandlingAncestorOrChain(ts, node) ||
          isWebSocketErrorHandledInBlock(ts, node);
        if (!handled) {
          report.confirmedErrors.push({
            control: 'network_error_handling',
            file: relPath,
            line,
            message: 'new WebSocket(...) senza try/catch o handler onerror/addEventListener("error")',
          });
        }
      }
    }

    if (
      !isGuardSelf &&
      ts.isBinaryExpression(node) &&
      node.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
      ts.isPropertyAccessExpression(node.left) &&
      node.left.name.text === 'innerHTML'
    ) {
      const line = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1;
      report.vulnerabilities.push({
        control: 'security_ast',
        file: relPath,
        line,
        severity: 'medium',
        message: 'Assegnazione diretta a .innerHTML rilevata (verificare sanitizzazione anti-XSS)',
      });
    }

    if (!isGuardSelf && ts.isJsxAttribute(node) && node.name.getText(sourceFile) === 'dangerouslySetInnerHTML') {
      const line = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1;
      report.vulnerabilities.push({
        control: 'security_ast',
        file: relPath,
        line,
        severity: 'medium',
        message: 'Uso di dangerouslySetInnerHTML rilevato (verificare sanitizzazione anti-XSS)',
      });
    }

    ts.forEachChild(node, visit);
  }

  visit(sourceFile);
}

async function runEslintUniversal(jsFiles, tsFiles) {
  const eslintPkg = tryLoad('eslint');
  if (!eslintPkg || !eslintPkg.ESLint) {
    report.unavailableControls.push({
      control: 'eslint',
      reason: 'Pacchetto "eslint" non installato in node_modules',
    });
    report.confirmedErrors.push({
      control: 'eslint',
      file: 'package.json',
      line: 0,
      message: 'Dipendenza obbligatoria mancante: eslint',
    });
    return { executed: false, analyzedCount: 0, skippedCount: jsFiles.length + tsFiles.length };
  }

  const tsEslintAvailable = Boolean(tryResolve('typescript-eslint'));
  if (!tsEslintAvailable && tsFiles.length > 0) {
    report.unavailableControls.push({
      control: 'eslint_ts_tsx',
      reason: `Pacchetto "typescript-eslint" mancante: ESLint no-undef/no-unused-vars non eseguibile nativamente su ${tsFiles.length} file .ts/.tsx`,
    });
    report.confirmedErrors.push({
      control: 'eslint_ts_tsx',
      file: 'package.json',
      line: 0,
      message: `Controllo obbligatorio ESLint su ${tsFiles.length} file .ts/.tsx non eseguibile: manca "typescript-eslint"`,
    });
    report.suggestedFixes.push('Installare typescript-eslint come devDependency per abilitare ESLint nativo su tutti i file .ts/.tsx.');
  }

  const eslint = new eslintPkg.ESLint({
    cwd: ROOT,
    overrideConfigFile: true,
    overrideConfig: [
      {
        files: ['**/*.{js,jsx,mjs,cjs}'],
        languageOptions: {
          ecmaVersion: 'latest',
          sourceType: 'module',
          globals: STANDARD_GLOBALS,
          parserOptions: {
            ecmaFeatures: { jsx: true },
          },
        },
        rules: {
          'no-undef': 'error',
          'no-unused-vars': 'error',
        },
      },
      {
        files: ['**/*.cjs'],
        languageOptions: {
          ecmaVersion: 'latest',
          sourceType: 'commonjs',
          globals: STANDARD_GLOBALS,
        },
        rules: {
          'no-undef': 'error',
          'no-unused-vars': 'error',
        },
      },
    ],
  });

  let errorCount = 0;
  let analyzedCount = 0;

  if (jsFiles.length > 0) {
    const results = await eslint.lintFiles(jsFiles);
    for (const result of results) {
      analyzedCount += 1;
      const rel = toRel(result.filePath);
      for (const msg of result.messages) {
        if (msg.severity === 2 || msg.fatal) {
          errorCount += 1;
          report.confirmedErrors.push({
            control: 'eslint',
            file: rel,
            line: msg.line || 0,
            message: `[${msg.ruleId || 'parse-error'}] ${msg.message}`,
          });
        } else {
          report.probableIssues.push({
            control: 'eslint',
            file: rel,
            line: msg.line || 0,
            message: `[${msg.ruleId || 'warn'}] ${msg.message}`,
          });
        }
      }
    }
  }

  report.controlsExecuted.push({
    control: 'eslint_js_jsx_mjs_cjs',
    status: errorCount === 0 ? 'PASS' : 'FAIL',
    detail: `${analyzedCount} file analizzati con no-undef:error e no-unused-vars:error (${errorCount} errori)`,
  });

  report.controlsExecuted.push({
    control: 'eslint_ts_tsx',
    status: tsEslintAvailable ? 'PASS' : 'UNAVAILABLE',
    detail: tsEslintAvailable
      ? 'typescript-eslint disponibile'
      : `typescript-eslint mancante (${tsFiles.length} file .ts/.tsx non coperti da ESLint)`,
  });

  return {
    executed: true,
    analyzedCount,
    skippedCount: tsEslintAvailable ? 0 : tsFiles.length,
    tsEslintAvailable,
  };
}

function runTscNoEmit() {
  const tscBin = path.join(ROOT, 'node_modules', '.bin', 'tsc');
  if (!fs.existsSync(tscBin)) {
    report.unavailableControls.push({
      control: 'tsc',
      reason: 'Binario node_modules/.bin/tsc non trovato',
    });
    report.confirmedErrors.push({
      control: 'tsc',
      file: 'package.json',
      line: 0,
      message: 'Dipendenza obbligatoria mancante: typescript (tsc)',
    });
    return;
  }

  const res = spawnSync(tscBin, ['--noEmit'], {
    cwd: ROOT,
    encoding: 'utf8',
    maxBuffer: 10 * 1024 * 1024,
  });

  const combined = `${res.stdout || ''}${res.stderr || ''}`.trim();
  if (res.status !== 0) {
    const lines = combined.split(/\r?\n/).filter(Boolean);
    for (const line of lines) {
      report.confirmedErrors.push({
        control: 'tsc',
        file: 'tsconfig.json',
        line: 0,
        message: line,
      });
    }
    report.controlsExecuted.push({
      control: 'tsc_no_emit',
      status: 'FAIL',
      detail: `exit=${res.status}, ${lines.length} righe di errore`,
    });
  } else {
    report.controlsExecuted.push({
      control: 'tsc_no_emit',
      status: 'PASS',
      detail: '0 errori TypeScript',
    });
  }
}

function runMandatoryWiringChecks() {
  // 1. package.json build script
  const pkgPath = path.join(ROOT, 'package.json');
  if (!fs.existsSync(pkgPath)) {
    report.confirmedErrors.push({
      control: 'wiring_package_json',
      file: 'package.json',
      line: 0,
      message: 'package.json non trovato',
    });
  } else {
    try {
      const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
      const buildScript = String(pkg?.scripts?.build || '');
      const linked = /scripts\/guard-check\.mjs|guard-check\.mjs/.test(buildScript);
      report.controlsExecuted.push({
        control: 'wiring_package_build',
        status: linked ? 'PASS' : 'FAIL',
        detail: `scripts.build="${buildScript}"`,
      });
      if (!linked) {
        report.confirmedErrors.push({
          control: 'wiring_package_build',
          file: 'package.json',
          line: 10,
          message: 'scripts.build non aggancia scripts/guard-check.mjs',
        });
        report.suggestedFixes.push('Aggiornare "build" in package.json per anteporre o includere "node scripts/guard-check.mjs".');
      }
    } catch (err) {
      report.confirmedErrors.push({
        control: 'wiring_package_build',
        file: 'package.json',
        line: 0,
        message: `Errore lettura package.json: ${err?.message || String(err)}`,
      });
    }
  }

  // 2. .githooks/pre-push
  const hookPath = path.join(ROOT, '.githooks', 'pre-push');
  if (!fs.existsSync(hookPath)) {
    report.controlsExecuted.push({
      control: 'wiring_pre_push_hook',
      status: 'FAIL',
      detail: '.githooks/pre-push non esiste',
    });
    report.confirmedErrors.push({
      control: 'wiring_pre_push_hook',
      file: '.githooks/pre-push',
      line: 0,
      message: 'Hook obbligatorio .githooks/pre-push mancante',
    });
    report.suggestedFixes.push('Creare .githooks/pre-push eseguibile che lancia "node scripts/guard-check.mjs".');
  } else {
    const hookContent = fs.readFileSync(hookPath, 'utf8');
    const linksGuard = /guard-check\.mjs/.test(hookContent);
    report.controlsExecuted.push({
      control: 'wiring_pre_push_hook',
      status: linksGuard ? 'PASS' : 'FAIL',
      detail: linksGuard ? '.githooks/pre-push richiama guard-check.mjs' : '.githooks/pre-push non richiama guard-check.mjs',
    });
    if (!linksGuard) {
      report.confirmedErrors.push({
        control: 'wiring_pre_push_hook',
        file: '.githooks/pre-push',
        line: 1,
        message: '.githooks/pre-push esiste ma non invoca scripts/guard-check.mjs',
      });
    }
  }

  // 3. git config core.hooksPath
  const gitDir = path.join(ROOT, '.git');
  if (!fs.existsSync(gitDir)) {
    report.controlsExecuted.push({
      control: 'wiring_git_hooks_path',
      status: 'FAIL',
      detail: 'Directory .git assente in questo ambiente',
    });
    report.unavailableControls.push({
      control: 'git_core_hooksPath',
      reason: 'Repository .git non presente: impossibile verificare git config core.hooksPath',
    });
    report.confirmedErrors.push({
      control: 'wiring_git_hooks_path',
      file: '.git/config',
      line: 0,
      message: 'Directory .git assente: core.hooksPath non verificabile né attivo su .githooks',
    });
    report.suggestedFixes.push('Inizializzare/clonare il repository git e configurare: git config core.hooksPath .githooks');
  } else {
    const gitRes = spawnSync('git', ['config', '--get', 'core.hooksPath'], {
      cwd: ROOT,
      encoding: 'utf8',
    });
    const hooksPath = (gitRes.stdout || '').trim();
    const ok = gitRes.status === 0 && hooksPath === '.githooks';
    report.controlsExecuted.push({
      control: 'wiring_git_hooks_path',
      status: ok ? 'PASS' : 'FAIL',
      detail: `core.hooksPath="${hooksPath}"`,
    });
    if (!ok) {
      report.confirmedErrors.push({
        control: 'wiring_git_hooks_path',
        file: '.git/config',
        line: 0,
        message: `git config core.hooksPath deve essere ".githooks" (valore attuale: "${hooksPath || '(non impostato)'}")`,
      });
      report.suggestedFixes.push('Eseguire: git config core.hooksPath .githooks');
    }
  }
}

function waitForHttp(url, timeoutMs = 15000) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const attempt = () => {
      const req = http.get(url, (res) => {
        res.resume();
        if (res.statusCode && res.statusCode < 500) {
          resolve(res.statusCode);
        } else if (Date.now() - start > timeoutMs) {
          reject(new Error(`Server responded ${res.statusCode}`));
        } else {
          setTimeout(attempt, 350);
        }
      });
      req.on('error', () => {
        if (Date.now() - start > timeoutMs) {
          reject(new Error(`Timeout waiting for ${url}`));
        } else {
          setTimeout(attempt, 350);
        }
      });
    };
    attempt();
  });
}

async function runPlaywrightRuntimeCheck() {
  let playwrightPkg = tryLoad('playwright');
  let sourceName = 'playwright';
  if (!playwrightPkg) {
    playwrightPkg = tryLoad('playwright-core');
    sourceName = 'playwright-core';
  }

  if (!playwrightPkg || !playwrightPkg.chromium) {
    report.unavailableControls.push({
      control: 'playwright_runtime',
      reason: 'Né "playwright" né "playwright-core" sono installati in node_modules',
    });
    report.untestedRoutes.push(
      'GET / (viewport mobile 390x844, storage vuoto)',
      'GET / (viewport mobile 390x844, sessione simulata)',
      'GET / (viewport desktop 1280x800, storage vuoto)',
      'GET / (viewport desktop 1280x800, sessione simulata)',
      'Touch swipe 4 direzioni + click dinamici su menu/pulsanti/tab/modali'
    );
    report.controlsExecuted.push({
      control: 'playwright_runtime',
      status: 'UNAVAILABLE',
      detail: 'playwright/playwright-core non installati',
    });
    report.confirmedErrors.push({
      control: 'playwright_runtime',
      file: 'package.json',
      line: 0,
      message: 'Controllo runtime Playwright obbligatorio non eseguito: manca "playwright" o "playwright-core" in node_modules',
    });
    report.suggestedFixes.push('Installare playwright (npm i -D playwright) e verificare che il binario Chromium sia configurato.');
    return { executed: false, routesTested: 0 };
  }

  const serverBundle = path.join(ROOT, 'dist', 'server.cjs');
  if (!fs.existsSync(serverBundle)) {
    report.confirmedErrors.push({
      control: 'playwright_runtime',
      file: 'dist/server.cjs',
      line: 0,
      message: 'App compilata mancante (dist/server.cjs non trovato)',
    });
    report.controlsExecuted.push({
      control: 'playwright_runtime',
      status: 'FAIL',
      detail: 'dist/server.cjs assente',
    });
    return { executed: false, routesTested: 0 };
  }

  const port = 3456;
  const serverUrl = `http://127.0.0.1:${port}`;
  const serverProc = spawn('node', [serverBundle], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(port) },
    stdio: 'ignore',
  });

  let browser;
  let routesTested = 0;

  try {
    await waitForHttp(serverUrl, 15000);
    browser = await playwrightPkg.chromium.launch({ headless: true });

    const matrix = [
      { label: 'mobile_empty', viewport: { width: 390, height: 844 }, hasTouch: true, seedSession: false },
      { label: 'mobile_seeded', viewport: { width: 390, height: 844 }, hasTouch: true, seedSession: true },
      { label: 'desktop_empty', viewport: { width: 1280, height: 800 }, hasTouch: false, seedSession: false },
      { label: 'desktop_seeded', viewport: { width: 1280, height: 800 }, hasTouch: false, seedSession: true },
    ];

    for (const scenario of matrix) {
      const context = await browser.newContext({
        viewport: scenario.viewport,
        hasTouch: scenario.hasTouch,
      });
      const page = await context.newPage();

      if (scenario.seedSession) {
        await page.addInitScript(() => {
          localStorage.setItem('have2want_user_city', 'Roma');
          sessionStorage.setItem('have2want_guard_session', 'active');
        });
      }

      page.on('pageerror', (err) => {
        report.functionalErrors.push({
          control: `playwright_${scenario.label}`,
          file: serverUrl,
          line: 0,
          message: `pageerror: ${err?.message || String(err)}`,
        });
      });

      page.on('console', (msg) => {
        if (msg.type() === 'error') {
          report.functionalErrors.push({
            control: `playwright_${scenario.label}`,
            file: serverUrl,
            line: 0,
            message: `console.error: ${msg.text()}`,
          });
        }
      });

      await page.goto(serverUrl, { waitUntil: 'domcontentloaded', timeout: 20000 });
      await page.waitForTimeout(1200);
      routesTested += 1;

      const bodyText = await page.evaluate(() => document.body.innerText || '');
      if (/Something went wrong|Qualcosa è andato storto|ErrorBoundary|Uncaught/i.test(bodyText)) {
        report.functionalErrors.push({
          control: `playwright_${scenario.label}`,
          file: serverUrl,
          line: 0,
          message: 'Schermata di errore / fallback crash rilevata nel DOM',
        });
      }

      // Check overlay covering visible interactive elements
      const covered = await page.evaluate(() => {
        const items = Array.from(document.querySelectorAll('button, [role="tab"], a[href]'));
        const blocked = [];
        for (const el of items.slice(0, 25)) {
          const rect = el.getBoundingClientRect();
          if (rect.width <= 0 || rect.height <= 0) continue;
          const cx = rect.left + rect.width / 2;
          const cy = rect.top + rect.height / 2;
          if (cx < 0 || cy < 0 || cx > window.innerWidth || cy > window.innerHeight) continue;
          const topEl = document.elementFromPoint(cx, cy);
          if (topEl && topEl !== el && !el.contains(topEl)) {
            blocked.push((el.textContent || el.getAttribute('aria-label') || el.tagName).trim().slice(0, 50));
          }
        }
        return blocked;
      });

      if (covered.length > 0) {
        report.functionalErrors.push({
          control: `playwright_${scenario.label}`,
          file: serverUrl,
          line: 0,
          message: `Elementi interattivi coperti da overlay: ${covered.join(', ')}`,
        });
      }

      if (scenario.hasTouch) {
        const directions = [
          { name: 'left', sx: 300, sy: 420, ex: 80, ey: 420 },
          { name: 'right', sx: 80, sy: 420, ex: 300, ey: 420 },
          { name: 'up', sx: 195, sy: 620, ex: 195, ey: 200 },
          { name: 'down', sx: 195, sy: 200, ex: 195, ey: 620 },
        ];
        for (const dir of directions) {
          const before = await page.evaluate(() => document.body.innerHTML.length);
          await page.evaluate((d) => {
            const target = document.elementFromPoint(d.sx, d.sy) || document.body;
            const makeTouch = (x, y) => new Touch({ identifier: 1, target, clientX: x, clientY: y, pageX: x, pageY: y });
            target.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, cancelable: true, touches: [makeTouch(d.sx, d.sy)] }));
            target.dispatchEvent(new TouchEvent('touchmove', { bubbles: true, cancelable: true, touches: [makeTouch((d.sx + d.ex) / 2, (d.sy + d.ey) / 2)] }));
            target.dispatchEvent(new TouchEvent('touchend', { bubbles: true, cancelable: true, changedTouches: [makeTouch(d.ex, d.ey)] }));
          }, dir);
          await page.waitForTimeout(450);
          const after = await page.evaluate(() => document.body.innerHTML.length);
          if (before === after) {
            report.probableIssues.push({
              control: `playwright_swipe_${dir.name}_${scenario.label}`,
              file: serverUrl,
              line: 0,
              message: `Nessuna mutazione DOM rilevata dopo swipe ${dir.name}`,
            });
          }
        }
      }

      // Click dynamic buttons/tabs
      const targets = await page.evaluate(() => {
        const els = Array.from(document.querySelectorAll('button, [role="tab"]'));
        return els
          .map((el, idx) => ({ idx, label: (el.textContent || el.getAttribute('aria-label') || '').trim(), rect: el.getBoundingClientRect() }))
          .filter((item) => item.rect.width > 0 && item.rect.height > 0 && item.label.length > 0)
          .slice(0, 6);
      });

      for (const t of targets) {
        const snapshotBefore = await page.evaluate(() => document.body.innerHTML.length + '|' + window.location.href);
        await page.locator('button, [role="tab"]').nth(t.idx).click({ timeout: 2500 }).catch((err) => {
          report.functionalErrors.push({
            control: `playwright_click_${scenario.label}`,
            file: serverUrl,
            line: 0,
            message: `Click fallito su "${t.label}": ${err?.message || String(err)}`,
          });
        });
        await page.waitForTimeout(250);
        const snapshotAfter = await page.evaluate(() => document.body.innerHTML.length + '|' + window.location.href);
        if (snapshotBefore === snapshotAfter) {
          report.probableIssues.push({
            control: `playwright_click_${scenario.label}`,
            file: serverUrl,
            line: 0,
            message: `Nessun cambio di stato/visibilità rilevato dopo click su "${t.label}"`,
          });
        }
      }

      await context.close();
    }

    report.controlsExecuted.push({
      control: 'playwright_runtime',
      status: report.functionalErrors.length === 0 ? 'PASS' : 'FAIL',
      detail: `Eseguito via ${sourceName} su 4 scenari (mobile/desktop x empty/seeded)`,
    });
    return { executed: true, routesTested };
  } catch (err) {
    report.functionalErrors.push({
      control: 'playwright_runtime',
      file: serverUrl,
      line: 0,
      message: `Errore avvio/esecuzione Playwright: ${err?.message || String(err)}`,
    });
    report.controlsExecuted.push({
      control: 'playwright_runtime',
      status: 'FAIL',
      detail: err?.message || String(err),
    });
    return { executed: false, routesTested };
  } finally {
    if (browser) await browser.close().catch(() => {});
    serverProc.kill('SIGTERM');
  }
}

function printSection(title, items, formatter) {
  console.log(`\n==================== ${title} (${items.length}) ====================`);
  if (items.length === 0) {
    console.log('(nessuno)');
    return;
  }
  for (const item of items) {
    console.log(formatter ? formatter(item) : JSON.stringify(item));
  }
}

async function main() {
  console.log(`=== HAVE2WANT GUARD-CHECK — MODALITÀ ${MODE} ===`);
  console.log(`ROOT: ${ROOT}`);
  console.log(`START: ${report.startedAt}`);

  const ts = tryLoad('typescript');
  if (!ts) {
    report.unavailableControls.push({
      control: 'typescript_ast',
      reason: 'Pacchetto "typescript" non installato in node_modules',
    });
    report.confirmedErrors.push({
      control: 'typescript_ast',
      file: 'package.json',
      line: 0,
      message: 'Dipendenza obbligatoria mancante: typescript',
    });
  }

  const allFiles = scanRepositoryFiles(ROOT).sort();
  const jsFilesForEslint = [];
  const tsFiles = [];
  let cssCount = 0;

  for (const fullPath of allFiles) {
    const relPath = toRel(fullPath);
    const ext = path.extname(fullPath).toLowerCase();
    let content;
    try {
      content = fs.readFileSync(fullPath, 'utf8');
    } catch (err) {
      report.unanalyzedFiles.push({
        file: relPath,
        reason: `Lettura fallita: ${err?.message || String(err)}`,
      });
      report.accountedFiles.push({
        file: relPath,
        ext,
        bytes: 0,
        lines: 0,
        status: 'UNANALYZED',
      });
      continue;
    }

    const bytes = Buffer.byteLength(content, 'utf8');
    const lines = content.split(/\r?\n/).length;

    if (ext === '.css') {
      cssCount += 1;
      collectCssDiagnostics(relPath, content);
      report.accountedFiles.push({ file: relPath, ext, bytes, lines, status: 'ANALYZED' });
      continue;
    }

    if (JS_ESLINT_EXTENSIONS.has(ext)) {
      jsFilesForEslint.push(fullPath);
    } else if (TS_EXTENSIONS.has(ext)) {
      tsFiles.push(fullPath);
    }

    if (ts) {
      runBypassAndTokenScan(ts, relPath, content, ext);
      runAstDoorAndSecurityAnalysis(ts, relPath, content, ext);
      report.accountedFiles.push({ file: relPath, ext, bytes, lines, status: 'ANALYZED' });
    } else {
      report.unanalyzedFiles.push({
        file: relPath,
        reason: 'Parser TypeScript non disponibile per analisi token/AST',
      });
      report.accountedFiles.push({ file: relPath, ext, bytes, lines, status: 'UNANALYZED' });
    }
  }

  report.controlsExecuted.push({
    control: 'dynamic_scan_and_token_ast',
    status: report.unanalyzedFiles.length === 0 ? 'PASS' : 'FAIL',
    detail: `${allFiles.length} file rilevati (JS/JSX/MJS/CJS: ${jsFilesForEslint.length}, TS/TSX: ${tsFiles.length}, CSS: ${cssCount}, non analizzati: ${report.unanalyzedFiles.length})`,
  });

  // Static ESLint + tsc
  const eslintStatus = await runEslintUniversal(jsFilesForEslint, tsFiles);
  runTscNoEmit();

  // Mandatory wiring checks
  runMandatoryWiringChecks();

  // Universal Playwright runtime check
  const runtimeStatus = await runPlaywrightRuntimeCheck();

  // Mark TS files as partially unanalyzed by ESLint if typescript-eslint missing
  if (!eslintStatus.tsEslintAvailable && tsFiles.length > 0) {
    for (const fullPath of tsFiles) {
      report.unanalyzedFiles.push({
        file: toRel(fullPath),
        reason: 'Copertura ESLint (no-undef/no-unused-vars) non eseguita: manca typescript-eslint',
      });
    }
  }

  report.coverage = {
    totalFilesDetected: allFiles.length,
    totalFilesAccounted: report.accountedFiles.length,
    jsEslintFiles: jsFilesForEslint.length,
    jsEslintAnalyzed: eslintStatus.analyzedCount,
    tsFiles: tsFiles.length,
    tsEslintAvailable: Boolean(eslintStatus.tsEslintAvailable),
    cssFiles: cssCount,
    unanalyzedEntries: report.unanalyzedFiles.length,
    runtimeExecuted: runtimeStatus.executed,
    routesTested: runtimeStatus.routesTested,
    ioDoorFilesByCategory: report.ioDoorStats,
  };

  const hasBlockingFailure =
    report.confirmedErrors.length > 0 ||
    report.vulnerabilities.length > 0 ||
    report.textualErrors.length > 0 ||
    report.functionalErrors.length > 0 ||
    report.unanalyzedFiles.length > 0 ||
    report.unavailableControls.length > 0 ||
    report.untestedRoutes.length > 0 ||
    report.controlsExecuted.some((c) => c.status !== 'PASS');

  const exitCode = hasBlockingFailure ? 1 : 0;

  printSection(
    'TUTTI I FILE CONTABILIZZATI',
    report.accountedFiles,
    (f) => `${f.status} | ${f.ext} | ${f.bytes}B | ${f.lines}L | ${f.file}`
  );
  printSection(
    'TUTTI I CONTROLLI ESEGUITI',
    report.controlsExecuted,
    (c) => `[${c.status}] ${c.control} — ${c.detail}`
  );
  printSection(
    'ERRORI CONFERMATI',
    report.confirmedErrors,
    (e) => `[${e.control}] ${e.file}:${e.line} — ${e.message}`
  );
  printSection(
    'PROBLEMI PROBABILI',
    report.probableIssues,
    (p) => `[${p.control}] ${p.file}:${p.line} — ${p.message}`
  );
  printSection(
    'FALSI POSITIVI VERIFICATI',
    report.verifiedFalsePositives,
    (fp) => `[${fp.control}] ${fp.file}:${fp.line} — ${fp.message}`
  );
  printSection(
    'FILE NON ANALIZZATI',
    report.unanalyzedFiles,
    (u) => `${u.file} — ${u.reason}`
  );
  printSection('ROUTE NON TESTATE', report.untestedRoutes, (r) => r);
  printSection(
    'CONTROLLI NON DISPONIBILI',
    report.unavailableControls,
    (u) => `${u.control} — ${u.reason}`
  );
  printSection(
    'VULNERABILITÀ',
    report.vulnerabilities,
    (v) => `[${v.severity}] ${v.control} | ${v.file}:${v.line} — ${v.message}`
  );
  printSection(
    'ERRORI TESTUALI',
    report.textualErrors,
    (t) => `[${t.control}] ${t.file}:${t.line} — ${t.message}`
  );
  printSection(
    'ERRORI FUNZIONALI',
    report.functionalErrors,
    (f) => `[${f.control}] ${f.file}:${f.line} — ${f.message}`
  );
  console.log('\n==================== COPERTURA EFFETTIVA ====================');
  console.log(JSON.stringify(report.coverage, null, 2));

  printSection('CORREZIONI SUGGERITE', report.suggestedFixes, (s) => `- ${s}`);

  console.log('\n==================== ESITO FINALE SUPER HARD ====================');
  console.log(exitCode === 0 ? 'PASS (tutti i controlli obbligatori eseguiti e superati)' : 'FAIL (modalità SUPER HARD: zero PASS parziali ammessi)');
  console.log(`EXIT CODE: ${exitCode}`);
  process.exit(exitCode);
}

main().catch((err) => {
  console.error('ERRORE FATALE GUARD-CHECK:', err);
  process.exit(1);
});
