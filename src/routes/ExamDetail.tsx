// 시험지 상세: 응시 시작, 정답·배점 편집, 문항 영역 다시 편집, 삭제 (docs/DECISIONS.md)
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { db } from '../db/db';
import type { Exam } from '../db/types';
import { examSubject, FORMAT_LABEL, hasFormat, LEVELS, levelLabel, type AreaDef } from '../config/subjects';
import { GradeCutEditor } from '../components/GradeCutEditor';
import { fmt } from '../report/charts';
import { loadSummaries, type SessionSummary } from '../data/summaries';
import { showError } from '../ui/errors';
import { fetchErrorText, isEbsiPdfUrl } from '../features/ebsi/ebsi';
import { describeFile, type EbsiFile } from '../features/ebsi/catalog';
import { attachExtras } from '../features/ebsi/importer';

export default function ExamDetail() {
  const { id } = useParams();
  const nav = useNavigate();
  const [exam, setExam] = useState<Exam | null | undefined>(undefined);
  const [sums, setSums] = useState<SessionSummary[]>([]);
  const [areas, setAreas] = useState<AreaDef[] | null>(null);
  const [areaMsg, setAreaMsg] = useState('');
  const [minInput, setMinInput] = useState<string | null>(null);
  const [minMsg, setMinMsg] = useState('');

  useEffect(() => {
    if (!id) return;
    db.exams.get(id).then((e) => {
      setExam(e ?? null);
      if (e) setAreas(e.areas ?? examSubject(e)?.areas ?? null);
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
      </div>
    );

  const subject = examSubject(exam)!;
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
        <h1>{exam.title}</h1>
      </header>
      <dl className="kv">
        <dt>과목</dt>
        <dd>{levelLabel(exam.level)} {subject.label}{hasFormat(exam.subject) ? ` · ${FORMAT_LABEL[exam.format ?? 'elective']}` : ''}{elective && ` · ${elective}`} · {exam.timeLimitMin}분
          {exam.questionCount && ` · ${subject.editions?.find((e) => e.questionCount === exam.questionCount)?.label ?? ''} ${exam.questionCount}문항`}
        </dd>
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

      {subject.custom && (
        <section className="settings-section">
          <h2>시험 시간</h2>
          <div className="area-edit">
            <label className="num-field">
              제한시간(분)
              <input type="number" inputMode="numeric" min={1} max={300} value={minInput ?? String(exam.timeLimitMin)} onChange={(e) => { setMinInput(e.target.value); setMinMsg(''); }} />
            </label>
            <button
              className="big-btn ghost"
              onClick={async () => {
                const v = Math.round(Number(minInput ?? exam.timeLimitMin));
                if (!(v >= 1 && v <= 300)) return setMinMsg('1~300분으로 넣어 주세요.');
                await db.exams.update(exam.id, { timeLimitMin: v });
                setExam({ ...exam, timeLimitMin: v });
                setMinInput(null);
                setMinMsg('저장했습니다. 다음 응시부터 이 시간으로 잽니다.');
              }}
            >
              저장
            </button>
          </div>
          <p className="muted small">
            {subject.questionCount}문항 · 문항별 기준 시간은 제한시간을 배점 비율로 나눈 값입니다.
            {minMsg && <span className={minMsg.startsWith('저장') ? 'ok' : 'error'}> {minMsg}</span>}
          </p>
        </section>
      )}

      <SourceSection exam={exam} onChange={(patch) => setExam({ ...exam, ...patch })} />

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

const SRC_ROWS = [
  { key: 'questionUrl', label: '문제지' },
  { key: 'answerUrl', label: '정답' },
  { key: 'commentaryUrl', label: '해설' },
] as const;

/** 출처: EBSi 원문 링크 (문제지·정답·해설). 앱에서 보기 / 새 탭 */
function SourceSection({ exam, onChange }: { exam: Exam; onChange: (patch: Partial<Exam>) => void }) {
  const src = exam.source;
  const [edit, setEdit] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState('');
  const save = async (key: (typeof SRC_ROWS)[number]['key']) => {
    const v = (edit[key] ?? '').trim();
    if (v && !isEbsiPdfUrl(v)) return setMsg('EBSi 원문 PDF 주소(https://wdown.ebsi.co.kr/….pdf)만 넣을 수 있습니다.');
    const next = { provider: src?.provider ?? 'USER_IMPORT', ...src, [key]: v || undefined } as NonNullable<Exam['source']>;
    await db.exams.update(exam.id, { source: next });
    onChange({ source: next });
    setEdit({ ...edit, [key]: '' });
    setMsg('저장했습니다.');
  };
  return (
    <section className="settings-section">
      <h2>출처</h2>
      <p className="muted small">
        {src?.provider === 'EBSI'
          ? `EBSi 원문 링크에서 가져옴${src.fetchedAt ? ` (${new Date(src.fetchedAt).toLocaleDateString('ko-KR')})` : ''}`
          : '직접 가져온 PDF (개인 학습용)'}
        {' · '}정답·해설 링크를 붙여 두면 채점 후 바로 열 수 있습니다.
      </p>
      <dl className="kv">
        {SRC_ROWS.map(({ key, label }) => {
          const url = src?.[key];
          return (
            <div key={key} style={{ display: 'contents' }}>
              <dt>{label}</dt>
              <dd>
                {url ? (
                  <span className="url-row">
                    <Link className="bar-btn" to={`/view?src=${encodeURIComponent(url)}`}>앱에서 보기</Link>
                    <a className="bar-btn" href={url} target="_blank" rel="noopener noreferrer">새 탭 ↗</a>
                    {key !== 'questionUrl' && <button className="bar-btn" onClick={() => save(key).catch(showError)}>링크 지우기</button>}
                  </span>
                ) : key === 'questionUrl' ? (
                  <span className="muted small">없음</span>
                ) : (
                  <span className="url-row">
                    <input
                      className="text-input"
                      inputMode="url"
                      autoCapitalize="off"
                      placeholder="https://wdown.ebsi.co.kr/….pdf"
                      value={edit[key] ?? ''}
                      onChange={(e) => { setEdit({ ...edit, [key]: e.target.value }); setMsg(''); }}
                    />
                    <button className="bar-btn" disabled={!edit[key]} onClick={() => save(key).catch(showError)}>저장</button>
                  </span>
                )}
              </dd>
            </div>
          );
        })}
      </dl>
      {(src?.answerUrl || src?.commentaryUrl) && !Object.keys(exam.answerKey ?? {}).length && (
        <button
          className="big-btn ghost"
          onClick={async () => {
            const files = [
              src.answerUrl && describeFile(src.answerUrl),
              src.commentaryUrl && describeFile(src.commentaryUrl),
            ].filter((f): f is EbsiFile => !!f);
            setMsg('정답표 읽는 중…');
            try {
              const r = await attachExtras(exam, files, setMsg);
              const fresh = await db.exams.get(exam.id);
              if (fresh) onChange({ answerKey: fresh.answerKey, source: fresh.source });
              setMsg(r.answers ? `정답 ${r.answers}개를 읽었습니다. [정답·배점 편집]에서 확인하세요.` : '정답표를 찾지 못했습니다. 정답을 직접 입력해 주세요.');
            } catch (e) {
              setMsg(fetchErrorText(e));
            }
          }}
        >
          정답·해설 PDF에서 정답 읽기
        </button>
      )}
      {msg && <p className="small">{msg}</p>}
    </section>
  );
}
