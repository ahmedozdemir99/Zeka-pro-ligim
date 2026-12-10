import type { Question } from '../types';
import { allQuestions } from './questionsData';
import { shuffle } from './matchQuestions';

export async function requestCoach(operation: string, body: object, personalKey?: string) {
  let response: Response;
  try {
    response = await fetch(personalKey ? '/api/personal-coach' : '/api/ai/' + operation, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(personalKey ? { 'X-Personal-Gemini-Key': personalKey } : {}) },
      body: JSON.stringify(body),
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(22000),
    });
  } catch {
    throw new Error('Gemini zamanında yanıt vermedi veya bağlantı kurulamadı.');
  }
  if (!response.ok) {
    if (personalKey && [400, 401, 403].includes(response.status)) {
      throw new Error('Gemini anahtarı geçersiz veya bu proje için erişim kapalı.');
    }
    if (personalKey && response.status === 429) throw new Error('Bu Gemini projesinin kullanım sınırına ulaşıldı.');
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
