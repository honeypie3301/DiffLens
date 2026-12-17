import type { DiffStats } from '../types/diff';

export type LocalAiModelKey =
  | 'qwen25-coder-0.5b'
  | 'qwen25-coder-1.5b'
  | 'qwen3-0.6b'
  | 'smollm2-360m'
  | 'gemma3-270m';

export interface LocalAiModelSpec {
  key: LocalAiModelKey;
  label: string;
  badge: string;
  modelId: string;
  task: 'text-generation';
  wasmDtype: 'q4' | 'int8';
  webgpuDtype: 'q4' | 'q4f16' | 'int8';
  webgpuFallbackDtype: 'q4' | 'int8';
  estimatedMb: number;
  estimatedWasmMb: number;
  preferWasm: boolean;
  cacheMatch: string;
  maxPromptChars: number;
  disableThinking: boolean;
  mergeSystemIntoUser: boolean;
  repetitionPenalty: number;
  noRepeatNgramSize: number;
  description: string;
}

export const LOCAL_AI_MODELS: LocalAiModelSpec[] = [
  {
    key: 'qwen25-coder-0.5b',
    label: 'Qwen2.5-Coder 0.5B',
    badge: 'Recommended',
    modelId: 'onnx-community/Qwen2.5-Coder-0.5B-Instruct',
    task: 'text-generation',
    wasmDtype: 'int8',
    webgpuDtype: 'q4f16',
    webgpuFallbackDtype: 'int8',
    estimatedMb: 529,
    estimatedWasmMb: 610,
    preferWasm: false,
    cacheMatch: 'Qwen2.5-Coder-0.5B-Instruct',
    maxPromptChars: 3400,
    disableThinking: false,
    mergeSystemIntoUser: false,
    repetitionPenalty: 1.15,
    noRepeatNgramSize: 6,
    description: 'Code-specialized model with strong diff comprehension and concise summaries.',
  },
  {
    key: 'qwen25-coder-1.5b',
    label: 'Qwen2.5-Coder 1.5B',
    badge: 'Smartest Code',
    modelId: 'onnx-community/Qwen2.5-Coder-1.5B-Instruct',
    task: 'text-generation',
    wasmDtype: 'int8',
    webgpuDtype: 'q4f16',
    webgpuFallbackDtype: 'int8',
    estimatedMb: 1282,
    estimatedWasmMb: 1712,
    preferWasm: false,
    cacheMatch: 'Qwen2.5-Coder-1.5B-Instruct',
    maxPromptChars: 4800,
    disableThinking: false,
    mergeSystemIntoUser: false,
    repetitionPenalty: 1.12,
    noRepeatNgramSize: 6,
    description: 'Highest local code reasoning quality (best with WebGPU).',
  },
  {
    key: 'qwen3-0.6b',
    label: 'Qwen3 0.6B',
    badge: 'Fast Code',
    modelId: 'onnx-community/Qwen3-0.6B-ONNX',
    task: 'text-generation',
    wasmDtype: 'int8',
    webgpuDtype: 'q4f16',
    webgpuFallbackDtype: 'int8',
    estimatedMb: 543,
    estimatedWasmMb: 589,
    preferWasm: false,
    cacheMatch: 'Qwen3-0.6B',
    maxPromptChars: 3400,
    disableThinking: true,
    mergeSystemIntoUser: false,
    repetitionPenalty: 1.15,
    noRepeatNgramSize: 6,
    description: 'Compact Qwen3 model with thinking disabled for direct bullet summaries.',
  },
  {
    key: 'smollm2-360m',
    label: 'SmolLM2 360M',
    badge: 'Compact',
    modelId: 'onnx-community/SmolLM2-360M-Instruct-ONNX',
    task: 'text-generation',
    wasmDtype: 'int8',
    webgpuDtype: 'q4f16',
    webgpuFallbackDtype: 'int8',
    estimatedMb: 260,
    estimatedWasmMb: 346,
    preferWasm: false,
    cacheMatch: 'SmolLM2-360M',
    maxPromptChars: 2200,
    disableThinking: false,
    mergeSystemIntoUser: true,
    repetitionPenalty: 1.18,
    noRepeatNgramSize: 5,
    description: 'Smaller download for low-RAM devices and simple diffs.',
  },
  {
    key: 'gemma3-270m',
    label: 'Gemma 3 270M',
    badge: 'Lightest',
    modelId: 'onnx-community/gemma-3-270m-it-ONNX',
    task: 'text-generation',
    wasmDtype: 'q4',
    webgpuDtype: 'q4f16',
    webgpuFallbackDtype: 'q4',
    estimatedMb: 260,
    estimatedWasmMb: 308,
    preferWasm: false,
    cacheMatch: 'gemma-3-270m',
    maxPromptChars: 2000,
    disableThinking: false,
    mergeSystemIntoUser: true,
    repetitionPenalty: 1.18,
    noRepeatNgramSize: 5,
    description: 'Smallest download (~260-308 MB); best for short, simple diffs.',
  },
];

export function getLocalAiModelSpec(key: LocalAiModelKey): LocalAiModelSpec {
  return LOCAL_AI_MODELS.find((m) => m.key === key) ?? LOCAL_AI_MODELS[0];
}

export interface DeviceCapabilities {
  deviceMemoryGb: number | null;
  cpuCores: number | null;
  hasWebGpu: boolean;
  hasShaderF16: boolean;
  gpuLabel: string | null;
  freeStorageMb: number | null;
  saveData: boolean;
  effectiveConnection: string | null;
  isCached: boolean;
  isLowEnd: boolean;
  warnings: string[];
  modelId: string;
  modelLabel: string;
  estimatedDownloadMb: number;
}

let aiWorker: Worker | null = null;
let aiRequestSeq = 0;

function getAiWorker(): Worker {
  if (!aiWorker) {
    aiWorker = new Worker(new URL('../workers/localAi.worker.ts', import.meta.url), {
      type: 'module',
    });
  }
  return aiWorker;
}

export async function clearLocalAiCache(): Promise<boolean> {
  if (aiWorker) {
    aiWorker.postMessage({ type: 'clear' });
  }
  if (typeof caches === 'undefined') return false;
  try {
    return await caches.delete('transformers-cache');
  } catch {
    return false;
  }
}

const SYMBOL_STOPWORDS = new Set([
  'if',
  'else',
  'for',
  'while',
  'do',
  'switch',
  'case',
  'catch',
  'try',
  'finally',
  'return',
  'throw',
  'new',
  'delete',
  'typeof',
  'sizeof',
  'await',
  'yield',
  'import',
  'export',
  'from',
  'package',
  'synchronized',
  'assert',
  'super',
  'this',
]);

const SYMBOL_PATTERNS: RegExp[] = [
  /^\s*(?:export\s+)?(?:default\s+)?(?:async\s+)?function\s+([A-Za-z_$][\w$]*)/,
  /^\s*(?:export\s+)?(?:abstract\s+)?class\s+([A-Za-z_$][\w$]*)/,
  /^\s*(?:export\s+)?(?:interface|type|enum|record|struct|trait)\s+([A-Za-z_$][\w$]*)/,
  /^\s*(?:export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s+)?(?:\(|[A-Za-z_$][\w$]*\s*=>)/,
  /^\s*(?:(?:public|private|protected|static|final|abstract|synchronized|override|virtual|inline|async)\s+)+[\w<>[\].,?\s]+\s+([A-Za-z_][\w]*)\s*\(/,
  /^\s*(?:async\s+)?def\s+([A-Za-z_][\w]*)\s*\(/,
  /^\s*(?:pub(?:\([^)]*\))?\s+)?(?:async\s+)?fn\s+([A-Za-z_][\w]*)/,
  /^\s*func\s+(?:\([^)]+\)\s+)?([A-Za-z_][\w]*)\s*\(/,
  /^\s*"([A-Za-z0-9_.-]+)"\s*:/,
];

const RISK_PATTERNS: Array<{ pattern: RegExp; label: string }> = [
  { pattern: /\b(catch|try|throw|throws|panic|unwrap|except)\b/i, label: 'error-handling paths' },
  { pattern: /\b(auth|token|password|secret|api_?key|jwt|session|cors)\b/i, label: 'auth/credential logic' },
  { pattern: /\b(async|await|Promise|Worker|mutex|lock|synchronized|atomic)\b/i, label: 'concurrency/async flow' },
  { pattern: /\b(if|else|switch|case|return|break|continue)\b/, label: 'control-flow branches' },
  { pattern: /\b(fetch|axios|sql|query|delete|drop|exec)\b/i, label: 'network/data mutations' },
  { pattern: /\b(TODO|FIXME|HACK|XXX)\b/, label: 'TODO/FIXME markers' },
];

function extractSymbolFromLine(body: string): string | null {
  for (const rx of SYMBOL_PATTERNS) {
    const m = body.match(rx);
    if (m?.[1] && !SYMBOL_STOPWORDS.has(m[1])) {
      return m[1];
    }
  }
  return null;
}

function extractIdentifiersFromChanges(blocks: string[]): string[] {
  const counts = new Map<string, number>();
  const rx = /\b([A-Za-z_][A-Za-z0-9_]{2,})\s*(?:\(|\.|=)/g;
  for (const block of blocks) {
    for (const line of block.split('\n')) {
      if (!line.startsWith('+') && !line.startsWith('-')) continue;
      if (line.startsWith('+++') || line.startsWith('---')) continue;
      const body = line.slice(1);
      let m: RegExpExecArray | null;
      while ((m = rx.exec(body)) !== null) {
        const name = m[1];
        if (!SYMBOL_STOPWORDS.has(name) && name !== 'null' && name !== 'true' && name !== 'false') {
          counts.set(name, (counts.get(name) ?? 0) + 1);
        }
      }
      const fieldRx = /\.([A-Za-z_][A-Za-z0-9_]{2,})/g;
      while ((m = fieldRx.exec(body)) !== null) {
        const name = m[1];
        if (!SYMBOL_STOPWORDS.has(name)) {
          counts.set(name, (counts.get(name) ?? 0) + 1);
        }
      }
    }
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([name]) => name);
}

function formatHunkWithContext(block: string, perHunkBudget: number, hunkIdx: number): string {
  const lines = block.split('\n');
  const headerLine = lines[0] ?? '';
  const headerMatch = headerLine.match(/^@@\s+-(\d+)(?:,(\d+))?\s+\+(\d+)(?:,(\d+))?\s+@@(.*)$/);

  const bodyLines = lines.slice(1);
  const changedIndices: number[] = [];
  let enclosingSymbol: string | null = null;

  for (let i = 0; i < bodyLines.length; i++) {
    const line = bodyLines[i];
    if (line.startsWith('+') || line.startsWith('-')) {
      changedIndices.push(i);
    } else {
      const sym = extractSymbolFromLine(line.startsWith(' ') ? line.slice(1) : line);
      if (sym && changedIndices.length === 0) {
        enclosingSymbol = sym;
      }
    }
  }

  const keep = new Set<number>();
  for (const idx of changedIndices) {
    keep.add(idx);
    for (let offset = 1; offset <= 2; offset++) {
      if (idx - offset >= 0) keep.add(idx - offset);
      if (idx + offset < bodyLines.length) keep.add(idx + offset);
    }
  }

  for (let i = 0; i < bodyLines.length; i++) {
    const raw = bodyLines[i];
    if (!raw.startsWith('+') && !raw.startsWith('-')) {
      const sym = extractSymbolFromLine(raw.startsWith(' ') ? raw.slice(1) : raw);
      if (sym) keep.add(i);
    }
  }

  const rangeLabel = headerMatch
    ? `lines ${headerMatch[1]}-${Number(headerMatch[1]) + Math.max(0, Number(headerMatch[2] ?? 1) - 1)}`
    : `hunk ${hunkIdx + 1}`;
  const headerSuffix = enclosingSymbol ? `, in \`${enclosingSymbol}\`` : '';
  const out: string[] = [`Change ${hunkIdx + 1} (${rangeLabel}${headerSuffix}):`];
  let used = out[0].length + 1;

  const sortedIndices = [...keep].sort((a, b) => a - b);
  for (const i of sortedIndices) {
    const raw = bodyLines[i];
    const trimmedContent = (raw.startsWith('+') || raw.startsWith('-') || raw.startsWith(' ')
      ? raw.slice(1)
      : raw
    ).trim();
    if (!trimmedContent) continue;

    const prefix = raw.startsWith('+') ? '+ ' : raw.startsWith('-') ? '- ' : '  ';
    const clippedContent =
      trimmedContent.length > 210 ? `${trimmedContent.slice(0, 207)}...` : trimmedContent;
    const formatted = `  ${prefix}${clippedContent}`;

    if (used + formatted.length + 1 > perHunkBudget) {
      out.push('  ... (remaining lines truncated)');
      break;
    }
    out.push(formatted);
    used += formatted.length + 1;
  }

  return out.join('\n');
}

export function compactDiffForLocalAi(
  hunksPatch: string,
  maxChars = 3200
): { compacted: string; totalHunks: number; sampledHunks: number } {
  const blocks = hunksPatch
    .split(/(?=^@@ )/m)
    .map((b) => b.trim())
    .filter(Boolean);

  if (blocks.length === 0) {
    return { compacted: hunksPatch.slice(0, maxChars), totalHunks: 0, sampledHunks: 0 };
  }

  if (blocks.length <= 8) {
    const perHunk = Math.max(320, Math.floor(maxChars / blocks.length));
    const joined = blocks.map((b, idx) => formatHunkWithContext(b, perHunk, idx)).join('\n\n');
    return {
      compacted: joined.slice(0, maxChars),
      totalHunks: blocks.length,
      sampledHunks: blocks.length,
    };
  }

  const sampleCount = Math.min(10, blocks.length);
  const perHunk = Math.max(240, Math.floor(maxChars / sampleCount));
  const picked: string[] = [];
  for (let i = 0; i < sampleCount; i++) {
    const idx = Math.min(
      blocks.length - 1,
      Math.round((i * (blocks.length - 1)) / (sampleCount - 1))
    );
    picked.push(formatHunkWithContext(blocks[idx], perHunk, idx));
  }

  const headerNote = `[Showing ${sampleCount} of ${blocks.length} hunks across diff]\n\n`;
  return {
    compacted: (headerNote + picked.join('\n\n')).slice(0, maxChars),
    totalHunks: blocks.length,
    sampledHunks: sampleCount,
  };
}

function buildStructuredLocalPrompt(params: {
  hunksPatch: string;
  focus: 'concise' | 'detailed' | 'risks';
  title: string;
  language: string;
  maxPromptChars: number;
}): { systemPrompt: string; userPrompt: string } {
  const { hunksPatch, focus, title, language, maxPromptChars } = params;
  const blocks = hunksPatch
    .split(/(?=^@@ )/m)
    .map((b) => b.trim())
    .filter(Boolean);

  let addedLines = 0;
  let removedLines = 0;
  for (const block of blocks) {
    for (const line of block.split('\n')) {
      if (line.startsWith('+') && !line.startsWith('+++')) addedLines++;
      else if (line.startsWith('-') && !line.startsWith('---')) removedLines++;
    }
  }

  const identifiers = extractIdentifiersFromChanges(blocks);
  const { compacted } = compactDiffForLocalAi(hunksPatch, maxPromptChars);

  const taskLine =
    focus === 'risks'
      ? 'List concrete bugs, regressions, edge cases, or behavioral risks introduced by this diff in 3-5 bullet points.'
      : focus === 'detailed'
      ? 'Explain each change hunk technically in 4-7 concise bullet points, noting what was removed vs. what replaced it.'
      : 'Summarize what changed in this diff in 2-5 concise, plain-English bullet points.';

  const systemPrompt =
    'You are a precise senior software engineer explaining a code diff. Output ONLY plain-English Markdown bullet points starting with "- ". Never output code blocks, import statements, or invent symbols not shown in the diff.';

  const factsLines = [
    `- File/Title: ${title || 'Untitled diff'} (${language || 'text'})`,
    `- Scope: +${addedLines} added, -${removedLines} removed across ${blocks.length || 1} change hunk(s)`,
  ];
  if (identifiers.length > 0) {
    factsLines.push(`- Key identifiers in diff: ${identifiers.map((s) => `\`${s}\``).join(', ')}`);
  }

  const userPrompt = [
    `Task: ${taskLine}`,
    'Rules:',
    '- Output ONLY Markdown bullet points starting with "- ".',
    '- Explain actual behavior changes between `- ` (removed) and `+ ` (added) lines; unmarked lines are surrounding context.',
    '- Cite exact method, variable, and field names shown below.',
    '- Do NOT output code blocks, import lists, or repeat lines.',
    '',
    'Diff Facts:',
    ...factsLines,
    '',
    'Diff Changes:',
    compacted,
    '',
    'Explanation:',
  ].join('\n');

  return { systemPrompt, userPrompt };
}

export function generateInstantLocalSummary(params: {
  hunksPatch: string;
  stats: DiffStats;
  focus: 'concise' | 'detailed' | 'risks';
  title: string;
  language: string;
}): { summary: string; modelUsed: string; chunkCount: number } {
  const { hunksPatch, stats, focus, title, language } = params;
  const blocks = hunksPatch
    .split(/(?=^@@ )/m)
    .map((b) => b.trim())
    .filter(Boolean);

  const addedSymbols = new Set<string>();
  const removedSymbols = new Set<string>();
  const importEdits: string[] = [];
  const riskSignals = new Map<string, number>();
  const hunkHighlights: Array<{ header: string; adds: number; removes: number; sample: string }> = [];

  for (const block of blocks) {
    const lines = block.split('\n');
    const headerMatch = lines[0]?.match(/^@@\s+(-\d+(?:,\d+)?\s+\+\d+(?:,\d+)?)\s+@@/);
    const header = headerMatch ? headerMatch[1] : 'hunk';
    let adds = 0;
    let removes = 0;
    let sample = '';

    for (let i = 1; i < lines.length; i++) {
      const raw = lines[i];
      const isAdd = raw.startsWith('+');
      const isDel = raw.startsWith('-');
      if (!isAdd && !isDel) continue;

      const body = raw.slice(1);
      const trimmed = body.trim();
      if (isAdd) adds++;
      else removes++;

      if (!sample && trimmed.length > 0) {
        sample = trimmed.length > 72 ? `${trimmed.slice(0, 69)}...` : trimmed;
      }

      if (/^(import|from|using|#include|use)\b/.test(trimmed) && importEdits.length < 6) {
        importEdits.push(`${isAdd ? '+' : '-'} ${trimmed.slice(0, 72)}`);
      }

      const sym = extractSymbolFromLine(body);
      if (sym) {
        if (isAdd) addedSymbols.add(sym);
        else removedSymbols.add(sym);
      }

      for (const risk of RISK_PATTERNS) {
        if (risk.pattern.test(trimmed)) {
          riskSignals.set(risk.label, (riskSignals.get(risk.label) ?? 0) + 1);
        }
      }
    }

    if (hunkHighlights.length < 10) {
      hunkHighlights.push({ header, adds, removes, sample });
    }
  }

  const modifiedSymbols = [...addedSymbols].filter((s) => removedSymbols.has(s));
  const netDelta = stats.added - stats.removed;
  const deltaStr = netDelta >= 0 ? `+${netDelta}` : `${netDelta}`;

  const out: string[] = [];
  out.push(`### Overview (${title || 'Untitled diff'} · ${language})`);
  out.push(
    `- **Scope**: \`+${stats.added.toLocaleString()}\` added, \`-${stats.removed.toLocaleString()}\` removed (net \`${deltaStr}\` lines) across **${stats.hunkCount.toLocaleString()}** hunk(s).`
  );

  if (modifiedSymbols.length > 0) {
    out.push(
      `- **Modified symbols**: ${modifiedSymbols
        .slice(0, 8)
        .map((s) => `\`${s}\``)
        .join(', ')}${modifiedSymbols.length > 8 ? ` (+${modifiedSymbols.length - 8} more)` : ''}.`
    );
  }
  const pureAdded = [...addedSymbols].filter((s) => !removedSymbols.has(s));
  if (pureAdded.length > 0) {
    out.push(
      `- **Added symbols**: ${pureAdded
        .slice(0, 8)
        .map((s) => `\`${s}\``)
        .join(', ')}${pureAdded.length > 8 ? ` (+${pureAdded.length - 8} more)` : ''}.`
    );
  }
  const pureRemoved = [...removedSymbols].filter((s) => !addedSymbols.has(s));
  if (pureRemoved.length > 0) {
    out.push(
      `- **Removed symbols**: ${pureRemoved
        .slice(0, 8)
        .map((s) => `\`${s}\``)
        .join(', ')}${pureRemoved.length > 8 ? ` (+${pureRemoved.length - 8} more)` : ''}.`
    );
  }
  if (importEdits.length > 0) {
    out.push(`- **Dependency/import edits**: ${importEdits.length} line(s) updated.`);
  }

  if (focus === 'risks' || riskSignals.size > 0) {
    out.push('');
    out.push('### Risk Signals');
    if (riskSignals.size === 0) {
      out.push('- No high-risk control-flow, auth, or error-handling mutations detected in changed lines.');
    } else {
      for (const [label, count] of [...riskSignals.entries()].sort((a, b) => b[1] - a[1])) {
        out.push(`- **${label}**: touched in \`${count}\` changed line(s).`);
      }
    }
    if (stats.removed > stats.added * 2 && stats.removed > 25) {
      out.push(`- **Large deletion**: \`-${stats.removed}\` lines removed; verify no callers or fallback paths were dropped.`);
    }
  }

  if (focus === 'detailed' && hunkHighlights.length > 0) {
    out.push('');
    out.push(`### Hunk Breakdown${blocks.length > hunkHighlights.length ? ` (first ${hunkHighlights.length} of ${blocks.length})` : ''}`);
    for (const h of hunkHighlights) {
      out.push(
        `- \`@@ ${h.header} @@\` (\`+${h.adds}\` / \`-${h.removes}\`)${h.sample ? ` — \`${h.sample.replace(/`/g, "'")}\`` : ''}`
      );
    }
  }

  return {
    summary: out.join('\n'),
    modelUsed: 'local/instant-analyzer (0ms)',
    chunkCount: Math.max(1, blocks.length),
  };
}

export async function inspectDeviceCapabilities(
  modelKey: LocalAiModelKey = 'qwen25-coder-0.5b'
): Promise<DeviceCapabilities> {
  const spec = getLocalAiModelSpec(modelKey);
  const nav = navigator as unknown as {
    deviceMemory?: number;
    hardwareConcurrency?: number;
    gpu?: {
      requestAdapter?: () => Promise<{
        features?: { has?: (name: string) => boolean };
        info?: { description?: string; vendor?: string; architecture?: string };
      } | null>;
    };
    storage?: {
      estimate?: () => Promise<{ quota?: number; usage?: number }>;
    };
    connection?: {
      saveData?: boolean;
      effectiveType?: string;
    };
  };

  const deviceMemoryGb = typeof nav.deviceMemory === 'number' ? nav.deviceMemory : null;
  const cpuCores = typeof nav.hardwareConcurrency === 'number' ? nav.hardwareConcurrency : null;
  const saveData = Boolean(nav.connection?.saveData);
  const effectiveConnection = nav.connection?.effectiveType ?? null;

  let hasWebGpu = false;
  let hasShaderF16 = false;
  let gpuLabel: string | null = null;
  try {
    if (nav.gpu?.requestAdapter) {
      const adapter = await nav.gpu.requestAdapter();
      if (adapter) {
        hasWebGpu = true;
        hasShaderF16 = Boolean(adapter.features?.has?.('shader-f16'));
        const info = adapter.info;
        const parts = [info?.vendor, info?.description || info?.architecture].filter(Boolean);
        gpuLabel = parts.length > 0 ? parts.join(' ') : 'WebGPU GPU adapter';
      }
    }
  } catch {
    hasWebGpu = false;
  }

  const useWebGpu = hasWebGpu && !spec.preferWasm;
  const usingF16 = useWebGpu && spec.webgpuDtype === 'q4f16' && hasShaderF16;
  const estimatedDownloadMb = usingF16 ? spec.estimatedMb : spec.estimatedWasmMb;

  let freeStorageMb: number | null = null;
  try {
    if (nav.storage?.estimate) {
      const est = await nav.storage.estimate();
      if (typeof est.quota === 'number') {
        const used = typeof est.usage === 'number' ? est.usage : 0;
        freeStorageMb = Math.max(0, Math.round((est.quota - used) / (1024 * 1024)));
      }
    }
  } catch {
    freeStorageMb = null;
  }

  let isCached = false;
  if (typeof caches !== 'undefined') {
    try {
      const cache = await caches.open('transformers-cache');
      const keys = await cache.keys();
      isCached = keys.some(
        (req) => req.url.includes(spec.cacheMatch) && req.url.includes('.onnx')
      );
    } catch {
      isCached = false;
    }
  }

  const warnings: string[] = [];
  if (deviceMemoryGb !== null && deviceMemoryGb <= 2) {
    warnings.push(`Limited system memory (${deviceMemoryGb} GB reported).`);
  }
  if (spec.key === 'qwen25-coder-1.5b' && !useWebGpu) {
    warnings.push('1.5B model is heavy on CPU WASM — consider Qwen2.5-Coder 0.5B without WebGPU.');
  }
  if (cpuCores !== null && cpuCores < 4 && !useWebGpu) {
    warnings.push(`Low CPU core count (${cpuCores} cores) without GPU acceleration.`);
  }
  if (!useWebGpu && !spec.preferWasm) {
    warnings.push('WebGPU unavailable — running in Web Worker CPU WASM (auto-fallback).');
  }
  if (!isCached && freeStorageMb !== null && freeStorageMb < estimatedDownloadMb + 120) {
    warnings.push(`Low browser cache quota (~${freeStorageMb} MB free; ~${estimatedDownloadMb} MB required).`);
  }
  if (
    !isCached &&
    (saveData ||
      effectiveConnection === 'slow-2g' ||
      effectiveConnection === '2g' ||
      effectiveConnection === '3g')
  ) {
    warnings.push(
      `Slow or metered network (${effectiveConnection || 'Data Saver'}) for a ~${estimatedDownloadMb} MB download.`
    );
  }

  return {
    deviceMemoryGb,
    cpuCores,
    hasWebGpu: useWebGpu,
    hasShaderF16,
    gpuLabel,
    freeStorageMb,
    saveData,
    effectiveConnection,
    isCached,
    isLowEnd: warnings.length > 0,
    warnings,
    modelId: spec.modelId,
    modelLabel: `${spec.label} (${useWebGpu ? 'WebGPU' : 'WASM'})`,
    estimatedDownloadMb,
  };
}

export async function runInBrowserLocalAI(
  hunksPatch: string,
  focus: 'concise' | 'detailed' | 'risks',
  title: string,
  language: string,
  modelKey: LocalAiModelKey = 'qwen25-coder-0.5b',
  onProgress?: (statusText: string) => void,
  onStreamChunk?: (partialText: string) => void
): Promise<{ summary: string; modelUsed: string }> {
  const spec = getLocalAiModelSpec(modelKey);
  const caps = await inspectDeviceCapabilities(modelKey);
  const device: 'webgpu' | 'wasm' = caps.hasWebGpu ? 'webgpu' : 'wasm';
  let dtype: 'q4' | 'q4f16' | 'int8' = device === 'webgpu' ? spec.webgpuDtype : spec.wasmDtype;
  if (dtype === 'q4f16' && !caps.hasShaderF16) {
    dtype = spec.webgpuFallbackDtype;
  }

  const { systemPrompt, userPrompt } = buildStructuredLocalPrompt({
    hunksPatch,
    focus,
    title,
    language,
    maxPromptChars: spec.maxPromptChars,
  });

  const maxNewTokens = focus === 'detailed' ? 360 : focus === 'risks' ? 280 : 220;

  const worker = getAiWorker();
  const requestId = ++aiRequestSeq;

  return new Promise((resolve, reject) => {
    const onMessage = (
      event: MessageEvent<{
        type: 'status' | 'chunk' | 'done' | 'error';
        id: number;
        status?: string;
        text?: string;
        summary?: string;
        modelUsed?: string;
        error?: string;
      }>
    ) => {
      const data = event.data;
      if (!data || data.id !== requestId) return;

      if (data.type === 'status' && data.status) {
        onProgress?.(data.status);
      } else if (data.type === 'chunk' && typeof data.text === 'string') {
        onStreamChunk?.(data.text);
      } else if (data.type === 'done' && data.summary && data.modelUsed) {
        cleanup();
        resolve({ summary: data.summary, modelUsed: data.modelUsed });
      } else if (data.type === 'error') {
        cleanup();
        reject(new Error(data.error || 'In-browser AI failed.'));
      }
    };

    const onError = (err: ErrorEvent) => {
      cleanup();
      reject(new Error(err.message || 'In-browser AI worker crashed.'));
    };

    const cleanup = () => {
      worker.removeEventListener('message', onMessage);
      worker.removeEventListener('error', onError);
    };

    worker.addEventListener('message', onMessage);
    worker.addEventListener('error', onError);

    worker.postMessage({
      type: 'run',
      id: requestId,
      task: spec.task,
      prompt: userPrompt,
      systemPrompt,
      modelId: spec.modelId,
      device,
      dtype,
      wasmDtype: spec.wasmDtype,
      maxNewTokens,
      repetitionPenalty: spec.repetitionPenalty,
      noRepeatNgramSize: spec.noRepeatNgramSize,
      disableThinking: spec.disableThinking,
      mergeSystemIntoUser: spec.mergeSystemIntoUser,
    });
  });
}
