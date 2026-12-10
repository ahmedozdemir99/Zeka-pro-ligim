import type { Question } from '../types';
import { allQuestions } from './questionsData';
import { shuffle } from './matchQuestions';

export async function requestCoach(operation: string, body: object, personalKey?: string) {
  let response: Response;
  try {
    response = await fetch(personalKey ? 'https://zeka-koc-api.vercel.app/api/coach' : '/api/ai/' + operation, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(personalKey ? { 'X-Personal-Gemini-Key': personalKey } : {}) },
      body: JSON.stringify(body),
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(39000),
    });
  } catch {
    throw new Error('Gemini zamanında yanıt vermedi veya bağlantı kurulamadı.');
  }
  if (!response.ok) {
    if (personalKey) {
      const { error } = await response.json().catch(() => ({}));
      const explanations: Record<string, string> = {
        key_missing: 'Önce kişisel Gemini API anahtarını gir.',
        key_format: 'Anahtar biçimi okunamadı. AI Studio’daki anahtarı tam olarak kopyala.',
        key_invalid: 'Google bu anahtarı geçersiz buldu. AI Studio’daki kişisel anahtarı yeniden kopyala.',
        origin: 'İstek uygulamanın kendi adresinden gelmedi. Zekâ Pro Ligi’nin doğrudan adresini aç.',
        project_access: 'Google, bu anahtarın Gemini erişimine izin vermedi.',
        quota: 'Bu Gemini projesinin kullanım sınırına ulaşıldı.',
        input: 'Sınıf, zorluk veya konu bilgisi okunamadı.',
        provider_request: 'Google bu isteği kabul etmedi. Başka bir konuyla tekrar dene.',
        provider_timeout: 'Gemini zamanında yanıt vermedi.',
        provider_unavailable: 'Gemini hizmeti geçici olarak yanıt vermiyor.',
        invalid_question: 'Gemini doğrulanabilir bir soru döndürmedi.',
      };
      if (typeof error === 'string' && Object.hasOwn(explanations, error)) throw new Error(explanations[error]);
    }
    throw new Error('Gemini bağlantısı kurulamadı.');
  }
  if (!response.headers.get('Content-Type')?.includes('application/json')) throw new Error('Gemini bağlantısı kurulamadı.');
  return response.json();
}

function poolFor(grade: string, difficulty: Question['difficulty']) {
  return allQuestions.filter(question =>
    String(question.grade) === grade && question.difficulty === difficulty && question.explanation
  );
}

export function coachTopics(grade: string, difficulty: Question['difficulty']) {
  return [...new Set(poolFor(grade, difficulty).map(question => question.subject.split(' • ')[0]))]
    .sort((a, b) => a.localeCompare(b, 'tr'));
}

export function localCoachQuestion(grade: string, difficulty: Question['difficulty'], topic: string, recent: string[]) {
  const pool = poolFor(grade, difficulty);
  const normalize = (text: string) => text.trim().toLocaleLowerCase('tr-TR').normalize('NFC');
  const selected = normalize(topic);
  const matches = selected
    ? pool.filter(question => normalize(question.subject).includes(selected))
    : pool;
  const unused = matches.filter(question => !recent.includes(question.q));
  const alternatives = matches.filter(question => question.q !== recent.at(-1));
  return shuffle(unused.length ? unused : alternatives.length ? alternatives : matches)[0];
}
