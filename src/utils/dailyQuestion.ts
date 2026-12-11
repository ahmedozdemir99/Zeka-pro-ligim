import type { Question } from '../types';
import { allQuestions, initialMatchQuestions } from './questionsData';

export type DailyGrade = 5 | 6 | 7 | 8;
export const dailyGrades: DailyGrade[] = [5,6,7,8];
const completionKey = (grade: DailyGrade) => 'zekalig:gunun-sorusu-v1:' + grade;

function buildPool(grade: DailyGrade) {
  const core = initialMatchQuestions.filter(question => Number(question.grade) === grade);
  const families = new Map<string, Question[]>([['core', core]]);
  const seen = new Set(core.map(question => question.q));
  for (const question of allQuestions) {
    if (Number(question.grade) !== grade || !question.family?.startsWith('original-')
      || !question.explanation || question.figure || seen.has(question.q)) continue;
    const family = families.get(question.family) ?? [];
    family.push(question);
    families.set(question.family, family);
    seen.add(question.q);
  }
  const grouped = [...families.values()];
  const longest = Math.max(...grouped.map(group => group.length));
  // Mix topics, don't present several days of the same problem with new numbers.
  return Array.from({length: longest}, (_, i) => grouped.flatMap(group => group[i] ? [group[i]] : [])).flat();
}

const gradePools = Object.fromEntries(dailyGrades.map(grade => [grade, buildPool(grade)])) as Record<DailyGrade, Question[]>;

export function questionOfDay(day: number, grade: DailyGrade): Question {
  const pool = gradePools[grade];
  const index = ((day + grade) % pool.length + pool.length) % pool.length;
  return pool[index]!;
}

export function readDailyResult(grade: DailyGrade, day: number, question: Question): boolean {
  try { return localStorage.getItem(completionKey(grade)) === JSON.stringify([day, question.q]); }
  catch { return false; }
}

export function saveDailyResult(grade: DailyGrade, day: number, question: Question) {
  try { localStorage.setItem(completionKey(grade), JSON.stringify([day, question.q])); }
  catch { /* Can still practice when the browser blocks storage. */ }
}
