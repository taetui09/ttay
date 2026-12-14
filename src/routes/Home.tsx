import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { db } from '../db/db';
import type { Exam } from '../db/types';
import { getSubject, levelLabel } from '../config/subjects';
import { loadSummaries } from '../data/summaries';
import { fmt } from '../report/charts';

type Card = Pick<Exam, 'id' | 'subject' | 'title' | 'createdAt' | 'level'> & {
  attempts: number;
  ongoing: boolean;
  last?: { score: number | null; maxScore: number; ms: number; sessionId: string };
};

export default function Home() {
  const [cards, setCards] = useState<Card[] | null>(null);

  useEffect(() => {
    (async () => {
      const exams = await db.exams.orderBy('createdAt').reverse().toArray();
      const sums = await loadSummaries(); // 최근 응시 순
      const out: Card[] = exams.map((e) => {
        const mine = sums.filter((x) => x.session.examId === e.id);
        const done = mine.find((x) => x.session.endedAt != null && !x.session.abandoned && x.cache);
        return {
          id: e.id,
          subject: e.subject,
          level: e.level,
          title: e.title,
          createdAt: e.createdAt,
          attempts: mine.filter((x) => x.session.endedAt != null).length,
          ongoing: mine.some((x) => x.session.endedAt == null),
          last: done && { score: done.cache!.score, maxScore: done.cache!.maxScore, ms: done.cache!.totalMs, sessionId: done.session.id },
        };
      });
      setCards(out);
    })().catch(() => setCards([]));
  }, []);

  return (
    <div className="dark-page">
      <header className="page-header">
        <h1>기출타임 <small className="muted h-sub">기출 시간배분 점검</small></h1>
      </header>
      <nav className="home-actions">
        <Link to="/ebsi" className="big-btn">EBSi 기출 찾기</Link>
        <Link to="/exams/new" className="big-btn ghost">+ 내 PDF 가져오기</Link>
        <Link to="/records" className="big-btn ghost">기록 보기</Link>
        <Link to="/settings" className="big-btn ghost">설정</Link>
      </nav>

      <section className="exam-grid">
        {cards === null ? null : cards.length === 0 ? (
          <p className="muted">등록된 시험지가 없습니다. [EBSi 기출 찾기]에서 시험지 링크로 바로 가져올 수 있습니다.</p>
        ) : (
          cards.map((c) => (
            <Link key={c.id} to={`/exams/${c.id}`} className="exam-card">
              <span className="chip">{levelLabel(c.level)} {getSubject(c.subject)?.label ?? c.subject}</span>
              <strong>{c.title}</strong>
              <span className="card-meta">
                <span className="muted">응시 {c.attempts}회</span>
                {c.last && (
                  <span className="card-score">
                    {c.last.score != null ? `${c.last.score}점 · ` : ''}{fmt(c.last.ms)}
                  </span>
                )}
              </span>
              {c.ongoing && <span className="warn small">응시 중 — 이어서 풀 수 있음</span>}
            </Link>
          ))
        )}
      </section>

      <section className="dev-box">
        <h2>점검용</h2>
        <Link to="/take/sandbox" className="big-btn ghost">✎ 필기 테스트 (Pencil 입력 진단)</Link>
      </section>
    </div>
  );
}
