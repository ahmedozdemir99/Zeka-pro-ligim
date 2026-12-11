import { useEffect, useRef, useState } from 'react';
import { CalendarDays } from 'lucide-react';
import { turkeyDay } from '../utils/dailyCalendar';
import { dailyGrades, questionOfDay, readDailyResult, saveDailyResult, type DailyGrade } from '../utils/dailyQuestion';
import { isCorrectAnswer } from '../utils/matchQuestions';

function DailyPrompt({ grade, day }: { grade: DailyGrade; day: number }) {
  const todayQuestion = questionOfDay(day, grade);
  const [answer, setAnswer] = useState('');
  const [status, setStatus] = useState<'correct'|'incorrect'|'ready'>(() => readDailyResult(grade, day, todayQuestion) ? 'correct' : 'ready');

  const onSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!answer.trim() || status === 'correct' || turkeyDay() !== day) return;
    if (isCorrectAnswer(answer, todayQuestion.a) || todayQuestion.alternatives?.some(option => isCorrectAnswer(answer, option))) {
      setStatus('correct');
      saveDailyResult(grade, day, todayQuestion);
    } else setStatus('incorrect');
  };

  return (
    <form className="mt-4 space-y-3" onSubmit={onSubmit}>
      <p className="text-sm font-bold text-teal-200">{todayQuestion.subject}</p>
      <p className="max-w-2xl leading-relaxed text-white">{todayQuestion.q}</p>
      {status !== 'correct' && (
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
          <label className="text-sm font-bold">
            Cevabın
            <input value={answer} onChange={event => { setAnswer(event.target.value); setStatus('ready'); }}
              autoComplete="off" maxLength={80}
              className="mt-1 block w-full rounded-xl border border-white/20 bg-[#101732] px-3 py-2 text-base text-white" />
          </label>
          <button type="submit" disabled={!answer.trim()} className="league-primary disabled:opacity-50">Cevabı Kontrol Et</button>
        </div>
      )}
      <div aria-live="polite">
        {status === 'correct' && <p className="text-sm text-emerald-200"><strong>Bugünkü görev tamamlandı.</strong> {todayQuestion.explanation}</p>}
        {status === 'incorrect' && <p className="text-sm text-amber-200">Henüz doğru değil. Bir daha dene.</p>}
      </div>
    </form>
  );
}

export function DailyQuestionCard() {
  const [grade, setGrade] = useState<DailyGrade>(5);
  const [day, setDay] = useState(() => turkeyDay());
  const cardRef = useRef<HTMLElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    let frame = 0;
    function openDailyQuestion() {
      if (window.location.hash !== '#gunun-sorusu') return;
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(() => {
        const card = cardRef.current;
        if (!card || window.location.hash !== '#gunun-sorusu') return;
        const headerHeight = document.querySelector('header.league-header')?.getBoundingClientRect().height ?? 0;
        headingRef.current?.focus({ preventScroll: true });
        const top = Math.max(0, window.scrollY + card.getBoundingClientRect().top - headerHeight - 16);
        window.scrollTo({ top, behavior: 'instant' });
      });
    }
    openDailyQuestion();
    window.addEventListener('hashchange', openDailyQuestion);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener('hashchange', openDailyQuestion);
    };
  }, []);
  useEffect(() => {
    const refresh = () => setDay(turkeyDay());
    const timer = window.setInterval(refresh, 60_000);
    window.addEventListener('focus', refresh);
    return () => { window.clearInterval(timer); window.removeEventListener('focus', refresh); };
  }, []);
  return (
    <section ref={cardRef} id="gunun-sorusu" aria-labelledby="daily-question-title" className="rounded-3xl border border-white/10 bg-[#171f42] p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 ref={headingRef} tabIndex={-1} id="daily-question-title" className="flex items-center gap-2 text-xl font-black sm:text-2xl">
            <CalendarDays size={20} aria-hidden="true" /> Günün Sorusu
          </h2>
          <p className="mt-1 text-sm text-slate-300">Her gün sınıf düzeyine uygun bir matematik sorusu. Lig puanına etki etmez.</p>
        </div>
        <label className="text-sm font-bold">
          Sınıf düzeyi
          <select value={grade} onChange={event => setGrade(Number(event.target.value) as DailyGrade)}
            className="mt-1 block min-h-10 rounded-xl border border-white/20 bg-[#101732] px-3 py-2 text-white">
            {dailyGrades.map(value => <option value={value} key={value}>{value}. sınıf</option>)}
          </select>
        </label>
      </div>
      <DailyPrompt key={grade + ':' + day} grade={grade} day={day} />
    </section>
  );
}
