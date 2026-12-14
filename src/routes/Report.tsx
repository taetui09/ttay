// 4단계 임시: 응시 결과 요약만. 6단계에서 리포트 전체로 바뀐다.
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { db } from '../db/db';
import type { Session } from '../db/types';
import { fmtClock } from './Take';

export default function Report() {
  const { sessionId } = useParams();
  const [s, setS] = useState<Session | null | undefined>();
  useEffect(() => {
    if (sessionId) db.sessions.get(sessionId).then((x) => setS(x ?? null));
  }, [sessionId]);
  if (!s) return <div className="dark-page muted">{s === null ? '기록이 없습니다.' : '불러오는 중…'}</div>;
  const strokes = s.events.filter((e) => e.type === 'stroke').length;
  return (
    <div className="dark-page">
      <header className="page-header">
        <Link to="/" className="bar-btn">‹ 홈</Link>
        <h1>응시 완료</h1>
      </header>
      <dl className="kv">
        <dt>총 시간</dt><dd>{fmtClock(s.durationMs ?? 0)}{s.overtimeMs > 0 && ` (초과 ${fmtClock(s.overtimeMs)})`}</dd>
        <dt>이벤트</dt><dd>{s.events.length}개 (획 {strokes})</dd>
        <dt>표기한 답</dt><dd>{Object.values(s.finalAnswers).filter((v) => v != null).length}개</dd>
      </dl>
      <p className="muted">리포트는 6단계에서 만듭니다.</p>
    </div>
  );
}
