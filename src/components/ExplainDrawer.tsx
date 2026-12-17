import React, { useEffect, useRef, useState } from 'react';
import {
  Sparkles,
  X,
  RefreshCw,
  Copy,
  Check,
  ChevronDown,
  AlertCircle,
  AlertTriangle,
  Cpu,
  Zap,
} from 'lucide-react';
import {
  clearLocalAiCache,
  compactDiffForLocalAi,
  inspectDeviceCapabilities,
  LOCAL_AI_MODELS,
  type DeviceCapabilities,
  type LocalAiModelKey,
} from '../utils/localBrowserAi';
import { copyTextToClipboard } from '../utils/clipboard';

interface ExplainDrawerProps {
  open: boolean;
  onClose: () => void;
  loading: boolean;
  loadingStatus?: string | null;
  error: string | null;
  summary: string | null;
  modelUsed: string | null;
  chunkCount: number;
  focus: 'concise' | 'detailed' | 'risks';
  onFocusChange: (focus: 'concise' | 'detailed' | 'risks') => void;
  onRunExplain: (focusOverride?: 'concise' | 'detailed' | 'risks', forceRefresh?: boolean) => void;
  onRunLocalBrowserAI?: (
    modelKey: LocalAiModelKey,
    focusOverride?: 'concise' | 'detailed' | 'risks'
  ) => void;
  onRunInstantSummary?: (focusOverride?: 'concise' | 'detailed' | 'risks') => void;
  localModelKey: LocalAiModelKey;
  onLocalModelChange: (modelKey: LocalAiModelKey) => void;
  hunksPatch: string;
}

function renderInlineCode(line: string, allowBold = true): React.ReactNode {
  const pattern = allowBold ? /(`[^`]+`|\*\*[^*]+\*\*)/g : /(`[^`]+`)/g;
  const parts = line.split(pattern);
  return parts.map((part, idx) => {
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={idx}
          className="px-1.5 py-0.5 mx-0.5 rounded bg-[var(--bg-hover)] font-mono text-xs text-[var(--text-primary)]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    if (allowBold && part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-[var(--text-primary)]">
          {renderInlineCode(part.slice(2, -2), false)}
        </strong>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

interface LocalModelDropdownProps {
  id?: string;
  value: LocalAiModelKey;
  onChange: (next: LocalAiModelKey) => void;
  direction?: 'up' | 'down';
  compact?: boolean;
  showSize?: boolean;
  ariaLabel?: string;
}

const LocalModelDropdown: React.FC<LocalModelDropdownProps> = ({
  id,
  value,
  onChange,
  direction = 'down',
  compact = false,
  showSize = false,
  ariaLabel = 'Select local AI model',
}) => {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const activeModel = LOCAL_AI_MODELS.find((m) => m.key === value) ?? LOCAL_AI_MODELS[0];

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative flex-1 min-w-0">
      <button
        id={id}
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className={`w-full flex items-center justify-between gap-2 rounded-md border bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-left transition-colors cursor-pointer focus:outline-none ${
          open
            ? 'border-[var(--accent)]'
            : compact
            ? 'border-[var(--border-hairline)] hover:border-[var(--border-strong)]'
            : 'border-[var(--border-strong)]'
        } ${compact ? 'px-2.5 py-1 text-xs' : 'px-2.5 py-1.5 text-xs'}`}
      >
        <span className="min-w-0 truncate text-[var(--text-primary)]">
          <span>{activeModel.label}</span>
          <span className="text-[var(--text-muted)]">
            {' · '}
            {activeModel.badge}
            {showSize ? ` (~${activeModel.estimatedMb} MB)` : ''}
          </span>
        </span>
        <ChevronDown
          className={`w-3.5 h-3.5 text-[var(--text-muted)] shrink-0 transition-transform ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      {open && (
        <div
          role="listbox"
          aria-label={ariaLabel}
          className={`diff-scroll absolute left-0 right-0 z-50 max-h-60 overflow-y-auto rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-2xl p-1 space-y-0.5 ${
            direction === 'up' ? 'bottom-full mb-1.5' : 'top-full mt-1.5'
          }`}
        >
          {LOCAL_AI_MODELS.map((m) => {
            const selected = m.key === value;
            return (
              <button
                key={m.key}
                type="button"
                role="option"
                aria-selected={selected}
                onClick={() => {
                  onChange(m.key);
                  setOpen(false);
                }}
                className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md text-left text-xs transition-colors cursor-pointer ${
                  selected
                    ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                    : 'text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
                }`}
              >
                <span className="min-w-0 truncate">
                  <span className="font-medium">{m.label}</span>
                  <span
                    className={
                      selected ? 'opacity-85' : 'text-[var(--text-muted)]'
                    }
                  >
                    {' · '}
                    {m.badge}
                    {showSize ? ` (~${m.estimatedMb} MB)` : ''}
                  </span>
                </span>
                {selected && <Check className="w-3.5 h-3.5 shrink-0" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};

export const ExplainDrawer: React.FC<ExplainDrawerProps> = ({
  open,
  onClose,
  loading,
  loadingStatus,
  error,
  summary,
  modelUsed,
  chunkCount,
  focus,
  onFocusChange,
  onRunExplain,
  onRunLocalBrowserAI,
  onRunInstantSummary,
  localModelKey,
  onLocalModelChange,
  hunksPatch,
}) => {
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  const [cacheCleared, setCacheCleared] = useState(false);
  const [checkingSpecs, setCheckingSpecs] = useState(false);
  const [pendingCaps, setPendingCaps] = useState<DeviceCapabilities | null>(null);

  if (!open) return null;

  const handleCopyPrompt = async () => {
    const patchForPrompt =
      hunksPatch.length > 64_000
        ? compactDiffForLocalAi(hunksPatch, 36_000).compacted
        : hunksPatch;
    const prompt = `Explain the following diff hunks concisely:\n\n${patchForPrompt}`;
    const ok = await copyTextToClipboard(prompt);
    if (ok) {
      setCopyFailed(false);
      setCopiedPrompt(true);
      setTimeout(() => setCopiedPrompt(false), 1800);
    } else {
      setCopyFailed(true);
      setTimeout(() => setCopyFailed(false), 2000);
    }
  };

  const handleLocalAiRequest = async (
    overrideKey?: LocalAiModelKey,
    focusOverride?: 'concise' | 'detailed' | 'risks'
  ) => {
    if (!onRunLocalBrowserAI) return;
    const targetKey = overrideKey ?? localModelKey;
    setCheckingSpecs(true);
    try {
      const caps = await inspectDeviceCapabilities(targetKey);
      if (caps.isLowEnd || !caps.isCached) {
        setPendingCaps(caps);
        return;
      }
      onRunLocalBrowserAI(targetKey, focusOverride);
    } finally {
      setCheckingSpecs(false);
    }
  };

  const isBrowserModelActive = Boolean(modelUsed?.startsWith('browser/'));
  const isInstantActive = Boolean(modelUsed?.startsWith('local/instant'));

  const handleFocusSelect = (mode: 'concise' | 'detailed' | 'risks') => {
    onFocusChange(mode);
    if (isBrowserModelActive && onRunLocalBrowserAI) {
      onRunLocalBrowserAI(localModelKey, mode);
    } else if (isInstantActive && onRunInstantSummary) {
      onRunInstantSummary(mode);
    } else {
      onRunExplain(mode);
    }
  };

  const handleRefresh = () => {
    if (isBrowserModelActive && onRunLocalBrowserAI) {
      onRunLocalBrowserAI(localModelKey, focus);
    } else if (isInstantActive && onRunInstantSummary) {
      onRunInstantSummary(focus);
    } else {
      onRunExplain(undefined, true);
    }
  };

  return (
    <aside className="fixed inset-x-0 bottom-0 h-[64dvh] z-40 lg:static lg:h-auto lg:w-[clamp(19rem,28vw,27rem)] shrink-0 border-t lg:border-t-0 lg:border-l border-[var(--border-hairline)] bg-[var(--bg-surface)] flex flex-col min-h-0 shadow-2xl lg:shadow-none">
      <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-[var(--border-hairline)]">
        <div className="flex items-center gap-2 min-w-0">
          <Sparkles className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
          <h2 className="text-sm font-semibold text-[var(--text-primary)] truncate">
            AI Summary
          </h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1 rounded hover:bg-[var(--bg-hover)] text-[var(--text-muted)] transition-colors cursor-pointer"
          aria-label="Close AI summary"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="px-4 py-2.5 border-b border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1 p-0.5 rounded-md bg-[var(--bg-subtle)] border border-[var(--border-hairline)]">
          {(['concise', 'detailed', 'risks'] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => handleFocusSelect(mode)}
              className={`px-2.5 py-1 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap capitalize ${
                focus === mode
                  ? 'bg-[var(--accent)] text-[var(--accent-fg)] shadow-xs'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              {mode === 'risks' ? 'Risks' : mode}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5">
          {onRunInstantSummary && hunksPatch && (
            <button
              type="button"
              onClick={() => onRunInstantSummary(focus)}
              disabled={loading}
              title="Instant offline structural & symbol summary (0 ms, no model download)"
              className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium rounded border border-[var(--border-hairline)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Zap className="w-3 h-3" />
              <span>Instant</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleRefresh}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded border border-[var(--border-hairline)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      <div className="diff-scroll flex-1 overflow-y-auto p-4 space-y-3 text-sm leading-relaxed text-[var(--text-primary)]/90">
        {loading && !summary && (
          <div className="space-y-2.5 py-2">
            {loadingStatus && (
              <p className="text-xs font-mono text-[var(--text-muted)]">{loadingStatus}</p>
            )}
            <div className="h-3.5 w-3/4 rounded bg-[var(--bg-hover)] animate-pulse" />
            <div className="h-3.5 w-full rounded bg-[var(--bg-hover)] animate-pulse" />
            <div className="h-3.5 w-5/6 rounded bg-[var(--bg-hover)] animate-pulse" />
            <div className="h-3.5 w-2/3 rounded bg-[var(--bg-hover)] animate-pulse" />
          </div>
        )}

        {loading && summary && loadingStatus && (
          <p className="text-xs font-mono text-[var(--text-muted)]">{loadingStatus}</p>
        )}

        {!loading && error && (
          <div className="p-3.5 rounded-md border border-[var(--border-strong)] bg-[var(--bg-elevated)] text-xs text-[var(--text-primary)] space-y-2.5">
            <div className="flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[var(--text-muted)]" />
              <div className="space-y-1 min-w-0">
                <p className="font-medium">AI provider unavailable</p>
                <p className="text-[var(--text-muted)] leading-relaxed break-words">
                  {error}
                </p>
              </div>
            </div>
            {hunksPatch && (
              <div className="space-y-2.5 pt-0.5">
                {pendingCaps ? (
                  <div className="p-3 rounded border border-[var(--border-strong)] bg-[var(--bg-surface)] space-y-2">
                    <div className="flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
                      <div className="space-y-1 min-w-0">
                        <p className="font-semibold text-[var(--text-primary)]">
                          {pendingCaps.isLowEnd
                            ? `Confirm ${pendingCaps.modelLabel}`
                            : `Confirm local model download (~${pendingCaps.estimatedDownloadMb} MB)`}
                        </p>
                        <div className="font-mono text-[0.6875rem] text-[var(--text-muted)] space-y-0.5">
                          <p>
                            RAM:{' '}
                            {pendingCaps.deviceMemoryGb !== null
                              ? `${pendingCaps.deviceMemoryGb} GB`
                              : 'Not exposed by browser'}{' '}
                            · CPU:{' '}
                            {pendingCaps.cpuCores !== null
                              ? `${pendingCaps.cpuCores} cores`
                              : 'Unknown'}
                          </p>
                          <p>
                            Backend:{' '}
                            {pendingCaps.hasWebGpu
                              ? pendingCaps.gpuLabel || 'WebGPU'
                              : 'Web Worker WASM (non-blocking)'}
                          </p>
                          <p>
                            Cache:{' '}
                            {pendingCaps.isCached
                              ? 'Already cached (0 MB download)'
                              : `Uncached (~${pendingCaps.estimatedDownloadMb} MB)${
                                  pendingCaps.freeStorageMb !== null
                                    ? ` · ${pendingCaps.freeStorageMb.toLocaleString()} MB quota free`
                                    : ''
                                }`}
                          </p>
                        </div>
                        {pendingCaps.warnings.length > 0 && (
                          <ul className="pt-1 space-y-0.5 text-[var(--remove-fg)] list-disc pl-4">
                            {pendingCaps.warnings.map((w, idx) => (
                              <li key={idx}>{w}</li>
                            ))}
                          </ul>
                        )}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setPendingCaps(null);
                          onRunLocalBrowserAI?.(localModelKey);
                        }}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)] font-medium cursor-pointer"
                      >
                        <Cpu className="w-3.5 h-3.5" />
                        <span>
                          {pendingCaps.isCached ? 'Run Cached AI' : 'Download & Run'}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setPendingCaps(null)}
                        className="px-2.5 py-1.5 rounded border border-[var(--border-strong)] bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[var(--text-muted)] font-medium cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {onRunLocalBrowserAI && (
                      <div className="space-y-1">
                        <label
                          htmlFor="local-ai-model-select"
                          className="block text-[0.6875rem] font-medium text-[var(--text-muted)]"
                        >
                          Browser AI Model
                        </label>
                        <LocalModelDropdown
                          id="local-ai-model-select"
                          value={localModelKey}
                          onChange={(next) => {
                            onLocalModelChange(next);
                            setPendingCaps(null);
                          }}
                          direction="down"
                          showSize
                          ariaLabel="Browser AI Model"
                        />
                      </div>
                    )}
                    <div className="flex flex-wrap items-center gap-2">
                      {onRunInstantSummary && (
                        <button
                          type="button"
                          onClick={() => onRunInstantSummary(focus)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)] font-medium cursor-pointer"
                        >
                          <Zap className="w-3.5 h-3.5" />
                          <span>Instant Summary (0ms)</span>
                        </button>
                      )}
                      {onRunLocalBrowserAI && (
                        <button
                          type="button"
                          disabled={checkingSpecs}
                          onClick={() => void handleLocalAiRequest()}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded border border-[var(--border-strong)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[var(--text-primary)] font-medium cursor-pointer disabled:opacity-60"
                        >
                          <Cpu className="w-3.5 h-3.5" />
                          <span>
                            {checkingSpecs ? 'Inspecting specs...' : 'Run Local AI'}
                          </span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void handleCopyPrompt()}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded border border-[var(--border-strong)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[var(--text-primary)] font-medium cursor-pointer"
                      >
                        {copiedPrompt ? (
                          <Check className="w-3.5 h-3.5 text-[var(--add-fg)]" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        <span>
                          {copiedPrompt
                            ? 'Copied Hunk Prompt'
                            : copyFailed
                            ? 'Clipboard blocked'
                            : 'Copy Hunk Prompt'}
                        </span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {!error && pendingCaps && !loading && (
          <div className="p-3 rounded border border-[var(--border-strong)] bg-[var(--bg-elevated)] text-xs space-y-2">
            <div className="flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
              <div className="space-y-1 min-w-0">
                <p className="font-semibold text-[var(--text-primary)]">
                  {pendingCaps.isLowEnd
                    ? `Confirm ${pendingCaps.modelLabel}`
                    : `Confirm local model download (~${pendingCaps.estimatedDownloadMb} MB)`}
                </p>
                <p className="font-mono text-[0.6875rem] text-[var(--text-muted)]">
                  {pendingCaps.isCached
                    ? 'Already cached (0 MB download)'
                    : `Uncached (~${pendingCaps.estimatedDownloadMb} MB)`}
                </p>
                {pendingCaps.warnings.length > 0 && (
                  <ul className="pt-0.5 space-y-0.5 text-[var(--remove-fg)] list-disc pl-4">
                    {pendingCaps.warnings.map((w, idx) => (
                      <li key={idx}>{w}</li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setPendingCaps(null);
                  onRunLocalBrowserAI?.(localModelKey, focus);
                }}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)] font-medium cursor-pointer"
              >
                <Cpu className="w-3.5 h-3.5" />
                <span>{pendingCaps.isCached ? 'Run Cached AI' : 'Download & Run'}</span>
              </button>
              <button
                type="button"
                onClick={() => setPendingCaps(null)}
                className="px-2.5 py-1 rounded border border-[var(--border-strong)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[var(--text-muted)] font-medium cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {!error && summary && (
          <div className="space-y-2">
            {(() => {
              const nodes: React.ReactNode[] = [];
              const lines = summary.split('\n');
              let inCodeBlock = false;
              let codeLines: string[] = [];

              lines.forEach((rawLine, idx) => {
                const line = rawLine.trim();
                if (line.startsWith('```')) {
                  if (inCodeBlock) {
                    nodes.push(
                      <pre
                        key={`code-${idx}`}
                        className="p-2.5 rounded bg-[var(--bg-subtle)] border border-[var(--border-hairline)] font-mono text-[0.75rem] overflow-x-auto text-[var(--text-primary)]"
                      >
                        <code>{codeLines.join('\n')}</code>
                      </pre>
                    );
                    codeLines = [];
                    inCodeBlock = false;
                  } else {
                    inCodeBlock = true;
                  }
                  return;
                }

                if (inCodeBlock) {
                  codeLines.push(rawLine);
                  return;
                }

                if (!line) {
                  nodes.push(<div key={idx} className="h-1" />);
                  return;
                }

                const headingMatch = line.match(/^(#{1,6})\s+(.+)$/);
                if (headingMatch) {
                  const level = headingMatch[1].length;
                  const heading = headingMatch[2];
                  const headingClass =
                    level <= 2
                      ? 'pt-2.5 text-sm font-semibold tracking-wide text-[var(--text-primary)]'
                      : level === 3
                      ? 'pt-2 text-[0.8125rem] font-semibold tracking-wide text-[var(--text-primary)]'
                      : 'pt-1.5 text-xs font-semibold tracking-wide text-[var(--text-primary)]';
                  nodes.push(
                    <h3 key={idx} className={headingClass}>
                      {renderInlineCode(heading)}
                    </h3>
                  );
                  return;
                }

                if (line.startsWith('- ') || line.startsWith('* ')) {
                  nodes.push(
                    <div key={idx} className="flex items-start gap-2 pl-1">
                      <span className="mt-2 w-1 h-1 rounded-full bg-[var(--text-muted)] shrink-0" />
                      <p className="text-xs sm:text-[0.8125rem] leading-relaxed">
                        {renderInlineCode(line.slice(2))}
                      </p>
                    </div>
                  );
                  return;
                }

                const orderedMatch = line.match(/^(\d+\.)\s+(.+)$/);
                if (orderedMatch) {
                  nodes.push(
                    <div key={idx} className="flex items-start gap-2 pl-1">
                      <span className="text-xs font-mono text-[var(--text-muted)] shrink-0 mt-0.5">
                        {orderedMatch[1]}
                      </span>
                      <p className="text-xs sm:text-[0.8125rem] leading-relaxed">
                        {renderInlineCode(orderedMatch[2])}
                      </p>
                    </div>
                  );
                  return;
                }

                nodes.push(
                  <p key={idx} className="text-xs sm:text-[0.8125rem] leading-relaxed">
                    {renderInlineCode(line)}
                  </p>
                );
              });

              if (inCodeBlock && codeLines.length > 0) {
                nodes.push(
                  <pre
                    key="code-tail"
                    className="p-2.5 rounded bg-[var(--bg-subtle)] border border-[var(--border-hairline)] font-mono text-[0.75rem] overflow-x-auto text-[var(--text-primary)]"
                  >
                    <code>{codeLines.join('\n')}</code>
                  </pre>
                );
              }

              return nodes;
            })()}
          </div>
        )}
      </div>

      {!loading && !error && (isBrowserModelActive || isInstantActive) && onRunLocalBrowserAI && (
        <div className="px-4 py-2 border-t border-[var(--border-hairline)] bg-[var(--bg-subtle)] flex items-center gap-1.5">
          <LocalModelDropdown
            value={localModelKey}
            onChange={(next) => {
              onLocalModelChange(next);
              setPendingCaps(null);
            }}
            direction="up"
            compact
            ariaLabel="Switch local AI model"
          />
          <button
            type="button"
            disabled={checkingSpecs}
            onClick={() => void handleLocalAiRequest(localModelKey, focus)}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)] cursor-pointer disabled:opacity-60 shrink-0 transition-colors"
          >
            <Cpu className="w-3 h-3" />
            <span>{checkingSpecs ? '...' : 'Run'}</span>
          </button>
        </div>
      )}

      {modelUsed && !loading && !error && (
        <div className="px-4 py-2 border-t border-[var(--border-hairline)] flex items-center justify-between gap-2 text-xs font-mono tabular-nums text-[var(--text-muted)]">
          <span className="truncate">{modelUsed}</span>
          <div className="flex items-center gap-2 shrink-0">
            {isBrowserModelActive && (
              <button
                type="button"
                onClick={async () => {
                  await clearLocalAiCache();
                  setCacheCleared(true);
                  setTimeout(() => setCacheCleared(false), 1800);
                }}
                title="Delete cached local AI weights from browser storage"
                className="underline decoration-dotted hover:text-[var(--text-primary)] cursor-pointer"
              >
                {cacheCleared ? 'Cache freed' : 'Free cache'}
              </button>
            )}
            <span>{chunkCount > 1 ? `${chunkCount} chunks` : 'Hunk context'}</span>
          </div>
        </div>
      )}
    </aside>
  );
};
