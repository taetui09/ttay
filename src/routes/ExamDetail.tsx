// 시험지 상세: 응시 시작, 정답·배점 편집, 문항 영역 다시 편집, 삭제 (docs/DECISIONS.md)
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { db } from '../db/db';
import type { Exam } from '../db/types';
import { getSubject } from '../config/subjects';

export default function ExamDetail() {
  const { id } = useParams();
  const nav = useNavigate();
  const [exam, setExam] = useState<Exam | null | undefined>(undefined);
  const [attempts, setAttempts] = useState(0);

  useEffect(() => {
    if (!id) return;
    db.exams.get(id).then((e) => setExam(e ?? null));
    db.sessions.where('examId').equals(id).count().then(setAttempts);
  }, [id]);

  if (exam === undefined) return <div className="dark-page muted">불러오는 중…</div>;
  if (exam === null)
    return (
      <div className="dark-page">
        <p>시험지를 찾을 수 없습니다.</p>
        <Link to="/" className="bar-btn">‹ 홈</Link>
      </div>
    );

  const subject = getSubject(exam.subject)!;
  const elective = subject.electives.find((e) => e.id === exam.elective)?.label;
  const answered = Object.keys(exam.answerKey ?? {}).length;
  const total = exam.questions.reduce((a, q) => a + q.points, 0);

  const remove = async () => {
    if (!confirm(`'${exam.title}'을(를) 삭제할까요?\n응시 기록 ${attempts}개도 함께 삭제됩니다.`)) return;
    await db.transaction('rw', db.exams, db.sessions, async () => {
      await db.sessions.where('examId').equals(exam.id).delete();
      await db.exams.delete(exam.id);
    });
    nav('/', { replace: true });
  };

  return (
    <div className="dark-page">
      <header className="page-header">
        <Link to="/" className="bar-btn">‹ 홈</Link>
        <h1>{exam.title}</h1>
      </header>
      <dl className="kv">
        <dt>과목</dt>
        <dd>{subject.label}{elective && ` · ${elective}`} · {exam.timeLimitMin}분</dd>
        <dt>문항 인식</dt>
        <dd>
          {subject.questionCount - exam.detection.missing.length}/{subject.questionCount}
          {' '}({exam.detection.method === 'text' ? '텍스트' : exam.detection.method === 'ocr' ? 'OCR' : '직접 그림'})
          {exam.detection.missing.length > 0 && <span className="warn"> · 빠진 번호 {exam.detection.missing.join(', ')}</span>}
          {exam.sets.length > 0 && ` · 지문 세트 ${exam.sets.length}개`}
        </dd>
        <dt>정답</dt>
        <dd>{answered ? `${answered}/${exam.questions.length} 입력됨` : '없음 (시간 분석만)'}</dd>
        <dt>배점 합</dt>
        <dd>{total}점</dd>
        <dt>페이지</dt>
        <dd>{exam.pages.length}/{exam.pageCount}쪽 사용</dd>
        <dt>응시</dt>
        <dd>{attempts}회</dd>
      </dl>
      <nav className="home-actions">
        <Link to={`/take/${exam.id}`} className="big-btn">응시 시작</Link>
        <Link to={`/exams/${exam.id}/answers`} className="big-btn ghost">정답·배점 편집</Link>
        <Link to={`/exams/${exam.id}/regions`} className="big-btn ghost">문항 영역 다시 편집</Link>
        <button className="big-btn ghost danger" onClick={remove}>삭제</button>
      </nav>
    </div>
  );
}
