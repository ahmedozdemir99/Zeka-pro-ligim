import assert from 'node:assert/strict';
import test from 'node:test';
import { turkeyDay } from '../src/utils/dailyCalendar';
import { dailyGrades, questionOfDay, readDailyResult, saveDailyResult } from '../src/utils/dailyQuestion';

test('each grade selects an explained, real math question that changes between days', () => {
  const today = turkeyDay(Date.parse('2026-12-31T21:00:00Z'));
  assert.equal(turkeyDay(Date.parse('2026-12-31T20:59:59Z')) + 1, today);
  for (const grade of dailyGrades) {
    assert.equal(questionOfDay(today, grade).grade, grade);
    assert.ok(questionOfDay(today, grade).explanation);
    assert.equal(new Set(Array.from({ length: 30 }, (_, i) => questionOfDay(today+i, grade).q)).size, 30);
    assert.notEqual(questionOfDay(today, grade).q, questionOfDay(today - 1, grade).q);
  }
});
test('completion only counts for its matching grade, question and day', () => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const store = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', { configurable:true, value: {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => store.set(key,value),
  } });
  try {
    const question = questionOfDay(20, 5);
    assert.equal(readDailyResult(5, 20, question), false);
    saveDailyResult(5, 20, question);
    assert.equal(readDailyResult(5, 20, question), true);
    assert.equal(readDailyResult(5, 21, question), false);
    assert.equal(readDailyResult(6, 20, question), false);
    assert.equal(readDailyResult(5, 20, questionOfDay(21, 5)), false);
  } finally {
    if (descriptor) Object.defineProperty(globalThis, 'localStorage', descriptor);
    else Reflect.deleteProperty(globalThis, 'localStorage');
  }
});
