import type { HLJSApi } from 'highlight.js';

export const SUPPORTED_LANGUAGES = [
  { id: 'auto', label: 'Auto Detect' },
  { id: 'plaintext', label: 'Plain Text' },
  { id: 'java', label: 'Java' },
  { id: 'typescript', label: 'TypeScript' },
  { id: 'javascript', label: 'JavaScript' },
  { id: 'python', label: 'Python' },
  { id: 'cpp', label: 'C++' },
  { id: 'c', label: 'C' },
  { id: 'csharp', label: 'C#' },
  { id: 'go', label: 'Go' },
  { id: 'rust', label: 'Rust' },
  { id: 'kotlin', label: 'Kotlin' },
  { id: 'json', label: 'JSON' },
  { id: 'xml', label: 'HTML / XML' },
  { id: 'css', label: 'CSS' },
  { id: 'sql', label: 'SQL' },
  { id: 'yaml', label: 'YAML' },
  { id: 'markdown', label: 'Markdown' },
  { id: 'bash', label: 'Shell / Bash' },
  { id: 'diff', label: 'Patch / Diff' },
] as const;

export interface TokenRun {
  text: string;
  className: string;
}

const LANGUAGE_LOADERS: Record<string, () => Promise<{ default: Parameters<HLJSApi['registerLanguage']>[1] }>> = {
  bash: () => import('highlight.js/lib/languages/bash'),
  c: () => import('highlight.js/lib/languages/c'),
  cpp: () => import('highlight.js/lib/languages/cpp'),
  csharp: () => import('highlight.js/lib/languages/csharp'),
  css: () => import('highlight.js/lib/languages/css'),
  diff: () => import('highlight.js/lib/languages/diff'),
  go: () => import('highlight.js/lib/languages/go'),
  java: () => import('highlight.js/lib/languages/java'),
  javascript: () => import('highlight.js/lib/languages/javascript'),
  json: () => import('highlight.js/lib/languages/json'),
  kotlin: () => import('highlight.js/lib/languages/kotlin'),
  markdown: () => import('highlight.js/lib/languages/markdown'),
  python: () => import('highlight.js/lib/languages/python'),
  rust: () => import('highlight.js/lib/languages/rust'),
  sql: () => import('highlight.js/lib/languages/sql'),
  typescript: () => import('highlight.js/lib/languages/typescript'),
  xml: () => import('highlight.js/lib/languages/xml'),
  yaml: () => import('highlight.js/lib/languages/yaml'),
};

let hljsCore: HLJSApi | null = null;
let hljsCorePromise: Promise<HLJSApi> | null = null;
const registeredLanguages = new Set<string>();
const pendingLanguageLoads = new Map<string, Promise<boolean>>();

const CACHE_LIMIT = 12000;
const tokenCache = new Map<string, TokenRun[]>();

async function loadHljsCore(): Promise<HLJSApi> {
  if (hljsCore) return hljsCore;
  if (!hljsCorePromise) {
    hljsCorePromise = import('highlight.js/lib/core').then((mod) => {
      hljsCore = mod.default;
      return mod.default;
    });
  }
  return hljsCorePromise;
}

export function isLanguageLoaded(language: string): boolean {
  if (language === 'plaintext') return true;
  return Boolean(hljsCore && registeredLanguages.has(language));
}

export function ensureLanguageLoaded(language: string): Promise<boolean> {
  if (language === 'plaintext' || !LANGUAGE_LOADERS[language]) {
    return Promise.resolve(false);
  }
  if (hljsCore && registeredLanguages.has(language)) {
    return Promise.resolve(true);
  }
  const existing = pendingLanguageLoads.get(language);
  if (existing) return existing;

  const task = Promise.all([loadHljsCore(), LANGUAGE_LOADERS[language]()])
    .then(([core, langMod]) => {
      if (!registeredLanguages.has(language)) {
        core.registerLanguage(language, langMod.default);
        registeredLanguages.add(language);
      }
      return true;
    })
    .catch(() => false)
    .finally(() => {
      pendingLanguageLoads.delete(language);
    });

  pendingLanguageLoads.set(language, task);
  return task;
}

function decodeEntities(str: string): string {
  if (!str.includes('&')) return str;
  return str
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'")
    .replace(/&amp;/g, '&');
}

function parseHljsHtmlToRuns(html: string): TokenRun[] {
  if (!html) return [];
  if (!html.includes('<')) {
    return [{ text: decodeEntities(html), className: '' }];
  }

  const runs: TokenRun[] = [];
  const stack: string[] = [];
  const tagRegex = /<\/?span(?:\s+class="([^"]*)")?>/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = tagRegex.exec(html)) !== null) {
    if (match.index > lastIndex) {
      const rawText = decodeEntities(html.slice(lastIndex, match.index));
      if (rawText) {
        runs.push({ text: rawText, className: stack[stack.length - 1] ?? '' });
      }
    }
    if (match[0].startsWith('</')) {
      stack.pop();
    } else {
      stack.push(match[1] ?? '');
    }
    lastIndex = tagRegex.lastIndex;
  }

  if (lastIndex < html.length) {
    const tail = decodeEntities(html.slice(lastIndex));
    if (tail) {
      runs.push({ text: tail, className: stack[stack.length - 1] ?? '' });
    }
  }

  return runs;
}

export function detectLanguage(sample: string): string {
  const trimmed = sample.slice(0, 6000).trim();
  if (!trimmed) return 'plaintext';

  if (/^---\s+.+\n\+\+\+\s+.+/m.test(trimmed) || /^@@\s+-\d+(?:,\d+)?\s+\+\d+(?:,\d+)?\s+@@/m.test(trimmed)) {
    return 'diff';
  }
  if (/^\s*[\{\[]/.test(trimmed) && (trimmed.includes('":') || trimmed.includes('": '))) {
    try {
      JSON.parse(trimmed);
      return 'json';
    } catch {
      // Fall through
    }
  }
  if (/^#!\/(?:usr\/bin\/env\s+|bin\/)(?:ba|z|da)?sh/m.test(trimmed)) {
    return 'bash';
  }
  if (/^<!doctype\s+html/i.test(trimmed) || /^<(?:html|div|span|svg|xml|head|body|template)\b/i.test(trimmed)) {
    return 'xml';
  }
  if (/\b(private|public|protected)\s+(static\s+)?(boolean|void|int|double|class|record)\b/.test(trimmed) || /^\s*package\s+[\w.]+;/m.test(trimmed)) {
    return 'java';
  }
  if (/\b(?:fun|val|var)\s+\w+/.test(trimmed) && /\b(?:data\s+class|sealed\s+class|object\s+\w+|suspend\s+fun)\b/.test(trimmed)) {
    return 'kotlin';
  }
  if (/\b(interface|type)\s+[A-Z]\w*\s*(=|\{)/.test(trimmed) || /:\s*(string|number|boolean|unknown|never|Promise<)/.test(trimmed)) {
    return 'typescript';
  }
  if (/\b(?:fn|pub\s+fn|impl|struct|enum|match|let\s+mut)\b/.test(trimmed) && /::|\->/.test(trimmed)) {
    return 'rust';
  }
  if (/^\s*package\s+\w+\s*$/m.test(trimmed) && /\bfunc\s+(?:\([^)]+\)\s*)?\w+\(/.test(trimmed)) {
    return 'go';
  }
  if (/\bdef\s+\w+\(.*\)\s*(->.*)?:/m.test(trimmed) || /^\s*(?:from\s+[\w.]+\s+import|import\s+\w+\s+as\s+\w+)/m.test(trimmed)) {
    return 'python';
  }
  if (/\bnamespace\s+[\w.]+\s*[;{]/.test(trimmed) && /\b(?:using\s+System|async\s+Task|var\s+\w+\s*=)/.test(trimmed)) {
    return 'csharp';
  }
  if (/^\s*#include\s*[<"]/m.test(trimmed)) {
    return /\b(?:std::|class\s+\w+|template\s*<|namespace\s+\w+|nullptr)\b/.test(trimmed) ? 'cpp' : 'c';
  }
  if (/^\s*(?:SELECT|INSERT|UPDATE|DELETE|CREATE\s+TABLE|ALTER\s+TABLE|WITH)\b/im.test(trimmed) && /\bFROM\b/i.test(trimmed)) {
    return 'sql';
  }
  if (/\b(?:import|export)\s+(?:default\s+)?(?:\{|function|const|class|\w+\s+from)\b/.test(trimmed) || /\bconst\s+\w+\s*=\s*(?:async\s+)?\(/.test(trimmed)) {
    return 'javascript';
  }
  if (/^\s*(?:[.#@]?[\w-]+\s*\{[^}]*:\s*[^}]+\})/m.test(trimmed) && !/\bfunction\b/.test(trimmed)) {
    return 'css';
  }
  if (/^#{1,6}\s+\S+/m.test(trimmed) && /\[[^\]]+\]\([^)]+\)|```/.test(trimmed)) {
    return 'markdown';
  }
  if (/^[\w.-]+:\s*(?:\S.*)?$/m.test(trimmed) && !/[{};]/.test(trimmed)) {
    return 'yaml';
  }

  return 'plaintext';
}

export function highlightLineTokens(line: string, language: string): TokenRun[] {
  if (!line) return [];
  if (language === 'plaintext' || line.length > 2500 || !LANGUAGE_LOADERS[language]) {
    return [{ text: line, className: '' }];
  }

  if (!hljsCore || !registeredLanguages.has(language)) {
    void ensureLanguageLoaded(language);
    return [{ text: line, className: '' }];
  }

  const key = `${language}\0${line}`;
  const cached = tokenCache.get(key);
  if (cached !== undefined) {
    tokenCache.delete(key);
    tokenCache.set(key, cached);
    return cached;
  }

  let runs: TokenRun[];
  try {
    const html = hljsCore.highlight(line, { language, ignoreIllegals: true }).value;
    runs = parseHljsHtmlToRuns(html);
  } catch {
    runs = [{ text: line, className: '' }];
  }

  if (tokenCache.size >= CACHE_LIMIT) {
    const firstKey = tokenCache.keys().next().value;
    if (firstKey !== undefined) {
      tokenCache.delete(firstKey);
    }
  }
  tokenCache.set(key, runs);
  return runs;
}
