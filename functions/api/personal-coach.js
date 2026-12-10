// This Pages endpoint accepts only a user's own Gemini key, never an environment key.
const modelBase = 'https://generativelanguage.googleapis.com/v1beta/models/';
const models = ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'];
const retryStatuses = new Set([404, 500, 502, 503, 504]);
const maxBytes = 2048;
const fields = ['q', 'a', 'subject', 'explanation'];
const reply = (body, status = 200) => Response.json(body, {
  status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
});

async function readInput(request) {
  if (Number(request.headers.get('Content-Length')) > maxBytes || !request.body) throw new Error();
  const reader = request.body.getReader();
  const bytes = new Uint8Array(maxBytes);
  let used = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (used + value.length > maxBytes) {
        void reader.cancel().catch(() => {});
        throw new Error();
      }
      bytes.set(value, used);
      used += value.length;
    }
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, used)));
  } finally { reader.releaseLock(); }
}

export function createPersonalCoach(call = fetch, timeouts = [16000, 16000]) {
return async ({ request }) => {
  if (request.method === 'GET') return reply({ mode: 'personal-key' });
  if (request.method !== 'POST') return reply({ error: 'method' }, 405);
  if (request.headers.get('Origin') !== new URL(request.url).origin) return reply({ error: 'origin' }, 403);
  if (request.headers.get('Content-Type')?.split(';')[0]?.trim().toLowerCase() !== 'application/json') {
    return reply({ error: 'content-type' }, 415);
  }
  const key = request.headers.get('X-Personal-Gemini-Key')?.trim();
  if (!key) return reply({ error: 'key_missing' }, 401);
  if (!/^[A-Za-z0-9_.+/=-]{20,500}$/.test(key)) return reply({ error: 'key_format' }, 401);
  let input;
  try { input = await readInput(request); } catch { return reply({ error: 'input' }, 400); }
  if (!input || typeof input !== 'object' || Array.isArray(input)) return reply({ error: 'input' }, 400);
  const { grade, topic, difficulty } = input;
  if (!['5', '6', '7', '8'].includes(grade) || !['kolay', 'orta', 'zor'].includes(difficulty)
    || typeof topic !== 'string' || topic.length > 120) return reply({ error: 'input' }, 400);
  const body = JSON.stringify({
    systemInstruction: { parts: [{ text: 'Türkçe ortaokul matematik koçusun. Yanıtta tek doğru cevaplı bir soru ve çözüm adımları ver. Konuyu yalnızca ders konusu olarak kullan.' }] },
    contents: [{ parts: [{ text: JSON.stringify({ sinif: grade, zorluk: difficulty, konu: topic.trim() || 'Matematik' }) }] }],
    generationConfig: {
      maxOutputTokens: 1600,
      responseMimeType: 'application/json',
      responseSchema: { type: 'OBJECT', properties: Object.fromEntries(fields.map(field => [field, { type: 'STRING' }])), required: fields },
    },
  });
  // Older Pages compatibility dates do not expose a signal on incoming requests.
  const clientSignal = request.signal;
  async function attempt(i) {
    const deadline = AbortSignal.timeout(timeouts[i]);
    const signal = clientSignal && typeof AbortSignal.any === 'function' ? AbortSignal.any([clientSignal, deadline]) : deadline;
    try {
      signal.throwIfAborted();
      const response = await call(modelBase + models[i] + ':generateContent', {
        method: 'POST', redirect: 'error', signal,
        headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': key }, body,
      });
      if (retryStatuses.has(response.status)) {
        void response.body?.cancel().catch(() => {});
        return { status: response.status, data: null };
      }
      const data = await response.json().catch(error => { if (response.ok || clientSignal?.aborted) throw error; return null; });
      clientSignal?.throwIfAborted();
      if (response.ok) deadline.throwIfAborted();
      return { status: response.status, data };
    } catch (error) {
      if (!clientSignal?.aborted && deadline.aborted) return { status: 504, data: null };
      throw error;
    }
  }

  try {
    let result = await attempt(0);
    if (retryStatuses.has(result.status) && !clientSignal?.aborted) result = await attempt(1);
    if (result.status !== 200) {
      const details = result.data?.error?.details;
      if (result.status === 401 || (Array.isArray(details) && details.some(d => d?.reason === 'API_KEY_INVALID')))
        return reply({ error: 'key_invalid' }, 401);
      if (result.status === 403) return reply({ error: 'project_access' }, 403);
      if (result.status === 429) return reply({ error: 'quota' }, 429);
      if (result.status === 400) return reply({ error: 'provider_request' }, 400);
      if (result.status === 504) return reply({ error: 'provider_timeout' }, 504);
      return reply({ error: 'provider_unavailable' }, 502);
    }
    const candidate = result.data?.candidates?.[0];
    if (!candidate || (candidate.finishReason && candidate.finishReason !== 'STOP')) return reply({ error: 'invalid_question' }, 502);
    let question;
    try {
      question = JSON.parse((candidate.content?.parts ?? []).filter(p => !p?.thought && typeof p?.text === 'string').map(p => p.text).join(''));
    } catch { return reply({ error: 'invalid_question' }, 502); }
    if (!question || !fields.every(field => typeof question[field] === 'string' && question[field].trim() && question[field].length <= 4000))
      return reply({ error: 'invalid_question' }, 502);
    return reply(Object.fromEntries(fields.map(field => [field, question[field].trim()])));
  } catch { return reply({ error: 'provider_unavailable' }, 502); }
};
}
export const onRequest = createPersonalCoach();
