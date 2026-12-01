// Optional observation-only Pi extension. The official provider sends the request
// and receives the original Response. Only the observer consumes the clone.
import { appendFileSync } from 'node:fs';

function withoutThinking(key, value) {
  if (typeof value === 'string' && /^(thinking|reasoning|reasoning_content|reasoning_text|reasoning_details)$/.test(key)) return '[redacted]';
  if (value && typeof value === 'object' && (key === 'reasoning_details' || key === 'thinking')) return '[redacted]';
  if (typeof value === 'string') return value.replace(/<think>[\s\S]*?<\/think>/gi, '<think>[redacted]</think>');
  return value;
}

function publicChunk(chunk) {
  const out = {};
  for (const key of ['id', 'object', 'created', 'model', 'usage']) {
    if (Object.hasOwn(chunk, key)) out[key] = chunk[key];
  }
  out.choices = (chunk.choices ?? []).map(({ index, finish_reason, delta }) => {
    const selected = {};
    for (const key of ['role', 'content', 'tool_calls', 'function_call']) {
      if (delta && Object.hasOwn(delta, key)) selected[key] = delta[key];
    }
    for (const field of Object.keys(delta ?? {}).filter(k => /thinking|reasoning/i.test(k))) selected[field] = '[redacted]';
    return { index, delta: selected, finish_reason };
  });
  return out;
}

export default function observePi(pi) {
  const { PI_CAPTURE_HTTP: logFile, PI_CAPTURE_ORIGIN: target } = process.env;
  const append = value => appendFileSync(logFile, JSON.stringify(value) + '\n', { mode: 0o600 });
  const pending = [];
  let sequence = 0;
  let realFetch;

  async function copyResponse(response, n) {
    const mime = (response.headers.get('content-type') ?? '').split(';')[0];
    const chunks = [];
    let doneMarker = false;
    if (mime === 'text/event-stream') {
      for (const line of (await response.text()).split(/\r?\n/)) {
        if (!line.startsWith('data:')) continue;
        const payload = line.slice(5).trim();
        if (payload === '[DONE]') doneMarker = true;
        else if (payload) chunks.push(publicChunk(JSON.parse(payload, withoutThinking)));
      }
    }
    append({ n, phase: 'response', status: response.status, mime, chunks, doneMarker });
  }

  pi.on('session_start', () => {
    // Pi finishes installing its HTTP dispatcher before this lifecycle hook fires.
    realFetch = globalThis.fetch;
    globalThis.fetch = async function observe(input, init) {
      const url = new URL(input instanceof Request ? input.url : input);
      if (url.origin !== target || !url.pathname.endsWith('/chat/completions')) return realFetch(input, init);
      const n = ++sequence;
      const body = init?.body ?? (input instanceof Request ? await input.clone().text() : undefined);
      append({ n, phase: 'request', body: JSON.parse(body, withoutThinking) });
      const response = await realFetch(input, init);
      const observing = copyResponse(response.clone(), n);
      // Defer any error to shutdown. The regular provider still consumes its original stream.
      observing.catch(() => {});
      pending.push(observing);
      return response;
    };
  });
  pi.on('session_shutdown', async () => {
    if (realFetch) globalThis.fetch = realFetch;
    await Promise.all(pending);
  });
}
