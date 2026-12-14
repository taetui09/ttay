import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { db, requestPersistentStorage } from '../db/db';

/** 1단계: 저장소 상태만 보여준다. 기준 시간 편집·백업·삭제는 7단계. */
export default function Settings() {
  const [info, setInfo] = useState<{ persisted: boolean; usage?: number; quota?: number; exams: number; sessions: number } | null>(null);

  const load = async () => {
    const persisted = (await navigator.storage?.persisted?.()) ?? false;
    const est = await navigator.storage?.estimate?.();
    setInfo({ persisted, usage: est?.usage, quota: est?.quota, exams: await db.exams.count(), sessions: await db.sessions.count() });
  };
  useEffect(() => {
    load();
  }, []);

  const mb = (n?: number) => (n == null ? '?' : `${(n / 1024 / 1024).toFixed(1)}MB`);

  return (
    <div className="dark-page">
      <header className="page-header">
        <Link to="/" className="bar-btn">‹ 홈</Link>
        <h1>설정</h1>
      </header>
      {info && (
        <dl className="kv">
          <dt>영구 저장</dt>
          <dd>
            {info.persisted ? '켜짐' : '꺼짐'}{' '}
            {!info.persisted && (
              <button className="bar-btn" onClick={async () => { await requestPersistentStorage(); load(); }}>요청</button>
            )}
          </dd>
          <dt>사용량</dt>
          <dd>{mb(info.usage)} / {mb(info.quota)}</dd>
          <dt>시험지 / 응시 기록</dt>
          <dd>{info.exams} / {info.sessions}</dd>
          <dt>버전</dt>
          <dd>{__APP_VERSION__}</dd>
        </dl>
      )}
      <p className="muted">기준 시간 편집, JSON 백업, 데이터 삭제는 7단계에서 만듭니다.</p>
    </div>
  );
}
