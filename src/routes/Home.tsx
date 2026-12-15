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
    <div className="dark-page home">
      <section className="home-lede">
        <h1>오늘 풀 기출을 고르세요.</h1>
        <p className="lede">펜으로 풀면 문항마다 쓴 시간이 표로 남습니다.</p>
        <nav className="home-actions">
          <Link to="/ebsi" className="big-btn">EBSi에서 가져오기</Link>
          <Link to="/exams/new" className="big-btn ghost">내 PDF</Link>
        </nav>
        <p className="home-foot small">
          <Link to="/take/sandbox" className="text-link">필기 테스트 (Pencil 입력 진단)</Link>
        </p>
      </section>

      <section className="sheet">
        <header className="sheet-head">
          <h2>내 시험지</h2>
          {cards && <span className="count">{cards.length}</span>}
        </header>
        {cards === null ? null : cards.length === 0 ? (
          <p className="muted sheet-empty">등록된 시험지가 없습니다. [EBSi에서 가져오기]에서 시험지 링크로 바로 가져올 수 있습니다.</p>
        ) : (
          <ul className="rows">
            {cards.map((c) => (
              <li key={c.id}>
                <Link to={`/exams/${c.id}`} className="row">
                  <span className="row-meta">{levelLabel(c.level)} {getSubject(c.subject)?.label ?? c.subject}</span>
                  <strong className="row-title">{c.title}</strong>
                  {c.ongoing ? (
                    <span className="row-state">응시 중</span>
                  ) : c.last ? (
                    <span className="row-nums">
                      <span className="muted">{c.attempts}회</span>
                      {c.last.score != null && <span>{c.last.score}점</span>}
                      <span>{fmt(c.last.ms)}</span>
                    </span>
                  ) : (
                    <span className="row-state">아직 풀지 않음</span>
                  )}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
