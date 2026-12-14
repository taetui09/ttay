import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { db } from '../db/db';
import type { Exam } from '../db/types';
import { getSubject } from '../config/subjects';

type Card = Pick<Exam, 'id' | 'subject' | 'title' | 'createdAt'> & { attempts: number };

export default function Home() {
  const [cards, setCards] = useState<Card[] | null>(null);

  useEffect(() => {
    (async () => {
      const exams = await db.exams.orderBy('createdAt').reverse().toArray();
      const out: Card[] = [];
      for (const e of exams) {
        out.push({ id: e.id, subject: e.subject, title: e.title, createdAt: e.createdAt, attempts: await db.sessions.where('examId').equals(e.id).count() });
      }
      setCards(out);
    })().catch(() => setCards([]));
  }, []);

  return (
    <div className="dark-page">
      <header className="page-header">
        <h1>기출 시간배분 점검</h1>
      </header>
      <nav className="home-actions">
        <Link to="/exams/new" className="big-btn">+ 시험지 추가</Link>
        <Link to="/records" className="big-btn ghost">기록 보기</Link>
        <Link to="/settings" className="big-btn ghost">설정</Link>
      </nav>

      <section className="exam-grid">
        {cards === null ? null : cards.length === 0 ? (
          <p className="muted">등록된 시험지가 없습니다.</p>
        ) : (
          cards.map((c) => (
            <Link key={c.id} to={`/exams/${c.id}`} className="exam-card">
              <span className="chip">{getSubject(c.subject)?.label ?? c.subject}</span>
              <strong>{c.title}</strong>
              <span className="muted">응시 {c.attempts}회</span>
            </Link>
          ))
        )}
      </section>

      <section className="dev-box">
        <h2>개발 점검용</h2>
        <Link to="/take/sandbox" className="big-btn ghost">✎ 필기 테스트 (임시)</Link>
      </section>
    </div>
  );
}
