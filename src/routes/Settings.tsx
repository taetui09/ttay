// 설정 (SPEC 3-5): 기준 시간 편집, JSON 내보내기·가져오기, 데이터 전체 삭제, 저장소 상태
import { forceRefresh } from '../pwa/update';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { db, defaultReferenceTimes, getReferenceTimes, requestPersistentStorage } from '../db/db';
import type { ReferenceTimes } from '../db/types';
import { enabledSubjects, type Points } from '../config/subjects';
import { deleteAll, exportBackup, importBackup, parseBackup, saveFile } from '../data/backup';
import { showError } from '../ui/errors';
import { loadPrefs, savePrefs, type ImportPrefs } from '../features/ebsi/importer';
import { subjects } from '../config/subjects';
import { SyncSection } from '../sync/SyncSection';


export default function Settings() {
  const [info, setInfo] = useState<{ persisted: boolean; usage?: number; quota?: number; exams: number; sessions: number } | null>(null);
  const [ref, setRef] = useState<ReferenceTimes | null>(null);
  const [saved, setSaved] = useState('');
  const [withPdf, setWithPdf] = useState(true);
  const [busy, setBusy] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const load = async () => {
    const persisted = (await navigator.storage?.persisted?.()) ?? false;
    const est = await navigator.storage?.estimate?.();
    setInfo({ persisted, usage: est?.usage, quota: est?.quota, exams: await db.exams.count(), sessions: await db.sessions.count() });
    setRef(structuredClone(await getReferenceTimes()));
  };
  useEffect(() => {
    load().catch(showError);
  }, []);

  const mb = (n?: number) => (n == null ? '?' : `${(n / 1024 / 1024).toFixed(1)}MB`);

  const setPer = (subject: string, p: Points, v: number) =>
    setRef((r) => r && { ...r, perPoints: { ...r.perPoints, [subject]: { ...r.perPoints[subject], [p]: v } } });
  const saveRef = async (r: ReferenceTimes) => {
    await db.settings.put({ key: 'referenceTimes', value: r });
    setRef(structuredClone(r));
    setSaved('저장했습니다. 리포트를 다시 열면 반영됩니다.');
  };

  const doExport = async () => {
    setBusy('내보내는 중…');
    try {
      const blob = await exportBackup(withPdf);
      const d = new Date();
      const name = `ttay-backup-${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}${withPdf ? '' : '-nopdf'}.json`;
      await saveFile(blob, name);
    } catch (e) {
      showError(e);
    } finally {
      setBusy('');
    }
  };

  const doImport = async (f: File) => {
    setBusy('가져오는 중…');
    try {
      const data = parseBackup(await f.text());
      if (!confirm(`시험지 ${data.exams.length}개, 응시 기록 ${data.sessions.length}개를 가져올까요?\n같은 항목은 백업 내용으로 바뀝니다.`)) return;
      const r = await importBackup(data);
      alert(`가져왔습니다: 시험지 ${r.exams}개, 응시 기록 ${r.sessions}개${r.noPdf ? `\nPDF가 없는 시험지 ${r.noPdf}개는 리포트만 볼 수 있습니다 (응시·리플레이 불가).` : ''}`);
      await load();
    } catch (e) {
      showError(e);
    } finally {
      setBusy('');
    }
  };

  const doDeleteAll = async () => {
    if (!confirm('모든 시험지, 응시 기록, 설정을 삭제할까요?')) return;
    if (!confirm('정말 삭제할까요? 되돌릴 수 없습니다. 먼저 JSON으로 내보내 두는 것을 권합니다.')) return;
    await deleteAll();
    await load();
  };

  return (
    <div className="dark-page">
      <header className="page-header">
        <Link to="/" className="bar-btn">‹ 홈</Link>
        <h1>설정</h1>
      </header>

      <SyncSection />

      <ElectivePrefs />

      <section className="settings-section">
        <h2>기준 시간 (분)</h2>
        {ref && (
          <>
            {enabledSubjects.map((s) => (
              <div key={s.id} style={{ marginBottom: 14 }}>
                <div className="muted small" style={{ marginBottom: 6 }}>{s.label}</div>
                <div className="ref-grid">
                  {(s.id === 'korean' ? [2] : s.pointValues).map((p) => (
                    <label key={p} className="num-field">
                      {s.id === 'korean' ? '문항당' : `${p}점 문항`}
                      <input
                        type="number"
                        inputMode="decimal"
                        min={0.1}
                        step={0.1}
                        value={ref.perPoints[s.id]?.[p] ?? ''}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          if (s.id === 'korean') s.pointValues.forEach((pp) => setPer(s.id, pp, v));
                          else setPer(s.id, p, v);
                        }}
                      />
                    </label>
                  ))}
                  {s.hasPassageSets && (
                    <label className="num-field">
                      지문 세트당 읽기
                      <input type="number" inputMode="decimal" min={0} step={0.5} value={ref.passageReadMin} onChange={(e) => setRef({ ...ref, passageReadMin: Number(e.target.value) })} />
                    </label>
                  )}
                </div>
              </div>
            ))}
            <div className="home-actions">
              <button className="big-btn" onClick={() => saveRef(ref).catch(showError)}>저장</button>
              <button className="big-btn ghost" onClick={() => saveRef(defaultReferenceTimes).catch(showError)}>기본값으로</button>
            </div>
            {saved && <p className="ok small">{saved}</p>}
            <p className="muted small">같은 과목 기록이 3회 이상이면 리포트에 '내 평균'(최근 기록일수록 큰 가중치)도 함께 표시됩니다.</p>
          </>
        )}
      </section>

      <section className="settings-section">
        <h2>백업</h2>
        <label className="check">
          <input type="checkbox" checked={withPdf} onChange={(e) => setWithPdf(e.target.checked)} /> PDF 포함 (파일이 커집니다)
        </label>
        <div className="home-actions">
          <button className="big-btn" disabled={!!busy} onClick={doExport}>JSON 내보내기</button>
          <button className="big-btn ghost" disabled={!!busy} onClick={() => fileRef.current?.click()}>JSON 가져오기</button>
          <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) doImport(f); e.target.value = ''; }} />
        </div>
        {busy && <p className="muted">{busy}</p>}
      </section>

      <section className="settings-section">
        <h2>저장소</h2>
        {info && (
          <dl className="kv">
            <dt>영구 저장</dt>
            <dd>
              {info.persisted ? '켜짐' : '꺼짐'}{' '}
              {!info.persisted && <button className="bar-btn" onClick={async () => { await requestPersistentStorage(); load(); }}>요청</button>}
            </dd>
            <dt>사용량</dt>
            <dd>{mb(info.usage)} / {mb(info.quota)}</dd>
            <dt>시험지 / 응시 기록</dt>
            <dd>{info.exams} / {info.sessions}</dd>
            <dt>버전</dt>
            <dd>{__APP_VERSION__}</dd>
          </dl>
        )}
        <p className="muted">새 버전이 안 보이면 눌러 주세요. 시험지와 기록은 지워지지 않습니다.</p>
        <button className="big-btn ghost" onClick={() => void forceRefresh()}>
          최신 버전으로 새로고침
        </button>
      </section>

      <section className="settings-section">
        <h2>데이터 삭제</h2>
        <button className="big-btn ghost danger" onClick={() => doDeleteAll().catch(showError)}>데이터 전체 삭제</button>
      </section>
    </div>
  );
}

/** EBSi 빠른 가져오기에서 고3 선택과목형 시험지를 받을 때 쓸 선택과목 */
function ElectivePrefs() {
  const [p, setP] = useState<ImportPrefs | null>(null);
  useEffect(() => {
    loadPrefs().then(setP, showError);
  }, []);
  if (!p) return null;
  const set = (s: 'korean' | 'math', id: string) => {
    const next = { electives: { ...p.electives, [s]: id } };
    setP(next);
    savePrefs(next).catch(showError);
  };
  return (
    <section className="settings-section">
      <h2>내 선택과목 (고3·수능 ~2027 시험지 가져오기)</h2>
      {(['korean', 'math'] as const).map((s) => (
        <div key={s} className="seg" style={{ marginBottom: 8 }}>
          <span className="muted small" style={{ alignSelf: 'center', width: 40 }}>{subjects[s].label}</span>
          {subjects[s].electives.map((e) => (
            <button key={e.id} className={p.electives[s] === e.id ? 'active' : ''} onClick={() => set(s, e.id)}>
              {e.label}
            </button>
          ))}
        </div>
      ))}
    </section>
  );
}
