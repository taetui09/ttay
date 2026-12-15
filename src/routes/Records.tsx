// 기록 (SPEC 3-5): 응시 목록, 리포트 다시 열기
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { db } from '../db/db';
import { enabledSubjects, getSubject, levelLabel } from '../config/subjects';
import { loadSummaries, type SessionSummary } from '../data/summaries';
import { fmt } from '../report/charts';
import { showError } from '../ui/errors';

export default function Records() {
  const [list, setList] = useState<SessionSummary[] | null>(null);
  const [filter, setFilter] = useState<string>('all');
  const [lv, setLv] = useState<number>(0);
  const reload = () => loadSummaries().then(setList, showError);
  useEffect(() => {
    reload();
  }, []);

  const remove = async (s: SessionSummary) => {
    if (!confirm(`${new Date(s.session.startedAt).toLocaleString('ko-KR')} 응시 기록을 삭제할까요?`)) return;
    await db.sessions.delete(s.session.id);
    reload();
  };

  const shown = (list ?? []).filter((x) => (filter === 'all' || x.exam?.subject === filter) && (!lv || (x.exam?.level ?? 3) === lv));
  return (
    <div className="dark-page">
      <header className="page-header">
        <h1>기록</h1>
      </header>
      <div className="filter-rows">
        <div className="seg" role="group" aria-label="과목">
          {[['all', '전체 과목'], ...enabledSubjects.map((x) => [x.id, x.label])].map(([k, l]) => (
            <button key={k} className={filter === k ? 'active' : ''} aria-pressed={filter === k} onClick={() => setFilter(k)}>{l}</button>
          ))}
        </div>
        <div className="seg" role="group" aria-label="학년">
          {[0, 1, 2, 3].map((l) => (
            <button key={l} className={lv === l ? 'active' : ''} aria-pressed={lv === l} onClick={() => setLv(l)}>{l ? `고${l}` : '전 학년'}</button>
          ))}
        </div>
      </div>
      {list === null ? (
        <p className="muted">불러오는 중…</p>
      ) : shown.length === 0 ? (
        <p className="muted">응시 기록이 없습니다.</p>
      ) : (
        <ul className="record-list">
          {shown.map((x) => {
            const s = x.session;
            const ongoing = s.endedAt == null;
            return (
              <li key={s.id}>
                <Link to={ongoing ? `/take/${s.examId}` : `/report/${s.id}`} className="record-main">
                  <span className="chip">{x.exam && levelLabel(x.exam.level)} {getSubject(x.exam?.subject ?? '')?.label ?? '?'}</span>
                  <span className="record-title">
                    <strong>{x.exam?.title ?? '(삭제된 시험지)'}</strong>
                    <span className="muted small">
                      {new Date(s.startedAt).toLocaleString('ko-KR', { year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit' })}
                      {s.abandoned && ' · 중간에 끝냄'}
                    </span>
                  </span>
                  <span className="record-num">
                    {ongoing ? <span className="warn">응시 중 · 이어서 풀기</span> : (
                      <>
                        <strong>{x.cache?.score != null ? `${x.cache.score}점` : '–'}</strong>
                        <span className="muted small">{fmt(s.durationMs ?? 0)}{s.overtimeMs > 0 && ` (+${fmt(s.overtimeMs)})`}</span>
                      </>
                    )}
                  </span>
                </Link>
                <button className="bar-btn" aria-label="기록 삭제" onClick={() => remove(x)}>🗑</button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
