interface TokenizerLike {
  apply_chat_template?: (
    messages: Array<{ role: string; content: string }>,
    options?: Record<string, unknown>
  ) => string;
}

interface PipelineInstance {
  (
    input: string | Array<{ role: string; content: string }>,
    options: Record<string, unknown>
  ): Promise<Array<{ generated_text?: Array<{ role?: string; content?: string }> | string }>>;
  tokenizer?: TokenizerLike;
}

interface WorkerRunRequest {
  type: 'run';
  id: number;
  task: 'text-generation' | 'text2text-generation';
  prompt: string;
  systemPrompt: string;
  modelId: string;
  device: 'webgpu' | 'wasm';
  dtype: 'q4' | 'q4f16' | 'int8';
  wasmDtype?: 'q4' | 'int8';
  maxNewTokens?: number;
  repetitionPenalty?: number;
  noRepeatNgramSize?: number;
  disableThinking?: boolean;
  mergeSystemIntoUser?: boolean;
}

interface WorkerClearRequest {
  type: 'clear';
}

type WorkerRequest = WorkerRunRequest | WorkerClearRequest;

const TRANSFORMERS_VER = '4.3.2';
const CDN_BASE = `https://cdn.jsdelivr.net/npm/@huggingface/transformers@${TRANSFORMERS_VER}/dist/`;
const CDN_ENTRY = `${CDN_BASE}transformers.min.js`;

let cachedGenerator: PipelineInstance | null = null;
let cachedKey: string | null = null;
let latestRequestId = 0;

function formatWorkerError(err: unknown): string {
  if (err instanceof Error) {
    return err.message || err.name;
  }
  if (typeof err === 'string' && err.trim()) {
    return err.trim();
  }
  if (typeof err === 'number') {
    return `ONNX Runtime error code ${err}`;
  }
  if (err && typeof err === 'object') {
    const maybeMsg = (err as { message?: unknown }).message;
    if (typeof maybeMsg === 'string' && maybeMsg.trim()) {
      return maybeMsg.trim();
    }
    try {
      const json = JSON.stringify(err);
      if (json && json !== '{}') return json;
    } catch {
      // Ignore stringify errors
    }
  }
  return 'Unknown worker initialization error';
}

function sanitizeLocalOutput(raw: string, renderedPrompt?: string): string {
  let text = raw;
  if (renderedPrompt && text.startsWith(renderedPrompt)) {
    text = text.slice(renderedPrompt.length);
  }

  text = text
    .replace(/<think>[\s\S]*?<\/think>/g, '')
    .replace(/<think>[\s\S]*$/g, '')
    .trim();

  if (text.startsWith('```')) {
    const lines = text.split('\n');
    if (lines.length >= 2 && /^```(?:markdown|md|text)?$/i.test(lines[0].trim())) {
      lines.shift();
      if (lines[lines.length - 1]?.trim() === '```') {
        lines.pop();
      }
      text = lines.join('\n').trim();
    }
  }

  const lines = text.split('\n');
  const deduped: string[] = [];
  const seenCounts = new Map<string, number>();
  let prevNorm = '';
  let consecutiveDupes = 0;

  for (const line of lines) {
    const norm = line.trim().replace(/\s+/g, ' ').toLowerCase();
    if (!norm) {
      if (deduped.length > 0 && deduped[deduped.length - 1].trim() !== '') {
        deduped.push('');
      }
      continue;
    }

    if (norm === prevNorm) {
      consecutiveDupes++;
      if (consecutiveDupes >= 1) {
        break;
      }
    } else {
      consecutiveDupes = 0;
      prevNorm = norm;
    }

    const count = (seenCounts.get(norm) ?? 0) + 1;
    seenCounts.set(norm, count);
    if (norm.length > 16 && count >= 3) {
      break;
    }

    deduped.push(line);
  }

  return deduped.join('\n').trim();
}

function isDegenerateCodeDump(text: string): boolean {
  const nonEmpty = text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  if (nonEmpty.length === 0) return true;
  const importOrFenceCount = nonEmpty.filter(
    (l) => l.startsWith('import ') || l.startsWith('```') || l.startsWith('package ')
  ).length;
  return importOrFenceCount >= Math.ceil(nonEmpty.length * 0.6);
}

async function loadPipeline(
  transformers: {
    pipeline: (
      task: string,
      model: string,
      opts: Record<string, unknown>
    ) => Promise<PipelineInstance>;
  },
  task: 'text-generation' | 'text2text-generation',
  modelId: string,
  device: 'webgpu' | 'wasm',
  dtype: 'q4' | 'q4f16' | 'int8',
  id: number
): Promise<PipelineInstance> {
  const shortName = modelId.split('/')[1] || modelId;
  let lastPct = -1;

  return transformers.pipeline(task, modelId, {
    dtype,
    device,
    progress_callback: (info: { status?: string; progress?: number }) => {
      if (id !== latestRequestId) return;
      if (info.status === 'progress' && typeof info.progress === 'number') {
        const pct = Math.round(info.progress);
        if (pct !== lastPct && (pct % 5 === 0 || pct === 100)) {
          lastPct = pct;
          self.postMessage({
            type: 'status',
            id,
            status: `Caching ${shortName} (${pct}%)...`,
          });
        }
      } else if (info.status === 'ready') {
        self.postMessage({ type: 'status', id, status: 'Generating summary...' });
      }
    },
  });
}

self.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const msg = event.data;

  if (msg.type === 'clear') {
    cachedGenerator = null;
    cachedKey = null;
    self.postMessage({ type: 'cleared' });
    return;
  }

  const {
    id,
    task,
    prompt,
    systemPrompt,
    modelId,
    wasmDtype = 'int8',
    maxNewTokens = 240,
    repetitionPenalty = 1.15,
    noRepeatNgramSize = 6,
    disableThinking = false,
    mergeSystemIntoUser = false,
  } = msg;

  latestRequestId = id;
  let activeDevice = msg.device;
  let activeDtype = msg.dtype;

  try {
    const transformers = (await import(/* @vite-ignore */ CDN_ENTRY)) as {
      pipeline: (
        task: string,
        model: string,
        opts: Record<string, unknown>
      ) => Promise<PipelineInstance>;
      TextStreamer?: new (
        tokenizer: unknown,
        opts: {
          skip_prompt?: boolean;
          skip_special_tokens?: boolean;
          callback_function?: (text: string) => void;
        }
      ) => unknown;
      env?: {
        allowLocalModels?: boolean;
        allowRemoteModels?: boolean;
        useBrowserCache?: boolean;
        backends?: {
          onnx?: {
            wasm?: {
              wasmPaths?: string;
              proxy?: boolean;
              numThreads?: number;
            };
          };
        };
      };
    };

    if (transformers.env) {
      transformers.env.allowLocalModels = false;
      transformers.env.allowRemoteModels = true;
      transformers.env.useBrowserCache = true;
      if (transformers.env.backends?.onnx?.wasm) {
        transformers.env.backends.onnx.wasm.proxy = false;
        transformers.env.backends.onnx.wasm.numThreads =
          typeof self !== 'undefined' &&
          (self as unknown as { crossOriginIsolated?: boolean }).crossOriginIsolated
            ? Math.min(4, navigator.hardwareConcurrency || 2)
            : 1;
      }
    }

    const targetKey = `${modelId}:${activeDevice}:${activeDtype}`;
    if (!cachedGenerator || cachedKey !== targetKey) {
      const shortName = modelId.split('/')[1] || modelId;
      self.postMessage({
        type: 'status',
        id,
        status: `Loading ${shortName} (${activeDevice})...`,
      });

      try {
        cachedGenerator = await loadPipeline(
          transformers,
          task,
          modelId,
          activeDevice,
          activeDtype,
          id
        );
        cachedKey = targetKey;
      } catch (primaryErr) {
        if (activeDevice === 'webgpu') {
          activeDevice = 'wasm';
          activeDtype = wasmDtype;
          self.postMessage({
            type: 'status',
            id,
            status: `WebGPU unavailable (${formatWorkerError(primaryErr)}); switching to CPU WASM...`,
          });
          cachedGenerator = await loadPipeline(
            transformers,
            task,
            modelId,
            activeDevice,
            activeDtype,
            id
          );
          cachedKey = `${modelId}:${activeDevice}:${activeDtype}`;
        } else {
          throw primaryErr;
        }
      }
    }

    if (id !== latestRequestId) return;
    self.postMessage({ type: 'status', id, status: 'Generating summary...' });

    const messages: Array<{ role: string; content: string }> = mergeSystemIntoUser
      ? [{ role: 'user', content: prompt }]
      : [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: prompt },
        ];

    let modelInput: string | Array<{ role: string; content: string }> = messages;
    let renderedPrompt: string | undefined;

    if (task === 'text2text-generation') {
      modelInput = `${systemPrompt}\n\n${prompt}`;
    } else if (disableThinking && cachedGenerator.tokenizer?.apply_chat_template) {
      try {
        renderedPrompt = cachedGenerator.tokenizer.apply_chat_template(messages, {
          tokenize: false,
          add_generation_prompt: true,
          enable_thinking: false,
        });
        modelInput = renderedPrompt;
      } catch {
        modelInput = [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: `${prompt}\n/no_think` },
        ];
      }
    }

    let streamedText = '';
    let streamer: unknown;
    try {
      if (transformers.TextStreamer && cachedGenerator.tokenizer) {
        streamer = new transformers.TextStreamer(cachedGenerator.tokenizer, {
          skip_prompt: true,
          skip_special_tokens: true,
          callback_function: (tokenText: string) => {
            if (id !== latestRequestId) return;
            streamedText += tokenText;
            const cleaned = sanitizeLocalOutput(streamedText, renderedPrompt);
            if (cleaned && !isDegenerateCodeDump(cleaned)) {
              self.postMessage({ type: 'chunk', id, text: cleaned });
            }
          },
        });
      }
    } catch {
      streamer = undefined;
    }

    const genOptions: Record<string, unknown> = {
      max_new_tokens: maxNewTokens,
      do_sample: false,
      repetition_penalty: repetitionPenalty,
      no_repeat_ngram_size: noRepeatNgramSize,
      ...(task === 'text-generation' ? { return_full_text: false } : {}),
      ...(streamer ? { streamer } : {}),
    };

    const output = await cachedGenerator(modelInput, genOptions);
    if (id !== latestRequestId) return;

    const generated = output?.[0]?.generated_text;
    const rawText = (
      Array.isArray(generated)
        ? String(generated[generated.length - 1]?.content ?? '')
        : String(generated ?? '')
    ).trim();

    const text = sanitizeLocalOutput(rawText, renderedPrompt);

    if (!text || isDegenerateCodeDump(text)) {
      throw new Error(
        'Model produced an invalid summary for this diff. Switch to Qwen2.5-Coder 0.5B or 1.5B for stronger code comprehension.'
      );
    }

    self.postMessage({
      type: 'done',
      id,
      summary: text,
      modelUsed: `browser/${modelId.split('/')[1]} (${activeDevice}/${activeDtype})`,
    });
  } catch (err: unknown) {
    if (id !== latestRequestId) return;
    self.postMessage({
      type: 'error',
      id,
      error: formatWorkerError(err),
    });
  }
};
