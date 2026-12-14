// 시험지 상세: 응시 시작, 정답·배점 편집, 문항 영역 다시 편집, 삭제 (docs/DECISIONS.md)
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { db } from '../db/db';
import type { Exam } from '../db/types';
import { FORMAT_LABEL, LEVELS, levelLabel, subjectFor, type AreaDef } from '../config/subjects';
import { GradeCutEditor } from '../components/GradeCutEditor';
import { fmt } from '../report/charts';
import { loadSummaries, type SessionSummary } from '../data/summaries';
import { showError } from '../ui/errors';

export default function ExamDetail() {
  const { id } = useParams();
  const nav = useNavigate();
  const [exam, setExam] = useState<Exam | null | undefined>(undefined);
  const [sums, setSums] = useState<SessionSummary[]>([]);
  const [areas, setAreas] = useState<AreaDef[] | null>(null);
  const [areaMsg, setAreaMsg] = useState('');

  useEffect(() => {
    if (!id) return;
    db.exams.get(id).then((e) => {
      setExam(e ?? null);
      if (e) setAreas(e.areas ?? subjectFor(e.subject, e.format)?.areas ?? null);
    }, showError);
    loadSummaries().then((all) => setSums(all.filter((x) => x.session.examId === id)), showError);
  }, [id]);
  const attempts = sums.length;
  const ongoing = sums.some((x) => x.session.endedAt == null);

  if (exam === undefined) return <div className="dark-page muted">불러오는 중…</div>;
  if (exam === null)
    return (
      <div className="dark-page">
        <p>시험지를 찾을 수 없습니다.</p>
        <Link to="/" className="bar-btn">‹ 홈</Link>
      </div>
    );

  const subject = subjectFor(exam.subject, exam.format)!;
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
        <dd>{levelLabel(exam.level)} {subject.label} · {FORMAT_LABEL[exam.format ?? 'elective']}{elective && ` · ${elective}`} · {exam.timeLimitMin}분</dd>
        <dt>문항 인식</dt>
        <dd>
          {subject.questionCount - exam.detection.missing.length}/{subject.questionCount}
          {' '}({exam.detection.method === 'text' ? '텍스트' : exam.detection.method === 'ocr' ? 'OCR' : '직접 그림'})
          {exam.detection.missing.length > 0 && <span className="warn"> · 빠진 번호 {exam.detection.missing.join(', ')}</span>}
          {exam.sets.length > 0 && ` · 지문 세트 ${exam.sets.length}개`}
        </dd>
        <dt>정답</dt>
        <dd>{answered ? `${answered}/${exam.questions.length} 입력됨` : '없음 (시간 분석만)'}</dd>
        <dt>등급컷</dt>
        <dd>{exam.gradeCuts?.length ? `${exam.gradeCuts.length}개 등급 입력됨` : '없음'}</dd>
        <dt>배점 합</dt>
        <dd>{total}점</dd>
        <dt>페이지</dt>
        <dd>{exam.pages.length}/{exam.pageCount}쪽 사용</dd>
        <dt>응시</dt>
        <dd>{attempts}회</dd>
      </dl>
      <nav className="home-actions">
        <Link to={`/take/${exam.id}`} className="big-btn">{ongoing ? '이어서 풀기 / 새로 시작' : '응시 시작'}</Link>
        <Link to={`/exams/${exam.id}/answers`} className="big-btn ghost">정답·배점 편집</Link>
        <Link to={`/exams/${exam.id}/regions`} className="big-btn ghost">문항 영역 다시 편집</Link>
        <button className="big-btn ghost danger" onClick={remove}>삭제</button>
      </nav>

      <section className="settings-section">
        <h2>학년</h2>
        <div className="seg">
          {LEVELS.map((l) => (
            <button
              key={l}
              className={(exam.level ?? 3) === l ? 'active' : ''}
              onClick={async () => {
                await db.exams.update(exam.id, { level: l });
                setExam({ ...exam, level: l });
              }}
            >
              고{l}
            </button>
          ))}
        </div>
        <p className="muted small">'내 평균'과 회차 비교는 같은 학년·과목 기록끼리만 합니다.</p>
      </section>

      <section className="settings-section" id="cuts">
        <h2>등급컷 (예상 등급·표준점수용)</h2>
        <GradeCutEditor
          value={exam.gradeCuts}
          hint={`이 시험의 등급컷을 입력하면 리포트에 예상 등급·표준점수·백분위가 나옵니다.${exam.elective ? ` 선택과목(${elective}) 기준 컷을 넣으세요.` : ''}`}
          onSave={async (cuts) => {
            await db.exams.update(exam.id, { gradeCuts: cuts });
            setExam({ ...exam, gradeCuts: cuts });
          }}
        />
      </section>

      {areas && (
        <section className="settings-section">
          <h2>영역 (리포트의 영역별 시간·회차 비교)</h2>
          <div className="area-edit">
            {areas.map((a, i) => (
              <label key={i} className="num-field">
                {a.label} 끝 번호
                <input
                  type="number"
                  inputMode="numeric"
                  min={a.from}
                  max={subject.questionCount}
                  value={a.to}
                  disabled={i === areas.length - 1}
                  onChange={(e) => {
                    const v = Math.round(Number(e.target.value));
                    setAreas(areas.map((x, j) => (j === i ? { ...x, to: v } : j === i + 1 ? { ...x, from: v + 1 } : x)));
                    setAreaMsg('');
                  }}
                />
              </label>
            ))}
            <button
              className="big-btn ghost"
              onClick={async () => {
                const bad = areas.some((a) => !(a.from >= 1 && a.to >= a.from && a.to <= subject.questionCount));
                if (bad) return setAreaMsg('번호 범위가 맞지 않습니다.');
                await db.exams.update(exam.id, { areas });
                setAreaMsg('저장했습니다.');
              }}
            >
              저장
            </button>
          </div>
          <p className="muted small">
            {areas.map((a) => `${a.label} ${a.from}~${a.to}번`).join(' · ')}
            {areaMsg && <span className="ok"> · {areaMsg}</span>}
          </p>
        </section>
      )}

      {sums.length > 0 && (
        <section className="settings-section">
          <h2>이 시험지의 응시</h2>
          <ul className="record-list">
            {sums.map((x) => (
              <li key={x.session.id}>
                <Link to={x.session.endedAt == null ? `/take/${exam.id}` : `/report/${x.session.id}`} className="record-main">
                  <span className="record-title">
                    <strong>{new Date(x.session.startedAt).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</strong>
                    {x.session.abandoned && <span className="muted small">중간에 끝냄</span>}
                  </span>
                  <span className="record-num">
                    {x.session.endedAt == null ? <span className="warn">응시 중</span> : (
                      <>
                        <strong>{x.cache?.score != null ? `${x.cache.score}점` : '–'}</strong>
                        <span className="muted small">{fmt(x.session.durationMs ?? 0)}</span>
                      </>
                    )}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
