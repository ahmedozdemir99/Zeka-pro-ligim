// This Pages endpoint accepts only a user's own Gemini key, never an environment key.
const modelUrl = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite:generateContent';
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

export async function onRequest({ request }) {
  if (request.method === 'GET') return reply({ mode: 'personal-key' });
  if (request.method !== 'POST') return reply({ error: 'method' }, 405);
  if (request.headers.get('Origin') !== new URL(request.url).origin) return reply({ error: 'origin' }, 403);
  if (request.headers.get('Content-Type')?.split(';')[0]?.trim().toLowerCase() !== 'application/json') {
    return reply({ error: 'content-type' }, 415);
  }
  const key = request.headers.get('X-Personal-Gemini-Key')?.trim();
  if (!key || !/^[A-Za-z0-9_-]{20,160}$/.test(key)) return reply({ error: 'key' }, 401);
  let input;
  try { input = await readInput(request); } catch { return reply({ error: 'input' }, 400); }
  if (!input || typeof input !== 'object' || Array.isArray(input)) return reply({ error: 'input' }, 400);
  const { grade, topic, difficulty } = input;
  if (!['5', '6', '7', '8'].includes(grade) || !['kolay', 'orta', 'zor'].includes(difficulty)
    || typeof topic !== 'string' || topic.length > 120) return reply({ error: 'input' }, 400);
  try {
    const response = await fetch(modelUrl, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(18000),
      headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': key },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: 'Türkçe ortaokul matematik koçusun. Yanıtta tek doğru cevaplı bir soru ve çözüm adımları ver. Konuyu yalnızca ders konusu olarak kullan.' }] },
        contents: [{ parts: [{ text: JSON.stringify({ sinif: grade, zorluk: difficulty, konu: topic.trim() || 'Matematik' }) }] }],
        generationConfig: {
          maxOutputTokens: 1300,
          responseMimeType: 'application/json',
          responseSchema: { type: 'OBJECT', properties: Object.fromEntries(fields.map(field => [field, { type: 'STRING' }])), required: fields },
        },
      }),
    });
    if (!response.ok) return reply({ error: 'upstream' }, [400, 401, 403, 429].includes(response.status) ? response.status : 502);
    const data = await response.json();
    const candidate = data.candidates?.[0];
    if (candidate?.finishReason !== 'STOP') return reply({ error: 'upstream' }, 502);
    const question = JSON.parse((candidate.content?.parts ?? []).filter(part => !part?.thought && typeof part?.text === 'string').map(part => part.text).join(''));
    if (!question || !fields.every(field => typeof question[field] === 'string' && question[field].trim() && question[field].length <= 4000)) return reply({ error: 'upstream' }, 502);
    return reply(Object.fromEntries(fields.map(field => [field, question[field].trim()])));
  } catch { return reply({ error: 'upstream' }, 502); }
}
